import type { PatternDef,PatternNote } from "./model";
import { dragTime,type Edge } from "./pattern-timing";
import { nextNote } from "./shortcuts";
import { clamp,type RollLayout,type RollSelection } from "./roll-layout";

type RollActions={
  grid:()=>number;placeTime:(value:number,free:boolean)=>number;
  focus:()=>void;draw:()=>void;remember:()=>void;commit:()=>void;
  audition:(note:Omit<PatternNote,"t">)=>void;
  mute:(voice:string)=>void;hit:(voice:string,t:number)=>PatternNote;
  peakOf:(note:PatternNote)=>number;defaultPitch:number;message:(text:string)=>void;
};

/** A binding lives as long as its canvases. The host owns undo, sound and persistence. */
export function bindNotes(canvas:HTMLCanvasElement,keys:HTMLCanvasElement,layout:RollLayout,
  def:PatternDef,selection:RollSelection,actions:RollActions){
  const {pitched,kit,beat,unit,peak,voices,LAB,laneH,len,rowPx,lo,hi,H,pps,timeAt,pitchAt}=layout;
  const {grid,placeTime,draw,remember,commit,audition,peakOf}=actions;
  const notes=def.notes,minNote=Math.min(.04,beat/12);
  let toggleHit=false;
  let eDrag:{i:number;mode:Edge;x0:number;y0:number;t0:number;p0:number;d0:number;v0:number;moved:boolean;lastX:number;dx:number}|undefined;
  const insert=(note:PatternNote)=>{
    remember();
    notes.push(note);
    selection.sel=notes.length-1;
    audition(note);
    draw();commit();
  };
  const removeSel=()=>{
    if(selection.sel<0)return;
    remember();
    notes.splice(selection.sel,1);
    selection.sel=-1;
    draw();commit();
  };
  const find=(event:MouseEvent)=>{
    const r=canvas.getBoundingClientRect();
    return layout.find(event.clientX-r.left,event.clientY-r.top,selection.sel);
  };
  const edgeAt=(i:number,event:PointerEvent)=>layout.edgeAt(i,event.clientX-canvas.getBoundingClientRect().left);
  const keyAt=(event:PointerEvent)=>pitchAt(event.clientY-keys.getBoundingClientRect().top);
  const tryKey=(pitch:number)=>audition({pitch,duration:Math.min(.45,beat),volume:peak*.58});
  keys.onpointerdown=event=>{
    if(event.button!==0)return;
    keys.setPointerCapture(event.pointerId);selection.keyHover=keyAt(event);tryKey(selection.keyHover);draw();
  };
  keys.onpointermove=event=>{
    const pitch=keyAt(event);
    if(pitch===selection.keyHover)return;
    selection.keyHover=pitch;if(keys.hasPointerCapture(event.pointerId))tryKey(pitch);draw();
  };
  keys.onpointerleave=()=>{selection.keyHover=undefined;draw();};
  canvas.addEventListener("pointerdown",event=>{
    if(event.button!==0)return;
    actions.focus();
    if(kit){
      const r=canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top,li=clamp(Math.floor(y/laneH),0,voices.length-1);
      if(x<LAB){
        // A drum's name mutes or unmutes that drum.
        const v=voices[li]!;actions.mute(v);draw();return;
      }
      const hit=find(event);
      // Wait until release so dragging a selected hit can never delete it.
      toggleHit=hit>=0&&!event.shiftKey&&!event.altKey;
      if(hit<0){
        const v=voices[li]!,t=clamp(placeTime(timeAt(x),event.altKey),0,Math.max(0,len-(grid()||minNote)));
        insert(actions.hit(v,t));return;
      }
    }
    const i=find(event);
    selection.sel=i;
    if(i>=0){
      const n=notes[i]!,mode=edgeAt(i,event);
      eDrag={i,mode,x0:event.clientX,y0:event.clientY,t0:n.t,p0:n.pitch,d0:n.duration,v0:n.volume,moved:false,lastX:event.clientX,dx:0};
      selection.drag=eDrag;
      canvas.style.cursor=mode!=="move"?"ew-resize":pitched?"grabbing":"ns-resize";
      canvas.setPointerCapture(event.pointerId);audition(n);
    }
    draw();
  });
  canvas.addEventListener("pointermove",event=>{
    const d=eDrag;
    if(!d){
      const i=find(event),edge=i<0?"move":edgeAt(i,event);
      canvas.style.cursor=i<0?"crosshair":edge!=="move"?"ew-resize":pitched?"grab":"ns-resize";
      if(selection.hover?.i!==i||selection.hover.edge!==edge){selection.hover={i,edge};draw();}
      return;
    }
    const distance=d.mode==="move"?Math.hypot(event.clientX-d.x0,event.clientY-d.y0):Math.abs(event.clientX-d.x0);
    if(!d.moved&&distance<(event.shiftKey?1:3))return;
    if(!d.moved){remember();d.moved=true;}
    const n=notes[d.i]!;
    d.dx+=(event.clientX-d.lastX)*(event.shiftKey?.125:1);d.lastX=event.clientX;
    const step=event.altKey||event.shiftKey?0:grid();
    // Vertical pitch and level edits must never quantise an existing off-grid attack.
    if(d.mode!=="move"||Math.abs(event.clientX-d.x0)>2||event.shiftKey){
      const moved=dragTime(d.mode,d.t0,d.d0,d.dx/pps,len,step,pps,minNote);
      n.t=moved.t;n.duration=moved.duration;
    }else n.t=d.t0;
    if(d.mode==="move"){
      if(pitched){
        const p=clamp(d.p0+Math.round((d.y0-event.clientY)/rowPx),lo,hi);
        if(p!==n.pitch){n.pitch=p;audition(n);}
      }else n.volume=Math.max(.0005,clamp(d.v0/(peakOf(n)*1.6)-(event.clientY-d.y0)/(kit?60:H-16),.02,1)*peakOf(n)*1.6);
    }
    draw();
  });
  canvas.addEventListener("pointerleave",()=>{selection.hover=undefined;if(!eDrag)draw();});
  const release=(event:PointerEvent)=>{
    if(!eDrag)return;
    const moved=eDrag.moved;selection.drag=eDrag=undefined;
    const i=find(event),edge=i<0?"move":edgeAt(i,event);
    selection.hover={i,edge};
    canvas.style.cursor=i<0?"crosshair":edge!=="move"?"ew-resize":pitched?"grab":"ns-resize";
    if(toggleHit&&!moved&&event.type==="pointerup"&&i===selection.sel){toggleHit=false;removeSel();return;}
    toggleHit=false;
    if(moved){commit();}
    draw();
  };
  canvas.addEventListener("pointerup",release);canvas.addEventListener("pointercancel",release);
  canvas.addEventListener("dblclick",event=>{
    if(kit||find(event)>=0)return;
    const r=canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top;
    const t=clamp(placeTime(timeAt(x),event.altKey),0,Math.max(0,len-(grid()||minNote)));
    const near=notes[0];
    const n={t,pitch:pitched?pitchAt(y):(near?.pitch??actions.defaultPitch),
      duration:pitched?Math.min(Math.max(beat,unit*2),len-t):(near?.duration??.1),volume:near?.volume??peak*.7};
    insert(n);
  });
  return (event:KeyboardEvent)=>{
    const k=event.key.toLowerCase();
    if(k==="d"&&(event.ctrlKey||event.metaKey)){
      const copy=nextNote(def,selection.sel,pitched?(notes[selection.sel]?.duration??0):(grid()||unit));
      if(!copy){actions.message(selection.sel<0?"Select a note to repeat":"No room for a copy here");return true;}
      insert(copy);return true;
    }
    if(k==="escape"&&selection.sel>=0){selection.sel=-1;draw();return true;}
    if(selection.sel<0||event.shiftKey&&k!=="arrowleft"&&k!=="arrowright")return false;
    if(k==="delete"||k==="backspace"){event.preventDefault();removeSel();return true;}
    if((k==="arrowup"||k==="arrowdown")&&pitched){
      event.preventDefault();remember();notes[selection.sel]!.pitch=clamp(notes[selection.sel]!.pitch+(k==="arrowup"?1:-1),lo,hi);audition(notes[selection.sel]!);draw();commit();return true;
    }
    if(k==="arrowleft"||k==="arrowright"){
      event.preventDefault();remember();const n=notes[selection.sel]!;
      const step=grid()||beat/64;
      const delta=(k==="arrowright"?1:-1)*step;
      Object.assign(n,dragTime(event.shiftKey&&pitched?"end":"move",n.t,n.duration,delta,len,0,pps,minNote));
      draw();commit();return true;
    }
    return false;
  };
}
