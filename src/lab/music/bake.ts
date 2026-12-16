import { songSpan } from "./song-length";
import { drumSources, voiceHit } from "./kit";
import { patternFamily, strike } from "./model";
import { presetNotes } from "./presets";
import { fades, audible, layerEdit, type LabAdapter, type LabNote, type LabPerformance, type LabSection, type TrackState } from "./model";

/**
 * A saved lab track made into plain notes: the performance with every edit applied (patterns, drum kit, hand-edited and added notes,
 * mute, solo, volume, pitch, note length, transpose, tempo), so a game can play it without the lab. No browser needed.
 */
export type BakedTrack<N extends LabNote>={notes:N[];sections:LabSection[];seconds:number;bar:number};
const KIT="kit";

export function bakeTrack<N extends LabNote>(adapter:LabAdapter<N>,perf:LabPerformance<N>,state:TrackState):BakedTrack<N>{
  const edits=state.edits;
  // The written notes of every layer, each with the key hand edits use for it (layer, time, pitch, and a count for repeats).
  const byLayer=new Map<string,N[]>(),keyOf=new Map<N,string>(),seen=new Map<string,number>();
  for(const note of drumSources(adapter,perf.notes,edits)){
    const name=note.layer||"other",base=`${name}@${note.time.toFixed(3)}:${note.pitch.toFixed(2)}`,n=seen.get(base)??0;
    seen.set(base,n+1);keyOf.set(note,n?`${base}#${n}`:base);
    let list=byLayer.get(name);
    if(!list)byLayer.set(name,list=[]);
    list.push(note);
  }
  const shape=new Map<string,{family:string;pitched:boolean;sustained:boolean}>();
  for(const [name,list] of byLayer)shape.set(name,adapter.describe(list[0]!,name));
  const isDrum=(name:string)=>{const s=shape.get(name);return !!s&&!s.pitched&&patternFamily(s.family,name,edits)==="Drums";};
  const kit=edits.patterns[KIT];
  const heard:N[]=[];
  for(const [name,originals] of byLayer){
    const out:N[]=[],template=originals[0]!;
    const pattern=kit&&isDrum(name)?undefined:edits.patterns[name];
    if(kit&&isDrum(name)){
      for(const clip of kit.clips){
        const def=kit.patterns.find(d=>d.id===clip.pattern)??kit.patterns[0]!;
        for(const p of def.notes){
          if(p.voice!==name||p.t>=clip.length-1e-6)continue;
          out.push(voiceHit(adapter,edits,{...template,time:clip.at+p.t,pitch:p.pitch,duration:Math.min(p.duration,clip.length-p.t),volume:p.volume,...fades(p)}));
        }
      }
    }else if(pattern){
      for(const clip of pattern.clips){
        const def=pattern.patterns.find(d=>d.id===clip.pattern)??pattern.patterns[0]!;
        for(const p of def.notes){
          if(p.t>=clip.length-1e-6)continue;
          const source=shape.get(name)?.family==="Transitions"?strike(originals,p.pitch):template;
          out.push({...source,time:clip.at+p.t,pitch:p.pitch,duration:Math.min(p.duration,clip.length-p.t),volume:p.volume,...fades(p)});
        }
      }
    }else{
      for(const note of originals){
        const edit=edits.notes[keyOf.get(note)!];
        if(!edit){out.push(note);continue;}
        if(edit.del)continue;
        out.push({...note,time:edit.time??note.time,pitch:edit.pitch??note.pitch,duration:edit.duration??note.duration,volume:note.volume*(edit.volume??1),...fades(edit)});
      }
      for(const added of edits.added){
        if(added.layer!==name)continue;
        const near=originals.reduce((best,n)=>Math.abs(n.time-added.time)<Math.abs(best.time-added.time)?n:best,template);
        out.push({...near,time:added.time,pitch:added.pitch,duration:added.duration,volume:added.volume,...fades(added)});
      }
    }
    // The row's own settings, then the whole track's: what the lab's player does as it plays.
    const edit=layerEdit(edits,name);
    if(!audible(edits,name))continue;
    const shift=shape.get(name)?.pitched?edit.pitch+edits.transpose:0;
    for(const note of out){
      const next={...note,volume:note.volume*edit.volume*edits.master,duration:note.duration*edit.length} as N&{slur?:{from?:number}};
      if(shift){
        next.pitch=note.pitch+shift;
        if(next.slur?.from!==undefined)next.slur={...next.slur,from:next.slur.from+shift};
      }
      heard.push(...presetNotes(next,adapter.id,shape.get(name),edit.preset));
    }
  }
  const ratio=edits.tempo||1;
  const notes=heard.map(n=>({...n,time:n.time/ratio,duration:n.duration/ratio})).sort((a,b)=>a.time-b.time);
  const span=songSpan(perf,edits);
  return {notes,sections:span.sections.map(s=>({name:s.name,from:s.from/ratio,until:s.until/ratio})),seconds:span.seconds/ratio,bar:perf.bar/ratio};
}
