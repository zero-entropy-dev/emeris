import { setGroup, type SetInfo } from "./sets";
import { resourceStatus, type ResourceRef } from "../resource.js";
import type { LabAdapter, LabNote, TrackState } from "./model";

export type SaveStatus="clean"|"draft"|"saving"|"saved"|"local";

const essence=(value:unknown)=>{
  const s=value as Partial<TrackState>|null|undefined;
  return s?JSON.stringify({e:s.edits,m:s.markers,s:s.seed,k:s.key,source:s.source,
    bar:s.bar,patterned:s.patterned||undefined,drumsFree:s.drumsFree||undefined}):"";
};

/**
 * Editing creates browser drafts. Track saves, Set saves and Set restores
 * write working files. Recovery snapshots use a separate Set ID.
 */
export class LabStore{
  private bases=new Map<string,string>();
  private memoryOnly=new Set<string>();
  constructor(private game:string,private status:(state:SaveStatus,track:string)=>void,
    private catalogue?:Pick<LabAdapter<LabNote>,"tracks"|"importSet">){}

  private setTracks(raw:Record<string,TrackState>){
    const tracks=this.catalogue?.importSet?.(raw)??raw;
    if(!this.catalogue)return tracks;
    const ids=new Set(this.catalogue.tracks.map(t=>t.id));
    return Object.fromEntries(Object.entries(tracks).filter(([id])=>ids.has(id)));
  }

  private url(track:string){return `/__lab/${this.game}/${encodeURIComponent(track)}`;}
  private local(track:string){return `emeris-lab:${this.game}:${track}`;}

  private async file(track:string):Promise<unknown>{
    try{
      const response=await fetch(this.url(track),{cache:"no-store"});
      return response.ok?await response.json():null;
    }catch{return null;}
  }
  private draftOf(track:string):unknown{
    try{return JSON.parse(localStorage.getItem(this.local(track))??"null");}catch{return null;}
  }

  // Earlier builds cached successful saves alongside actual unsaved drafts.
  private workingCopy(track:string,file:unknown){
    const draft=this.draftOf(track) as (TrackState&{updated?:string;draftBase?:string})|null;
    if(!draft||essence(draft)===essence(file))return;
    const saved=file as {updated?:string}|null;
    if(!draft.draftBase&&draft.updated&&saved?.updated&&draft.updated<saved.updated)return;
    return draft;
  }
  private revision(file:unknown){
    return this.hash(essence(file));
  }
  private hash(text:string){
    let hash=2166136261;
    for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
    return hash.toString(36);
  }
  private checkBase(track:string,file:unknown,base=this.bases.get(track)){
    if(base!==this.revision(file)&&!window.confirm(track+" has a different saved version. Overwrite it with your browser edits? Cancel keeps both versions available."))
      throw new Error("Saved track left untouched. Use Reload to open it.");
  }
  async load(track:string):Promise<{data:unknown;dirty:boolean}>{
    const file=await this.savedTrack(track),draft=this.workingCopy(track,file);
    this.bases.set(track,draft?draft.draftBase??"unknown":this.revision(file));
    if(draft)return {data:draft,dirty:essence(draft)!==essence(file)};
    return {data:file??undefined,dirty:false};
  }

  /** Tracks whose browser draft differs from the saved file: edited, not yet saved. */
  async unsaved():Promise<Set<string>>{
    const found=new Set<string>(),prefix=`emeris-lab:${this.game}:`;
    const pending=new Map<string,Record<string,TrackState>>();
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i)??"";
      if(!key.startsWith(prefix))continue;
      const id=key.slice(prefix.length);
      if(id.startsWith("set-")||(this.catalogue&&!this.catalogue.tracks.some(t=>t.id===id)))continue;
      const file=await this.file(id) as (TrackState&{beforeSet?:string})|null;
      const draft=this.workingCopy(id,file);
      if(!draft)continue;
      found.add(id);
      // An external arrangement pass cannot see browser-only edits. Keep
      // them in a separate copy of its baseline without changing either side.
      const baseline=file?.beforeSet;
      if(baseline&&/^set-\d{14}(?:-[a-f0-9]{8})?$/.test(baseline)&&draft.draftBase!==this.revision(file)&&draft.track===id){
        const group=pending.get(baseline)??{};
        const {draftBase:_,...state}=draft;
        group[id]=state;
        pending.set(baseline,group);
      }
    }
    for(const [baseline,group] of pending){
      try{
        const base=await this.file(baseline) as {name:string;tracks:Record<string,TrackState>}|null;
        if(!base?.tracks)continue;
        const ids=Object.keys(group).sort();
        const key=ids.map(id=>id+this.revision(group[id])).join();
        const suffix=this.hash(key),id="recovery-"+baseline+"-drafts-"+suffix;
        if(await this.file(baseline+"-drafts-"+suffix)||await this.file(id))continue;
        await this.put(id,JSON.stringify({kind:"set",group:"recovery",name:base.name+" + browser edits",created:new Date().toISOString(),
          tracks:{...base.tracks,...group}}));
      }catch(error){console.warn("Could not snapshot local edits. Drafts are still in this browser.",error);}
    }
    return found;
  }

  announce(track:string,status:SaveStatus){this.status(status,track);}

  /** Keep working copy in this browser only. */
  draft(state:TrackState){
    try{
      localStorage.setItem(this.local(state.track),JSON.stringify({...state,draftBase:this.bases.get(state.track)}));
      this.memoryOnly.delete(state.track);
    }catch{
      this.memoryOnly.add(state.track);
      this.status("local",state.track);
      return;
    }
    this.status("draft",state.track);
  }

  /** Write the file. */
  async save(state:TrackState,summary:string[],name:string){
    this.status("saving",state.track);
    const body=JSON.stringify({...state,name,summary,updated:new Date().toISOString()},null,1);
    const before=essence(state);
    const original=this.draftOf(state.track);
    try{
      const file=await this.savedTrack(state.track);
      try{this.checkBase(state.track,file);}catch{this.status("draft",state.track);return;}
      await this.batch({[state.track]:file},{[state.track]:JSON.parse(body)});
      this.bases.set(state.track,this.revision(JSON.parse(body)));
      if(before!==essence(state)){this.draft(state);return;}
      this.memoryOnly.delete(state.track);
      if(JSON.stringify(original)!==JSON.stringify(this.draftOf(state.track))){this.status("draft",state.track);return;}
      localStorage.removeItem(this.local(state.track));
      this.status("saved",state.track);
    }catch{this.status("local",state.track);}
  }

  private async ids():Promise<string[]>{
    if(this.catalogue)return this.catalogue.tracks.map(t=>t.id);
    const found=new Set<string>();
    try{
      const response=await fetch(`/__lab/${this.game}/`,{cache:"no-store"});
      if(response.ok)for(const id of await response.json() as string[])if(!/^(set|recovery)-/.test(id))found.add(id);
    }catch{/* ignore */}
    const prefix=`emeris-lab:${this.game}:`;
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i)??"";
      if(key.startsWith(prefix))found.add(key.slice(prefix.length));
    }
    return [...found];
  }
  private async batch(before:Record<string,unknown>,writes:Record<string,unknown>){
    const response=await fetch(this.url(""),{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({before,writes})});
    if(!response.ok)throw new Error((await response.json().catch(()=>null))?.error??"Write failed");
  }
  private async put(id:string,body:string){
    await this.batch({[id]:null},{[id]:JSON.parse(body)});
  }
  private async readFile(id:string){
    const response=await fetch(this.url(id),{cache:"no-store"});
    if(!response.ok)throw new Error("Could not read "+id);
    return response.json();
  }
  private snapshot(name:string,tracks:Record<string,unknown>,group="saved"){
    return {kind:"set",group,name,created:new Date().toISOString(),tracks};
  }
  private finish(id:string,raw:string|null,value:unknown){
    this.bases.set(id,this.revision(value));
    if(localStorage.getItem(this.local(id))!==raw){this.status("draft",id);return;}
    localStorage.removeItem(this.local(id));
    this.status("saved",id);
  }
  private async setRef(id:string,data:unknown):Promise<ResourceRef>{
    const bytes=new TextEncoder().encode(JSON.stringify(data));
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    return {id,revision:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")};
  }
  private async checkedSet(ref:ResourceRef|string){
    const id=typeof ref==="string"?ref:ref.id;
    if(!/^(set|recovery)-[\w-]+$/.test(id))throw Error("Invalid Set identifier");
    const data=await this.readFile(id);
    const status=typeof ref==="string" ? (data===null?"missing":"current")
      : resourceStatus(ref,data===null?null:await this.setRef(id,data));
    if(status==="missing")throw Error("Set missing or renamed. Refresh the list.");
    if(status!=="current")throw Error("Set changed on disk. Refresh the list before continuing.");
    if(data.kind!=="set"||!data.tracks||Array.isArray(data.tracks)||typeof data.tracks!=="object")
      throw Error("Invalid Set");
    for(const [key,state] of Object.entries(data.tracks))this.validate(key,state as TrackState);
    return data;
  }
  async archiveSet(ref:ResourceRef|string,archive:boolean){
    const id=typeof ref==="string"?ref:ref.id;
    const data=await this.checkedSet(ref);
    if(setGroup(id,data)!==(archive?"saved":"archive"))throw Error("Set unavailable. Reopen Sets.");
    await this.batch({[id]:data},{[id]:{...data,group:archive?"archive":"saved"}});
  }
  async saveSet(name:string,overwrite?:ResourceRef|string):Promise<void>{
    if(this.memoryOnly.size)throw Error("Browser storage full. Save the edited track first.");
    name=name.trim().slice(0,80);
    if(!name)throw Error("Give the set a name.");
    if(!overwrite){
      const match=(await this.sets()).find(s=>s.group!=="recovery"&&s.name.trim().toLowerCase()===name.toLowerCase());
      if(match)throw Error(match.group==="archive"?"That name is in Archive. Unarchive it or choose another name.":"That name is already saved. Use Update or choose another name.");
    }
    const stamp=new Date().toISOString().replace(/[-:T]/g,"").slice(0,14);
    const setId=overwrite?(typeof overwrite==="string"?overwrite:overwrite.id):"set-"+stamp+"-"+crypto.randomUUID().slice(0,8);
    const previous=overwrite?await this.checkedSet(overwrite):null;
    if(overwrite&&setGroup(setId,previous)!=="saved")throw Error("Only saved sets can be updated.");
    const before:Record<string,unknown>={[setId]:previous};
    const tracks:Record<string,unknown>={},writes:Record<string,unknown>={};
    const drafts=new Map<string,string|null>();
    for(const id of await this.ids()){
      const file=await this.savedTrack(id);
      before[id]=file;
      const raw=localStorage.getItem(this.local(id)),draft=this.workingCopy(id,file);
      if(!draft){if(file)tracks[id]=file;continue;}
      const {draftBase,...state}=draft;
      this.checkBase(id,file,draftBase??"unknown");
      drafts.set(id,raw);
      tracks[id]=writes[id]={...state,updated:new Date().toISOString()};
    }
    writes[setId]=this.snapshot(name,tracks);
    await this.batch(before,writes);
    for(const [id,raw] of drafts)this.finish(id,raw,writes[id]);
  }

  async sets():Promise<SetInfo[]>{
    const out:SetInfo[]=[];
    const response=await fetch(`/__lab/${this.game}/`,{cache:"no-store"});
    if(!response.ok)throw Error("Could not read the Set list. Reopen Sets.");
    const names=(await response.json() as string[]).filter(n=>/^(set|recovery)-/.test(n));
    for(const id of names){
      const data=await this.readFile(id);
      if(data?.kind==="set"&&data.tracks)out.push({...await this.setRef(id,data),group:setGroup(id,data),name:String(data.name??id),created:String(data.created??""),count:Object.keys(this.setTracks(data.tracks)).length});
    }
    return out.sort((a,b)=>b.created.localeCompare(a.created));
  }

  async listeningSets(){
    return (await this.sets()).filter(s=>s.group==="saved");
  }

  /** Resolve old catalogue IDs without restoring the snapshot or touching drafts. */
  async readSet(ref:ResourceRef|string){
    const data=await this.checkedSet(ref);
    const tracks=this.setTracks(data.tracks);
    if(!Object.keys(tracks).length&&Object.keys(data.tracks).length)throw new Error("No matching tracks in this set");
    return tracks;
  }

  /** Save the previous disk and draft versions in the same transaction as the restore. */
  async restoreSet(ref:ResourceRef|string):Promise<void>{
    if(this.memoryOnly.size)throw Error("Browser storage full. Save the edited track first.");
    const id=typeof ref==="string"?ref:ref.id;
    const source=await this.checkedSet(ref);
    const tracks=this.setTracks(source.tracks);
    if(!Object.keys(tracks).length&&Object.keys(source.tracks).length)throw Error("No matching tracks in this Set");
    const before:Record<string,unknown>={[id]:source},writes:Record<string,unknown>={};
    const disk:Record<string,TrackState>={},drafts:Record<string,TrackState>={};
    const raw=new Map<string,string|null>();
    for(const key of new Set([...await this.ids(),...Object.keys(tracks)])){
      const file=await this.savedTrack(key);
      before[key]=file;
      if(file)disk[key]=file;
      const local=localStorage.getItem(this.local(key));
      raw.set(key,local);
      if(local!==null){
        const draft=JSON.parse(local);
        this.validate(key,draft);
        if(essence(draft)!==essence(file))drafts[key]=draft;
      }
      writes[key]=tracks[key]??null;
    }
    // Reuse an identical recovery point. Verify the contents and lock the revision, even on reuse.
    const preserve=async(copy:Record<string,TrackState>,withDrafts=false)=>{
      const contents=(all:Record<string,TrackState>)=>JSON.stringify(Object.keys(all).sort().map(k=>[k,essence(all[k])]));
      const key=contents(copy),suffix=withDrafts?"-drafts":"";
      let backup="recovery-restore-"+this.hash(key)+suffix;
      const existing=await this.readFile(backup);
      if(existing?.tracks&&contents(existing.tracks)===key){
        before[backup]=existing;
        // Keep the most recent undo point at the top even when reusing it.
        writes[backup]={...existing,created:new Date().toISOString()};
        return;
      }
      if(existing)backup="recovery-"+crypto.randomUUID()+suffix;
      before[backup]=null;
      writes[backup]=this.snapshot("Before restore"+(withDrafts?" + browser edits":""),copy,"recovery");
    };
    await preserve(disk);
    if(Object.keys(drafts).length)await preserve({...disk,...drafts},true);
    await this.batch(before,writes);
    for(const [key,value] of raw)this.finish(key,value,writes[key]);
  }
  private validate(key:string,state:TrackState){
    if(state?.version!==1||state.track!==key||!state.edits?.layers||Array.isArray(state.edits.layers)||
      typeof state.edits.layers!=="object"||!Array.isArray(state.markers))throw Error("Invalid track: "+key);
  }

  /** Read before discarding anything. A failed request is not an empty track. */
  async savedTrack(track:string){
    const response=await fetch(this.url(track),{cache:"no-store"});
    if(!response.ok)throw new Error("Could not read the saved track.");
    const data=await response.json() as TrackState|null;
    if(data!==null)this.validate(track,data);
    return data;
  }
  clearDraft(track:string,file:unknown){
    this.memoryOnly.delete(track);
    this.bases.set(track,this.revision(file));
    localStorage.removeItem(this.local(track));
    this.status("clean",track);
  }
}
