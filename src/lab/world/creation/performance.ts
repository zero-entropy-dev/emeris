import { height,width,type Link } from "../composition";
import type { Creation,Item,Resonance } from "./definition";
import { distance,inZone,nearest,type Land } from "./generate";

const intervals = {
  pentatonic:[0,2,4,7,9], minor:[0,2,3,5,7,8,10], "whole tone":[0,2,4,6,8,10]
};
export function pitch(s:Resonance,y:number) {
  const tones=intervals[s.scale], i=Math.round((1-y/height)*tones.length*3);
  return 45+12*Math.floor(i/tones.length)+tones[i%tones.length];
}
export function note(midi:number) {
  return ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"][midi%12]+(Math.floor(midi/12)-1);
}

export const offset=(x:number,beats:number)=>Math.min(4*beats-1,Math.floor(x*4*beats/width));
export const pitchSteps=(s:Resonance)=>intervals[s.scale].length*3;
export const delay=(a:Item,b:Item)=>Math.max(1,Math.round(distance(a,b)/72))/4;

type Pulse = {from:number;to:number;start:number;end:number;hops:number};
export class Performance {
  time=0;
  readonly items:Item[];
  private kinds;
  private adjacent:number[][];
  private heading:number[];
  private lastBeat=-1;
  readonly hit:number[];
  pulses:Pulse[]=[];
  constructor(private doc:Creation,links:Link[],private land?:Land,private sound?:(midi:number)=>void){
    this.items=doc.items.map(p=>({...p}));
    const kinds=new Map(doc.kinds.map(k=>[k.id,k]));
    this.kinds=this.items.map(p=>kinds.get(p.kind)!);
    this.adjacent=this.items.map(()=>[]);
    for(const [i,j] of links){this.adjacent[i].push(j);this.adjacent[j].push(i);}
    this.heading=this.items.map(p=>p.id*2.4);
    this.hit=this.items.map(()=>-100);
  }

  // Travel is quantised in quarter beats. A relay loses one hop per crossing.
  strike(i:number,hops=5,from=-1) {
    const s=this.doc.source, k=this.kinds[i];
    if(s.type!=="resonance"||!k||k.action==="silent"||(from!==-1&&k.action==="clock"))return;
    const beat=60/s.bpm;
    if(this.time-this.hit[i]<beat*.45)return;
    this.hit[i]=this.time;
    this.sound?.(pitch(s,this.items[i].y));
    if(!hops || k.action==="bell")return;
    for(const j of this.adjacent[i]){
      if(j===from||this.pulses.length>=2048)continue;
      const span=delay(this.items[i],this.items[j]);
      this.pulses.push({from:i,to:j,start:this.time,end:this.time+span*beat,hops:hops-1});
    }
  }

  step(dt:number) {
    this.time+=dt;
    const s=this.doc.source;
    if(s.type==="resonance"){
      const beat=Math.floor(this.time*s.bpm/60*4);
      if(beat!==this.lastBeat){
        this.lastBeat=beat;
        this.kinds.forEach((k,i)=>{if(k.action==="clock"&&beat%(4*k.rate)===offset(this.items[i].x,k.rate))this.strike(i);});
      }
      const incoming=this.pulses;
      this.pulses=[];
      for(const pulse of incoming){
        if(pulse.end<=this.time)this.strike(pulse.to,pulse.hops,pulse.from);
        else this.pulses.push(pulse);
      }
      return;
    }

    this.items.forEach((p,i)=>{
      const k=this.kinds[i];
      if(k.action==="still")return;
      const target=k.target && nearest(this.items,k.target,p);
      let angle=this.heading[i]+Math.sin(this.time*1.7+p.id)*dt;
      if(target && (k.action==="seek"||k.action==="avoid")){
        const away=k.action==="avoid";
        if(away && distance(p,target)>k.distance)return;
        angle=Math.atan2(target.y-p.y,target.x-p.x)+(away?Math.PI:0);
        if(!away && distance(p,target)<24)angle+=Math.PI*.52;
      }
      const bound=inZone(k,p,this.land);
      for(const turn of [0,.8,-.8,1.55,-1.55,Math.PI]){
        const a=angle+turn;
        const x=p.x+Math.cos(a)*k.rate*dt, y=p.y+Math.sin(a)*k.rate*dt;
        if(x<4 || y<4 || x>width-4 || y>height-4 || (bound&&!inZone(k,{x,y},this.land)))continue;
        p.x=x;p.y=y;p.turn=a*180/Math.PI;this.heading[i]=a;
        break;
      }
    });
  }
}

// Audio is opt-in. The visual simulation and file format are independent of Web Audio.
export class Bells {
  private ctx?:AudioContext;
  private voices=0;
  enabled=false;
  async enable(){
    const ctx=this.ctx??=new AudioContext();
    await ctx.resume();
    if(this.ctx===ctx)this.enabled=true;
  }
  mute(){
    this.enabled=false;
    if(this.ctx)void this.ctx.close();
    this.ctx=undefined;this.voices=0;
  }
  play(midi:number){
    const c=this.ctx;
    if(!c||!this.enabled||this.voices>=12)return;
    const wave=c.createOscillator(),amp=c.createGain(),at=c.currentTime;
    wave.frequency.value=440*2**((midi-69)/12);
    amp.gain.setValueAtTime(0,at);
    amp.gain.linearRampToValueAtTime(.048,at+.012);
    amp.gain.exponentialRampToValueAtTime(.0001,at+.84);
    wave.connect(amp).connect(c.destination);
    wave.onended=()=>{wave.disconnect();amp.disconnect();if(c===this.ctx)this.voices--;};
    this.voices++;
    wave.start(at);wave.stop(at+.87);
  }
}
