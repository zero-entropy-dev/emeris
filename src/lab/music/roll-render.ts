import { size } from "./canvas";
import type { PatternNote } from "./model";
import { clamp,type RollLayout,type RollSelection } from "./roll-layout";
import type { LoopRange } from "./roll-ruler";
import { pitchGuide,noteName,type sharedTones } from "./theory";

type RollFrame={
  layout:RollLayout;selection:Readonly<RollSelection>;notes:readonly PatternNote[];
  canvas:HTMLCanvasElement;keys:HTMLCanvasElement;timebar:HTMLCanvasElement;
  palette:Readonly<Record<string,string>>;colour:string;
  shift:number;home:number;scaleSteps?:readonly number[];tones:ReturnType<typeof sharedTones>;
  peakOf:(note:PatternNote)=>number;labelOf:(voice:string)=>string;muted:(voice:string)=>boolean;
  bar:number;beats:number;divisions:number;localBeat:(time:number)=>number;
  region?:LoopRange;loopActive:boolean;sounding:number;position:number;
  songPosition?:number;showPattern:boolean;
};

/** Paint a single frame. Playback, edits, focus and scrolling stay with the caller. */
export function drawPatternRoll(frame:RollFrame){
  const {layout,notes,canvas,keys,timebar,palette,colour,shift,home,scaleSteps,tones,
    peakOf,labelOf,muted,bar,beats,divisions,localBeat,region,loopActive,sounding}=frame;
  const {W,H,LAB,rowPx,hi,lo,kit,pitched,voices,laneH,len,beat,unit,peak,pps,
    rowY,noteX,yFor,cellW,laneOf,widthOf}=layout;
  const {sel,hover,keyHover,drag:eDrag}=frame.selection;
  const ink=(ctx:CanvasRenderingContext2D,alpha:number,colour=palette["--text"]!)=>{
    ctx.fillStyle=colour;ctx.globalAlpha=alpha;
  };
  const ctx=size(canvas,W,H),x=Math.round(noteX(frame.position));
  const grid=divisions?beat/divisions:0;
  ink(ctx,1,palette["--panel"]);ctx.fillRect(0,0,W,H);
  if(pitched){
    const keyCtx=size(keys,LAB,H);
    ink(keyCtx,1,palette["--panel2"]);keyCtx.fillRect(0,0,LAB,H);
    keyCtx.textBaseline="middle";
    for(let p=hi;p>=lo;p--){
      const y=rowY(p),g=pitchGuide(p,shift,home,scaleSteps);
      const hot=p===keyHover||p===notes[hover?.i??-1]?.pitch;
      if(g.home||g.inScale||hot){
        ink(ctx,hot?.19:g.home?.14:.06,hot?colour:palette["--accent"]);ctx.fillRect(0,y,W,rowPx);
      }
      if(g.inScale)for(const span of tones){
        if((g.heard-span.pc)%12===0){
          ink(ctx,.24,palette["--sea"]);ctx.fillRect(noteX(span.start),y+rowPx-3,(span.end-span.start)*pps,2);
        }
      }
      for(const targetCtx of [keyCtx,ctx]){
        ink(targetCtx,g.octave?.25:.055);targetCtx.fillRect(0,y+rowPx-1,W,1);
      }
      if(g.home||hot){
        ink(keyCtx,hot?.26:.14,hot?colour:palette["--accent"]);keyCtx.fillRect(0,y,LAB,rowPx-1);
      }
      if(g.inScale||g.home){
        ink(keyCtx,g.home?1:.4,palette["--accent"]);keyCtx.fillRect(0,y+2,g.home?4:2,rowPx-4);
      }
      keyCtx.font=(g.home||g.octave?"700":"500")+" 11px system-ui";
      ink(keyCtx,hot||g.home?1:g.inScale||g.octave?.85:.48,g.home?palette["--accent"]:palette["--text"]);
      keyCtx.fillText(g.label,9,y+rowPx/2);
    }
  }
  if(kit){
    // One line per drum, named at the left (click a name to mute that drum); a faint dot marks each sixteenth.
    voices.forEach((v,li)=>{
      const y=li*laneH,off=muted(v);
      if(li%2===0){ink(ctx,.035);ctx.fillRect(0,y,W,laneH);}
      ink(ctx,.06);ctx.fillRect(0,y+laneH-1,W,1);
      ctx.globalAlpha=off?.4:.9;ctx.fillStyle=off?"#d9534f":palette["--text"]!;ctx.font="600 10.5px system-ui";ctx.textBaseline="middle";
      if(!layout.controls)ctx.fillText(labelOf(v).slice(0,13),8,y+laneH/2);
      ctx.globalAlpha=1;
      const step=grid||unit;
      for(let s=0;s*step<len-1e-6;s++){
        const x=noteX(s*step),width=Math.max(2,Math.min(laneH-4,step*pps-2));
        ink(ctx,off?.025:Math.floor(s*step/beat+1e-6)%2?.044:.085);
        ctx.fillRect(x-width/2,y+4,width,laneH-8);
      }
    });
    ink(ctx,.1);ctx.fillRect(LAB-1,0,1,H);
  }
  if(!kit&&grid*pps>=6){
    for(let j=1;j*grid<len;j++)if(j%divisions){ink(ctx,.05);ctx.fillRect(Math.round(noteX(j*grid)),0,1,H);}
  }
  for(let b=0;b*beat<=len+1e-6;b++){const x=Math.round(noteX(b*beat));ink(ctx,.1);ctx.fillRect(x,0,1,H);}
  for(let i=0;i*bar<len-1e-6;i++){
    const x=Math.round(noteX(i*bar));
    ink(ctx,i%8===0?.7:i%4===0?.44:.18,i%8===0?palette["--accent"]:colour);ctx.fillRect(x,0,i%4===0?2:1,H);
  }
  ctx.globalAlpha=1;
  notes.forEach((n,i)=>{
    const x=noteX(n.t),picked=i===sel;
    if(kit){
      // A hit is a small cell on its drum's line: brighter and fuller the louder it is.
      const cw=cellW(),y=laneOf(n)*laneH+2,vol=clamp(n.volume/(peakOf(n)*1.4),.08,1);
      const hot=sounding>=n.t&&sounding-n.t<Math.min(.12,unit);
      ctx.globalAlpha=muted(n.voice??"")?.24:picked||hot?1:.28+.72*vol;ctx.fillStyle=hot?palette["--accent"]!:picked?"#ffffff":colour;
      ctx.beginPath();ctx.roundRect(x-cw/2,y,cw,laneH-4,3);ctx.fill();
      if(!picked){ctx.globalAlpha=.9;ctx.fillStyle="rgba(0,0,0,.35)";const fill=(laneH-4)*(1-vol);ctx.fillRect(x-cw/2+1,y+1,cw-2,fill);}
      return;
    }
    ctx.fillStyle=picked?"#ffffff":colour;ctx.strokeStyle=colour;
    if(pitched){
      const w=widthOf(n);
      const hit=sounding>=n.t&&sounding<n.t+n.duration;
      ctx.globalAlpha=picked||hit||hover?.i===i?1:.36+.64*clamp(n.volume/(peak*1.6),0,1);
      ctx.beginPath();ctx.roundRect(x,rowY(n.pitch)+1,w,rowPx-2,3);ctx.fill();
      if(!picked&&(hit||hover?.i===i)){
        ctx.strokeStyle=palette[hit?"--accent":"--text"]!;ctx.lineWidth=hit?2:1;ctx.stroke();
      }
      if(w>=36&&!n.fadeIn&&!n.fadeOut){
        ctx.save();ctx.globalAlpha=.94;ctx.fillStyle=picked?"#15191b":palette["--bg"]!;
        ctx.font="600 10px system-ui";ctx.textBaseline="middle";
        ctx.fillText(noteName(n.pitch+shift),x+4,rowY(n.pitch)+rowPx/2,w-10);ctx.restore();
      }
      if(picked){ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="rgba(0,0,0,.4)";ctx.fillRect(x+w-5,rowY(n.pitch)+3,3,rowPx-6);}
      const side=eDrag?.i===i?eDrag.mode:hover?.i===i?hover.edge:undefined;
      if(side&&side!=="move"){
        ctx.globalAlpha=1;ctx.fillStyle=palette["--accent"]!;
        ctx.fillRect(Math.round(x+(side==="end"?w:0))-2,rowY(n.pitch),4,rowPx);
      }
      if((n.fadeIn||n.fadeOut)&&w>8){
        const y=rowY(n.pitch)+3,bottom=y+rowPx-6;
        ctx.save();ctx.lineWidth=1.5;ctx.strokeStyle="rgba(0,0,0,.65)";
        ctx.beginPath();ctx.moveTo(x+1,n.fadeIn?bottom:y);
        ctx.lineTo(x+1+(w-2)*(n.fadeIn??0),y);
        ctx.lineTo(x+w-1-(w-2)*(n.fadeOut??0),y);
        ctx.lineTo(x+w-1,n.fadeOut?bottom:y);ctx.stroke();ctx.restore();
      }
    }else{
      const top=yFor(n);
      ctx.globalAlpha=picked?1:.8;ctx.fillRect(x-1,top,3,H-8-top);ctx.beginPath();ctx.arc(x+.5,top,picked?5:3.5,0,Math.PI*2);ctx.fill();
    }
  });
  // The local playhead and the song's current placement have independent clocks.
  const ruler=size(timebar,W,30);
  ink(ruler,1,palette["--panel2"]);ruler.fillRect(0,0,W,30);
  if(region){
    const left=noteX(region.from),width=(region.to-region.from)*pps;
    ink(ruler,loopActive ? .26 : .1,palette["--accent"]);ruler.fillRect(left,0,width,30);
    ink(ctx,loopActive ? .08 : .03,palette["--accent"]);ctx.fillRect(left,0,width,H);
  }
  if(kit&&!layout.controls){ink(ruler,.85);ruler.font="600 10px system-ui";ruler.fillText("SEEK",8,18);}
  for(let i=0;i*beat<len-1e-6;i++){
    const at=i*beat,bx=Math.round(noteX(at)),first=i%beats===0;
    const barIndex=Math.round(at/bar);
    ink(ruler,first?.94:.4,first&&barIndex%4===0?palette["--accent"]:palette["--text"]);
    if(first&&barIndex%8===0)ruler.fillRect(bx,0,Math.min(8*bar*pps,W-bx),2);
    ruler.fillRect(bx,first?0:20,1,first?30:10);
    ruler.font=first?"bold 12px system-ui":"10px system-ui";
    if(first||beat*pps>=42)ruler.fillText(String(first?1+Math.round(at/bar):localBeat(at)),bx+5,17);
  }
  if(frame.songPosition!==undefined){
    ink(ctx,.85,colour);ctx.fillRect(Math.round(noteX(frame.songPosition)),0,2,H);
  }
  if(frame.showPattern){ink(ctx,1,palette["--accent"]);ctx.fillRect(x,0,2,H);}
  ink(ruler,1,palette["--accent"]);ruler.fillRect(x,0,2,30);
  ruler.beginPath();ruler.moveTo(x-5,0);ruler.lineTo(x+6,0);ruler.lineTo(x+1,7);ruler.fill();
  ctx.globalAlpha=1;
}
