import { patternFamily, type LabAdapter, type LabNote, type TrackEdits, type LayerPattern } from "./model";

export type DrumLane={id:string;name:string;sound:string;tune:number};
export type DrumSound={id:string;group:string;character:string};
export type DrumBank<N>={
  sounds:readonly DrumSound[];
  // A silent lane still needs a template for the very first stroke.
  template:(id:string)=>N;
  voice:(note:N,lane:DrumLane)=>N;
};

export function cleanLanes(raw:unknown):DrumLane[]|undefined{
  if(!Array.isArray(raw))return;
  const ids=new Set<string>(),out:DrumLane[]=[];
  for(const lane of raw){
    if(typeof lane?.id!=="string"||!/^[\w -]{1,80}$/.test(lane.id)||lane.id in Object.prototype||ids.has(lane.id)||
      typeof lane.sound!=="string"||typeof lane.name!=="string")return;
    ids.add(lane.id);
    out.push({id:lane.id,name:lane.name.trim().slice(0,28)||lane.id,sound:lane.sound.slice(0,80),
      tune:Number.isFinite(lane.tune)?Math.max(-12,Math.min(12,Math.round(lane.tune))):0});
  }
  return out.length?out:undefined;
}

/** Keep written templates for existing lanes. Extra templates never play without a matching kit hit. */
export function drumSources<N extends LabNote>(adapter:LabAdapter<N>,notes:N[],edits:TrackEdits){
  const lanes=edits.drumLanes,bank=adapter.drums;
  if(!lanes||!bank||!edits.patterns.kit)return notes;
  const keep=new Set(lanes.map(l=>l.id)),seen=new Map<string,boolean>();
  const result=notes.filter(n=>{
    const id=n.layer??"other";
    if(!seen.has(id)){
      const d=adapter.describe(n,id);
      seen.set(id,d.pitched||patternFamily(d.family,id,edits)!=="Drums"||keep.has(id));
    }
    return seen.get(id);
  });
  for(const {id} of lanes)if(!seen.has(id))result.push(bank.template(id));
  return result;
}

export function voiceHit<N extends LabNote>(adapter:LabAdapter<N>,edits:TrackEdits,note:N){
  const lane=edits.drumLanes?.find(l=>l.id===note.layer);
  return lane&&adapter.drums?adapter.drums.voice(note,lane):note;
}

export function removeHits(row:LayerPattern,id:string){
  for(const d of row.patterns){
    d.notes=d.notes.filter(n=>n.voice!==id);
    if(d.tail)d.tail=d.tail.filter(n=>n.voice!==id);
  }
}

/** Match the same role first, then an explicitly named custom lane. Never redirect or discard rhythm data. */
export type SavedLane=DrumLane&{volume:number};
export function mergeKit(current:DrumLane[],preset:SavedLane[],newId:()=>string){
  const lanes=current.slice(),used=new Set<string>(),volumes=new Map<string,number>();
  for(const source of preset){
    const match=current.find(l=>l.id===source.id&&!used.has(l.id))??
      current.find(l=>l.name.toLowerCase()===source.name.toLowerCase()&&!used.has(l.id));
    const id=match?.id??newId();
    const lane={id,name:source.name,sound:source.sound,tune:source.tune};
    if(match)lanes[lanes.indexOf(match)]=lane;else lanes.push(lane);
    used.add(id);volumes.set(id,source.volume);
  }
  return {lanes,volumes};
}
