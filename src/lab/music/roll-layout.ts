import type { PatternNote } from "./model";
import { noteEdge, type Edge } from "./pattern-timing";

export const clamp=(value:number,low:number,high:number)=>Math.max(low,Math.min(high,value));
export type RollLayout=ReturnType<typeof rollLayout>;
export type RollSelection={
  sel:number;
  hover?:{i:number;edge:Edge};
  drag?:{i:number;mode:Edge};
  keyHover?:number;
};

/** One CSS-pixel space for the ruler, keyboard, note drawing and hit testing. */
export function rollLayout(options:{
  controls?:boolean;grid?:()=>number;notes:readonly PatternNote[];voices:readonly string[];kit:boolean;pitched:boolean;
  len:number;beat:number;unit:number;peak:number;dockWidth:number;room:number;
}){
  const {notes,voices,kit,pitched,len,beat,unit,peak,dockWidth,room}=options;
  const rowPx=18,LAB=kit?(options.controls?300:86):pitched?48:0;
  const W=Math.max(520,(dockWidth||960)-48,Math.ceil(len/beat*(kit?50:28))+LAB);
  let lo=48,hi=72,laneH=options.controls?42:22;
  if(pitched&&notes.length){lo=Math.floor(Math.min(...notes.map(n=>n.pitch)))-6;hi=Math.ceil(Math.max(...notes.map(n=>n.pitch)))+6;}
  if(pitched&&hi-lo<17){const m=Math.round((hi+lo)/2);lo=m-8;hi=m+8;}
  let H=pitched?(hi-lo+1)*rowPx:kit?laneH*voices.length:170;const pps=(W-LAB-(kit?12:0))/len;
  if(room>H){
    if(pitched){const extra=Math.floor((room-H)/rowPx);hi+=Math.ceil(extra/2);lo-=Math.floor(extra/2);H=(hi-lo+1)*rowPx;}
    else if(kit){laneH=Math.min(options.controls?52:34,Math.max(laneH,Math.floor(room/voices.length)));H=laneH*voices.length;}
    else H=room;
  }
  const inset=kit?Math.min(11,unit*pps*.45):0;
  const noteX=(t:number)=>LAB+inset+t*pps,rowY=(p:number)=>(hi-p)*rowPx;
  const yFor=(n:{pitch:number;volume:number})=>pitched?rowY(n.pitch):H-8-clamp(n.volume/(peak*1.6),0,1)*(H-16);
  const laneOf=(n:{voice?:string})=>Math.max(0,voices.indexOf(n.voice??""));
  const cellW=()=>Math.max(5,Math.min(laneH-4,(options.grid?.()||unit)*pps-2));
  const widthOf=(n:{t:number;duration:number})=>Math.max(4,Math.min(len-n.t,n.duration)*pps);
  const timeAt=(x:number)=>clamp((x-LAB-inset)/pps,0,len);
  const pitchAt=(y:number)=>clamp(hi-Math.floor(y/rowPx),lo,hi);
  const edgeAt=(i:number,x:number):Edge=>{
    const n=notes[i]!;
    return pitched?noteEdge(x-noteX(n.t),widthOf(n)):"move";
  };
  const find=(x:number,y:number,sel:number)=>{
    for(let i=notes.length-1;i>=0;i--){
      const n=notes[i]!,nx=noteX(n.t);
      if(kit){if(Math.abs(x-nx)<=Math.max(cellW()/2,4)&&Math.floor(y/laneH)===laneOf(n))return i;continue;}
      if(pitched){const w=widthOf(n);if(x>=nx-2&&x<=nx+w+(sel===i?5:2)&&y>=rowY(n.pitch)&&y<rowY(n.pitch)+rowPx)return i;}
      else if(Math.abs(x-nx)<6&&y>=yFor(n)-8)return i;
    }
    return -1;
  };
  return {controls:options.controls,kit,pitched,voices,len,beat,unit,peak,LAB,W,H,rowPx,lo,hi,laneH,pps,
    noteX,rowY,yFor,laneOf,cellW,widthOf,timeAt,pitchAt,edgeAt,find};
}
