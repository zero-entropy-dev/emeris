import { cleanLanes, type DrumBank, type DrumLane } from "./kit";
/**
 * Music Lab model — game-neutral. A game hands the lab a performed track (a
 * list of notes tagged with the layer that played them) and a way to sound
 * them; everything the director changes lives in a small overlay of edits
 * that is applied on top, never written back into the game's own score.
 */

/** Fractions of the sounding duration, independent of tempo and layer length. */
export type NoteFades={fadeIn?:number;fadeOut?:number};
export function fades(n:NoteFades){
  const a=Number.isFinite(n.fadeIn)?Math.max(0,Math.min(1,n.fadeIn!)):0;
  const b=Number.isFinite(n.fadeOut)?Math.max(0,Math.min(1-a,n.fadeOut!)):0;
  return {...(a?{fadeIn:a}:{}),...(b?{fadeOut:b}:{})};
}
export type LabNote=NoteFades&{time:number;duration:number;pitch:number;volume:number;layer?:string};
export type LabSection={name:string;from:number;until:number};
export type LabPerformance<N extends LabNote=LabNote>={
  notes:N[];sections:LabSection[];
  /** Length of the piece in seconds, including any final ring. */
  seconds:number;
  /** One bar in seconds, for the grid and bar counter. */
  bar:number;
  /** Beats in a bar, so the grid can accent them. */
  beats:number;
  /** The key and scale the piece sits in, for the roll's keyboard and info bar. */
  scale?:{tonic:number;steps:readonly number[];mode:string};
};
export type LabTrackInfo={id:string;name:string;tempo:number;detail:string;keys:readonly number[]};

/** A live voice the instrument started; calling it stops the voice at the given audio time. */
export type LabStop=(when:number)=>void;
export type LabInstrument<N extends LabNote>={
  /**
   * Start one note. `shift` is the pitch change already applied to `note`,
   * `tap` returns the node the voice should feed given the bus it chose.
   */
  play(note:N,at:number,offset:number,shift:number,tap:(bus:AudioNode)=>AudioNode,done:()=>void):LabStop;
  dispose():void;
};
export type LabAdapter<N extends LabNote>={
  /** Short stable id for the game, used in file paths and storage keys. */
  id:string;
  title:string;
  theme:string;
  tracks:readonly LabTrackInfo[];
  /** Map archived set entries to the current catalogue without adding extra rows. */
  importSet?(tracks:Record<string,TrackState>):Record<string,TrackState>;
  keyName(key:number):string;
  newSeed():string;
  perform(track:string,seed:string,key:number,source?:string):LabPerformance<N>;
  /** Open the game's sound, sending its final output to `out`. */
  open(context:AudioContext,out:AudioNode):LabInstrument<N>;
  /** Which row group a layer belongs to, and how its notes behave. */
  describe(note:N,layer:string):{family:string;pitched:boolean;sustained:boolean;voice:string};
  /** Project composition notes, maintained alongside the score. */
  drums?:DrumBank<N>;
  guidance?:readonly {title:string;body:string}[];
  links?:readonly {label:string;href:string}[];
  /** A readable name for a layer, shown in place of its internal name (edits still key on the internal one). */
  label?(layer:string):string;
};

import { validPreset, presetName } from "./presets";
export type LayerEdit={mute:boolean;solo:boolean;volume:number;pitch:number;length:number;preset?:string};
/** One note changed by hand: only the fields that differ from the performed note. `del` removes it. */
export type NoteEdit=NoteFades&{time?:number;pitch?:number;duration?:number;/** Multiple of the performed volume. */volume?:number;del?:true};
/** A note the director added, copied in sound from its layer's neighbours. */
export type AddedNote=NoteFades&{id:string;layer:string;time:number;pitch:number;duration:number;volume:number};
/** A note inside a pattern, timed from the start of the pattern. */
export type PatternNote=NoteFades&{t:number;pitch:number;duration:number;volume:number;/** Only in the drum kit: which drum layer plays this hit. */voice?:string};
/** One pattern a row can play: a short run of notes, timed from its start. */
export type PatternDef={id:string;name:string;length:number;notes:PatternNote[];/** Notes beyond a shortened end, restored on extension. */tail?:PatternNote[]};
/** One placement of a pattern on the timeline (it may be shorter than the pattern). */
export type PatternClip={id:string;at:number;length:number;pattern:string;/** Explicit trim in seconds. Zero follows the definition. */trim?:number};
/** A row's patterns and where they play. Once a row is edited, its written notes are replaced by the clips. */
export type LayerPattern={patterns:PatternDef[];clips:PatternClip[]};
/** A family count is the number of rows it expands to. Only a real kit row can replace its drums. */
export function arrangeRows<T extends {virtual?:boolean;family:string;pitched:boolean}>(members:T[],kitOn:boolean){
  const grouped=kitOn&&members.some(l=>l.virtual);
  return members.filter(l=>l.virtual?grouped:!grouped||l.family!=="Drums"||l.pitched);
}
/** Old arrangements store the transition hits inside the kit. */
export function patternFamily(family:string,name:string,edits:TrackEdits){
  return family==="Transitions"&&edits.patterns.kit&&!edits.patterns[name]?"Drums":family;
}
/** Some accents pair different instruments, identified by their strike pitches. */
export function strike<N extends LabNote>(originals:N[],pitch:number){
  return originals.find(n=>n.pitch===pitch)??originals[0]!;
}
export type TrackEdits={songBars?:number;drumLanes?:DrumLane[];tempo:number;master:number;/** Semitones added to every pitched layer. */transpose:number;layers:Record<string,LayerEdit>;
  /** Hand-edited notes, by a key made from layer, time and pitch of the performed note (valid for one seed and key). */
  notes:Record<string,NoteEdit>;added:AddedNote[];patterns:Record<string,LayerPattern>};
export type Marker={id:string;at:number;kind:"like"|"dislike"|"note";layer?:string;text:string};
/** `bar` is the length of a bar (seconds) when the edits were made. Positions are stored in seconds, so they are rescaled if the track is regenerated with a different bar. */
export type TrackState={version:1;track:string;source?:string;seed:string;key:number;edits:TrackEdits;markers:Marker[];bar?:number;/** Set once rows have been opened in pattern mode by default. */patterned?:boolean;
  /** The director chose Free for the drums, so the kit is not made again. */drumsFree?:boolean};

export const neutralLayer=():LayerEdit=>({mute:false,solo:false,volume:1,pitch:0,length:1});
export const neutralEdits=():TrackEdits=>({tempo:1,master:1,transpose:0,layers:{},notes:{},added:[],patterns:{}});
export const noteEditCount=(edits:TrackEdits)=>Object.keys(edits.notes).length+edits.added.length+Object.keys(edits.patterns).length;
export const layerEdit=(edits:TrackEdits,layer:string):LayerEdit=>edits.layers[layer]??neutralLayer();
export const layerIsNeutral=(edit:LayerEdit)=>!edit.preset&&!edit.mute&&!edit.solo&&edit.volume===1&&edit.pitch===0&&edit.length===1;
export const anySolo=(edits:TrackEdits)=>Object.values(edits.layers).some(edit=>edit.solo);
export const audible=(edits:TrackEdits,layer:string)=>{
  const edit=layerEdit(edits,layer);
  return !edit.mute&&(!anySolo(edits)||edit.solo);
};

/** Keep an edit inside sensible limits so a stray value can never break playback. */
export function clampLayer(edit:LayerEdit):LayerEdit{
  const clamp=(value:number,low:number,high:number,fallback:number)=>Number.isFinite(value)?Math.max(low,Math.min(high,value)):fallback;
  return {mute:!!edit.mute,solo:!!edit.solo,volume:clamp(edit.volume,0,2,1),
    pitch:Math.round(clamp(edit.pitch,-24,24,0)),length:clamp(edit.length,.25,3,1),
    ...(validPreset(edit.preset)?{preset:edit.preset}:{})};
}

/** Tidy a loaded state: unknown shapes become neutral, neutral layers drop out. */
export function cleanState(raw:unknown,track:string,seed:string,key:number):TrackState{
  const data=(raw&&typeof raw==="object"?raw:{}) as Partial<TrackState>;
  const layers:Record<string,LayerEdit>={};
  for(const [name,edit] of Object.entries(data.edits?.layers??{})){
    const clean=clampLayer({...neutralLayer(),...edit});
    if(!layerIsNeutral(clean))layers[name]=clean;
  }
  const finite=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value);
  const notes:Record<string,NoteEdit>={};
  for(const [key,edit] of Object.entries(data.edits?.notes??{})){
    const raw=edit as NoteEdit,clean:NoteEdit=fades(raw??{});
    if(finite(raw?.time))clean.time=Math.max(0,raw.time);
    if(finite(raw?.pitch))clean.pitch=raw.pitch;
    if(finite(raw?.duration))clean.duration=Math.max(.02,raw.duration);
    if(finite(raw?.volume))clean.volume=Math.max(0,Math.min(2,raw.volume));
    if(raw?.del)clean.del=true;
    if(Object.keys(clean).length)notes[key]=clean;
  }
  const added:AddedNote[]=(Array.isArray(data.edits?.added)?data.edits!.added:[]).filter(a=>
    a&&typeof a.layer==="string"&&finite(a.time)&&finite(a.pitch)&&finite(a.duration)).map(a=>({
    ...fades(a),id:String(a.id??Math.random().toString(36).slice(2,9)),layer:a.layer,time:Math.max(0,a.time),pitch:a.pitch,duration:Math.max(.02,a.duration),
    volume:finite(a.volume)?Math.max(0,a.volume):.1}));
  const patterns:Record<string,LayerPattern>={};
  const cleanNotes=(list:unknown):PatternNote[]=>(Array.isArray(list)?list as PatternNote[]:[]).filter(n=>n&&finite(n.t)&&finite(n.pitch)&&finite(n.duration)).map(n=>({
    ...fades(n),t:Math.max(0,n.t),pitch:n.pitch,duration:Math.max(.02,n.duration),volume:finite(n.volume)?Math.max(0,n.volume):.1,
    ...(typeof n.voice==="string"&&n.voice?{voice:n.voice}:{})}));
  for(const [layer,raw] of Object.entries(data.edits?.patterns??{})){
    // An earlier shape had one pattern at the top (length, notes); it becomes Pattern 1.
    const old=raw as {length?:number;notes?:unknown;clips?:unknown;patterns?:unknown};
    const defs:PatternDef[]=(Array.isArray(old.patterns)?old.patterns as PatternDef[]
      :finite(old.length)?[{id:"p1",name:"Pattern 1",length:old.length,notes:old.notes as PatternNote[]}]:[])
      .filter(d=>d&&finite(d.length)&&d.length>0).map((d,i)=>({id:String(d.id??"p"+(i+1)),name:String(d.name??`Pattern ${i+1}`).slice(0,40),length:d.length,notes:cleanNotes(d.notes),
        ...(d.tail?.length?{tail:cleanNotes(d.tail)}:{})}));
    if(!defs.length||!Array.isArray(old.clips))continue;
    const clips=(old.clips as PatternClip[]).filter(c=>c&&finite(c.at)&&finite(c.length)&&c.length>0).map(c=>{
      const def=defs.find(d=>d.id===c.pattern)??defs[0]!;
      return {id:String(c.id??Math.random().toString(36).slice(2,9)),at:Math.max(0,c.at),length:Math.min(c.length,def.length),pattern:def.id,
        ...(finite(c.trim)&&c.trim>=0?{trim:c.trim}:{})};
    });
    // An empty row is intentionally silent. Keep its palette for later use.
    patterns[layer]={patterns:defs,clips};
  }
  const tempo=Number(data.edits?.tempo),master=Number(data.edits?.master),transpose=Number(data.edits?.transpose);
  const songBars=data.edits?.songBars;
  const markers=(Array.isArray(data.markers)?data.markers:[]).filter(marker=>
    marker&&Number.isFinite(marker.at)&&["like","dislike","note"].includes(marker.kind)).map(marker=>({
    id:String(marker.id??Math.random().toString(36).slice(2)),at:marker.at,kind:marker.kind,
    ...(marker.layer?{layer:String(marker.layer)}:{}),text:String(marker.text??"").slice(0,400)}));
  return {version:1,track,...(typeof data.source==="string"?{source:data.source}:{}),...(finite(data.bar)&&data.bar!>0?{bar:data.bar}:{}),...(data.patterned?{patterned:true}:{}),...(data.drumsFree?{drumsFree:true}:{}),seed:typeof data.seed==="string"&&data.seed?data.seed:seed,
    key:Number.isFinite(data.key)?data.key!:key,
    edits:{...(songBars&&Number.isSafeInteger(songBars)&&songBars>0?{songBars}:{}),
      tempo:Number.isFinite(tempo)?Math.max(.5,Math.min(1.6,tempo)):1,
      master:Number.isFinite(master)?Math.max(0,Math.min(1.5,master)):1,
      transpose:Number.isFinite(transpose)?Math.max(-12,Math.min(12,Math.round(transpose))):0,layers,notes,added,patterns,drumLanes:patterns.kit?cleanLanes(data.edits?.drumLanes):undefined},markers};
}

export function defaultSeed(id:string){
  let a=2166136261;
  const words:string[]=[];
  for(let w=0;w<4;w++){
    for(const char of id+w)a=Math.imul(a^char.charCodeAt(0),16777619)>>>0;
    words.push(a.toString(16).padStart(8,"0"));
  }
  return words.join("");
}

/**
 * Patterns, added notes and markers are stored in seconds. If the track now has a different bar length than when they were
 * made (the generator changed), scale them so they stay on the same bars and beats. Older saves did not record the bar, so it
 * is read back from the whole-bar lengths of their patterns.
 */
export function alignToBar(state:TrackState,bar:number){
  let was=state.bar;
  if(!was){
    const ratios:number[]=[];
    for(const p of Object.values(state.edits.patterns))for(const d of p.patterns){
      const n=Math.round(d.length/bar);
      if(n>=1&&Math.abs(d.length/(n*bar)-1)<.06)ratios.push(d.length/n);
    }
    ratios.sort((a,b)=>a-b);
    was=ratios.length?ratios[Math.floor(ratios.length/2)]:bar;
  }
  const r=bar/was;
  if(Math.abs(r-1)>1e-4){
    for(const p of Object.values(state.edits.patterns)){
      for(const d of p.patterns){d.length*=r;for(const n of [...d.notes,...(d.tail??[])]){n.t*=r;n.duration*=r;}}
      for(const c of p.clips){c.at*=r;c.length*=r;if(c.trim)c.trim*=r;}
    }
    for(const a of state.edits.added){a.time*=r;a.duration*=r;}
    for(const m of state.markers)m.at*=r;
  }
  state.bar=bar;
}

export const clock=(seconds:number)=>{
  const whole=Math.max(0,Math.floor(seconds));
  return Math.floor(whole/60)+":"+String(whole%60).padStart(2,"0");
};
export const decibels=(gain:number)=>gain<=.001?"−∞ dB":(gain>=1?"+":"−")+Math.abs(20*Math.log10(gain)).toFixed(1)+" dB";

/** Plain-language account of everything changed, written into the saved file for the agent to read. */
export function describeState(state:TrackState,info:{bpm:number;bar:number;sections:readonly LabSection[];noteLines?:readonly string[]}):string[]{
  const lines:string[]=[];
  const {edits}=state;
  if(edits.songBars)lines.push(`Song length at least ${edits.songBars} bars`);
  if(edits.tempo!==1)lines.push(`Tempo ${Math.round(edits.tempo*100)}% (${info.bpm} → ${Math.round(info.bpm*edits.tempo)} bpm)`);
  if(edits.transpose)lines.push(`Transposed ${edits.transpose>0?"+":""}${edits.transpose} semitones`);
  if(edits.master!==1)lines.push(`Master volume ${decibels(edits.master)}`);
  for(const [layer,edit] of Object.entries(edits.layers)){
    const parts:string[]=[];
    if(edit.mute)parts.push("muted");
    if(edit.solo)parts.push("soloed");
    if(edit.preset)parts.push("instrument "+presetName(edit.preset));
    if(edit.volume!==1)parts.push(`volume ${decibels(edit.volume)}`);
    if(edit.pitch)parts.push(`pitch ${edit.pitch>0?"+":""}${edit.pitch} semitones`);
    if(edit.length!==1)parts.push(`note length ${Math.round(edit.length*100)}%`);
    lines.push(`${layer}: ${parts.join(", ")}`);
  }
  lines.push(...(info.noteLines??[]));
  for(const marker of [...state.markers].sort((a,b)=>a.at-b.at)){
    const bar=Math.floor(marker.at/info.bar)+1;
    const section=info.sections.find(s=>marker.at>=s.from&&marker.at<s.until)?.name;
    const kind=marker.kind==="like"?"LIKE":marker.kind==="dislike"?"DISLIKE":"NOTE";
    lines.push(`${kind} at ${clock(marker.at/edits.tempo)} (bar ${bar}${section?`, ${section}`:""})${marker.layer?` on ${marker.layer}`:""}${marker.text?`: ${marker.text}`:""}`);
  }
  return lines;
}
