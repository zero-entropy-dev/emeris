import type {LayerPattern,PatternDef,PatternClip} from "./model";

const epsilon=1e-6;

/** Keep the placement's timing and trim, including any notes hidden by a shorter definition. */
export function detachPlacement(row:LayerPattern,clip:PatternClip,id:string){
  const source=row.patterns.find(p=>p.id===clip.pattern);
  if(!source||!row.clips.includes(clip)||!row.clips.some(c=>c!==clip&&c.pattern===source.id))return;
  const copy=structuredClone(source);
  copy.id=id;
  const suffix=" · "+(row.patterns.length+1);
  copy.name=source.name.slice(0,40-suffix.length)+suffix;
  row.patterns.push(copy);
  clip.pattern=id;
  return copy;
}

/** Resize the source without moving attacks or overwriting neighbouring blocks. */
export function resizePattern(row:LayerPattern,def:PatternDef,length:number,end:number){
  if(!Number.isFinite(length)||length<=0||Math.abs(length-def.length)<epsilon)return;
  const all=def.notes.concat(def.tail??[]);
  def.notes=all.filter(n=>n.t<length-epsilon);
  const tail=all.filter(n=>n.t>=length-epsilon);
  if(tail.length)def.tail=tail;else delete def.tail;
  for(const c of row.clips){
    if(c.pattern!==def.id)continue;
    c.trim??=c.length<def.length-epsilon?c.length:0;
    let until=end;
    for(const other of row.clips)if(other.at>c.at+epsilon)until=Math.min(until,other.at);
    // Existing overlaps should not be shortened just by adding an empty bar.
    const space=Math.max(c.length,until-c.at);
    c.length=Math.min(length,c.trim||length,space);
  }
  def.length=length;
}

/** Only shift the selected placement into clear space on its own row. */
export function canPlace(row:LayerPattern,clip:PatternClip,at:number,end:number){
  return at>=-epsilon&&at+clip.length<=end+epsilon&&!row.clips.some(c=>
    c!==clip&&c.at<at+clip.length-epsilon&&c.at+c.length>at+epsilon);
}
