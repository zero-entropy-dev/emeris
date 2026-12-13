/** Small music-theory helpers for the roll's keyboard and info bar. */
const NAMES=["C","C♯","D","E♭","E","F","F♯","G","A♭","A","B♭","B"];
const DEGREES=["1","♭2","2","♭3","3","4","♭5","5","♭6","6","♭7","7"];
const BLACK=new Set([1,3,6,8,10]);
const mod=(n:number,m:number)=>((n%m)+m)%m;

export const noteName=(pitch:number,octave=true)=>{
  const p=Math.round(pitch);
  return NAMES[mod(p,12)]+(octave?String(Math.floor(p/12)-1):"");
};
export const isBlack=(pitch:number)=>BLACK.has(mod(Math.round(pitch),12));
/** Show the sounding pitch, including the part's own transposition. */
export function pitchGuide(pitch:number,shift:number,tonic:number,steps?:readonly number[]){
  const heard=Math.round(pitch+shift),degree=mod(heard-tonic,12);
  return {heard,label:noteName(heard),home:degree===0,inScale:steps?.some(s=>mod(s,12)===degree)??false,
    octave:mod(heard,12)===0};
}

/** Local spans of pitches actually held in another part, clipped to this placement. */
export function sharedTones(notes:readonly {time:number;duration:number;pitch:number;volume:number}[],
  at:number,length:number,shift:number,stretch:number){
  const spans:{start:number;end:number;pc:number}[]=[];
  for(const n of notes){
    const start=Math.max(0,n.time-at),end=Math.min(length,n.time-at+n.duration*stretch);
    if(end>start&&n.volume>0)spans.push({start,end,pc:mod(Math.round(n.pitch+shift),12)});
  }
  return spans;
}
export const degreeLabel=(pitch:number,tonic:number)=>DEGREES[mod(Math.round(pitch)-tonic,12)]!;
export const scaleNames=(tonic:number,steps:readonly number[])=>steps.map(step=>noteName(tonic+step,false)).join("  ");
/** A distinct, even-lightness colour for the nth layer, tuned for dark or light themes. */
const HUES=[40,175,285,100,355,215,320,20,150,60];
export const layerColour=(index:number,light:boolean)=>
  `hsl(${HUES[index%HUES.length]} ${light?56:64}% ${light?42:66}%)`;
/** First index whose value is at least `target` in a sorted list. */
export function lowerBound(sorted:readonly number[],target:number){
  let low=0,high=sorted.length;
  while(low<high){const mid=(low+high)>>1;if(sorted[mid]!<target)low=mid+1;else high=mid;}
  return low;
}
