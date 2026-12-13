import type { LayerPattern, PatternClip, PatternDef } from "./model";
import { canPlace } from "./pattern-length";

export const shortcutList=[
  ["Ctrl+S","Save track"],
  ["Ctrl+Z / Ctrl+Y","Undo / redo"],
  ["Ctrl+D","Duplicate note or block"],
  ["Space","Play / pause"],
  ["Shift+Space","Play / pause other player"],
  ["Home","Back to start"],
  ["L","Toggle loop"],
  ["M / S","Mute / solo row"],
  ["R","Arrange / piano roll"],
] as const;

export function saveShortcut(event:Pick<KeyboardEvent,"key"|"ctrlKey"|"metaKey"|"altKey"|"shiftKey">){
  return (event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==="s";
}

/** Return the next copy only if it fits, without moving or truncating anything. */
export function nextBlock(row:LayerPattern,source:PatternClip,end:number,id:string){
  const copy={...source,id,at:source.at+source.length};
  return canPlace(row,copy,copy.at,end)?copy:undefined;
}
export function nextNote(def:PatternDef,index:number,step:number){
  const n=def.notes[index];
  if(!n||step<=0)return;
  const t=n.t+step,end=t+n.duration,epsilon=1e-6;
  if(end>def.length+epsilon||def.notes.some(other=>other!==n&&other.voice===n.voice&&other.pitch===n.pitch&&
    other.t<end-epsilon&&other.t+other.duration>t+epsilon))return;
  return {...n,t};
}
