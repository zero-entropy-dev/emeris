import { audible, layerEdit, neutralEdits, type LabAdapter, type LabInstrument, type LabNote, type LabPerformance, type LabStop, type TrackEdits } from "./model";

import { noteBus } from "./envelope";
import { presetNotes } from "./presets";
const LOOK=.4,TICK=60,TAIL=1.2;
type Live={stop:LabStop;at:number};

/**
 * Plays one performed track and reapplies the director's edits while it
 * sounds. Positions are in the track's own seconds; tempo only changes how
 * fast they pass, so the timeline never moves when the tempo does.
 */
export class LabPlayer<N extends LabNote>{
  private context?:AudioContext;
  private master?:GainNode;
  private meter?:AnalyserNode;
  private instrument?:LabInstrument<N>;
  private perf?:LabPerformance<N>;
  private edits:TrackEdits=neutralEdits();
  private bypass=false;
  private notes:N[]=[];
  private layers=new Map<string,Map<AudioNode,GainNode>>();
  private live=new Set<Live>();
  private timer?:ReturnType<typeof setInterval>;
  private readonly visibilityChanged=()=>this.tick();
  private running=false;
  private starting=false;
  private position0=0;
  // Scheduling may already have crossed a loop seam while the listener is still on the previous beat.
  private transportWall=0;
  private transportStart=0;
  private anchorWall=0;
  private anchorOrig=0;
  private cursor=0;
  private loopRange?:{from:number;to:number};
  private shapes=new Map<string,{pitched:boolean;sustained:boolean}>();

  constructor(private adapter:LabAdapter<N>,private changed:()=>void,private ended?:()=>void,private readonly pattern=false){}

  /** Unlock audio in the click handler, before an asynchronous track load. */
  async prepare(){
    const context=this.context??=new AudioContext();
    if(context.state!=="running")await context.resume();
  }

  get playing(){return this.running||this.starting;}
  get performance(){return this.perf;}
  get level(){return this.meter;}

  /** Listening volume is independent of the mix. Keep already scheduled notes in place. */
  private monitor=1;
  setMonitor(level:number){
    this.monitor=Math.max(0,Math.min(1,level));
    if(this.running&&this.master&&this.context){
      const now=this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.effective.master*this.monitor,now,.015);
    }
  }

  private get ratio(){return this.bypass?1:this.edits.tempo;}
  private get effective(){return this.bypass?neutralEdits():this.edits;}

  load(perf:LabPerformance<N>){
    this.halt();
    for(const gains of this.layers.values())for(const gain of gains.values())gain.disconnect();
    this.layers.clear();
    this.perf=perf;
    this.notes=[...perf.notes].sort((a,b)=>a.time-b.time);
    this.shapes.clear();
    for(const note of this.notes){
      const layer=note.layer??"";
      if(!this.shapes.has(layer)){
        const shape=this.adapter.describe(note,layer);
        this.shapes.set(layer,{pitched:shape.pitched,sustained:shape.sustained});
      }
    }
    this.position0=0;this.loopRange=undefined;
    this.changed();
  }

  setEdits(edits:TrackEdits,bypass:boolean){
    const before=this.running?this.enginePosition():0;
    const ratioBefore=this.ratio;
    // The editor mutates its object before notifying us. Keep the previous rate
    // until the current bar has been read against the old transport anchor.
    this.edits={...edits};this.bypass=bypass;
    this.applyGains();
    if(!this.running||!this.context)return;
    // Replace everything not yet sounding so the change is heard at once.
    const now=this.context.currentTime;
    for(const voice of [...this.live])if(voice.at>now+.01){voice.stop(now);this.live.delete(voice);}
    this.begin(before,ratioBefore===this.ratio?now+.02:now,false);
    if(ratioBefore!==this.ratio)this.changed();
  }

  /** Swap in the hand-edited notes; whatever has not yet sounded is replaced at once. */
  setNotes(notes:N[]){
    this.notes=[...notes].sort((a,b)=>a.time-b.time);
    for(const note of this.notes){
      const layer=note.layer??"";
      if(!this.shapes.has(layer)){
        const shape=this.adapter.describe(note,layer);
        this.shapes.set(layer,{pitched:shape.pitched,sustained:shape.sustained});
      }
    }
    if(!this.running||!this.context)return;
    const before=this.enginePosition(),now=this.context.currentTime;
    for(const voice of [...this.live])if(voice.at>now+.01){voice.stop(now);this.live.delete(voice);}
    this.begin(before,now+.02,false);
  }

  /** Sound one note on its own, so a click or drag can be heard. */
  async audition(note:N,explicit=false){
    if(!this.perf||this.running&&!explicit)return;
    const context=this.context??=new AudioContext();
    if(context.state!=="running")await context.resume();
    if(!this.master){
      this.master=context.createGain();
      this.meter=context.createAnalyser();
      this.meter.fftSize=1024;
      this.master.connect(this.meter).connect(context.destination);
      this.instrument=this.adapter.open(context,this.master);
    }
    const now=context.currentTime;
    if(!this.running){
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.effective.master*this.monitor,now);
    }
    const layer=note.layer??"",edit=layerEdit(this.effective,layer),shape=this.shapes.get(layer)??{pitched:true,sustained:false};
    if(!audible(this.effective,layer))return;
    const shift=shape.pitched?edit.pitch+this.effective.transpose:0;
    const duration=Math.min(.7,Math.max(.12,note.duration*edit.length));
    for(const shaped of presetNotes({...note,pitch:note.pitch+shift,duration,time:0},this.adapter.id,shape,edit.preset)){
      this.startVoice(shaped,layer,now+.01,0,shift).stop(now+.01+duration);
    }
  }

  setLoop(range?:{from:number;to:number}){
    const pos=this.position(),previous=this.loopRange;
    this.loopRange=range&&range.to-range.from>=(this.pattern ? .1 : .25)?{...range}:undefined;
    if(this.pattern){
      const next=this.loopRange;
      const target=next&&(pos<next.from||pos>=next.to)?next.from:pos;
      if(this.running||target!==pos)this.seek(target);
      return;
    }
    // Re-anchor to the audible bar when leaving a loop, even after many repeats.
    const loop=this.loopRange;
    if(this.running&&(previous||loop&&pos>=loop.to))this.seek(loop&&pos>=loop.to?loop.from:pos);
  }

  /** Seconds between a sound being scheduled and reaching the speakers. The playhead waits that long so it matches what you hear. */
  private get latency(){const c=this.context;return c?Math.min(.5,(c.outputLatency||0)+(c.baseLatency||0)):0;}
  /** Where the audio engine itself is, ahead of what is audible by the output latency. Scheduling uses this. */
  private clock(latency:number){
    if(!this.running||!this.context)return this.position0;
    const raw=this.transportStart+Math.max(0,this.context.currentTime-latency-this.transportWall)*this.ratio;
    const loop=this.loopRange;
    if(loop&&this.transportStart<loop.to&&raw>=loop.to)return loop.from+(raw-loop.to)%(loop.to-loop.from);
    return raw;
  }
  private enginePosition(){return this.clock(0);}

  position(){
    return Math.min(this.clock(this.latency),this.perf?.seconds??Infinity);
  }

  async play(){
    if(this.running||this.starting||!this.perf)return;
    const context=this.context??=new AudioContext();
    // Waking the audio device takes a moment. A second press in that gap (pause, or play again) must not start a second player.
    this.starting=true;
    try{if(context.state!=="running")await context.resume();}finally{/* keep the flag until we know */}
    if(!this.starting)return;
    this.starting=false;
    if(this.running||this.context!==context)return;
    if(!this.master){
      this.master=context.createGain();
      this.meter=context.createAnalyser();
      this.meter.fftSize=1024;
      this.master.connect(this.meter).connect(context.destination);
      this.instrument=this.adapter.open(context,this.master);
    }
    const now=context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(0,now);
    this.master.gain.linearRampToValueAtTime(this.effective.master*this.monitor,now+.05);
    this.running=true;
    this.begin(this.position0,now+.06,true);
    clearInterval(this.timer);
    this.timer=setInterval(()=>this.tick(),TICK);
    globalThis.document?.addEventListener("visibilitychange",this.visibilityChanged);
    this.changed();
  }

  pause(){
    if(this.starting){this.starting=false;this.changed();return;}
    if(!this.running)return;
    this.position0=this.position();
    this.halt();
    this.changed();
  }

  toggle(){return this.running||this.starting?this.pause():this.play();}

  seek(seconds:number){
    const end=this.perf?.seconds??0;
    const to=Math.max(0,Math.min(seconds,Math.max(0,end-.05)));
    if(!this.running||!this.context){this.position0=to;this.changed();return;}
    const now=this.context.currentTime;
    for(const voice of this.live)voice.stop(now+.04);
    this.live.clear();
    this.begin(to,now+.06,true);
  }

  dispose(){
    this.halt();
    this.instrument?.dispose();
    void this.context?.close();
    this.context=undefined;this.master=undefined;this.instrument=undefined;
  }

  private halt(){
    globalThis.document?.removeEventListener("visibilitychange",this.visibilityChanged);
    clearInterval(this.timer);this.timer=undefined;
    this.starting=false;
    const context=this.context;
    if(this.running&&context&&this.master){
      const now=context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(0,now,.025);
      for(const voice of this.live)voice.stop(now+.16);
    }
    this.live.clear();
    this.running=false;
  }

  /** Start sounding from `pos` (track seconds) at audio time `wall`. */
  private begin(pos:number,wall:number,sustained:boolean,wrapped=false){
    if(!wrapped){this.transportStart=pos;this.transportWall=wall;}
    this.anchorOrig=pos;this.anchorWall=wall;
    let low=0,high=this.notes.length;
    while(low<high){const mid=(low+high)>>1;if(this.notes[mid]!.time<pos)low=mid+1;else high=mid;}
    this.cursor=low;
    if(!sustained)return;
    // Long notes already under way when we arrive still ring from the middle.
    for(let i=low-1;i>=0;i--){
      const note=this.notes[i]!;
      if(note.time<pos-60)break;
      const layer=note.layer??"";
      if((this.shapes.get(layer)?.sustained||this.pattern&&this.shapes.get(layer)?.pitched)&&note.time+note.duration*layerEdit(this.effective,layer).length>pos)this.schedule(note);
    }
  }

  private tick(){
    const context=this.context;
    if(!context||!this.running)return;
    const now=context.currentTime;
    // Hidden tabs can get one timer tick per second. Queue enough audio before focus leaves.
    const ahead=globalThis.document?.hidden&&!this.loopRange?2.5:LOOK;
    let limit=this.anchorOrig+(now+ahead-this.anchorWall)*this.ratio;
    const loop=this.loopRange,wraps=!!loop&&limit>=loop.to&&this.anchorOrig<loop.to;
    if(loop&&wraps)limit=loop.to;
    while(this.cursor<this.notes.length&&this.notes[this.cursor]!.time<limit)this.schedule(this.notes[this.cursor++]!);
    if(loop&&wraps){
      const wall=this.anchorWall+(loop.to-this.anchorOrig)/this.ratio;
      this.begin(loop.from,Math.max(wall,now+.01),true,true);
      return;
    }
    // The displayed position stops at the last bar. Use the audio clock for the release tail.
    if(!loop&&this.perf&&this.enginePosition()>=this.perf.seconds+((this.pattern?0:TAIL)+this.latency)*this.ratio){
      this.position0=0;
      this.halt();
      this.changed();
      this.ended?.();
    }
  }

  private schedule(note:N){
    const context=this.context,instrument=this.instrument;
    if(!context||!instrument)return;
    const layer=note.layer??"",edits=this.effective,edit=layerEdit(edits,layer);
    if(!audible(edits,layer))return;
    const shape=this.shapes.get(layer),ratio=this.ratio;
    const wall=this.anchorWall+(note.time-this.anchorOrig)/ratio;
    const shift=shape?.pitched?edit.pitch+edits.transpose:0;
    const duration=note.duration*edit.length/ratio;
    // A note that began before we arrived starts now, partway through.
    const at=Math.max(wall,context.currentTime+.012);
    const offset=Math.max(0,at-wall);
    if(duration-offset<.015)return;
    for(const shaped of presetNotes({...note,pitch:note.pitch+shift,duration,time:note.time/ratio},this.adapter.id,shape,edit.preset)){
      this.startVoice(shaped,layer,at,offset,shift);
    }
  }

  private startVoice(shaped:N,layer:string,at:number,offset:number,shift:number){
    const record:Live={stop:()=>{},at};
    const tap=(bus:AudioNode)=>noteBus(this.gainFor(layer,bus),shaped,at,offset);
    record.stop=this.instrument!.play(shaped,at,offset,shift,tap,()=>this.live.delete(record));
    this.live.add(record);
    return record;
  }

  /** One gain per layer and bus carries that layer's volume without touching its sound. */
  private gainFor(layer:string,bus:AudioNode){
    let buses=this.layers.get(layer);
    if(!buses)this.layers.set(layer,buses=new Map());
    let gain=buses.get(bus);
    if(!gain){
      gain=this.context!.createGain();
      gain.gain.value=this.levelOf(layer);
      gain.connect(bus);
      buses.set(bus,gain);
    }
    return gain;
  }

  private levelOf(layer:string){
    const edits=this.effective;
    return audible(edits,layer)?layerEdit(edits,layer).volume:0;
  }

  private applyGains(){
    const context=this.context;
    if(!context)return;
    const now=context.currentTime;
    for(const [layer,buses] of this.layers)
      for(const gain of buses.values())gain.gain.setTargetAtTime(this.levelOf(layer),now,.015);
    if(this.running&&this.master)this.master.gain.setTargetAtTime(this.effective.master*this.monitor,now,.02);
  }
}
