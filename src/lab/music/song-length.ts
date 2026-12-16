import type {LabPerformance,TrackEdits} from "./model";

/** All endpoints are score seconds. Tempo is applied only when displaying or baking. */
export function songSpan(source:Pick<LabPerformance,"bar"|"seconds"|"sections">,edits:TrackEdits){
  const {bar,seconds:original,sections}=source;
  let required=original;
  for(const row of Object.values(edits.patterns)){
    for(const c of row.clips)required=Math.max(required,c.at+c.length);
  }
  for(const n of edits.added)required=Math.max(required,n.time+n.duration);
  const seconds=Math.max(required,(edits.songBars??0)*bar);
  const bars=Math.ceil(seconds/bar-1e-6);
  const last=sections.at(-1);
  return {seconds,bars,required,sections:last&&seconds>original?
    [...sections.slice(0,-1),{...last,until:seconds}]:sections};
}

export function changeSongBars(span:ReturnType<typeof songSpan>,bar:number,delta:number){
  const next=span.bars+delta;
  return next*bar>span.required+1e-6?next:undefined;
}
