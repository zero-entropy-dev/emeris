/** Prefer the beat grid close to a line, leaving room between lines for expressive timing. */
export function magnet(time:number,step:number,pixelsPerSecond:number){
  if(step<=0)return time;
  const grid=Math.round(time/step)*step;
  const reach=Math.min(step*.38,Math.max(step*.18,7/pixelsPerSecond));
  return Math.abs(time-grid)<=reach?grid:time;
}

export type Edge="move"|"start"|"end";
export function dragTime(mode:Edge,start:number,length:number,delta:number,end:number,step:number,pps:number,minLength:number){
  const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x));
  const finish=Math.min(end,start+length);
  if(mode==="move"){
    return {t:clamp(magnet(start+delta,step,pps),0,Math.max(0,end-length)),duration:length};
  }
  if(mode==="start"){
    const t=clamp(magnet(start+delta,step,pps),0,Math.max(0,finish-minLength));
    return {t,duration:finish-t};
  }
  const to=clamp(magnet(finish+delta,step,pps),start+minLength,end);
  return {t:start,duration:to-start};
}

/** Keep a draggable centre even on short notes. */
export function noteEdge(x:number,width:number):Edge{
  const grip=Math.min(7,width*.25);
  if(x>=width-grip)return "end";
  return x<=grip&&width>=8?"start":"move";
}
