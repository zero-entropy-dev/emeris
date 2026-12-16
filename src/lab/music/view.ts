import { drumSources, mergeKit, removeHits, voiceHit, type DrumLane, type DrumBank } from "./kit";
import { kitControls } from "./kit-controls";
import "./lab.css";
import "./controls.css";
import {bindRanges,showRange} from "./ranges";
import { nextBlock, saveShortcut, shortcutList } from "./shortcuts";
import { size } from "./canvas";
import { clamp,rollLayout,type RollSelection } from "./roll-layout";
import { drawPatternRoll } from "./roll-render";
import { bindRuler,type LoopRange } from "./roll-ruler";
import { bindNotes } from "./roll-input";
import { arrangeRows, alignToBar, defaultSeed, patternFamily, strike } from "./model";
import { songSpan,changeSongBars } from "./song-length";
import { canPlace,resizePattern,detachPlacement } from "./pattern-length";
import { sharedTones } from "./theory";
import { fades, type NoteFades, audible, clampLayer, cleanState, clock, decibels, describeState, layerEdit, layerIsNeutral, neutralEdits, noteEditCount,
  type LabAdapter, type LabNote, type LabPerformance, type LayerEdit, type Marker, type PatternDef, type TrackEdits, type TrackState } from "./model";
import { LabPlayer } from "./player";
import { playbackFrames } from "../visibility";
import { presetsFor, presetName } from "./presets";
import { presetMenu } from "./preset-menu";
import type { SetGroup, SetInfo } from "./sets";
import { LabStore, type SaveStatus } from "./store";
import { degreeLabel, isBlack, layerColour, lowerBound, noteName, scaleNames } from "./theory";

const KIT="kit";
type Layer<N>={name:string;family:string;voice:string;notes:N[];starts:number[];pitched:boolean;sustained:boolean;
  lo:number;hi:number;peak:number;first:number;maxDur:number;colour:string;height:number;base:number;
  /** The drum kit: one lane standing for all the drums, drawn from their patterns. It plays nothing itself. */virtual?:boolean};
type Row<N>={vol:HTMLInputElement;layer:Layer<N>;el:HTMLElement;canvas:HTMLCanvasElement;clip:HTMLElement;led:HTMLElement;mute:HTMLButtonElement;solo:HTMLButtonElement;name:HTMLElement;pat:HTMLButtonElement;active:number};

// Melody and drums lead; bass follows; pads and air sit behind.
const FAMILIES=["Melody","Drums","Transitions","Bass","Pads & air"];
const FAMILY_COLOUR:Record<string,string>={Melody:"--melody",Bass:"--bass",Drums:"--drums",Transitions:"--drums"};
const THEMES=[["asterion","Asterion"],["waymark","Waymark"],["paper","Paper"]] as const;
const HEAD=176,MAX_ZOOM=400;

function h<K extends keyof HTMLElementTagNameMap>(tag:K,props:Record<string,unknown>={},...kids:(Node|string)[]){
  const el=document.createElement(tag);
  for(const [key,value] of Object.entries(props)){
    if(value===undefined||value===false)continue;
    if(key==="class")el.className=String(value);
    else if(key==="text")el.textContent=String(value);
    else if(key.startsWith("on"))el.addEventListener(key.slice(2),value as EventListener);
    else if(["value","checked","disabled","type","min","max","step"].includes(key))(el as unknown as Record<string,unknown>)[key]=value;
    else el.setAttribute(key,value===true?"":String(value));
  }
  el.append(...kids);
  return el;
}
const icon=(path:string)=>{
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
  const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("d",path);svg.append(p);return svg;
};
const PLAY="M7 4.5v15l12-7.5z",PAUSE="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z";
const soloToggle=(title:string,onclick:()=>void)=>h("button",{
  class:"ml-tog","data-k":"solo","aria-pressed":"false","aria-label":title,title,onclick,
},icon("M2 9h5l7-6v18l-7-6H2zM17 7a7 7 0 0 1 0 10l-1.5-1.7a4.8 4.8 0 0 0 0-6.6z"));


/** `games` turns the game tag in the header into a picker (the standalone Emeris Music Lab, which serves several games). */
export type TrackPosition={id:string;bars:number;playing:boolean;visualise?:boolean};
export type EditorControls={pause:()=>void;open:(track:TrackPosition)=>Promise<void>};
export type LabHostOptions={games?:readonly {id:string;name:string}[];onGame?:(id:string)=>void;
  onListen?:()=>void;onReady?:(controls:EditorControls)=>void};

export function mountMusicLab<N extends LabNote>(host:HTMLElement,adapter:LabAdapter<N>,options:LabHostOptions={}){
  const root=h("div",{class:"ml","data-theme":localStorage.getItem("emeris-lab-theme")??adapter.theme,
    "data-tracks":localStorage.getItem("emeris-lab-tracks")??"open"});
  host.append(root);
  bindRanges(root);
  let state:TrackState;
  let perf:LabPerformance<N>|undefined;
  let written:LabPerformance<N>|undefined;
  const timeline=()=>perf?perf.seconds+8*perf.bar:0;
  const songClock=(t:number)=>clock(t/state.edits.tempo);
  let layers:Layer<N>[]=[];
  let rows=new Map<string,Row<N>>();
  let selected="";
  let looping=false,loop:{from:number;to:number}|undefined;
  let zoom=10,minZoom=2,sx=0,rowH=14,clipW=900,drawQueued=false,disposed=false;
  let view:"arrange"|"roll"=localStorage.getItem("emeris-lab-view")==="roll"?"roll":"arrange";
  let shown=new Set<string>(),unsaved=new Set<string>();
  /** Focus mode: the layer you edit is solid, the others are ghosts. Mix: every shown layer at similar strength. */
  let fitted=false;
  let range={lo:48,hi:84};
  let info=adapter.tracks[0]!;
  const palette:Record<string,string>={};
  /** Families folded to one header line. Drums start folded: they are the bulk of the rows. */
  const collapsed=new Set<string>((localStorage.getItem("emeris-lab-folded")??"Pads & air").split("|").filter(Boolean));
  const barPeaks=new Map<string,number>();
  /** Per row: how busy each bar is, and the stretches where it plays at all (for the zoomed-out view). */
  const barRuns=new Map<string,{levels:Map<number,number>;top:number;runs:{a:number;b:number}[]}>();
  // Hand-edited notes: the performed notes stay as they are; edits are applied on top.
  let origByLayer=new Map<string,N[]>();
  const origKey=new Map<N,string>(),origOf=new Map<string,N>(),keyOf=new Map<N,string>(),origPeak=new Map<string,number>();
  let selKey="";
  /** The pattern placement picked in an arrange lane, and a drag of it. */
  let selClip:{layer:string;id:string}|undefined,clipDrag:{layer:string;id:string;mode:"move"|"size";x0:number;at0:number;len0:number;moved:boolean;lane:HTMLElement}|undefined;
  /** The pattern shown in the editor, per row. */
  const editPat=new Map<string,string>();
  let drag:{layer:Layer<N>;key:string;mode:"move"|"size";x0:number;y0:number;t0:number;p0:number;d0:number;v0:number;moved:boolean;pitch:number;
    /** Dragging inside an arrange lane rather than the piano roll. */lane?:HTMLElement}|undefined;
  let velDrag:{layer:Layer<N>;key:string;moved:boolean;y0:number}|undefined;
  let undoStack:string[]=[],redoStack:string[]=[];
  const store=new LabStore(adapter.id,(status:SaveStatus,track:string)=>{
    // The dot in the track list marks edited-but-unsaved tracks only.
    const before=unsaved.has(track);
    if(status==="draft"||status==="local")unsaved.add(track);else if(status==="saved"||status==="clean")unsaved.delete(track);
    if(before!==unsaved.has(track))renderTracks();
    if(track!==state?.track)return;
    saveEl.dataset.state=status;
    saveEl.textContent=status==="draft"?"Unsaved changes":status==="saving"?"Saving…":status==="saved"?"Saved":status==="local"?"Save failed. Check for external changes or restart the hub, then try again.":"No changes";
    saveEl.title=`Saving writes lab-data/${adapter.id}/${track}.json`;
    saveButton.disabled=status==="clean"||status==="saved"||status==="saving";
    reloadButton.disabled=status==="saving";
    saveButton.dataset.dirty=String(status==="draft");
  },adapter);
  const player=new LabPlayer<N>(adapter,()=>frames.refresh(),()=>{
    if(setIndex>=0)void playInOrder(setIndex+1);
  });
  const tonic=()=>perf?.scale?.tonic??state.key;
  const scaleSet=()=>new Set((perf?.scale?.steps??[]).map(s=>((tonic()+state.edits.transpose+s)%12+12)%12));

  // ---------- top bar ----------
  const saveEl=h("span",{class:"ml-save",text:"No changes"});
  const saveButton=h("button",{class:"ml-btn ml-savebtn",disabled:true,title:"Save changes (Ctrl+S)","aria-keyshortcuts":"Control+s Meta+s",onclick:()=>void store.save(state,
    describeState(state,{bpm:info.tempo,bar:barSeconds(),sections:perf?.sections??[],noteLines:noteSummary()}),info.name)},"Save changes");
  const reloadButton=h("button",{class:"ml-btn",title:"Reload this track from its saved file, including external edits",onclick:async()=>{
    const current=state,id=current.track,before=JSON.stringify(current);
    reloadButton.disabled=true;
    try{
      const raw=await store.savedTrack(id);
      if(current!==state)return;
      if(saveEl.dataset.state==="saving"||before!==JSON.stringify(state)){
        saveEl.textContent="Track changed · retry Reload";return;
      }
      if(!raw&&!unsaved.has(id)){window.alert("This track has no saved file yet.");return;}
      if(unsaved.has(id)&&!window.confirm(raw?"Replace unsaved edits on this track with the saved file?":"No saved file exists. Discard edits and restore the original track?"))return;
      const next=cleanState(raw,id,defaultSeed(id),info.keys[0]!);
      if(!info.keys.includes(next.key))next.key=info.keys[0]!;
      store.clearDraft(id,raw);
      pausePattern();
      state=next;
      await reperform(false);
      syncDock();syncRows();applyLoop();
      const count=patternOf(selected)?.patterns.length;
      saveEl.textContent=raw?"Reloaded"+(count?" · "+count+" pattern"+(count===1?"":"s"):""):"Original restored";
    }catch(error){window.alert("Reload failed. "+String(error));}
    finally{reloadButton.disabled=saveEl.dataset.state==="saving";}
  }},"Reload");
  const tracksButton=h("button",{class:"ml-btn ml-panelbtn",text:"Tracks","aria-pressed":String(root.dataset.tracks==="open"),onclick:()=>{
    const open=root.dataset.tracks==="closed";
    root.dataset.tracks=open?"open":"closed";
    tracksButton.setAttribute("aria-pressed",String(open));
    localStorage.setItem("emeris-lab-tracks",root.dataset.tracks);
    requestAnimationFrame(()=>{measure();scheduleDraw();});
  }});
  /** A hover grip on a panel's edge: drag to resize, double-click to reset, click an arrow to fold the panel away. */
  const grip=(key:"tracks")=>{
    const limits=[150,440];
    const apply=(px:number)=>{root.style.setProperty("--tracks-w",px+"px");};
    const saved=Number(localStorage.getItem(`emeris-lab-${key}-w`));if(saved)apply(clamp(saved,limits[0]!,limits[1]!));
    const el=h("div",{class:"ml-grip","data-k":key,role:"separator","aria-orientation":"vertical","aria-label":`Resize ${key}`,title:`Drag to resize · double-click to reset`},
      h("span",{class:"ml-grip-pill"},h("i",{text:"‹"}),h("i",{text:"›"})));
    let width=0;
    el.addEventListener("pointerdown",event=>{
      if(event.button!==0)return;
      event.preventDefault();try{el.setPointerCapture(event.pointerId);}catch{/* no active pointer to capture */}el.dataset.drag="true";
      const bounds=root.getBoundingClientRect(),move=(e:PointerEvent)=>{
        width=clamp(Math.round(e.clientX-bounds.left),limits[0]!,limits[1]!);
        apply(width);measure();scheduleDraw();
      },done=()=>{
        el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",done);el.removeEventListener("pointercancel",done);
        delete el.dataset.drag;if(width)localStorage.setItem(`emeris-lab-${key}-w`,String(width));
      };
      el.addEventListener("pointermove",move);el.addEventListener("pointerup",done);el.addEventListener("pointercancel",done);
    });
    el.addEventListener("dblclick",()=>{root.style.removeProperty("--tracks-w");localStorage.removeItem(`emeris-lab-${key}-w`);requestAnimationFrame(()=>{measure();scheduleDraw();});});
    return el;
  };
  root.append(grip("tracks"));
  const themeSelect=h("select",{"aria-label":"Theme",title:"Studio theme",onchange:()=>{
    root.dataset.theme=themeSelect.value;localStorage.setItem("emeris-lab-theme",themeSelect.value);readPalette();recolour();scheduleDraw();
  }},...THEMES.map(([id,name])=>h("option",{value:id,text:name})));
  themeSelect.value=root.dataset.theme!;
  // Sets: a snapshot of every track. One panel to save a new one, overwrite an existing one, or roll back to one.
  const setsList=h("ul",{class:"ml-setlist"});
  const setName=h("input",{class:"ml-search",type:"text",placeholder:"Name for a new set","aria-label":"Set name",maxlength:"80"}) as HTMLInputElement;
  const setsNote=h("p",{class:"ml-setnote"});
  /** A button that needs a second press within a few seconds, so nothing destructive happens by accident and no dialog interrupts. */
  const armed=(label:string,sure:string,action:()=>void|Promise<void>,cls="ml-btn")=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const b=h("button",{class:cls,text:label,onclick:()=>{
      if(timer===undefined){b.textContent=sure;b.dataset.armed="true";timer=setTimeout(()=>{timer=undefined;b.textContent=label;delete b.dataset.armed;},3000);return;}
      clearTimeout(timer);timer=undefined;b.textContent=label;delete b.dataset.armed;void action();}});
    return b;
  };
  const setGroups={saved:"Saved",archive:"Archive",recovery:"Recovery"};
  const hints={
    saved:"Update replaces a saved set. Restore backs up your working tracks first.",
    archive:"Bring a set back to Saved to update it or hear it in Listen.",
    recovery:"Automatic backups. Restore replaces working tracks and keeps a recovery copy.",
  };
  let group:SetGroup="saved",catalogue:SetInfo[]=[],setRequest=0;
  const tabs=h("div",{class:"ml-settabs",role:"group","aria-label":"Set lists"});
  const saveNew=h("button",{class:"ml-btn ml-savebtn","data-dirty":"true",text:"Save new",disabled:true,
    onclick:()=>void writeSet(setName.value)});
  const setForm=h("div",{class:"ml-setnew"},setName,saveNew);
  const setsPanel=h("div",{class:"ml-sets",role:"dialog","aria-label":"Sets"},
    h("h3",{text:"Sets"}),tabs,setForm,setsNote,setsList);
  setsPanel.hidden=true;setsNote.setAttribute("role","status");
  setName.addEventListener("input",()=>saveNew.disabled=!setName.value.trim());
  setName.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing)saveNew.click();if(e.key==="Escape")setsPanel.hidden=true;e.stopPropagation();});
  for(const key of Object.keys(setGroups) as SetGroup[]){
    tabs.append(h("button",{class:"ml-btn","data-group":key,onclick:()=>{
      group=key;setsNote.textContent=hints[group];renderSets();
    }}));
  }
  async function setAction(progress:string,action:()=>Promise<void>){
    if(setsPanel.inert)return;
    setsPanel.inert=true;setsNote.textContent=progress;
    try{await action();}
    catch(error){setsNote.textContent=String((error as Error).message??error);}
    finally{setsPanel.inert=false;}
  }
  function writeSet(name:string,overwrite?:SetInfo){
    return setAction("Saving…",async()=>{
      await store.saveSet(name,overwrite);
      unsaved=await store.unsaved();renderTracks();
      setsNote.textContent=overwrite?`Updated “${name}”.`:`Saved “${name.trim()}”.`;
      if(!overwrite){setName.value="";saveNew.disabled=true;}
      await refreshSets();
    });
  }
  function renderSets(){
    for(const tab of tabs.querySelectorAll("button")){
      const key=tab.dataset.group as SetGroup;
      tab.textContent=setGroups[key]+" · "+catalogue.filter(s=>s.group===key).length;
      tab.setAttribute("aria-pressed",String(group===key));
    }
    setForm.hidden=group!=="saved";
    setsList.replaceChildren();
    for(const set of catalogue.filter(s=>s.group===group)){
      const actions=h("div",{class:"ml-setbtns"});
      if(group==="saved")actions.append(armed("Update","Sure?",()=>writeSet(set.name,set)));
      if(group!=="archive")actions.append(armed("Restore","Sure?",()=>setAction("Backing up and restoring…",async()=>{
        pausePattern();player.pause();
        await store.restoreSet(set);
        await openTrack(info.id);unsaved=await store.unsaved();renderTracks();setsPanel.hidden=true;
      })));
      if(group!=="recovery"){
        const archive=group==="saved";
        actions.append(h("button",{class:"ml-btn",text:archive?"Archive":"Unarchive",onclick:()=>void setAction("Moving…",async()=>{
          await store.archiveSet(set,archive);
          setsNote.textContent=archive?"Moved to Archive.":"Returned to Saved.";
          await refreshSets();
        })}));
      }
      setsList.append(h("li",{},h("div",{class:"ml-setinfo"},h("b",{text:set.name}),
        h("small",{text:`${new Date(set.created).toLocaleString()} · ${set.count} track${set.count===1?"":"s"}`})),actions));
    }
    if(!setsList.childElementCount)setsList.append(h("li",{},h("small",{text:group==="saved"?"Name a set to save all working tracks.":group==="archive"?"No archived sets.":"No recovery copies."})));
  }
  async function refreshSets(){
    const request=++setRequest;
    try{
      const sets=await store.sets();
      if(request!==setRequest)return;
      catalogue=sets;renderSets();
    }catch(error){
      if(request===setRequest)setsNote.textContent=String(error);
    }
  }
  function openSets(){
    group="saved";setsPanel.hidden=false;setForm.hidden=false;
    setsNote.textContent=hints.saved;catalogue=[];renderSets();void refreshSets();
    setName.focus();
  }
  const setsButton=h("button",{class:"ml-btn",text:"Sets",title:"Save the whole set of tracks (new or over an existing one), or restore an earlier one",onclick:()=>{if(setsPanel.hidden)openSets();else setsPanel.hidden=true;}});
  // The panel closes on a click anywhere else, or Escape.
  const closeSets=(event:Event)=>{
    if(setsPanel.hidden)return;
    if(event.type==="keydown"){if((event as KeyboardEvent).key==="Escape"){setsPanel.hidden=true;event.preventDefault();}return;}
    const target=event.target as Node;
    if(!setsPanel.contains(target)&&!setsButton.contains(target))setsPanel.hidden=true;
  };
  document.addEventListener("pointerdown",closeSets);document.addEventListener("keydown",closeSets);
  const titleEl=h("button",{class:"ml-h1",popovertarget:"ml-track-tools",title:"Track notes, changes and performance settings"});
  const seg=(value:"arrange"|"roll",label:string)=>h("button",{class:"ml-seg-b","aria-pressed":String(view===value),text:label,"data-v":value,
    onclick:()=>{view=value;localStorage.setItem("emeris-lab-view",value);syncView();}});
  const viewSeg=h("div",{class:"ml-seg"},seg("arrange","Arrange"),seg("roll","Piano roll"));
  const guidance=h("aside",{id:"ml-guidance",popover:"auto",class:"ml-guidance","aria-label":"Composition guidance"},
    h("header",{},h("h3",{text:adapter.title+" · Composition guidance"}),
      h("button",{class:"ml-btn",text:"Close",popovertarget:"ml-guidance",popovertargetaction:"hide"})),
    ...(adapter.guidance??[]).map(item=>h("section",{},h("h4",{text:item.title}),h("p",{text:item.body}))));
  const guideButton=h("button",{class:"ml-btn",text:"Guidance",title:"Composition guidance for "+adapter.title,popovertarget:"ml-guidance"});
  const top=h("header",{class:"ml-top"},
    h("div",{class:"ml-brand",title:"Emeris Music Lab"},h("i",{text:"♪"}),h("span",{class:"ml-brand-text"},h("small",{text:"Emeris"}),"Music Lab")),
    options.games&&options.games.length>1
      ?h("select",{class:"ml-project ml-gamepick","aria-label":"Game",title:"Switch to another game's music",onchange:(e:Event)=>options.onGame?.((e.currentTarget as HTMLSelectElement).value)},
        ...options.games.map(g=>h("option",{value:g.id,text:g.name,...(g.id===adapter.id?{selected:"true"}:{})})))
      :h("span",{class:"ml-project",title:"The game these tracks belong to",text:adapter.title}),titleEl,viewSeg,
    h("nav",{"aria-label":"Studio tools"},
      h("div",{class:"ml-tools"},saveEl,reloadButton,saveButton,setsButton),
      h("div",{class:"ml-tools"},tracksButton,...(adapter.guidance?.length?[guideButton]:[]),themeSelect,
        ...(adapter.links??[]).map(link=>h("a",{href:link.href,text:link.label})))));
  if(options.onListen)top.append(h("button",{class:"ml-btn ml-listen",title:"Play saved sets and open the visualiser",onclick:options.onListen},
    icon("M3 15v-3a9 9 0 0 1 18 0v3 M3 14a2 2 0 0 1 2-2h2v9H5a2 2 0 0 1-2-2z M21 14a2 2 0 0 0-2-2h-2v9h2a2 2 0 0 0 2-2z"),"Listen"));

  const search=h("input",{class:"ml-search",type:"search",placeholder:"Find a track",oninput:()=>renderTracks(),"aria-label":"Find a track"});
  const list=h("ul",{class:"ml-list"});
  const tracksPane=h("aside",{class:"ml-tracks","aria-label":"Tracks"},h("h2",{text:"Tracks"}),search,list);

  // ---------- track header: title, key, transpose, view ----------
  const keySelect=h("select",{"aria-label":"Key",onchange:()=>{
    if(!dropNoteEdits()){keySelect.value=String(state.key);return;}
    state.key=Number(keySelect.value);void reperform();}});
  const modeOut=h("span",{class:"ml-mode"});
  const scaleOut=h("span",{class:"ml-scale",title:"Notes of the scale"});
  const transposeOut=h("output");
  const stepTranspose=(delta:number)=>{state.edits.transpose=clamp(state.edits.transpose+delta,-12,12);commit();};
  const stepper=h("span",{class:"ml-stepper",title:"Transpose: move the whole track up or down in semitones"},h("span",{class:"ml-semi",text:"±"}),
    h("button",{text:"−","aria-label":"Down a semitone",onclick:()=>stepTranspose(-1)}),transposeOut,
    h("button",{text:"+","aria-label":"Up a semitone",onclick:()=>stepTranspose(1)}));
  const metreOut=h("span",{class:"ml-metre"});
  const keyInfo=h("div",{class:"ml-keyinfo"},h("span",{class:"ml-keybox"},keySelect,modeOut),scaleOut,stepper,metreOut);
  function labelOf(layer:string){return layer===KIT?"Drum kit":adapter.label?.(layer)??layer;}
  /** The drums, as one lane: the pattern row named KIT holds hits tagged with the drum that plays them. */
  const kitMembers=()=>{
    const members=layers.filter(l=>!l.pitched&&!l.virtual&&l.family==="Drums");
    const order=state?.edits.drumLanes;
    return order?members.sort((a,b)=>order.findIndex(l=>l.id===a.name)-order.findIndex(l=>l.id===b.name)):members;
  };
  const kitOn=()=>!!state?.edits.patterns[KIT];
  const audibleRow=(edits:TrackEdits,name:string)=>name===KIT?kitMembers().some(l=>audible(edits,l.name)):audible(edits,name);
  /** Mute, solo and volume on the kit lane act on every drum in it. */
  const targetsOf=(name:string)=>name===KIT?kitMembers().map(l=>l.name):[name];
  /** A row's mute, solo and volume; for the kit, what all its drums say together. */
  function rowEdit(name:string):LayerEdit{
    if(name!==KIT)return layerEdit(state.edits,name);
    const m=kitMembers().map(l=>layerEdit(state.edits,l.name));
    return {...layerEdit(state.edits,KIT),length:m[0]?.length??1,mute:m.length>0&&m.every(e=>e.mute),solo:m.some(e=>e.solo),volume:m.length?m.reduce((s,e)=>s+e.volume,0)/m.length:1};
  }
  const helpButton=h("button",{class:"ml-iconbtn",text:"?",title:"Keyboard shortcuts (?)",popovertarget:"ml-shortcuts","aria-label":"Keyboard shortcuts"});
  const shortcuts=h("div",{class:"ml-help",id:"ml-shortcuts",popover:"auto","aria-label":"Keyboard shortcuts"},
    h("header",{},h("strong",{text:"Shortcuts"}),h("button",{class:"ml-iconbtn",text:"×","aria-label":"Close shortcuts",popovertarget:"ml-shortcuts",popovertargetaction:"hide"})),
    ...shortcutList.map(([keys,what])=>h("div",{class:"ml-help-row"},h("kbd",{text:keys}),h("span",{text:what}))));

  // ---------- transport ----------
  const playButton=h("button",{class:"ml-play","aria-label":"Play",onclick:(e:Event)=>{toggleSong();if((e as MouseEvent).detail>0)playButton.blur();}});
  const clockEl=h("div",{class:"ml-clock"});
  let setIndex=-1,loadTicket=0;
  const setPlay=h("button",{class:"ml-btn","aria-pressed":"false",text:"Play set",title:"Play the working tracks in order from the first song",
    onclick:()=>{
      if(setIndex<0)void playInOrder(0);else stopSet();
    }});
  const stepSong=(by:number,label:string,path:string)=>h("button",{class:"ml-btn","aria-label":label,title:label,
    onclick:()=>void playInOrder(setIndex+by)},icon(path));
  const previous=stepSong(-1,"Previous track","M5 5h2v14H5zM19 5v14L8 12z");
  const next=stepSong(1,"Next track","M17 5h2v14h-2zM5 5v14l11-7z");
  const sequence=h("div",{class:"ml-sequence"},previous,setPlay,next);
  function showSet(index:number){
    setIndex=index;
    previous.hidden=next.hidden=index<0;
    previous.disabled=index<=0;next.disabled=index>=adapter.tracks.length-1;
    setPlay.setAttribute("aria-pressed",String(index>=0));
    setPlay.textContent=index<0?"Play set":`Stop · ${index+1}/${adapter.tracks.length}`;
    setPlay.title=index<0?"Play all working tracks from the start, including local edits":"Stop playing the set. Space pauses or resumes.";
  }
  showSet(-1);
  function stopSet(){
    ++loadTicket;showSet(-1);player.pause();loading.hidden=true;
  }
  async function playInOrder(index:number){
    const track=adapter.tracks[index];
    if(!track){stopSet();return;}
    showSet(index);
    const ticket=loadTicket+1;
    try{
      const [ready]=await Promise.all([openTrack(track.id,true),player.prepare()]);
      if(disposed||ticket!==loadTicket)return;
      if(!ready){showSet(-1);return;}
      list.querySelector('[aria-current="true"]')?.scrollIntoView({block:"nearest"});
      await player.play();
    }catch(error){
      if(disposed||ticket!==loadTicket)return;
      stopSet();window.alert("Could not play "+track.name+". "+String(error));
    }
  }
  /** Off by default, so scrolling away while it plays stays put. On, the view pages along with the playhead. */
  let following=false;
  const followButton=h("button",{class:"ml-btn","aria-pressed":"false",text:"Follow",title:"Keep the view with the playhead while it plays (off: scroll freely)",
    onclick:()=>{following=!following;followButton.setAttribute("aria-pressed",String(following));}});
  const loopButton=h("button",{class:"ml-btn","aria-pressed":"false",onclick:()=>toggleLoop(),title:"Loop the current section, or drag across the ruler to choose bars to loop"},"Loop");
  const likeButton=h("button",{class:"ml-btn like",title:"This moment works",onclick:()=>addMarker("like")},"👍");
  const dislikeButton=h("button",{class:"ml-btn dislike",title:"This moment doesn't work",onclick:()=>addMarker("dislike")},"👎");
  const tempoRange=h("input",{type:"range",min:50,max:160,step:.1,value:100,"aria-label":"Tempo",oninput:()=>{state.edits.tempo=Number(tempoRange.value)/100;commit();}});
  tempoRange.addEventListener("dblclick",()=>{state.edits.tempo=1;commit();});
  const tempoOut=h("output");
  const nudgeTempo=(delta:number)=>{
    const bpm=Math.round(info.tempo*state.edits.tempo)+delta;
    state.edits.tempo=clamp(bpm/info.tempo,.5,1.6);commit();
  };
  const tempoStep=(label:string,delta:number)=>h("button",{class:"ml-nudge",text:label,"aria-label":`${delta>0?"Faster":"Slower"} by 1 bpm`,
    title:`${delta>0?"Faster":"Slower"} by 1 bpm`,onclick:()=>nudgeTempo(delta)});
  const masterRange=h("input",{type:"range",min:0,max:150,step:.1,value:100,"aria-label":"Master volume",oninput:()=>{state.edits.master=Number(masterRange.value)/100;commit();}});
  masterRange.addEventListener("dblclick",()=>{state.edits.master=1;commit();});
  const masterOut=h("output");
  const meter=h("div",{class:"ml-meter"},h("i"));
  const transport=h("section",{class:"ml-transport","aria-label":"Transport"},
    playButton,clockEl,...(options.onListen?[]:[sequence]),
    h("div",{class:"ml-field"},"Tempo",h("div",{class:"row"},tempoStep("−",-1),tempoRange,tempoStep("+",1),tempoOut)),
    h("div",{class:"ml-field"},"Volume",h("div",{class:"row"},masterRange,masterOut)),
    h("div",{class:"ml-spacer"}),
    keyInfo,
    h("div",{class:"ml-spacer"}),
    meter,loopButton,followButton,h("div",{class:"ml-pair"},likeButton,dislikeButton),helpButton);

  // ---------- ruler (zoom lives in its corner) ----------
  const zoomRange=h("input",{type:"range",min:0,max:1000,step:1,value:0,"aria-label":"Zoom",title:"Zoom (Ctrl + wheel). Double-click to fit.",oninput:()=>setZoom(zoomFromSlider(Number(zoomRange.value)))});
  zoomRange.addEventListener("dblclick",()=>setZoom(minZoom));
  const rulerCanvas=h("canvas");
  const rulerClip=h("div",{class:"ml-clip"},rulerCanvas);
  const ruler=h("div",{class:"ml-ruler"},
    h("div",{class:"ml-lhead ml-zoomhead"},h("button",{text:"−","aria-label":"Zoom out",onclick:()=>setZoom(zoom/1.4)}),zoomRange,
      h("button",{text:"+","aria-label":"Zoom in",onclick:()=>setZoom(zoom*1.4)})),rulerClip);

  // ---------- piano roll view ----------
  const chips=h("div",{class:"ml-chips"});
  const allButton=h("button",{class:"ml-btn",text:"All",title:"Show every layer",onclick:()=>{
    shown=new Set(layers.filter(l=>l.pitched).map(l=>l.name));syncChips();scheduleDraw();}});
  const heightRange=h("input",{type:"range",min:6,max:28,step:1,value:14,"aria-label":"Note height",title:"Note height (Alt + wheel)",oninput:()=>{
    rowH=Number(heightRange.value);buildRoll();scheduleDraw();}});
  showRange(heightRange,rowH);
  const undoButton=h("button",{class:"ml-btn",text:"↶ Undo",title:"Undo the last note change (Ctrl+Z)",disabled:true,onclick:()=>undo()});
  const redoButton=h("button",{class:"ml-btn",text:"↷ Redo",title:"Redo (Ctrl+Y)",disabled:true,onclick:()=>redo()});
  const fitButton=h("button",{class:"ml-btn","aria-pressed":"false",text:"Fit",title:"Trim the pitch range to the visible layers (press again for the full range). It never changes by itself.",
    onclick:()=>{fitted=!fitted;fitButton.setAttribute("aria-pressed",String(fitted));applyRange();}});
  const rollBar=h("section",{class:"ml-rollbar","aria-label":"Piano roll layers"},h("small",{text:"Layers"}),chips,allButton,
    h("span",{class:"ml-gap"}),undoButton,redoButton,fitButton,
    h("label",{class:"ml-hlabel"},"Note height",heightRange));
  const keysCanvas=h("canvas",{class:"ml-keys"});
  keysCanvas.title="Click a pitch to hear the selected layer";
  keysCanvas.onpointerdown=event=>{
    if(event.button!==0||player.playing||patternPlayer.playing)return;
    const layer=layers.find(l=>l.name===selected&&l.pitched),base=origByLayer.get(selected)?.[0];
    if(!layer||!base)return;
    const pitch=range.hi-Math.floor((event.clientY-keysCanvas.getBoundingClientRect().top)/rowH);
    void player.audition({...base,pitch:pitch-shiftOf(layer),duration:.32,volume:(layer.peak||base.volume)*.58});
  };
  const rollCanvas=h("canvas");
  const rollClip=h("div",{class:"ml-clip ml-rollclip"},rollCanvas);
  const rollV=h("div",{class:"ml-vscroll"},h("div",{class:"ml-rollrow"},keysCanvas,rollClip));
  const overlay=()=>{
    const head=h("div",{class:"ml-playhead"}),box=h("div",{class:"ml-loop"});
    box.hidden=true;
    return {el:h("div",{class:"ml-overlay"},box,head),head,box};
  };
  const rollOverlay=overlay(),rowsOverlay=overlay();
  const velCanvas=h("canvas");
  const velClip=h("div",{class:"ml-clip ml-velclip"},velCanvas);
  const velTitle=h("span");
  const velRow=h("div",{class:"ml-velrow"},h("div",{class:"ml-lhead ml-velhead"},h("small",{text:"Volume"}),velTitle),velClip);
  const rollPane=h("div",{class:"ml-pane ml-roll"},rollV,velRow,rollOverlay.el);

  // ---------- arrange view ----------
  const rowsList=h("div",{class:"ml-rowslist"});
  const rowsV=h("div",{class:"ml-vscroll"},rowsList);
  const rowsPane=h("div",{class:"ml-pane ml-rows"},rowsV,rowsOverlay.el);

  const tip=h("div",{class:"ml-tip"});
  tip.hidden=true;
  const hspace=h("div",{class:"ml-hspace"});
  const hscroll=h("div",{class:"ml-hscroll","aria-label":"Scroll through time"},hspace);
  // The overview: the whole track in one strip. Drag or click to move the view.
  const miniCanvas=h("canvas");
  const miniClip=h("div",{class:"ml-clip ml-miniclip",title:"Overview of the whole track. Click or drag to move the view."},miniCanvas);
  const songLength=h("output",{"aria-label":"Song length"});
  const shorter=h("button",{text:"−4",title:"Remove up to four empty bars","aria-label":"Remove up to four empty bars",onclick:()=>extendSong(-4)});
  const longer=h("button",{text:"+4",title:"Add four bars at the end of the song","aria-label":"Extend song by four bars",onclick:()=>extendSong(4)});
  const mini=h("div",{class:"ml-mini"},h("div",{class:"ml-lhead ml-song-length"},shorter,songLength,longer),miniClip);
  // The pattern editor lives here when the selected row is in pattern mode.
  const dock=h("div",{class:"ml-dock"});
  let dockMark:(()=>void)|undefined,lastDockPos=-1;
  const patternPlayer=new LabPlayer<N>(adapter,()=>{lastDockPos=-1;frames.refresh();},undefined,true);
  let preview:{name:string;id:string;length:number}|undefined;
  let patternLoop=true,patternRange:LoopRange|undefined,patternFocus=false;
  let divisions=4;
  let dockWidth=0;
  let refreshTones:(()=>void)|undefined;
  let dockTick:(()=>void)|undefined,dockKey:((event:KeyboardEvent)=>boolean)|undefined;
  // Arrange: the selected row's patterns, ready to drag onto the row (or click one, then click bars to stamp it).
  const patBar=h("div",{class:"ml-palette"});
  let brushOn=false,paletteLayer="";
  const stage=h("section",{class:"ml-stage"},rollBar,ruler,patBar,rollPane,dock,rowsPane,mini,hscroll,tip);
  /** A grip on the right edge of the row headers (names, volume, M/S): drag to widen or narrow them, double-click to reset. */
  {
    const limits=[130,380] as const,KEY="emeris-lab-heads-w";
    const apply=(px:number)=>stage.style.setProperty("--lh-w",px+"px");
    const saved=Number(localStorage.getItem(KEY));if(saved)apply(clamp(saved,limits[0],limits[1]));
    const el=h("div",{class:"ml-grip ml-hgrip",role:"separator","aria-orientation":"vertical","aria-label":"Resize track names",title:"Drag to resize the track names · double-click to reset"},
      h("span",{class:"ml-grip-pill"},h("i",{text:"‹"}),h("i",{text:"›"})));
    let width=0;
    el.addEventListener("pointerdown",event=>{
      if(event.button!==0)return;
      event.preventDefault();try{el.setPointerCapture(event.pointerId);}catch{/* no active pointer to capture */}el.dataset.drag="true";
      const left=stage.getBoundingClientRect().left,move=(e:PointerEvent)=>{
        width=clamp(Math.round(e.clientX-left),limits[0],limits[1]);apply(width);measure();scheduleDraw();
      },done=()=>{
        el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",done);el.removeEventListener("pointercancel",done);
        delete el.dataset.drag;if(width)localStorage.setItem(KEY,String(width));
      };
      el.addEventListener("pointermove",move);el.addEventListener("pointerup",done);el.addEventListener("pointercancel",done);
    });
    el.addEventListener("dblclick",()=>{stage.style.removeProperty("--lh-w");localStorage.removeItem(KEY);requestAnimationFrame(()=>{measure();scheduleDraw();});});
    stage.append(el);
  }
  const main=h("main",{class:"ml-main"},transport,stage);

  // ---------- contextual editing ----------
  const layerTitle=h("h3");
  const layerMeta=h("div",{class:"meta"});
  const preset=presetMenu(id=>{
    const layer=layers.find(l=>l.name===selected);
    if(!layer||!layer.pitched)return;
    if(id!==layerEdit(state.edits,selected).preset)patch({preset:id});
    if(player.playing||patternPlayer.playing)return;
    const sample=layer.notes.find(n=>n.volume>=layer.peak*.6)??origByLayer.get(selected)?.[0];
    if(sample)void player.audition(sample);
  });
  function instrumentName(layer:Layer<N>,edit:LayerEdit){
    return edit.preset&&presetsFor(adapter.id,layer).includes(edit.preset)?presetName(edit.preset):layer.voice;
  }
  const mkRange=(min:number,max:number,step:number,onInput:(value:number)=>void,onReset:()=>void)=>{
    const input=h("input",{type:"range",min,max,step,oninput:()=>onInput(Number(input.value))});
    input.addEventListener("dblclick",onReset);
    return {input,out:h("output")};
  };
  const lengthC=mkRange(25,300,5,v=>patch({length:v/100}),()=>patch({length:1}));
  const pitchOut=h("output");
  const pitchControl=h("div",{class:"ml-control"},h("label",{},"Pitch ",pitchOut),
    h("div",{class:"ml-steps"},...[[-12,"−12"],[-1,"−1"],[0,"0"],[1,"+1"],[12,"+12"]].map(([step,label])=>h("button",{class:"ml-btn",text:String(label),
      onclick:()=>patch(step===0?{pitch:0}:{pitch:layerEdit(state.edits,selected).pitch+Number(step)})}))));
  const layerReset=h("button",{class:"ml-btn ml-reset",text:"Reset layer",onclick:()=>{
    for(const name of targetsOf(selected))delete state.edits.layers[name];commit();
  }});
  const layerCard=h("div",{class:"ml-card ml-layer-tools",popover:"auto","aria-label":"Layer settings"},layerTitle,layerMeta,preset.control,pitchControl,
    h("div",{class:"ml-control"},h("label",{},"Note length ",lengthC.out),lengthC.input),layerReset);
  function showLayer(name:string){
    if(!name)return;
    select(name);syncControls();
    const anchor=view==="arrange"?rows.get(name)?.name:rollBar;
    const rect=anchor?.getBoundingClientRect();
    layerCard.showPopover();
    layerCard.style.left=clamp(view==="arrange"?(rect?.right??12)+8:12,8,innerWidth-layerCard.offsetWidth-8)+"px";
    layerCard.style.top=clamp(rect?.bottom??80,8,innerHeight-layerCard.offsetHeight-8)+"px";
  }

  // The selected note: what it is, its volume, and how to remove or restore it.
  const noteTitle=h("h3");
  const noteMeta=h("div",{class:"meta"});
  function precision(max:number,apply:(change:NoteFades&{volume?:number},settled:boolean)=>void){
    const row=h("div",{class:"ml-precision"});
    const fields=(["volume","fadeIn","fadeOut"] as const).map((key,i)=>{
      const title=["Level","Fade in","Fade out"][i]!;
      const input=h("input",{type:"number",min:0,max:i?100:max,step:.1,"aria-label":title+" percent",
        title:i?"Percentage of the note duration":"Selected note level (%)"});
      input.addEventListener("change",()=>{
        if(input.value===""){input.value=input.defaultValue;return;}
        const value=Math.round(clamp(input.valueAsNumber,0,Number(input.max))*10)/10;
        input.value=String(value);
        remember();apply({[key]:value/100},true);
      });
      input.addEventListener("keydown",e=>{if(e.key==="Enter")input.blur();});
      const group=h("div",{class:"ml-note-field"},h("span",{text:title}));
      const bar=i?h("input",{class:"ml-fade-bar",type:"range",min:0,max:100,step:.1,value:0,
        "aria-label":title,title:title+" · drag to adjust, double-click to reset"}):undefined;
      if(bar){
        let editing=false;
        const adjust=(settled:boolean)=>{
          if(!editing)remember();
          editing=!settled;
          const value=Math.min(Number(bar.value),Number(input.max));
          apply({[key]:value/100},settled);
        };
        bar.addEventListener("input",()=>adjust(false));
        bar.addEventListener("change",()=>adjust(true));
        bar.addEventListener("dblclick",()=>{if(Number(bar.value)){bar.value="0";adjust(true);}});
        group.append(bar);
      }
      group.append(input,"%");row.append(group);
      return {field:input,bar};
    });
    return {row,sync(n:NoteFades|undefined,level:number){
      const values=[level,n?.fadeIn??0,n?.fadeOut??0];
      fields.forEach(({field,bar},i)=>{
        field.disabled=!n;
        if(i)field.max=String(Math.round((1-values[3-i]!)*1000)/10);
        field.defaultValue=n?String(Math.round(values[i]!*1000)/10):"";
        if(document.activeElement!==field)field.value=field.defaultValue;
        if(bar){
          bar.disabled=!n;
          bar.value=field.defaultValue||"0";
          bar.style.setProperty("--fill",bar.value+"%");
          bar.style.setProperty("--limit",field.max+"%");
          bar.setAttribute("aria-valuetext",bar.value+"% of note duration");
        }
      });
    }};
  }
  const freeControls=precision(200,(change,settled)=>{
    const found=selKey&&findNote(selKey);if(!found)return;
    if(change.volume!==undefined)change.volume*=origVolume(selKey);
    setNote(selKey,change);noteChanged([found.layer.name],settled);
    if(!settled)return;
    const updated=findNote(selKey);if(updated&&!player.playing)void player.audition(updated.note);
  });
  const noteVol=mkRange(0,200,.1,v=>{
    const found=selKey&&findNote(selKey);
    if(!found)return;
    setNote(selKey,{volume:origVolume(selKey)*v/100});noteChanged([found.layer.name],false);
  },()=>{const found=selKey&&findNote(selKey);if(found){remember();setNote(selKey,{volume:origVolume(selKey)});noteChanged([found.layer.name],true);}});
  noteVol.input.addEventListener("change",()=>{const found=selKey&&findNote(selKey);if(found)noteChanged([found.layer.name],true);});
  noteVol.input.addEventListener("pointerdown",()=>remember());
  const noteDelete=h("button",{class:"ml-btn",onclick:()=>deleteSelected()},"Delete ",h("kbd",{text:"Del"}));
  const noteRestore=h("button",{class:"ml-btn",text:"Restore original",onclick:()=>{
    const found=selKey&&findNote(selKey);
    if(!found)return;
    const name=found.layer.name;remember();restoreNote(selKey);selKey="";noteChanged([name],true);}});
  const noteCard=h("div",{class:"ml-card ml-notecard"},noteTitle,noteMeta,
    h("div",{class:"ml-control"},h("label",{},"Note volume ",noteVol.out),noteVol.input),
    freeControls.row,
    h("div",{class:"ml-two"},noteDelete,noteRestore));
  noteCard.hidden=true;
  const noteResetAll=h("button",{class:"ml-btn ml-reset",text:"Reset every note edit",onclick:()=>{
    remember();clearKitSettings();state.edits.notes={};state.edits.added=[];state.edits.patterns={};selKey="";selClip=undefined;rebuildLanes();noteChanged(layers.map(l=>l.name),true);syncRowsPatterns();syncDock();}});
  const markText=h("textarea",{placeholder:"What you hear, if you want to say",maxlength:400,"aria-label":"Marker note"});
  const attach=h("input",{type:"checkbox",checked:true});
  const attachLabel=h("label",{class:"ml-attach"},attach,"Attach to selected layer");
  const markList=h("ul",{class:"ml-markers"});
  const markCard=h("div",{class:"ml-card"},h("h3",{text:"Notes"}),markText,
    h("div",{class:"ml-two"},h("button",{class:"ml-btn",text:"Add note at playhead",onclick:()=>addMarker("note")}),attachLabel),markList);
  const changeList=h("ul",{class:"ml-changes"});
  const changeCard=h("details",{class:"ml-card ml-fold"},h("summary",{text:"What you've changed"}),changeList,noteResetAll,
    h("button",{class:"ml-btn ml-reset",text:"Reset every edit",onclick:()=>{state.edits=neutralEdits();rebuildLanes();pushNotes();syncDock();commit();}}));
  const seedInput=h("input",{class:"ml-search",style:"margin:0;width:100%",value:"","aria-label":"Seed",
    onchange:()=>{const v=seedInput.value.trim().toLowerCase();if(/^[\da-f]{32}$/.test(v)&&dropNoteEdits()){state.seed=v;void reperform();}else seedInput.value=state.seed;}});
  const perfCard=h("details",{class:"ml-card ml-fold"},h("summary",{text:"Performance seed"}),
    h("div",{class:"ml-control"},seedInput),
    h("div",{class:"ml-two"},h("button",{class:"ml-btn",onclick:()=>{if(!dropNoteEdits())return;state.seed=adapter.newSeed();void reperform();}},"New performance"),
      h("button",{class:"ml-btn",onclick:()=>{if(!dropNoteEdits())return;state.seed=defaultSeed(state.track);void reperform();}},"Default")));
  const trackTools=h("div",{class:"ml-track-tools",popover:"auto",id:"ml-track-tools","aria-label":"Track tools"},markCard,changeCard,perfCard);
  trackTools.addEventListener("beforetoggle",e=>{if((e as ToggleEvent).newState==="open")syncTrackTools();});
  main.append(noteCard);
  const loading=h("div",{class:"ml-loading",text:"Performing…"});
  loading.hidden=true;
  root.append(top,tracksPane,main,trackTools,layerCard,shortcuts,setsPanel,loading);
  if(adapter.guidance?.length)root.append(guidance);

  // ---------- helpers ----------
  const light=()=>root.dataset.theme==="paper";
  function readPalette(){
    const css=getComputedStyle(root);
    for(const name of ["--melody","--bass","--drums","--pads","--text","--focus","--accent","--panel","--panel2","--bg","--muted","--sea"])palette[name]=css.getPropertyValue(name).trim();
  }
  const familyColour=(family:string)=>palette[FAMILY_COLOUR[family]??"--pads"]!;
  const barSeconds=()=>perf?.bar??2;
  const edited=()=>state.edits;
  const shiftOf=(layer:Layer<N>)=>layer.pitched?layerEdit(state.edits,layer.name).pitch+state.edits.transpose:0;
  const isTyping=(target:EventTarget|null)=>target instanceof HTMLElement&&["INPUT","TEXTAREA","SELECT"].includes(target.tagName)&&(target as HTMLInputElement).type!=="range";
  const barBeat=(seconds:number)=>{
    const bar=barSeconds(),n=Math.floor(seconds/bar),beat=Math.floor((seconds-n*bar)/(bar/(perf?.beats||4)));
    return `${n+1}.${beat+1}`;
  };
  function persist(){
    store.draft(state);
  }
  function scheduleDraw(){
    if(drawQueued||disposed)return;
    drawQueued=true;
    requestAnimationFrame(()=>{drawQueued=false;drawAll();positionOverlays();});
  }
  function measure(){
    const atFit=zoom<=minZoom*1.002;
    clipW=Math.max(200,rulerClip.clientWidth);
    if(perf){minZoom=Math.max(1,(clipW-6)/timeline());if(atFit&&view==="arrange"&&zoom!==minZoom)setZoom(minZoom,0);}
    fitLanes();
    if(dockActive()&&dock.clientWidth&&Math.abs(dock.clientWidth-dockWidth)>2)renderDock();
  }
  const zoomFromSlider=(v:number)=>minZoom*(MAX_ZOOM/minZoom)**(v/1000);
  const sliderFromZoom=(z:number)=>Math.round(1000*Math.log(z/minZoom)/Math.log(MAX_ZOOM/minZoom));

  // ---------- track list ----------
  function renderTracks(){
    const needle=search.value.trim().toLowerCase();
    list.replaceChildren(...adapter.tracks.filter(t=>t.name.toLowerCase().includes(needle)).map(track=>h("li",{},
      h("button",{"aria-current":String(track.id===info.id&&!!state),onclick:()=>setIndex<0?void openTrack(track.id):void playInOrder(adapter.tracks.indexOf(track))},
        h("b",{text:track.name}),h("span",{text:track.detail}),unsaved.has(track.id)?h("i",{class:"dot",title:"Edited, not saved yet"}):""))));
  }

  // ---------- note editing ----------
  function indexOriginals(notes:readonly N[]){
    origByLayer=new Map();origKey.clear();origOf.clear();keyOf.clear();origPeak.clear();
    const seen=new Map<string,number>();
    for(const note of notes){
      const name=note.layer||"other",base=`${name}@${note.time.toFixed(3)}:${note.pitch.toFixed(2)}`,n=seen.get(base)??0;
      seen.set(base,n+1);
      const key=n?`${base}#${n}`:base;
      origKey.set(note,key);origOf.set(key,note);
      let list=origByLayer.get(name);
      if(!list)origByLayer.set(name,list=[]);
      list.push(note);
      origPeak.set(name,Math.max(origPeak.get(name)??0,note.volume));
    }
  }
  function effectiveFor(name:string):N[]{
    const out:N[]=[],originals=origByLayer.get(name)??[];
    if(name===KIT)return out;
    const kit=state.edits.patterns[KIT];
    if(kit&&originals.length&&layers.find(l=>l.name===name)?.family==="Drums"&&!layers.find(l=>l.name===name)?.pitched){
      // The drum kit plays each drum's hits from the kit's patterns; this drum's own notes are set aside.
      const template=originals[0]!;
      for(const clip of kit.clips){
        const def=kit.patterns.find(d=>d.id===clip.pattern)??kit.patterns[0]!;
        def.notes.forEach((p,i)=>{
          if(p.voice!==name||p.t>=clip.length-1e-6)return;
          const note=voiceHit(adapter,state.edits,{...template,time:clip.at+p.t,pitch:p.pitch,duration:Math.min(p.duration,clip.length-p.t),volume:p.volume,...fades(p)} as N);
          keyOf.set(note,`${name}@kit:${clip.id}:${i}`);out.push(note);
        });
      }
      return out;
    }
    const pattern=state.edits.patterns[name];
    if(pattern&&originals.length){
      // A patterned row plays only its pattern, once per placement; the written notes are set aside.
      const template=originals[0]!;
      const transition=adapter.describe(template,name).family==="Transitions";
      for(const clip of pattern.clips){
        const def=pattern.patterns.find(d=>d.id===clip.pattern)??pattern.patterns[0]!;
        def.notes.forEach((p,i)=>{
          if(p.t>=clip.length-1e-6)return;
          const source=transition?strike(originals,p.pitch):template;
          const note={...source,time:clip.at+p.t,pitch:p.pitch,duration:Math.min(p.duration,clip.length-p.t),volume:p.volume,...fades(p)} as N;
          keyOf.set(note,`${name}@pat:${clip.id}:${i}`);out.push(note);
        });
      }
      return out;
    }
    for(const note of originals){
      const key=origKey.get(note)!,edit=state.edits.notes[key];
      if(!edit){keyOf.set(note,key);out.push(note);continue;}
      if(edit.del)continue;
      const next={...note,time:edit.time??note.time,pitch:edit.pitch??note.pitch,duration:edit.duration??note.duration,
        volume:note.volume*(edit.volume??1),...fades(edit)} as N;
      keyOf.set(next,key);out.push(next);
    }
    for(const added of state.edits.added){
      if(added.layer!==name||!originals.length)continue;
      const near=originals.reduce((best,n)=>Math.abs(n.time-added.time)<Math.abs(best.time-added.time)?n:best,originals[0]!);
      const note={...near,time:added.time,pitch:added.pitch,duration:added.duration,volume:added.volume,...fades(added)} as N;
      keyOf.set(note,"add:"+added.id);out.push(note);
    }
    return out;
  }
  function refreshLayer(name:string){
    const layer=layers.find(l=>l.name===name);
    if(!layer)return;
    if(layer.virtual){
      // The kit lane shows every drum's hits together (it is never played).
      const all=kitMembers().flatMap(l=>l.notes).sort((a,b)=>a.time-b.time);
      layer.notes=all;layer.starts=all.map(n=>n.time);layer.first=all[0]?.time??0;layer.maxDur=0;
      layer.peak=Math.max(0,...kitMembers().map(l=>origPeak.get(l.name)??l.peak));
      barPeaks.delete(name);barRuns.delete(name);
      const row=rows.get(name);if(row)row.active=-2;
      return;
    }
    const notes=effectiveFor(name).sort((a,b)=>a.time-b.time);
    layer.notes=notes;layer.starts=notes.map(n=>n.time);
    layer.lo=Infinity;layer.hi=-Infinity;layer.maxDur=0;layer.first=notes[0]?.time??0;
    for(const n of notes){
      if(layer.pitched){layer.lo=Math.min(layer.lo,n.pitch);layer.hi=Math.max(layer.hi,n.pitch);}
      layer.maxDur=Math.max(layer.maxDur,n.duration);
    }
    layer.peak=origPeak.get(name)??layer.peak;
    barPeaks.delete(name);barRuns.delete(name);
    const row=rows.get(name);
    if(row)row.active=-2;
    // A drum changed: the kit lane that shows them together follows (unless all are refreshed in turn anyway).
    if(!layer.pitched&&layer.family==="Drums"&&layers.some(l=>l.virtual)&&!refreshingKit){refreshingKit=true;refreshLayer(KIT);refreshingKit=false;}
  }
  let refreshingKit=false;
  /** Note edits belong to one performance; a new key or seed plays different notes, so they would no longer line up. */
  function dropNoteEdits(){
    if(!noteEditCount(state.edits))return true;
    if(!window.confirm("Changing the key or performance replaces the notes, so your hand-edited notes on this track will be cleared. Continue?"))return false;
    clearKitSettings();state.edits.notes={};state.edits.added=[];state.edits.patterns={};return true;
  }
  const origVolume=(key:string)=>origOf.get(key)?.volume??(origPeak.get(layerOfKey(key))??.1)*.6;
  const layerOfKey=(key:string)=>key.startsWith("add:")?state.edits.added.find(a=>"add:"+a.id===key)?.layer??"":key.slice(0,key.indexOf("@"));
  const snapUnit=()=>barSeconds()/(perf?.beats||4)/2;
  /** After a change: redraw, and (once settled) hand the notes to the player and save the draft. */
  function noteChanged(names:string[],settled:boolean){
    for(const name of names){
      if(name===KIT)for(const m of kitMembers())refreshLayer(m.name);
      refreshLayer(name);
    }
    if(names.includes(selected))renderPalette();
    if(settled){pushNotes();persist();}
    syncControls();syncNote();scheduleDraw();
  }
  function syncLength(relayout=true){
    if(!perf||!written)return;
    const span=songSpan(written,state.edits);
    songLength.textContent=span.bars+" bars";
    shorter.disabled=span.seconds<=span.required+1e-6;
    if(perf.seconds===span.seconds)return;
    // The player and editor share this performance, never the adapter's original.
    perf.seconds=span.seconds;perf.sections=span.sections;
    if(!relayout)return;
    if(loop&&loop.to>span.seconds){
      if(loop.from>=span.seconds){loop=undefined;looping=false;}
      else loop.to=span.seconds;
      applyLoop();
    }
    if(!player.playing)player.seek(player.position());
    const fit=zoom<=minZoom*1.002;
    minZoom=Math.max(1,(clipW-6)/timeline());
    setZoom(fit?minZoom:zoom,0);
    paint();
  }
  function extendSong(delta:number){
    if(!written||!perf)return;
    remember();
    const span=songSpan(written,state.edits);
    state.edits.songBars=changeSongBars(span,perf.bar,delta);
    noteChanged([],true);
    if(dockActive())syncDock();
    hscroll.scrollLeft=Math.max(0,perf.seconds*zoom-clipW*.8);
  }
  function pushNotes(){
    syncLength();
    player.setNotes(layers.filter(l=>!l.virtual).flatMap(l=>l.notes));
    if(preview&&dockActive())syncPreview(preview.name,preview.id);
  }
  function pausePattern(){
    patternFocus=false;
    patternPlayer.pause();
  }
  function toggleSong(){
    pausePattern();
    void player.toggle();
  }
  function togglePattern(){
    if(!preview)return;
    showSet(-1);
    player.pause();
    patternFocus=true;
    void patternPlayer.toggle();
  }
  function applyPatternLoop(){
    if(!preview)return;
    patternPlayer.setLoop(patternLoop?(patternRange??{from:0,to:preview.length}):undefined);
    dockTick?.();
  }
  function seekPattern(at:number){
    if(!preview)return;
    player.pause();patternFocus=true;
    if(patternLoop&&patternRange&&(at<patternRange.from||at>=patternRange.to)){
      patternRange=undefined;applyPatternLoop();
    }
    patternPlayer.seek(at);
    dockTick?.();
  }
  // Pattern time is always local, even for unplaced patterns and trimmed copies.
  function syncPreview(name:string,id:string){
    const def=defOf(name,id);
    if(!def||!perf)return;
    const same=preview?.name===name&&preview.id===id;
    const reset=!same||preview?.length!==def.length;
    const resume=patternPlayer.playing;
    const at=same?patternPlayer.position():0;
    if(reset){
      if(!same&&!player.playing)patternFocus=true;
      patternRange=undefined;
      preview={name,id,length:def.length};
      patternPlayer.load({...perf,seconds:def.length,sections:[],notes:[]});
      patternPlayer.setEdits(state.edits,false);
    }
    const layer=origByLayer.get(name),template=layer?.[0];
    const strikes=template&&adapter.describe(template,name).family==="Transitions"?layer:undefined;
    const notes:N[]=[];
    for(const p of def.notes){
      const base=name===KIT?origByLayer.get(p.voice??"")?.[0]:strikes?strike(strikes,p.pitch):template;
      if(!base||p.t>=def.length-1e-6)continue;
      const note={...base,time:p.t,pitch:p.pitch,duration:Math.min(p.duration,def.length-p.t),volume:p.volume,...fades(p)} as N;
      notes.push(name===KIT?voiceHit(adapter,state.edits,note):note);
    }
    patternPlayer.setNotes(notes);
    if(reset){
      applyPatternLoop();
      patternPlayer.seek(at<def.length?at:0);
      if(resume)void patternPlayer.play();
    }
  }
  const snapshot=(restoreMix=false)=>JSON.stringify({restoreMix,songBars:state.edits.songBars,n:state.edits.notes,a:state.edits.added,p:state.edits.patterns,
    lanes:state.edits.drumLanes,mix:Object.fromEntries(kitMembers().map(l=>[l.name,state.edits.layers[l.name]??null]))});
  function remember(restoreMix=false){undoStack.push(snapshot(restoreMix));if(undoStack.length>100)undoStack.shift();redoStack=[];syncNote();}
  function restore(text:string){
    const data=JSON.parse(text),changed=JSON.stringify(state.edits.drumLanes)!==JSON.stringify(data.lanes);
    state.edits.songBars=data.songBars;state.edits.notes=data.n;state.edits.added=data.a;state.edits.patterns=data.p??{};
    if(changed||data.restoreMix){
      for(const lane of kitMembers())delete state.edits.layers[lane.name];
      for(const id in data.mix)if(data.mix[id])state.edits.layers[id]=data.mix[id];
      state.edits.drumLanes=data.lanes;
      rebuildLanes();
    }
    if(selClip){
      const selectedClip=state.edits.patterns[selClip.layer]?.clips.find(c=>c.id===selClip!.id);
      if(selectedClip)editPat.set(selClip.layer,selectedClip.pattern);
      else selClip=undefined;
    }
    syncRowsPatterns();}
  function undo(){
    const last=undoStack.pop();
    if(!last)return;
    redoStack.push(snapshot(JSON.parse(last).restoreMix));restore(last);
    noteChanged(layers.map(l=>l.name),true);syncDock();
  }
  function redo(){
    const next=redoStack.pop();
    if(!next)return;
    undoStack.push(snapshot(JSON.parse(next).restoreMix));restore(next);
    noteChanged(layers.map(l=>l.name),true);syncDock();
  }
  /** Change one note. Values are absolute; only differences from the performed note are kept. */
  function setNote(key:string,change:NoteFades&{time?:number;pitch?:number;duration?:number;volume?:number}){
    if(key.startsWith("add:")){
      const added=state.edits.added.find(a=>"add:"+a.id===key);
      if(added)Object.assign(added,{...fades(change),...(change.fadeIn===0?{fadeIn:undefined}:{}),...(change.fadeOut===0?{fadeOut:undefined}:{}),...(change.time!==undefined&&{time:Math.max(0,change.time)}),...(change.pitch!==undefined&&{pitch:change.pitch}),
        ...(change.duration!==undefined&&{duration:Math.max(.02,change.duration)}),...(change.volume!==undefined&&{volume:Math.max(0,change.volume)})});
      return;
    }
    const base=origOf.get(key);
    if(!base)return;
    const edit={...state.edits.notes[key]};
    delete edit.del;
    for(const k of ["fadeIn","fadeOut"] as const)if(change[k]!==undefined){
      if(change[k])edit[k]=change[k];else delete edit[k];
    }
    if(change.time!==undefined){if(Math.abs(change.time-base.time)>1e-4)edit.time=Math.max(0,change.time);else delete edit.time;}
    if(change.pitch!==undefined){if(Math.abs(change.pitch-base.pitch)>1e-4)edit.pitch=change.pitch;else delete edit.pitch;}
    if(change.duration!==undefined){if(Math.abs(change.duration-base.duration)>1e-3)edit.duration=Math.max(.02,change.duration);else delete edit.duration;}
    if(change.volume!==undefined&&base.volume>0){
      const ratio=clamp(change.volume/base.volume,0,2);
      if(Math.abs(ratio-1)>.00001)edit.volume=ratio;else delete edit.volume;
    }
    if(Object.keys(edit).length)state.edits.notes[key]=edit;else delete state.edits.notes[key];
  }
  function removeNote(key:string){
    if(key.startsWith("add:"))state.edits.added=state.edits.added.filter(a=>"add:"+a.id!==key);
    else state.edits.notes[key]={...state.edits.notes[key],del:true};
  }
  function restoreNote(key:string){
    if(key.startsWith("add:"))state.edits.added=state.edits.added.filter(a=>"add:"+a.id!==key);
    else delete state.edits.notes[key];
  }
  const findNote=(key:string)=>{
    const layer=layers.find(l=>l.name===layerOfKey(key));
    const note=layer?.notes.find(n=>keyOf.get(n)===key);
    return layer&&note?{layer,note}:undefined;
  };
  function deleteSelected(){
    const found=selKey&&findNote(selKey);
    if(!found)return;
    remember();removeNote(selKey);const name=found.layer.name;selKey="";noteChanged([name],true);
  }
  /** Move the selected note by arrow keys: time by a snap step, pitch by a semitone. */
  function nudgeNote(dt:number,dp:number){
    const found=selKey&&findNote(selKey);
    if(!found)return;
    remember();
    const edit=state.edits.notes[selKey],base=origOf.get(selKey),added=state.edits.added.find(a=>"add:"+a.id===selKey);
    const time=(added?.time??edit?.time??base?.time??found.note.time)+dt,pitch=(added?.pitch??edit?.pitch??base?.pitch??found.note.pitch)+dp;
    if(found.layer.pitched)setNote(selKey,{time:Math.max(0,time),pitch});
    else{
      // Drum hits have no pitch: up and down make them louder or softer.
      const peak=origPeak.get(found.layer.name)||.1;
      setNote(selKey,{time:Math.max(0,time),volume:Math.max(.0005,found.note.volume+Math.sign(dp)*.1*peak)});
    }
    const key=selKey;noteChanged([found.layer.name],true);
    const again=findNote(key);if(again)void player.audition(again.note);
  }
  function addNoteAt(event:MouseEvent){
    const layer=layers.find(l=>l.name===selected);
    if(layer&&patternOf(layer.name)){showTip(event,`${labelOf(layer.name)} is a pattern`,"Edit it in Arrange: double-click one of its blocks.");return;}
    if(!perf||!layer||!layer.pitched||!layer.notes.length||!shown.has(layer.name)){showTip(event,"Pick a visible layer first","Switch a melody or bass layer on, then double-click to add a note.");return;}
    const rect=rollClip.getBoundingClientRect(),unit=snapUnit();
    const time=Math.max(0,Math.round(((sx+event.clientX-rect.left)/zoom)/unit)*unit);
    const row=range.hi-Math.floor((event.clientY-rect.top)/rowH),pitch=row-shiftOf(layer);
    const near=layer.notes.reduce((best,n)=>Math.abs(n.time-time)<Math.abs(best.time-time)?n:best,layer.notes[0]!);
    remember();
    const added={id:Math.random().toString(36).slice(2,9),layer:layer.name,time,pitch,duration:Math.max(unit*2,barSeconds()/(perf.beats||4)),
      volume:near.volume};
    state.edits.added.push(added);
    selKey="add:"+added.id;
    noteChanged([layer.name],true);
    const again=findNote(selKey);if(again)void player.audition(again.note);
  }
  function noteSummary(brief=false){
    const lines:string[]=[];
    const name=(layerPitch:number)=>noteName(layerPitch);
    if(brief){
      // For the panel: one line per row, counts instead of every note. (The saved file keeps the full detail for the agent.)
      const per=new Map<string,{moved:number;removed:number;added:number}>();
      const row=(layer:string)=>{let r=per.get(layer);if(!r)per.set(layer,r={moved:0,removed:0,added:0});return r;};
      for(const [key,edit] of Object.entries(state.edits.notes)){const base=origOf.get(key);if(base){const r=row(base.layer??"");if(edit.del)r.removed++;else r.moved++;}}
      for(const a of state.edits.added)row(a.layer).added++;
      for(const [layer,r] of per){
        if(state.edits.patterns[layer])continue;
        const parts=[r.moved&&`${r.moved} changed`,r.removed&&`${r.removed} removed`,r.added&&`${r.added} added`].filter(Boolean);
        lines.push(`${layer}: ${parts.join(", ")}`);
      }
      for(const [layer,p] of Object.entries(state.edits.patterns))
        lines.push(`${layer}: ${p.patterns.length} pattern${p.patterns.length===1?"":"s"}, ${p.clips.length} blocks`);
      return lines;
    }
    for(const [key,edit] of Object.entries(state.edits.notes)){
      const base=origOf.get(key);
      if(!base)continue;
      const where=`${base.layer} bar ${barBeat(base.time)} (${name(base.pitch)})`;
      if(edit.del){lines.push(`${where}: removed`);continue;}
      const parts:string[]=[];
      if(edit.time!==undefined)parts.push(`moved to bar ${barBeat(edit.time)}`);
      if(edit.pitch!==undefined)parts.push(`pitch → ${name(edit.pitch)}`);
      if(edit.duration!==undefined)parts.push(`length ${base.duration.toFixed(2)} → ${edit.duration.toFixed(2)} s`);
      if(edit.volume!==undefined)parts.push(`volume ${Math.round(edit.volume*100)}%`);
      lines.push(`${where}: ${parts.join(", ")}`);
    }
    for(const [layer,p] of Object.entries(state.edits.patterns)){
      lines.push(`${layer}: PATTERN MODE, the row's written notes are replaced by ${p.patterns.length} pattern${p.patterns.length===1?"":"s"} placed ${p.clips.length}× in total`);
      for(const def of p.patterns){
        const bars=Math.round(def.length/barSeconds()*100)/100,at=p.clips.filter(c=>c.pattern===def.id).sort((a,b)=>a.at-b.at).map(c=>barBeat(c.at));
        lines.push(`  ${layer} ${def.name}: ${bars} bar${bars===1?"":"s"}, ${def.notes.length} notes (${def.notes.slice(0,12).map(n=>`${noteName(n.pitch)}@${n.t.toFixed(2)}s`).join(" ")}), `
          +`placed at bars ${at.slice(0,24).join(", ")}${at.length>24?", …":""}`);
      }
    }
    for(const a of state.edits.added)lines.push(`${a.layer}: ADDED ${name(a.pitch)} at bar ${barBeat(a.time)}, ${a.duration.toFixed(2)} s`);
    return lines.slice(0,80);
  }

  // ---------- patterns ----------
  // A row can be turned into one pattern, placed as clips on the timeline. Editing the pattern changes every clip.
  const patternOf=(name:string)=>state?.edits.patterns[name];
  const newId=()=>Math.random().toString(36).slice(2,9);
  const beatSeconds=()=>barSeconds()/(perf?.beats||4);
  /** Names for patterns, from the section of the track where each is first heard ("Opening", "Groove", "Lift"; a repeat gets "2", "3"). */
  function namesByUse(firstTimes:number[]):string[]{
    const used=new Map<string,number>();
    return firstTimes.map(t=>{
      const base=perf?.sections.find(s=>t>=s.from-1e-3&&t<s.until-1e-3)?.name??"Pattern";
      const n=(used.get(base)??0)+1;used.set(base,n);
      return n===1?base:`${base} ${n}`;
    });
  }
  /** Patterns still called "Pattern 3" and the like get the same section names. */
  function nameDefaults(){
    for(const p of Object.values(state.edits.patterns)){
      // Saved patterns are put in the order the track first uses them (ids stay, so every placement keeps its pattern).
      const used=(d:PatternDef)=>Math.min(...p.clips.filter(c=>c.pattern===d.id).map(c=>c.at),Infinity);
      p.patterns.sort((a,b)=>used(a)-used(b));
      const defs=p.patterns.filter(d=>/^Pattern \d+$/.test(d.name));
      if(!defs.length)continue;
      const first=(d:PatternDef)=>Math.min(...p.clips.filter(c=>c.pattern===d.id).map(c=>c.at),Infinity);
      const ordered=[...defs].sort((a,b)=>first(a)-first(b)),names=namesByUse(ordered.map(first).map(t=>Number.isFinite(t)?t:0));
      const taken=new Set(p.patterns.filter(d=>!defs.includes(d)).map(d=>d.name));
      ordered.forEach((d,i)=>{let name=names[i]!,k=2;while(taken.has(name))name=`${names[i]} ${k++}`;taken.add(name);d.name=name;});
    }
  }
  const syncRowsPatterns=()=>{for(const name of rows.keys())syncRow(name);syncGroupRows();};
  /** Phrases of a row. A row that would come out as dozens of tiny blocks (a steady shake, say) is cut into four-bar blocks instead. */
  function blocksOf(layer:Layer<N>){
    // A pickup stays on its own bar even if a long song has many pickups.
    if(layer.family==="Transitions"){
      const bar=barSeconds(),bars=new Set(layer.notes.map(n=>Math.floor((n.time+1e-6)/bar)));
      return [...bars].sort((a,b)=>a-b).map(i=>({from:i*bar,to:(i+1)*bar}));
    }
    const raw=blocksRaw(layer);
    if(raw.length<=24)return raw;
    const bar=barSeconds(),seen=new Set<number>();
    for(const n of layer.notes)seen.add(Math.floor(n.time/(bar*4)));
    return [...seen].sort((a,b)=>a-b).map(c=>({from:c*bar*4,to:(c+1)*bar*4}));
  }
  function blocksRaw(layer:Layer<N>){
    const bar=barSeconds(),out:{from:number;to:number}[]=[],ns=layer.notes;
    if(!ns.length)return out;
    if(!layer.pitched){
      // Drums are cut into four-bar phrases, so a row has a handful of patterns rather than one per bar.
      let last=-1;
      for(const n of ns){const b=Math.floor(n.time/(bar*4));if(b!==last){out.push({from:b*bar*4,to:(b+1)*bar*4});last=b;}}
      return out;
    }
    let i=0;
    while(i<ns.length){
      let end=ns[i]!.time+ns[i]!.duration,j=i+1;
      while(j<ns.length&&ns[j]!.time-end<bar*1.25){end=Math.max(end,ns[j]!.time+ns[j]!.duration);j++;}
      const from=Math.floor(ns[i]!.time/bar+1e-6)*bar,to=Math.max(from+bar,Math.ceil(end/bar-1e-6)*bar);
      if(to-from>bar*8){
        const seen=new Set<number>();
        for(let k=i;k<j;k++)seen.add(Math.floor(ns[k]!.time/(bar*4)));
        for(const c of [...seen].sort((a,b)=>a-b))out.push({from:c*bar*4,to:(c+1)*bar*4});
      }else out.push({from,to});
      i=j;
    }
    return out;
  }
  /** Switch a row to pattern mode: its phrases are sorted into patterns (those playing the same notes share one). */
  function makePattern(name:string,quiet=false){
    const layer=layers.find(l=>l.name===name);
    if(!layer||layer.virtual||!layer.notes.length||patternOf(name))return false;
    // Blocks that play the same notes share a pattern, so the row keeps its shape: Pattern 1 is the most common, then 2, 3 …
    const blocks=blocksOf(layer),clusters:{sig:Set<string>;def:PatternDef;count:number;first:number}[]=[];
    const members=blocks.map(b=>{
      const ns=layer.notes.filter(n=>n.time>=b.from-1e-6&&n.time<b.to-1e-6);
      // Drum hits are compared on a sixteenth grid and by what is struck, so human feel does not make every phrase "different".
      const grid=barSeconds()/16;
      return {b,ns,sig:new Set(ns.map(n=>layer.pitched||layer.family==="Transitions"?
        `${Math.round((n.time-b.from)*100)}:${Math.round(n.pitch)}`:`${Math.round((n.time-b.from)/grid)}`))};
    });
    const key=(s:Set<string>)=>[...s].sort().join(",");
    const byKey=new Map<string,typeof clusters[number]>();
    members.forEach((m,i)=>{
      const k=key(m.sig);let c=byKey.get(k);
      if(!c){
        c={sig:m.sig,count:0,first:i,def:{id:newId(),name:"",length:m.b.to-m.b.from,notes:m.ns.map(n=>({t:Math.max(0,n.time-m.b.from),pitch:n.pitch,duration:n.duration,volume:n.volume,...fades(n)}))}};
        byKey.set(k,c);clusters.push(c);
      }
      c.count++;c.def.length=Math.max(c.def.length,m.b.to-m.b.from);
    });
    clusters.sort((a,b)=>b.count-a.count||a.first-b.first);
    const kept=clusters.slice(0,layer.family==="Transitions"?clusters.length:layer.pitched?8:3).sort((a,b)=>a.first-b.first);
    const whole=barSeconds();
    const names=namesByUse(kept.map(c=>members[c.first]!.b.from));
    kept.forEach((c,i)=>{
      c.def.name=names[i]!;
      // Lengths are whole bars (tempo rounding can leave 3.98 of 4).
      const bars=Math.round(c.def.length/whole);
      if(bars>=1&&Math.abs(c.def.length-bars*whole)<whole*.06)c.def.length=bars*whole;
    });
    const pick=(sig:Set<string>)=>{
      const exact=byKey.get(key(sig));
      if(exact&&kept.includes(exact))return exact;
      return kept.reduce((best,c)=>{let shared=0;for(const x of sig)if(c.sig.has(x))shared++;const s=shared/(sig.size+c.sig.size-shared||1);return s>best.s?{c,s}:best;},{c:kept[0]!,s:-1}).c;
    };
    const clips=members.map((m,k)=>{
      const c=pick(m.sig);
      return {id:newId(),at:m.b.from,length:Math.min(c.def.length,(members[k+1]?.b.from??Infinity)-m.b.from),pattern:c.def.id};
    }).filter(c=>c.length>=beatSeconds()-1e-6);
    if(!quiet)remember();
    state.edits.patterns[name]={patterns:kept.map(c=>c.def),clips};
    editPat.set(name,kept[0]!.def.id);
    for(const key of Object.keys(state.edits.notes))if(key.startsWith(name+"@"))delete state.edits.notes[key];
    state.edits.added=state.edits.added.filter(a=>a.layer!==name);
    selKey="";selClip=undefined;
    if(quiet){refreshLayer(name);return true;}
    noteChanged([name],true);syncRowsPatterns();
    return true;
  }
  /**
   * Turn the drums into one kit: four-bar stretches of the whole kit are sorted into a few patterns (a hit is a drum and a place on
   * the sixteenth grid), and the patterns are placed on one lane. `source` is where the hits come from: the written notes (when
   * a track opens) or what you hear now (when you switch the drums back to Patterns).
   */
  function makeKit(quiet=false,source:"written"|"heard"="heard"){
    const members=kitMembers();
    if(members.length<2||kitOn())return false;
    const bar=barSeconds(),span=bar*4,grid=bar/16,whole=bar;
    const chunks=new Map<number,{voice:string;n:N}[]>();
    for(const l of members){
      for(const n of source==="written"?origByLayer.get(l.name)??[]:l.notes){
        const c=Math.floor((n.time+1e-6)/span);let list=chunks.get(c);
        if(!list)chunks.set(c,list=[]);
        list.push({voice:l.name,n});
      }
    }
    if(!chunks.size)return false;
    type Cluster={sig:Set<string>;def:PatternDef;count:number;first:number};
    const key=(s:Set<string>)=>[...s].sort().join(",");
    const items=[...chunks.keys()].sort((a,b)=>a-b).map(c=>{
      const from=c*span,hits=chunks.get(c)!;
      return {from,hits,sig:new Set(hits.map(x=>`${x.voice}:${Math.round((x.n.time-from)/grid)}`))};
    });
    const byKey=new Map<string,Cluster>(),clusters:Cluster[]=[];
    items.forEach((m,i)=>{
      const k=key(m.sig);let c=byKey.get(k);
      if(!c){
        c={sig:m.sig,count:0,first:i,def:{id:newId(),name:"",length:span,
          notes:m.hits.map(x=>({t:Math.max(0,x.n.time-m.from),pitch:x.n.pitch,duration:x.n.duration,volume:x.n.volume,...fades(x.n),voice:x.voice}))}};
        byKey.set(k,c);clusters.push(c);
      }
      c.count++;
    });
    clusters.sort((a,b)=>b.count-a.count||a.first-b.first);
    // A kit gets a handful of patterns: the commonest first, and a stretch that is mostly the same as one already kept is folded into it
    // (an ornament or a fill on top of the same beat does not make a new pattern). Distinct grooves, sparse and busy, each keep their own.
    const overlap=(a:Set<string>,b:Set<string>)=>{let s=0;for(const x of a)if(b.has(x))s++;return s/(a.size+b.size-s||1);};
    const kept:Cluster[]=[];
    for(const c of clusters){
      if(kept.length>=6)break;
      if(kept.every(k=>overlap(k.sig,c.sig)<.6))kept.push(c);
    }
    // Numbered in the order the track uses them: Pattern 1 is the first heard, then 2, and so on.
    kept.sort((a,b)=>a.first-b.first);
    const names=namesByUse(kept.map(c=>items[c.first]!.from));
    kept.forEach((c,i)=>{c.def.name=names[i]!;c.def.length=Math.round(span/whole)*whole;});
    const pick=(sig:Set<string>)=>{
      const exact=byKey.get(key(sig));
      if(exact&&kept.includes(exact))return exact;
      // The closest kept pattern by overlap against the whole of both (a sparse stretch must not land on a busy pattern that merely contains it).
      return kept.reduce((best,c)=>{let shared=0;for(const x of sig)if(c.sig.has(x))shared++;const s=shared/(sig.size+c.sig.size-shared||1);return s>best.s?{c,s}:best;},{c:kept[0]!,s:-1}).c;
    };
    const clips=items.map((m,k)=>({id:newId(),at:m.from,length:Math.min(span,(items[k+1]?.from??Infinity)-m.from),pattern:pick(m.sig).def.id}))
      .filter(c=>c.length>=beatSeconds()-1e-6);
    if(!quiet)remember();
    // The drums' own patterns and hand edits give way to the kit.
    for(const l of members){
      delete state.edits.patterns[l.name];editPat.delete(l.name);
      for(const k of Object.keys(state.edits.notes))if(k.startsWith(l.name+"@"))delete state.edits.notes[k];
    }
    state.edits.added=state.edits.added.filter(a=>!members.some(m=>m.name===a.layer));
    state.edits.patterns[KIT]={patterns:kept.map(c=>c.def),clips};
    editPat.set(KIT,kept[0]!.def.id);delete state.drumsFree;
    selKey="";selClip=undefined;
    if(quiet){for(const l of members)refreshLayer(l.name);return true;}
    noteChanged([KIT],true);syncRowsPatterns();select(KIT);syncDock();
    return true;
  }
  /** Throw the kit's patterns away and make them again from the written drums, with the current rules (few patterns, in order of use, named). */
  function rebuildKit(){
    if(!kitOn())return;
    if(!window.confirm("Rebuild the drum kit's patterns from the written drums? Any hits you have edited in the kit are lost (Ctrl+Z undoes it)."))return;
    remember();
    delete state.edits.patterns[KIT];editPat.delete(KIT);
    for(const l of kitMembers()){
      for(const k of Object.keys(state.edits.notes))if(k.startsWith(l.name+"@"))delete state.edits.notes[k];
      refreshLayer(l.name);
    }
    state.edits.added=state.edits.added.filter(a=>!kitMembers().some(m=>m.name===a.layer));
    for(const l of kitMembers())refreshLayer(l.name);
    makeKit(true,"written");
    nameDefaults();noteChanged([KIT],true);syncRowsPatterns();syncDock();
  }
  const clipAt=(name:string,t:number)=>[...(patternOf(name)?.clips??[])].reverse().find(c=>t>=c.at&&t<c.at+c.length);
  const defOf=(name:string,id?:string)=>{const p=patternOf(name);return p?(p.patterns.find(d=>d.id===id)??p.patterns[0]):undefined;};
  /** Put a chosen pattern on a row at a time, making room: placements that start inside it go, and one running into it is cut short. */
  function placeDef(name:string,defId:string,at:number){
    const p=patternOf(name),def=p?.patterns.find(d=>d.id===defId);
    if(!p||!def)return;
    remember();
    at=Math.max(0,at);
    p.clips=p.clips.filter(c=>!(c.at>=at-1e-6&&c.at<at+def.length-1e-6));
    for(const c of p.clips)if(c.at<at&&c.at+c.length>at+1e-6)c.length=at-c.at;
    const clip={id:newId(),at,length:def.length,pattern:def.id};
    p.clips.push(clip);p.clips.sort((a,b)=>a.at-b.at);
    selClip={layer:name,id:clip.id};editPat.set(name,def.id);
    noteChanged([name],true);renderPalette();
  }
  /** A small picture of a pattern's hits, for the palette. */
  function previewOf(layer:Layer<N>,def:PatternDef,colour:string){
    const w=64,h2=24,canvas=h("canvas",{width:String(w*2),height:String(h2*2)}) as HTMLCanvasElement,ctx=canvas.getContext("2d")!;
    canvas.style.width=w+"px";canvas.style.height=h2+"px";ctx.scale(2,2);ctx.fillStyle=colour;
    const voices=layer.virtual?kitMembers().map(l=>l.name):[],top=Math.max(...def.notes.map(n=>n.volume),1e-6);
    let lo=Infinity,hi=-Infinity;
    for(const n of def.notes){lo=Math.min(lo,n.pitch);hi=Math.max(hi,n.pitch);}
    for(const n of def.notes){
      const x=2+n.t/Math.max(def.length,1e-6)*(w-4);
      if(layer.virtual){const lane=(h2-4)/voices.length;ctx.globalAlpha=.5+.5*Math.min(1,n.volume/top);ctx.fillRect(Math.round(x),2+Math.max(0,voices.indexOf(n.voice??""))*lane,2,Math.max(1.5,lane-.5));}
      else if(layer.pitched){const y=hi>lo?2+(1-(n.pitch-lo)/(hi-lo))*(h2-7):h2/2-1.5;ctx.globalAlpha=.9;ctx.fillRect(Math.round(x),y,Math.max(2,n.duration/def.length*(w-4)),3);}
      else{const tall=3+Math.min(1,n.volume/top)*(h2-8);ctx.globalAlpha=.9;ctx.fillRect(Math.round(x),(h2-tall)/2,1.5,tall);}
    }
    return canvas;
  }
  function renderPalette(){
    const name=selected,p=patternOf(name),layer=layers.find(l=>l.name===name);
    const show=view==="arrange"&&!!p&&!!layer;
    stage.dataset.palette=String(show);
    patBar.replaceChildren();
    if(!show||!p||!layer)return;
    if(paletteLayer!==name){brushOn=false;paletteLayer=name;}
    const current=editPat.get(name)??p.patterns[0]!.id;
    patBar.append(h("button",{class:"ml-layer-menu",text:`${labelOf(name)} ▾`,title:"Layer settings",onclick:()=>showLayer(name)}),
      ...p.patterns.map((d,i)=>{
        const chip=h("button",{class:"ml-pchip",draggable:"true","aria-pressed":String(brushOn&&d.id===current),"data-cur":String(d.id===current),
          title:`${d.name} (${p.clips.filter(c=>c.pattern===d.id).length} placed). Drag onto the row to place it, or click to pick it and then click bars to stamp it. With a block selected, click to swap it.`,
          onclick:()=>{
            const picked=selClip?.layer===name?p.clips.find(c=>c.id===selClip!.id):undefined;
            editPat.set(name,d.id);
            if(picked){remember();picked.pattern=d.id;picked.length=d.length;noteChanged([name],true);}
            else brushOn=!(brushOn&&d.id===current);
            renderPalette();scheduleDraw();
          }},previewOf(layer,d,layer.colour),h("b",{text:String(i+1)}),h("span",{class:"ml-pname",text:d.name}));
        chip.addEventListener("dragstart",event=>{editPat.set(name,d.id);event.dataTransfer?.setData("text/plain",`pattern:${name}:${d.id}`);if(event.dataTransfer)event.dataTransfer.effectAllowed="copy";});
        return chip;
      }),
      h("span",{class:"ml-pal-hint",text:brushOn?"Click a bar to place it · Esc to stop":"Drag onto the row · or click one, then click bars"}));
  }
  function addClip(name:string,at:number){
    const p=patternOf(name),def=defOf(name,editPat.get(name));
    if(!p||!def)return;
    remember();
    const clip={id:newId(),at:Math.max(0,at),length:def.length,pattern:def.id};
    p.clips.push(clip);selClip={layer:name,id:clip.id};
    noteChanged([name],true);
    if(dockActive())renderDock();
  }
  function deleteClip(){
    if(!selClip)return;
    const p=patternOf(selClip.layer);
    if(!p)return;
    remember();
    p.clips=p.clips.filter(c=>c.id!==selClip!.id);
    const name=selClip.layer;selClip=undefined;
    noteChanged([name],true);
  }
  function patternPress(event:PointerEvent,layer:Layer<N>,clip:HTMLElement){
    if(event.button!==0)return;
    const armed=brushOn&&paletteLayer===layer.name&&selected===layer.name;
    select(layer.name);
    const rect=clip.getBoundingClientRect(),x=event.clientX-rect.left,found=clipAt(layer.name,(sx+x)/zoom);
    selKey="";
    if(!found&&armed){
      // The picked pattern is stamped on the bar that was clicked.
      const bar=barSeconds();placeDef(layer.name,editPat.get(layer.name)??patternOf(layer.name)!.patterns[0]!.id,Math.floor((sx+x)/zoom/bar+1e-6)*bar);
      return;
    }
    if(!found){selClip=undefined;syncNote();scheduleDraw();seekClient(event.clientX,clip);return;}
    selClip={layer:layer.name,id:found.id};editPat.set(layer.name,found.pattern);
    const edge=(found.at+found.length)*zoom-sx-x<8&&found.length*zoom>20;
    clipDrag={layer:layer.name,id:found.id,mode:edge?"size":"move",x0:event.clientX,at0:found.at,len0:found.length,moved:false,lane:clip};
    clip.setPointerCapture(event.pointerId);
    syncNote();scheduleDraw();
  }
  function patternMove(event:PointerEvent,layer:Layer<N>,clip:HTMLElement){
    const d=clipDrag;
    if(d){
      if(!d.moved&&Math.abs(event.clientX-d.x0)<4)return;
      const p=patternOf(d.layer),c=p?.clips.find(k=>k.id===d.id);
      if(!p||!c)return;
      if(!d.moved){remember();d.moved=true;clip.style.cursor=d.mode==="size"?"ew-resize":"grabbing";}
      // Blocks snap to bars (Shift: beats, Alt: free), and show what they'll land on.
      const unit=event.altKey?.01:event.shiftKey?beatSeconds():barSeconds(),dx=(event.clientX-d.x0)/zoom,snap=(v:number)=>Math.round(v/unit)*unit;
      if(d.mode==="move")c.at=Math.max(0,snap(d.at0+dx));
      else{
        const full=defOf(d.layer,c.pattern)?.length??c.length;
        c.length=clamp(snap(d.len0+dx),Math.min(full,Math.max(unit,.05)),full);
        c.trim=c.length<full-1e-6?c.length:0;
      }
      noteChanged([d.layer],false);
      showTip(event,`${labelOf(d.layer)} pattern`,d.mode==="move"?`bar ${barBeat(c.at)}`:`${(c.length/barSeconds()).toFixed(2)} bars`);
      return;
    }
    const rect=clip.getBoundingClientRect(),x=event.clientX-rect.left,found=clipAt(layer.name,(sx+x)/zoom);
    clip.style.cursor=!found?"crosshair":(found.at+found.length)*zoom-sx-x<8&&found.length*zoom>20?"ew-resize":"grab";
    if(found)showTip(event,`${labelOf(layer.name)} pattern`,`bar ${barBeat(found.at)} · ${(found.length/barSeconds()).toFixed(2)} bars · double-click to edit · Delete removes`);
    else tip.hidden=true;
  }
  function patternDouble(event:MouseEvent,layer:Layer<N>,clip:HTMLElement){
    const rect=clip.getBoundingClientRect(),t=(sx+event.clientX-rect.left)/zoom,found=clipAt(layer.name,t);
    if(found){editPat.set(layer.name,found.pattern);openEditor(layer.name);return;}
    const def=defOf(layer.name,editPat.get(layer.name));
    if(def)addClip(layer.name,Math.round((t-def.length/2)/barSeconds())*barSeconds());
  }
  function endClipDrag(){
    const d=clipDrag;
    clipDrag=undefined;
    if(!d)return;
    d.lane.style.cursor="";tip.hidden=true;
    if(d.moved){
      // A moved block makes room like a placed one: blocks it lands on are replaced, and one running into it is cut short.
      const p=patternOf(d.layer),c=p?.clips.find(k=>k.id===d.id);
      if(p&&c&&d.mode==="move"){
        p.clips=p.clips.filter(k=>k.id===c.id||!(k.at>=c.at-1e-6&&k.at<c.at+c.length-1e-6));
        for(const k of p.clips)if(k.id!==c.id&&k.at<c.at&&k.at+k.length>c.at+1e-6)k.length=c.at-k.at;
        p.clips.sort((a,b)=>a.at-b.at);
      }
      noteChanged([d.layer],true);
    }
  }
  /** Boxes around each placement, so the pattern reads as one object whatever the zoom. */
  function drawClips(ctx:CanvasRenderingContext2D,layer:Layer<N>,H:number,on:boolean){
    const p=patternOf(layer.name);
    if(!p)return;
    const t0=sx/zoom,t1=(sx+clipW)/zoom;
    let before:typeof p.clips[number]|undefined;
    for(const c of p.clips){
      const run=before&&before.pattern===c.pattern&&Math.abs(before.at+before.length-c.at)<1e-3;before=c;
      if(c.at+c.length<t0||c.at>t1)continue;
      const x=c.at*zoom-sx,w=Math.max(4,c.length*zoom),picked=selClip?.layer===layer.name&&selClip.id===c.id;
      // On drum rows the most common pattern recedes and every variation stands out, so a row reads as a rhythm of changes.
      const index=Math.max(0,p.patterns.findIndex(d=>d.id===c.pattern)),quiet=!layer.pitched&&index===0;
      ctx.globalAlpha=on?(picked?.26:quiet?.07:layer.pitched?.1:.24):.04;ctx.fillStyle=layer.colour;ctx.beginPath();ctx.roundRect(x+.5,4,w-1,H-8,3);ctx.fill();
      ctx.globalAlpha=on?(picked?1:quiet?.28:.5):.15;ctx.strokeStyle=picked?"#ffffff":layer.colour;ctx.lineWidth=picked?1.5:1;ctx.stroke();
      // A header strip along the top of the block carries the pattern's number and name, on its own line above the hits.
      const head=H>=30&&w>=18?11:0,y0=4+head+(head?1:0),hitsH=H-4-y0-1;
      if(head){
        ctx.globalAlpha=on?(picked?.5:run?.14:.26):.08;ctx.fillStyle=layer.colour;ctx.beginPath();ctx.roundRect(x+.5,4,w-1,head,[3,3,0,0]);ctx.fill();
        // A repeat of the block just before keeps its strip but drops the words, so runs stay calm.
        if(!(run&&!picked)){
          const name=p.patterns[index]?.name??"",named=name&&!/^Pattern \d+$/.test(name);
          // The words stick to the left edge of the view while the block runs past it, like a sticky header.
          const lx=Math.max(x+5,Math.min(5,x+w-40));
          ctx.save();ctx.beginPath();ctx.rect(x+2,4,w-4,head);ctx.clip();
          ctx.globalAlpha=on?(picked?1:.9):.3;ctx.fillStyle=picked?"#ffffff":"#e9e4d6";ctx.font="600 8px system-ui";ctx.textBaseline="middle";
          ctx.fillText(w>=60&&named?`${index+1} · ${name}`:String(index+1),lx,4+head/2+.5);
          ctx.restore();
        }
      }
      if(!layer.pitched&&w>=16){
        // The pattern's hits as ticks across the block: its rhythm at a glance.
        const def=p.patterns[index]!,top=Math.max(...def.notes.map(n=>n.volume),1e-6);
        ctx.fillStyle=layer.colour;
        const voices=layer.virtual?kitMembers().map(l=>l.name):[],lane=hitsH/Math.max(1,voices.length);
        for(const n of def.notes){
          if(layer.virtual){
            // On the kit each drum has its own line inside the block, like a drum machine seen from far away.
            const nx=x+4+(n.t/Math.max(def.length,1e-6))*(w-8),vi=Math.max(0,voices.indexOf(n.voice??""));
            ctx.globalAlpha=on?(quiet?.55:.95):.15;ctx.fillRect(Math.round(nx),Math.round(y0+vi*lane),w>120?2:1,Math.max(2,Math.round(lane-1)));
            continue;
          }
          // Short ticks, taller for louder hits, centred under the header: small marks that stay readable from far out.
          const nx=x+4+(n.t/Math.max(def.length,1e-6))*(w-8),tall=2+Math.min(1,n.volume/top)*Math.min(hitsH-2,10);
          ctx.globalAlpha=on?(quiet?.5:.95):.15;ctx.fillRect(Math.round(nx),Math.round(y0+(hitsH-tall)/2),1,Math.round(tall));
        }
      }
      if(picked&&w>20){ctx.globalAlpha=.9;ctx.fillStyle="#ffffff";ctx.fillRect(x+w-5,y0+hitsH/2-7,3,14);}
    }
    ctx.globalAlpha=1;
  }

  // ---------- the pattern editor: the Piano roll view for a row in pattern mode ----------
  const dockActive=()=>view==="roll"&&!!patternOf(selected);
  const dockMemory=new WeakMap<PatternDef,{left:number;top:number;note?:PatternDef["notes"][number]}>();
  let saveDock:undefined|(()=>void);
  function rememberDock(){saveDock?.();saveDock=undefined;}
  /** Show the pattern editor for a row. */
  function openEditor(name:string){
    select(name);view="roll";localStorage.setItem("emeris-lab-view","roll");syncView();
  }
  function syncDock(){
    rememberDock();
    refreshTones=undefined;
    if(preview?.name!==selected||!patternOf(selected)){
      pausePattern();preview=undefined;
    }else if(!dockActive()){
      // Arrange handles Space itself. Retain the last active player for the return trip.
      patternPlayer.pause();
    }
    stage.dataset.pat=String(dockActive());
    dockTick=undefined;dockKey=undefined;dockMark=undefined;
    if(dockActive())renderDock();else dock.replaceChildren();
  }
  function clearKitSettings(){
    for(const lane of state.edits.drumLanes??[])if(lane.id.startsWith("drum-"))delete state.edits.layers[lane.id];
    delete state.edits.drumLanes;
  }
  const drumId=()=>"drum-"+newId();
  function createKit(){
    const sound=adapter.drums?.sounds[0];
    if(!perf||!sound||kitMembers().length)return;
    remember();
    const id=newId(),bar=barSeconds(),at=Math.floor(player.position()/bar)*bar;
    state.edits.drumLanes=[{id:drumId(),sound:sound.id,tune:0,name:presetName(sound.id)}];
    state.edits.patterns[KIT]={patterns:[{id,name:"Beat",length:bar*4,notes:[]}],
      clips:[{id:newId(),at,pattern:id,length:bar*4}]};
    collapsed.delete("Drums");rebuildLanes();noteChanged([KIT],true);openEditor(KIT);
  }
  function drumEditor(bank:DrumBank<N>){
    const lanes:DrumLane[]=state.edits.drumLanes?.map(l=>({...l}))??kitMembers().map(l=>({
      id:l.name,name:labelOf(l.name),sound:l.voice,tune:0
    }));
    const copy=()=>lanes.map(l=>({...l}));
    const rebuild=(next:DrumLane[])=>{
      state.edits.drumLanes=next;
      rebuildLanes();noteChanged([KIT],true);syncDock();
    };
    const previewSound=(lane:DrumLane)=>{
      const base=origByLayer.get(lane.id)?.[0]??bank.template(lane.id);
      const note=bank.voice({...base,time:0,duration:.65,volume:origPeak.get(lane.id)??base.volume},lane);
      void player.audition(note,true);
    };
    return kitControls({
      project:adapter.id,sounds:bank.sounds,lanes,preview:previewSound,soloToggle,
      mix:id=>layerEdit(state.edits,id),patch:patchLayer,
      update:(lane,hear=true)=>{
        remember();state.edits.drumLanes=copy();noteChanged([KIT],true);
        if(hear&&!player.playing&&!patternPlayer.playing)previewSound(lane);
      },
      add:sound=>{
        remember();
        const lane={id:drumId(),name:presetName(sound),sound,tune:0};
        rebuild([...copy(),lane]);
        const scroll=dock.querySelector(".ml-pe-scroll");if(scroll)scroll.scrollTop=scroll.scrollHeight;
        previewSound(lane);
      },
      remove:id=>{
        const row=state.edits.patterns[KIT]!;
        const count=row.patterns.reduce((sum,d)=>sum+d.notes.concat(d.tail??[]).filter(n=>n.voice===id).length,0);
        if(count&&!confirm(`Remove ${lanes.find(l=>l.id===id)?.name} and ${count} hits across this track’s patterns? Ctrl+Z restores them.`))return;
        remember();removeHits(row,id);delete state.edits.layers[id];
        rebuild(copy().filter(l=>l.id!==id));
      },
      apply:preset=>{
        remember(true);
        const next=mergeKit(lanes,preset,drumId);
        for(const [id,volume] of next.volumes)state.edits.layers[id]=clampLayer({...layerEdit(state.edits,id),volume});
        rebuild(next.lanes);
      }
    });
  }
  function renderDock(){
    rememberDock();
    dock.replaceChildren();dockTick=undefined;dockKey=undefined;
    const name=selected,layer=layers.find(l=>l.name===name),pattern=patternOf(name);
    if(!layer||!pattern||!perf)return;
    const defId=pattern.patterns.some(d=>d.id===editPat.get(name))?editPat.get(name)!:
      pattern.clips.find(c=>c.id===selClip?.id&&selClip.layer===name)?.pattern??
      clipAt(name,player.position())?.pattern??pattern.patterns[0]!.id;
    editPat.set(name,defId);
    const def=pattern.patterns.find(d=>d.id===defId)!;
    syncPreview(name,defId);
    const kit=name===KIT,voices=kit?kitMembers().map(l=>l.name):[];
    const controlsKit=kit&&adapter.drums?drumEditor(adapter.drums):undefined;
    const pitched=layer.pitched,len=def.length,unit=kit?beatSeconds()/4:snapUnit(),beat=beatSeconds(),bar=barSeconds();
    const notes=def.notes;
    const peak=(kit?Math.max(0,...voices.map(v=>origPeak.get(v)??0)):origPeak.get(name))||layer.peak||.1;
    /** The loudest a given hit is allowed to be: in the kit each drum has its own scale. */
    const peakOf=(n:{voice?:string})=>(kit?origPeak.get(n.voice??""):undefined)||peak;
    dockWidth=dock.clientWidth;
    const grid=()=>divisions?beat/divisions:0;
    const minNote=Math.min(.04,beat/12);
    const placeTime=(value:number,free:boolean)=>free||!divisions?value:Math.round(value/grid())*grid();
    const selection:RollSelection={sel:-1};
    const canvas=h("canvas",{class:"ml-pe-canvas"});
    const timebar=h("canvas",{class:"ml-pe-ruler",role:"slider",tabindex:"0","aria-label":"Pattern position","aria-valuemin":"0","aria-valuemax":len,
      title:"Click to seek in this pattern. Drag to loop a passage. Home returns to the start."});
    const keys=h("canvas",{class:"ml-pe-keys",title:"Click to hear a pitch. Gold marks home. Soft green lines match the bass or sustained parts."});
    const surface=h("div",{class:"ml-pe-surface"},canvas,...(pitched?[keys]:[]));
    if(controlsKit)surface.append(controlsKit.rack);
    const wrap=h("div",{class:"ml-pe-scroll"},timebar,surface);
    const memory=dockMemory.get(def);
    if(memory?.note)selection.sel=notes.indexOf(memory.note);
    saveDock=()=>dockMemory.set(def,{left:wrap.scrollLeft,top:wrap.scrollTop,note:notes[selection.sel]});
    const playPattern=h("button",{class:"ml-btn ml-pe-play",text:"▶ Play pattern",title:"Play or pause this pattern on its own",onclick:togglePattern});
    const resetPattern=h("button",{class:"ml-btn",text:"|◀","aria-label":"Return to pattern start",title:"Return to the start of the pattern or loop",
      onclick:()=>seekPattern(patternLoop&&patternRange?patternRange.from:0)});
    const loopPattern=h("button",{class:"ml-btn ml-pe-loop",text:"Loop pattern",title:"Repeat this pattern or the passage selected on its ruler",
      onclick:()=>{patternLoop=!patternLoop;applyPatternLoop();}});
    const clearLoop=h("button",{class:"ml-btn",text:"Full pattern",title:"Clear the selected loop range",onclick:()=>{patternRange=undefined;applyPatternLoop();}});
    const readout=h("output",{class:"ml-pe-time",title:"Pattern bar and beat"});
    const snapSelect=h("select",{"aria-label":"Pattern snap",title:"Magnetic snap. Shift for fine movement, Alt to bypass the grid.",
      onchange:()=>{divisions=Number(snapSelect.value);draw();}},
      ...[[2,"1/8"],[4,"1/16"],[8,"1/32"],[16,"1/64"],[3,"Triplets"],[0,"Free"]].map(([value,text])=>h("option",{value,text})));
    snapSelect.value=String(divisions);
    const transport=h("div",{class:"ml-pe-line ml-pe-transport",role:"group","aria-label":"Pattern playback"},
      resetPattern,playPattern,loopPattern,clearLoop,readout,h("span",{class:"ml-gap"}),
      h("label",{},"Snap ",snapSelect));
    const localBeat=(time:number)=>1+Math.floor(time/beat+1e-6)%(perf?.beats||4);
    const timeLabel=(time:number)=>(1+Math.floor(time/bar+1e-6))+"."+localBeat(time);
    let dragRange:LoopRange|undefined;
    const info=h("span",{class:"ml-pe-info"});
    const commit=()=>{sync();noteChanged([name],true);};
    const used=pattern.clips.filter(c=>c.pattern===defId).sort((a,b)=>a.at-b.at);
    const placed=used.find(c=>selClip?.layer===name&&selClip.id===c.id);
    const target=placed??used.find(c=>player.position()>=c.at&&player.position()<c.at+c.length)??used[0];
    const contextTones=()=>!target||!pitched?[]:layers.flatMap(other=>{
      const mix=layerEdit(state.edits,other.name);
      if(other===layer||!other.pitched||(!other.sustained&&other.family!=="Bass")||
        !audible(state.edits,other.name)||!mix.volume)return [];
      return sharedTones(other.notes,target.at,Math.min(len,target.length),shiftOf(other),mix.length);
    });
    let tones=contextTones();
    refreshTones=()=>{tones=contextTones();controlsKit?.sync();};
    const scaleSteps=perf.scale?.steps;
    const sync=()=>{info.textContent=used.length>1?`Linked ×${used.length}`:used.length?"Single placement":"Unplaced";info.title="Edits change every linked placement";};
    const field=(type:"t"|"duration",label:string)=>{
      const input=h("input",{type:"number",step:"0.01",disabled:true,"aria-label":label+" in beats",
        title:type==="t"?"Beat from the beginning of this pattern, starting at 1":"Note length in beats"});
      input.addEventListener("keydown",event=>{
        event.stopPropagation();
        if(event.key==="Escape"){input.value="";input.blur();draw();}
        if(event.key==="Enter")input.blur();
      });
      input.addEventListener("change",()=>{
        const n=notes[selection.sel],value=input.valueAsNumber;
        if(n&&Number.isFinite(value)){
          remember();
          if(type==="t")n.t=clamp((value-1)*beat,0,Math.max(0,len-n.duration));
          else n.duration=clamp(value*beat,minNote,len-n.t);
          commit();
        }
        input.value=n?String(+(n[type]/beat+(type==="t"?1:0)).toFixed(4)):"";
        draw();
      });
      return {input,label:h("label",{},label+" ",input)};
    };
    const startAt=field("t","Start"),duration=field("duration","Length");
    const noteTiming=h("div",{class:"ml-pe-timing"},startAt.label,pitched?duration.label:"",h("span",{text:"beats"}));
    let syncVol=()=>{};
    const draw=()=>{
      syncVol();
      const songTime=player.position(),active=used.find(c=>songTime>=c.at&&songTime<c.at+c.length);
      const pos=patternPlayer.position(),x=Math.round(layout.noteX(pos));
      const sounding=patternPlayer.playing?pos:player.playing&&active?songTime-active.at:-1;
      drawPatternRoll({
        layout,selection,notes,canvas,keys,timebar,palette,colour:layer.colour,
        shift:shiftOf(layer),home:tonic()+state.edits.transpose,scaleSteps,tones,
        peakOf,labelOf,muted:v=>!audible(edited(),v),bar,beats:perf?.beats||4,divisions,localBeat,
        region:dragRange??patternRange,loopActive:patternLoop||!!dragRange,sounding,position:pos,
        songPosition:active&&(player.playing||!patternFocus)?songTime-active.at:undefined,
        showPattern:patternFocus||patternPlayer.playing
      });
      const playing=patternPlayer.playing;
      if(playPattern.getAttribute("aria-pressed")!==String(playing)){
        playPattern.textContent=playing?"Ⅱ Pause pattern":"▶ Play pattern";playPattern.setAttribute("aria-pressed",String(playing));
      }
      loopPattern.setAttribute("aria-pressed",String(patternLoop));
      clearLoop.hidden=!patternRange;
      readout.textContent="Bar "+timeLabel(pos);
      timebar.setAttribute("aria-valuenow",pos.toFixed(3));
      timebar.setAttribute("aria-valuetext","Bar "+timeLabel(pos));
      if(playing&&!selection.drag&&!dragRange&&(x<wrap.scrollLeft+layout.LAB||x>wrap.scrollLeft+wrap.clientWidth-3))
        wrap.scrollLeft=Math.max(0,x-layout.LAB-32);
    };
    const audition=(n:NoteFades&{pitch:number;duration:number;volume:number;voice?:string})=>{
      const source=origByLayer.get(kit?n.voice??"":name);
      const base=source&&layer.family==="Transitions"?strike(source,n.pitch):source?.[0];
      if(base&&!patternPlayer.playing){
        const note={...base,time:0,pitch:n.pitch,duration:n.duration,volume:n.volume,...fades(n)} as N;
        void player.audition(kit?voiceHit(adapter,state.edits,note):note);
      }
    };

    // ---- header: row, pattern, length, play ----
    // Navigation is read-only. Placing another block is an explicit action.
    const total=perf.seconds;
    const strip=h("div",{class:"ml-pe-strip",title:"Choose a placement to edit it. Click empty space to seek in the song."});
    strip.style.setProperty("--phrase",8*bar/total*100+"%");
    const blocks=new Map<HTMLButtonElement,{at:number;length:number}>();
    for(const c of pattern.clips){
      const k=Math.max(0,pattern.patterns.findIndex(d=>d.id===c.pattern));
      const b=h("button",{class:"ml-pe-clip","aria-pressed":String(c===target),"aria-label":(pattern.patterns[k]?.name??"Pattern")+" at bar "+barBeat(c.at),
        "data-cur":String(c.pattern===defId),text:String(k+1),title:`${pattern.patterns[k]?.name??""} at bar ${barBeat(c.at)}. Click to select it.`,
        onclick:(e:Event)=>{e.stopPropagation();selClip={layer:name,id:c.id};editPat.set(name,c.pattern);renderDock();}});
      b.style.left=c.at/total*100+"%";b.style.width=Math.max(.4,c.length/total*100)+"%";
      strip.append(b);blocks.set(b,c);
    }
    // The song marker stays independent of local pattern playback.
    const mark=h("i",{class:"ml-pe-mark"});strip.append(mark);
    dockMark=()=>{
      const at=player.position();
      mark.style.left=clamp(at/total,0,1)*100+"%";
      for(const [b,c] of blocks){
        const live=String(player.playing&&at>=c.at&&at<c.at+c.length);
        if(b.dataset.live!==live)b.dataset.live=live;
      }
    };dockMark();
    strip.addEventListener("click",event=>{
      const r=strip.getBoundingClientRect();
      pausePattern();player.seek(clamp((event.clientX-r.left)/r.width,0,1)*total);paint();
    });
    const removePlacement=h("button",{class:"ml-btn ml-danger",text:"Remove block",disabled:!placed,title:"Remove the selected block from the row (Delete)",
      onclick:()=>{deleteClip();renderDock();}});
    const addDef=()=>{
      remember();
      const copy={...structuredClone(def),id:newId(),name:`Pattern ${pattern.patterns.length+1}`};
      selClip=undefined;
      pattern.patterns.push(copy);editPat.set(name,copy.id);noteChanged([name],true);renderDock();
    };
    const dropDef=()=>{
      if(pattern.patterns.length<2)return;
      remember();
      const rest=pattern.patterns.filter(d=>d.id!==defId);
      for(const c of pattern.clips)if(c.pattern===defId){c.pattern=rest[0]!.id;c.length=Math.min(c.length,rest[0]!.length);delete c.trim;}
      pattern.patterns=rest;editPat.set(name,rest[0]!.id);noteChanged([name],true);renderDock();
    };
    const bars=Math.round(len/bar*100)/100;
    const editBlock=(edit:()=>void)=>{
      const linked=target&&looping&&loop&&Math.abs(loop.from-target.at)<1e-6&&Math.abs(loop.to-target.at-target.length)<1e-6;
      remember();edit();
      if(linked&&target){loop={from:target.at,to:target.at+target.length};applyLoop();}
      noteChanged([name],true);renderDock();
    };
    const setBars=(value:number)=>{
      if(!Number.isFinite(value))return;
      const next=clamp(Math.round(value*2)/2,.5,32)*bar;
      if(Math.abs(next-len)>1e-6)editBlock(()=>resizePattern(pattern,def,next,Infinity));
    };
    const defChips=pattern.patterns.map(d=>h("button",{class:"ml-lchip","aria-pressed":String(d.id===defId),
      title:`${pattern.clips.filter(c=>c.pattern===d.id).length} placement(s). Select a block in Arrange and click a pattern to swap it.`,
      onclick:()=>{
        if(d.id===defId)return;
        editPat.set(name,d.id);
        const at=pattern.clips.find(c=>c.pattern===d.id);
        selClip=at?{layer:name,id:at.id}:undefined;renderDock();
      }},`${pattern.patterns.indexOf(d)+1} · ${d.name}`));
    // Rename the pattern being edited; the name shows on its chip here and in the Arrange palette.
    const rename=h("input",{class:"ml-pe-rename",type:"text",value:def.name,maxlength:"40","aria-label":"Pattern name",title:"Name this pattern",
      onchange:()=>{const next=rename.value.trim().slice(0,40);if(next&&next!==def.name){remember();def.name=next;persist();renderDock();renderPalette();}else rename.value=def.name;}}) as HTMLInputElement;
    rename.addEventListener("keydown",event=>{event.stopPropagation();if(event.key==="Enter")rename.blur();});
    // Audition the selected placement in context, defaulting to the first.
    const inSong=h("button",{class:"ml-btn",text:"Loop in song",disabled:!used.length,
      title:target?"Loop this placement with the whole track playing":"Place this pattern on the row first",onclick:()=>{
      const at=target;
      if(!at)return;
      pausePattern();loop={from:at.at,to:at.at+at.length};looping=true;applyLoop();player.seek(at.at);void player.play();
    }});
    const count=h("input",{type:"number",min:.5,max:32,step:.5,value:bars,"aria-label":"Pattern length in bars",title:"Enter a length in bars, including half bars"});
    count.addEventListener("keydown",e=>{
      e.stopPropagation();
      if(e.key==="Escape"){count.value=String(bars);count.blur();}
      if(e.key==="Enter")count.blur();
    });
    count.addEventListener("change",()=>{setBars(count.valueAsNumber);count.value=String(bars);});
    const step=(dir:number)=>h("button",{text:dir<0?"−":"+","aria-label":dir<0?"Shorten pattern":"Extend pattern",
      disabled:dir<0?bars<=.5:bars>=32,title:"One bar · Shift for half a bar",
      onclick:(e:MouseEvent)=>setBars(bars+dir*(e.shiftKey||bars===.5?.5:1))});
    const lenStepper=h("div",{class:"ml-length",role:"group","aria-label":"Pattern length"},
      step(-1),count,step(1),...[1,2,4,8,16].map(v=>h("button",{text:String(v),"aria-pressed":String(v===bars),
        title:`Set pattern to ${v} bar${v===1?"":"s"}`,onclick:()=>setBars(v)})));
    const move=(direction:number)=>h("button",{text:direction<0?"‹":"›",title:"Move this placement one bar · Shift for four",
      "aria-label":direction<0?"Move placement earlier":"Move placement later",disabled:!target,
      onclick:(e:MouseEvent)=>{
        if(!target)return;
        const at=target.at+direction*bar*(e.shiftKey?4:1);
        if(!canPlace(pattern,target,at,Infinity)){position.textContent="No space";return;}
        editBlock(()=>{target.at=Math.max(0,at);selClip={layer:name,id:target.id};});
      }});
    const position=h("output",{text:target?"Bar "+(1+Math.floor(target.at/bar+1e-6)):"Unplaced"});
    const timing=h("span",{class:"ml-place-step"},move(-1),position,move(1));
    if(target){
      const section=perf.sections.find(s=>target.at>=s.from-1e-6&&target.at<s.until-1e-6);
      const phase=Math.floor((target.at-(section?.from??0))/bar+1e-6)%8;
      timing.title=`${section?.name??"Song"} · bar ${phase+1} of 8 · ${Math.round(target.length/bar*100)/100} bars placed`;
    }
    const limited=used.filter(c=>c.length<len-1e-6).length;
    const status=[def.tail?.length?`${def.tail.length} hidden`:"",limited?`${limited} shortened`:""].filter(Boolean).join(" · ");
    removePlacement.hidden=!placed;removePlacement.textContent="Remove";
    const quiet=(text:string,title:string,onclick:()=>void,extra="")=>h("button",{class:"ml-pe-q"+extra,text,title,"aria-label":title,onclick});
    const unique=quiet("Make unique","Give this placement its own copy. Other repeats stay unchanged.",()=>{
      if(!target||used.length<2)return;
      rememberDock();remember();
      const copy=detachPlacement(pattern,target,newId());
      if(!copy)return;
      const saved=dockMemory.get(def);
      if(saved)dockMemory.set(copy,{...saved,note:saved.note?copy.notes[notes.indexOf(saved.note)]:undefined});
      selClip={layer:name,id:target.id};editPat.set(name,copy.id);
      noteChanged([name],true);renderDock();
    }," ml-unique");
    unique.hidden=used.length<2;
    const head=h("div",{class:"ml-pe-head"},
      h("div",{class:"ml-pe-line ml-placement"},h("button",{class:"ml-pe-name ml-layer-menu",text:labelOf(name)+" ▾",title:"Layer settings",onclick:()=>showLayer(name)}),strip,timing,
        quiet("+ Here","Put a copy of this pattern on the row at the playhead's bar",()=>addClip(name,Math.floor(player.position()/bar)*bar)),
        removePlacement),
      h("div",{class:"ml-pe-line"},h("small",{text:"Pattern"}),h("div",{class:"ml-def-tabs"},...defChips),info,unique,rename,
        quiet("+","Copy this pattern into a new one to vary it",addDef,""),
        pattern.patterns.length>1?quiet("×",`Delete ${def.name}`,dropDef," ml-pe-del"):""),
      h("div",{class:"ml-pe-line ml-bar-line"},h("small",{text:"Bars"}),lenStepper,noteTiming,
        h("span",{class:"ml-limit",text:status,title:"Extend to recover hidden notes. Blocks stop at neighbouring placements or manual trims."}),
        h("span",{class:"ml-gap"}),controlsKit?.tools??"",kit&&!state.edits.drumLanes?quiet("↺ Rebuild","Rebuild the kit's patterns from the written drums",rebuildKit):""));
    const help=h("p",{class:"ml-pe-help",text:pitched
      ?"Click a pitch to listen · Gold marks home · Green lines echo the backing · Double-click to add"
      :kit?"Click to toggle · Drag for timing or level · Alt for free timing · Lane controls affect the whole song"
      :"Double-click to add · Drag horizontally to move or vertically for volume · Shift for precision · Alt for free timing"});
    dock.style.setProperty("--c",layer.colour);
    // Volume: one slider for the picked note, one for the whole pattern. Both act on the pattern, so every placement follows.
    const topOf=(n?:{voice?:string})=>peakOf(n??{})*1.6;
    const controls=precision(100,(change,settled)=>{
      const n=notes[selection.sel];if(!n)return;
      if(change.volume!==undefined)change.volume*=topOf(n);
      Object.assign(n,change);
      draw();if(settled){commit();if(!player.playing&&!patternPlayer.playing)audition(n);}
    });
    const noteRange=h("input",{type:"range",min:0,max:100,step:.1,value:60,"aria-label":"Volume of the selected note",disabled:true});
    const allOut=h("output",{text:"100%"}),allRange=h("input",{type:"range",min:"30",max:"170",value:"100","aria-label":"Level of the whole pattern"}) as HTMLInputElement;
    let base:number[]|undefined,remembered=false;
    syncVol=()=>{
      const n=selection.sel>=0?notes[selection.sel]:undefined;
      const level=n?n.volume/topOf(n):0;
      controls.sync(n,level);
      for(const [input,value] of [[startAt.input,n?1+n.t/beat:0],[duration.input,n?n.duration/beat:0]] as const){
        input.disabled=!n;
        if(input!==document.activeElement)input.value=n?String(+value.toFixed(4)):"";
      }
      noteRange.disabled=!n;showRange(noteRange,level*100);
    };
    noteRange.addEventListener("input",()=>{
      const n=selection.sel>=0?notes[selection.sel]:undefined;if(!n)return;
      if(!remembered){remember();remembered=true;}
      n.volume=Number(noteRange.value)/100*topOf(n);draw();
    });
    noteRange.addEventListener("change",()=>{remembered=false;sync();commit();});
    allRange.addEventListener("pointerdown",()=>{base=notes.map(n=>n.volume);});
    allRange.addEventListener("input",()=>{
      base??=notes.map(n=>n.volume);
      if(!remembered){remember();remembered=true;}
      const f=Number(allRange.value)/100;
      notes.forEach((n,i)=>{n.volume=Math.min(topOf(n),base![i]!*f);});
      allOut.textContent=allRange.value+"%";draw();syncVol();
    });
    allRange.addEventListener("change",()=>{remembered=false;base=undefined;showRange(allRange,100);allOut.textContent="100%";sync();commit();});
    controls.row.firstElementChild!.insertBefore(noteRange,controls.row.querySelector("input"));
    showRange(allRange,100);
    const levels=h("div",{class:"ml-pe-levels"},
      controls.row,
      h("label",{},h("span",{text:"Whole pattern"}),allRange,allOut));
    transport.insertBefore(inSong,transport.querySelector(".ml-gap"));
    dock.append(head,transport,wrap,levels,help);
    const tabs=head.querySelector<HTMLElement>(".ml-def-tabs")!,activeTab=defChips.find(b=>b.getAttribute("aria-pressed")==="true");
    if(activeTab)tabs.scrollLeft=Math.max(0,activeTab.offsetLeft-tabs.offsetLeft+activeTab.offsetWidth-tabs.clientWidth);
    const layout=rollLayout({notes,voices,kit,pitched,len,beat,unit,peak,dockWidth,room:wrap.clientHeight-30,controls:!!controlsKit,grid});
    if(controlsKit){
      const labels=h("div",{class:"ml-kit-labels"},...["","Sound","Tune","Level","M","Solo",""].map(text=>h("span",{text})));
      labels.style.width=layout.LAB+"px";wrap.prepend(labels);
      controlsKit.rack.style.width=layout.LAB+"px";
      controlsKit.rack.style.setProperty("--lane-height",layout.laneH+"px");
    }
    bindRuler(timebar,layout,{
      placeTime,seekPattern,position:()=>patternPlayer.position(),
      start:()=>patternLoop&&patternRange?patternRange.from:0,
      preview:range=>{dragRange=range;draw();},
      loop:range=>{patternRange=range;patternLoop=true;applyPatternLoop();seekPattern(range.from);}
    });
    dockKey=bindNotes(canvas,keys,layout,def,selection,{
      grid,placeTime,draw,remember,commit,audition,peakOf,defaultPitch:layer.notes[0]?.pitch??0,
      message:text=>{info.textContent=text;},
      focus:()=>{if(!player.playing)patternFocus=true;},
      mute:v=>patchLayer(v,{mute:!layerEdit(state.edits,v).mute}),
      hit:(voice,t)=>{
        const source=origByLayer.get(voice)??[];
        return {t,voice,pitch:source[0]?.pitch??0,volume:(origPeak.get(voice)||peak)*.7,
          duration:Math.max(.05,Math.min(...source.slice(0,20).map(o=>o.duration),.2))};
      }
    });
    dockTick=draw;
    sync();draw();
    // Start on the notes: bring the pattern's highest pitch into view.
    if(memory){wrap.scrollLeft=memory.left;wrap.scrollTop=memory.top;}
    else if(pitched&&notes.length){wrap.scrollTop=Math.max(0,layout.rowY(Math.max(...notes.map(n=>n.pitch)))-30);}
  }

  // ---------- building ----------
  function groupLayers(perfNow:LabPerformance<N>){
    const map=new Map<string,Layer<N>>();
    for(const note of perfNow.notes){
      const name=note.layer||"other";
      let layer=map.get(name);
      if(!layer){
        const shape=adapter.describe(note,name);
        layer={name,family:patternFamily(shape.family,name,state.edits),voice:shape.voice,notes:[],starts:[],pitched:shape.pitched,sustained:shape.sustained,
          lo:Infinity,hi:-Infinity,peak:0,first:note.time,maxDur:0,colour:"",height:30,base:30};
        map.set(name,layer);
      }
      layer.notes.push(note);
      layer.first=Math.min(layer.first,note.time);
      if(layer.pitched){layer.lo=Math.min(layer.lo,note.pitch);layer.hi=Math.max(layer.hi,note.pitch);}
      layer.peak=Math.max(layer.peak,note.volume);
      layer.maxDur=Math.max(layer.maxDur,note.duration);
    }
    for(const layer of map.values()){
      layer.notes.sort((a,b)=>a.time-b.time);
      layer.starts=layer.notes.map(n=>n.time);
      layer.base=layer.height=layer.family==="Melody"?46:layer.family==="Drums"?38:34;
    }
    const drums=[...map.values()].filter(l=>!l.pitched&&l.family==="Drums");
    if(drums.length>=2||drums.length&&kitOn()){
      // The kit lane: stands for every drum, and sorts to the top of the drums.
      map.set(KIT,{name:KIT,family:"Drums",voice:`${drums.length} lanes`,notes:[],starts:[],pitched:false,sustained:false,lo:Infinity,hi:-Infinity,
        peak:0,first:-1,maxDur:0,colour:"",height:64,base:64,virtual:true});
    }
    const order=[...new Set([...FAMILIES,...[...map.values()].map(l=>l.family)])];
    return [...map.values()].sort((a,b)=>order.indexOf(a.family)-order.indexOf(b.family)||a.first-b.first||a.name.localeCompare(b.name));
  }
  function recolour(){
    let i=0;
    for(const layer of layers)layer.colour=layer.pitched?layerColour(i++,light()):familyColour(layer.family);
    for(const row of rows.values())row.el.style.setProperty("--c",row.layer.colour);
    buildChips();
  }

  function buildRows(){
    rowsList.replaceChildren();rows=new Map();groupParts.length=0;
    const addRow=(layer:Layer<N>)=>{
      const canvas=h("canvas");
      const clip=h("div",{class:"ml-clip"},canvas);
      clip.addEventListener("pointerdown",event=>lanePress(event,layer,clip));
      clip.addEventListener("pointermove",event=>laneMove(event,layer,clip));
      clip.addEventListener("pointerup",()=>endDrag());
      clip.addEventListener("pointercancel",()=>endDrag());
      clip.addEventListener("dblclick",event=>laneAdd(event,layer,clip));
      // A pattern dragged from the palette lands on the bar it is dropped on.
      clip.addEventListener("dragover",event=>{if(event.dataTransfer?.types.includes("text/plain")&&patternOf(layer.name)){event.preventDefault();}});
      clip.addEventListener("drop",event=>{
        const [kind,row,id]=(event.dataTransfer?.getData("text/plain")??"").split(":");
        if(kind!=="pattern"||row!==layer.name||!id)return;
        event.preventDefault();
        const bar=barSeconds(),t=(sx+event.clientX-clip.getBoundingClientRect().left)/zoom;
        placeDef(row,id,Math.floor(t/bar+1e-6)*bar);
      });
      clip.addEventListener("pointerleave",()=>{if(!drag)tip.hidden=true;});
      const led=h("button",{class:"led","aria-label":`Mute ${labelOf(layer.name)}`,onclick:()=>patchLayer(layer.name,{mute:!rowEdit(layer.name).mute})}) as HTMLElement;
      const name=h("button",{class:"name",onclick:()=>layer.virtual?openEditor(layer.name):select(layer.name,true),title:`${labelOf(layer.name)} · ${layer.voice} · ${layer.notes.length} notes`},labelOf(layer.name),h("small",{text:layer.voice}));
      name.title+=" · Right-click for layer settings";
      name.addEventListener("contextmenu",e=>{e.preventDefault();showLayer(layer.name);});
      const mute=h("button",{class:"ml-tog","data-k":"mute",text:"M","aria-pressed":"false",title:`Mute ${labelOf(layer.name)}`,onclick:()=>patchLayer(layer.name,{mute:!rowEdit(layer.name).mute})});
      const solo=soloToggle(`Solo ${labelOf(layer.name)}`,()=>patchLayer(layer.name,{solo:!rowEdit(layer.name).solo}));
      // Every row is patterns now; this tag only marks the row (hidden by the stylesheet).
      const pat=h("button",{class:"ml-tog ml-pat","aria-pressed":"false",text:"Pat",tabindex:"-1"}) as HTMLButtonElement;
      // A slim volume line under the name: drag to set this row's level, double-click to return to 100%.
      const vol=h("input",{class:"ml-rowvol",type:"range",step:.1,min:"0",max:"200",value:"100","aria-label":`${labelOf(layer.name)} volume`,title:"Row volume (double-click for 100%)",
        oninput:()=>patchLayer(layer.name,{volume:Number(vol.value)/100}),
        ondblclick:()=>patchLayer(layer.name,{volume:1})}) as HTMLInputElement;
      const el=h("div",{class:"ml-row","data-layer":layer.name},h("div",{class:"ml-lhead"},led,name,pat,mute,solo,vol),clip);
      el.style.height=layer.height+"px";
      rowsList.append(el);
      rows.set(layer.name,{vol,layer,el,canvas,clip,led,mute,solo,name,pat,active:-2});
    };
    if(adapter.drums&&!kitMembers().length)rowsList.append(h("button",{class:"ml-btn ml-add-kit",text:"+ Drum kit",title:"Add a blank rhythm at the current bar",onclick:createKit}));
    for(const fam of new Set(layers.map(l=>l.family))){
      const members=layers.filter(l=>l.family===fam),real=members.filter(l=>!l.virtual);
      const count=h("small",{});
      const toggle=h("button",{class:"ml-group-fold",onclick:()=>{
        if(collapsed.has(fam))collapsed.delete(fam);else collapsed.add(fam);
        localStorage.setItem("emeris-lab-folded",[...collapsed].join("|"));syncGroupRows();
      }},h("span",{text:fam}),count);
      const groupMute=h("button",{class:"ml-tog","data-k":"mute","aria-pressed":"false",text:"M",title:`Mute all ${fam.toLowerCase()}`,onclick:()=>{
        const on=!real.every(l=>layerEdit(state.edits,l.name).mute);for(const l of real)patchLayer(l.name,{mute:on});}});
      const groupSolo=soloToggle(`Solo all ${fam.toLowerCase()}`,()=>{
        const on=!real.every(l=>layerEdit(state.edits,l.name).solo);for(const l of real)patchLayer(l.name,{solo:on});});
      const group=h("div",{class:"ml-group","data-family":fam},toggle,groupMute,groupSolo);
      groupParts.push({el:group,mute:groupMute,solo:groupSolo,real,members,toggle,count,fam});
      group.style.setProperty("--c",familyColour(fam));
      rowsList.append(group);
      for(const layer of members)addRow(layer);
    }
    recolour();syncRows();syncGroupRows();
  }
  /** Stretch lanes to use spare vertical room, up to about double their natural height. */
  function fitLanes(){
    if(view!=="arrange"||!rows.size)return;
    const shown=[...rows.values()].filter(r=>!r.el.hidden);
    const natural=shown.reduce((sum,r)=>sum+r.layer.base,0)+groupParts.length*22;
    // Too tall for the screen: every lane shrinks together (down to a readable floor) so the whole track fits without scrolling.
    // Spare height goes to the melody rows; drums and the rest only stretch a little, so they stay tidy strips.
    const factor=clamp((rowsV.clientHeight-4)/Math.max(1,natural),.55,1.7);
    for(const r of shown){
      const floor=r.layer.virtual?44:30;
      const next=Math.max(floor,Math.round(r.layer.base*(factor<1||r.layer.family==="Melody"?factor:Math.min(factor,1.25))));
      if(r.layer.height!==next){r.layer.height=next;r.el.style.height=next+"px";}
    }
  }
  function syncGroupRows(){
    for(const {members,fam,toggle,count} of groupParts){
      const open=!collapsed.has(fam);
      const visible=arrangeRows(members,kitOn());
      for(const layer of members)rows.get(layer.name)!.el.hidden=!open||!visible.includes(layer);
      count.textContent=String(visible.length);
      toggle.setAttribute("aria-expanded",String(open));
      toggle.title=`${open?"Hide":"Show"} ${fam} · ${visible.length} ${visible.length===1?"row":"rows"}`;
    }
    fitLanes();scheduleDraw();
  }

  function buildChips(){
    chips.replaceChildren(...layers.filter(l=>l.pitched).map(layer=>{
      // One control per layer: click to show or hide it. The layer you are editing carries a pencil;
      // click any note in the roll to edit that note's layer, or turn a layer on to start editing it.
      const chip=h("button",{class:"ml-lchip","aria-pressed":String(shown.has(layer.name)),
        title:`${labelOf(layer.name)}: click to show or hide · double-click or Shift-click to show only this layer`,
        onclick:(event:MouseEvent)=>toggleShown(layer.name,event.shiftKey)},h("i"),h("span",{class:"ml-pen",text:"✎"}),labelOf(layer.name));
      chip.addEventListener("dblclick",()=>toggleShown(layer.name,true));
      chip.style.setProperty("--c",layer.colour);
      chip.dataset.layer=layer.name;
      return chip;
    }));
  }
  /** Show or hide a layer in the roll. Nothing moves: the roll's range, scroll and zoom stay put. */
  function toggleShown(name:string,only:boolean){
    if(only)shown=new Set([name]);
    else if(shown.has(name))shown.delete(name);
    else shown.add(name);
    if(shown.has(name)&&selected!==name)select(name);
    else if(!shown.has(selected)){const next=layers.find(l=>l.pitched&&shown.has(l.name));if(next)select(next.name);}
    selKey="";
    syncChips();syncNote();scheduleDraw();
  }
  function syncChips(){
    for(const chip of chips.querySelectorAll<HTMLElement>(".ml-lchip")){
      const name=chip.dataset.layer!;
      chip.setAttribute("aria-pressed",String(shown.has(name)));chip.dataset.current=String(name===selected&&shown.has(name));
    }
  }

  function buildRoll(){
    if(!perf)return;
    const height=(range.hi-range.lo+1)*rowH;
    keysCanvas.style.height=height+"px";rollClip.style.height=height+"px";
    drawKeys();
  }

  function computeRange(){
    let lo=Infinity,hi=-Infinity;
    for(const layer of layers)if(layer.pitched&&layer.notes.length){lo=Math.min(lo,layer.lo);hi=Math.max(hi,layer.hi);}
    if(!Number.isFinite(lo)){lo=48;hi=84;}
    range={lo:Math.floor(lo)-6,hi:Math.ceil(hi)+6};
  }
  /** Full range, or (when Fit is on) just the layers shown now, with a little room. Only runs when you press Fit. */
  function applyRange(){
    if(fitted){
      let lo=Infinity,hi=-Infinity;
      for(const layer of layers)if(layer.pitched&&layer.notes.length&&shown.has(layer.name)){
        lo=Math.min(lo,layer.lo+shiftOf(layer));hi=Math.max(hi,layer.hi+shiftOf(layer));}
      if(Number.isFinite(lo))range={lo:Math.floor(lo)-2,hi:Math.ceil(hi)+2};else computeRange();
    }else computeRange();
    buildRoll();
    const layer=layers.find(l=>l.name===selected);
    if(layer?.pitched)rollV.scrollTop=Math.max(0,(range.hi-((layer.lo+layer.hi)/2+shiftOf(layer)))*rowH-rollV.clientHeight/2);
    scheduleDraw();
  }

  // ---------- drawing ----------
  const ink=(ctx:CanvasRenderingContext2D,alpha:number,colour=palette["--text"]!)=>{ctx.fillStyle=colour;ctx.globalAlpha=alpha;};

  function grid(ctx:CanvasRenderingContext2D,height:number){
    if(!perf)return;
    const bar=barSeconds(),t0=sx/zoom,t1=(sx+clipW)/zoom,beats=perf.beats;
    perf.sections.forEach((section,i)=>{
      if(section.until<t0||section.from>t1)return;
      const x=section.from*zoom-sx;
      // Sections are only a whisper here (the ruler names them): no bright lines that could read as loop edges.
      if(i%2){ink(ctx,.025);ctx.fillRect(x,0,(section.until-section.from)*zoom,height);}
    });
    drawExtra(ctx,height,zoom,sx);
    const showBeats=bar*zoom/beats>16;
    // Zoomed out, bar lines thin out to every 4th, 8th or 16th bar so they never turn into a texture.
    let step=Math.max(1,Math.ceil(9/(bar*zoom)));
    if(step>1)step=Math.ceil(step/4)*4;
    for(let n=Math.max(0,Math.floor(t0/bar/step)*step);n*bar<=t1;n+=step){
      const x=Math.round(n*bar*zoom-sx);
      // Three weights: phrase (every 4th bar) clear, bar quiet, beat barely there.
      const phrase=n%8===0?.26:n%4===0?.16:.065;
      ink(ctx,phrase);ctx.fillRect(x,0,1,height);
      if(showBeats)for(let b=1;b<beats;b++){ink(ctx,.028);ctx.fillRect(Math.round(x+b*bar*zoom/beats),0,1,height);}
    }
    ctx.globalAlpha=1;
  }

  // The spare grid accepts drops without making an unedited song play extra silence.
  function drawExtra(ctx:CanvasRenderingContext2D,height:number,scale:number,offset:number){
    if(!perf)return;
    const x=Math.round(perf.seconds*scale-offset),width=timeline()*scale-offset-x;
    ink(ctx,.05,palette["--accent"]);ctx.fillRect(x,0,width,height);
    ink(ctx,.65,palette["--accent"]);ctx.fillRect(x,0,1,height);
    ctx.globalAlpha=1;
  }
  function drawRuler(){
    if(!perf)return;
    const height=rulerClip.clientHeight||34,ctx=size(rulerCanvas,clipW,height),bar=barSeconds(),t0=sx/zoom,t1=(sx+clipW)/zoom;
    perf.sections.forEach((section,i)=>{
      if(section.until<t0||section.from>t1)return;
      const x=section.from*zoom-sx,w=(section.until-section.from)*zoom;
      ink(ctx,i%2?.09:.04);ctx.fillRect(x,0,w,height);
      ink(ctx,.32,palette["--accent"]);ctx.fillRect(x,0,w,2);
      ink(ctx,.28);ctx.fillRect(x,0,1,height);
      ctx.save();ctx.beginPath();ctx.rect(Math.max(0,x),0,Math.max(0,w-4),height);ctx.clip();
      ink(ctx,.85);ctx.font="600 10px system-ui";ctx.textBaseline="top";
      ctx.fillText(section.name.toUpperCase(),Math.max(x,0)+6,6);ctx.restore();
    });
    drawExtra(ctx,height,zoom,sx);
    const end=perf.seconds*zoom-sx;
    if(end<clipW){
      ink(ctx,.9,palette["--accent"]);ctx.font="600 10px system-ui";ctx.textBaseline="top";
      ctx.fillText(clipW-end>104?"END  ·  Drop here":"END",Math.max(0,end)+5,6);
    }
    ctx.font="10px ui-monospace,Consolas,monospace";ctx.textBaseline="alphabetic";
    const every=Math.max(1,Math.ceil(54/(bar*zoom)));
    for(let n=Math.max(0,Math.floor(t0/bar/every)*every);n*bar<=t1;n+=every){
      const x=n*bar*zoom-sx;
      ink(ctx,.6);ctx.fillRect(Math.round(x),height-9,1,9);
      ink(ctx,.75);ctx.fillText(String(n+1),x+4,height-4);
      if(bar*zoom*every>70&&n*bar<=perf.seconds){ink(ctx,.45);ctx.fillText(songClock(n*bar),x+31,height-4);}
    }
    ctx.globalAlpha=1;
  }

  function drawKeys(){
    if(!perf)return;
    const height=(range.hi-range.lo+1)*rowH,ctx=size(keysCanvas,HEAD,height);
    const scale=scaleSet(),t=tonic()+state.edits.transpose,dark=!light();
    ctx.fillStyle=palette["--panel"]!;ctx.fillRect(0,0,HEAD,height);
    for(let p=range.hi;p>=range.lo;p--){
      const y=(range.hi-p)*rowH,black=isBlack(p),pc=((p%12)+12)%12,inScale=scale.has(pc),root=((p-t)%12+12)%12===0;
      ctx.fillStyle=black?(dark?"#17191b":"#2b2a27"):(dark?"#d9d4c6":"#fffdf7");
      ctx.fillRect(96,y,HEAD-96,rowH);
      if(black){ctx.fillStyle=dark?"#0c0d0e":"#171614";ctx.fillRect(96,y+1,50,rowH-2);ctx.fillStyle=dark?"#d9d4c6":"#fffdf7";ctx.fillRect(146,y,HEAD-146,rowH);}
      ink(ctx,.35,"#000");ctx.fillRect(96,y+rowH-1,HEAD-96,1);
      if(inScale){ink(ctx,root?.28:.1,palette["--accent"]);ctx.fillRect(0,y,96,rowH);}
      ctx.globalAlpha=1;
      if(rowH>=10){
        ctx.font=`${root?700:600} ${Math.min(11,rowH-2)}px system-ui`;ctx.textBaseline="middle";
        if(inScale){ctx.fillStyle=root?palette["--accent"]!:palette["--text"]!;ctx.globalAlpha=root?1:.4;ctx.fillText(degreeLabel(p,t),10,y+rowH/2+.5);}
        ctx.fillStyle=root?palette["--accent"]!:palette["--text"]!;ctx.globalAlpha=root||pc===0?1:inScale?.8:.48;ctx.fillText(noteName(p),44,y+rowH/2+.5);
        ctx.globalAlpha=1;
        if(pc===0){ctx.fillStyle="#111";ctx.font="700 9px system-ui";ctx.fillText("C"+(Math.floor(p/12)-1),HEAD-24,y+rowH/2+.5);}
      }
    }
    ink(ctx,.5,palette["--accent"]);ctx.fillRect(HEAD-1,0,1,height);ctx.globalAlpha=1;
  }

  const visible=(layer:Layer<N>,t0:number,t1:number)=>[lowerBound(layer.starts,t0-layer.maxDur),lowerBound(layer.starts,t1)] as const;

  function drawRoll(){
    if(!perf)return;
    const height=(range.hi-range.lo+1)*rowH,ctx=size(rollCanvas,clipW,height);
    const scale=scaleSet(),t=tonic()+state.edits.transpose,t0=sx/zoom,t1=(sx+clipW)/zoom,pos=player.position();
    for(let p=range.hi;p>=range.lo;p--){
      const y=(range.hi-p)*rowH,pc=((p%12)+12)%12,root=((p-t)%12+12)%12===0;
      if(isBlack(p)){ink(ctx,.05);ctx.fillRect(0,y,clipW,rowH);}
      if(scale.has(pc)){ink(ctx,root?.13:.055,palette["--accent"]);ctx.fillRect(0,y,clipW,rowH);}
      ink(ctx,pc===0?.14:.05);ctx.fillRect(0,y+rowH-1,clipW,1);
    }
    grid(ctx,height);
    // Drawing order: pads and drones first (as quiet bands), then the rest, the layer in focus last and on top.
    const focus=selected,wide=barSeconds()*zoom<30;
    const pitched=layers.filter(l=>l.pitched&&shown.has(l.name))
      .sort((a,b)=>Number(b.sustained)-Number(a.sustained)||Number(a.name===focus)-Number(b.name===focus));
    for(const layer of pitched){
      // One rule: the layer you edit is solid and outlined; every other visible layer is a softer, plain fill.
      const isFocus=layer.name===focus,ghost=false,band=layer.sustained&&!isFocus;
      const edit=layerEdit(state.edits,layer.name),on=audible(state.edits,layer.name),shift=shiftOf(layer);
      const strength=isFocus?1:band?.2:.5,base=strength*(on?1:.25);
      if(wide&&!isFocus){envelope(ctx,layer,t0,t1,shift,base*.7);continue;}
      const [from,to]=visible(layer,t0,t1);
      const radius=Math.min(3,(rowH-2)/2),inset=band?Math.round(rowH*.25):0;
      ctx.strokeStyle=layer.colour;
      for(let i=from;i<to;i++){
        const note=layer.notes[i]!,x=note.time*zoom-sx,w=Math.max(2,note.duration*edit.length*zoom);
        if(x+w<0||x>clipW)continue;
        const p=note.pitch+shift;
        if(p<range.lo||p>range.hi)continue;
        const y=(range.hi-p)*rowH+1+inset,h2=rowH-2-inset*2,now=pos>=note.time&&pos<note.time+note.duration*edit.length;
        const vol=.65+.35*Math.min(1,note.volume/(layer.peak||1));
        ctx.beginPath();ctx.roundRect(x,y,w,h2,radius);
        if(ghost&&!band){
          // A ghost: faint tint with a thin outline, so it shows where the note is without competing.
          ctx.fillStyle=layer.colour;ctx.globalAlpha=base*.28;ctx.fill();
          ctx.globalAlpha=base*.9;ctx.lineWidth=1;ctx.stroke();
        }else{
          ctx.fillStyle=now&&on&&isFocus?"#ffffff":layer.colour;
          ctx.globalAlpha=base*vol*(now&&isFocus?1.4:1);ctx.fill();
        }
        if(!isFocus)continue;
        const picked=!!selKey&&keyOf.get(note)===selKey;        if(picked){
          ctx.globalAlpha=1;ctx.strokeStyle="#ffffff";ctx.lineWidth=2;ctx.stroke();
          if(w>14){ctx.fillStyle="rgba(255,255,255,.55)";ctx.fillRect(x+w-5,y+2,3,rowH-6);}
          ctx.strokeStyle=layer.colour;
        }else if(w>=6){ctx.globalAlpha=base*.9;ctx.strokeStyle="rgba(255,255,255,.7)";ctx.lineWidth=1;ctx.stroke();ctx.strokeStyle=layer.colour;}
        if(w>26&&rowH>=12){ctx.globalAlpha=.9;ctx.fillStyle="#101214";ctx.font="700 9px system-ui";ctx.textBaseline="middle";
          ctx.fillText(noteName(p),x+4,y+(rowH-2)/2+.5);}
      }
    }
    ctx.globalAlpha=1;
  }
  /** Zoomed-out view of a layer: one soft block per bar spanning the pitches played in it. */
  function envelope(ctx:CanvasRenderingContext2D,layer:Layer<N>,t0:number,t1:number,shift:number,alpha:number){
    const bar=barSeconds(),[from,to]=visible(layer,t0,t1);
    let b=-1,lo=0,hi=0;
    const flush=()=>{
      if(b<0)return;
      // A ribbon at the register the bar plays in, no taller than three rows, so layers read as clean horizontal lines.
      const tall=Math.min(rowH*3,(hi-lo+1)*rowH),mid=(range.hi-(hi+lo)/2)*rowH+rowH/2,x=b*bar*zoom-sx;
      ctx.globalAlpha=alpha;ctx.fillStyle=layer.colour;
      ctx.beginPath();ctx.roundRect(x,mid-tall/2,Math.max(2,bar*zoom-1),Math.max(2,tall-2),2);ctx.fill();
    };
    for(let i=from;i<to;i++){
      const n=layer.notes[i]!,p=n.pitch+shift,nb=Math.floor(n.time/bar);
      if(nb!==b){flush();b=nb;lo=hi=p;}else{lo=Math.min(lo,p);hi=Math.max(hi,p);}
    }
    flush();
  }

  /** The note sounding now in a layer, as an index, or -1; drums count for a moment after the hit. */
  function activeIndex(layer:Layer<N>,pos:number){
    const edit=layerEdit(edited(),layer.name),i=lowerBound(layer.starts,pos+1e-6)-1;
    if(i<0)return -1;
    const note=layer.notes[i]!;
    if(layer.pitched){
      for(let k=i;k>=0&&layer.starts[k]!>pos-layer.maxDur;k--){
        const n=layer.notes[k]!;
        if(n.time+n.duration*edit.length>pos)return k;
      }
      return -1;
    }
    return pos-note.time<.12?i:-1;
  }

  function drawLane(row:Row<N>){
    if(!perf||row.el.hidden)return;
    const layer=row.layer,H=layer.height,ctx=size(row.canvas,clipW,H),t0=sx/zoom,t1=(sx+clipW)/zoom;
    const edit=layerEdit(state.edits,layer.name),on=audibleRow(state.edits,layer.name),pos=player.position();
    grid(ctx,H);
    const [from,to]=visible(layer,t0,t1);
    ctx.fillStyle=layer.colour;
    const activeNote=row.active,bar=barSeconds(),wide=bar*zoom<36;
    if(patternOf(layer.name))drawClips(ctx,layer,H,on);
    else if(layer.pitched&&wide){
      // Zoomed out: group notes into phrases and draw each as one block.
      let i=from;
      while(i<to){
        let end=layer.notes[i]!.time+layer.notes[i]!.duration,j=i+1;
        while(j<layer.notes.length&&layer.notes[j]!.time-end<bar*1.25){end=Math.max(end,layer.notes[j]!.time+layer.notes[j]!.duration);j++;}
        const x=layer.notes[i]!.time*zoom-sx-3,w=Math.max(8,(end-layer.notes[i]!.time)*zoom+6);
        if(x<clipW&&x+w>0){
          ctx.globalAlpha=on?.2:.06;ctx.fillStyle=layer.colour;ctx.beginPath();ctx.roundRect(x,4,w,H-8,4);ctx.fill();
          ctx.globalAlpha=on?.55:.15;ctx.strokeStyle=layer.colour;ctx.lineWidth=1;ctx.stroke();
        }
        i=j;
      }
      ctx.fillStyle=layer.colour;
    }
    if(layer.pitched){
      // From a distance each note is a small mark at its start, not a bar covering its whole length.
      const far=bar*zoom<60;
      // Rows made of pattern blocks keep their notes under the block's header strip.
      const top=patternOf(layer.name)&&H>=30?19:6;
      const span=Math.max(1,layer.hi-layer.lo),shift=shiftOf(layer),nh=far?3:H-top>34?7:5;
      for(let i=from;i<to;i++){
        const note=layer.notes[i]!,x=note.time*zoom-sx,full=Math.max(2,note.duration*edit.length*zoom),w=far?clamp(full*.4,2,7):full;
        if(x+w<0||x>clipW)continue;
        const y=top+(1-(note.pitch+shift-layer.lo)/(span+Math.abs(shift)))*(H-nh-top-6);
        const now=on&&i===activeNote&&pos>=note.time,picked=!!selKey&&keyOf.get(note)===selKey;
        ctx.globalAlpha=(on?.95:.2)*(.55+.45*Math.min(1,note.volume/(layer.peak||1)));
        ctx.fillStyle=now||picked?"#ffffff":layer.colour;
        ctx.beginPath();ctx.roundRect(x,clamp(y,top-5,H-nh-1),w,nh,far?1.5:2);ctx.fill();
        if(picked){ctx.globalAlpha=1;ctx.strokeStyle=layer.colour;ctx.lineWidth=2;ctx.stroke();}
        ctx.shadowBlur=0;
      }
    }else if(patternOf(layer.name)){
      // Drum rows in pattern mode are drawn entirely by their blocks (rhythm ticks inside), not hit by hit.
    }else if(zoom>=24){
      for(let i=from;i<to;i++){
        const note=layer.notes[i]!,x=note.time*zoom-sx;
        if(x<-2||x>clipW)continue;
        const level=Math.min(1,note.volume/(layer.peak||1)),tall=4+(H-10)*level,now=on&&i===activeNote,picked=!!selKey&&keyOf.get(note)===selKey;
        ctx.globalAlpha=(on?1:.2)*(.5+.5*level);ctx.fillStyle=now||picked?"#ffffff":layer.colour;
        ctx.fillRect(x,(H-tall)/2,now||picked?4:2,now?H-4:tall);
        if(picked){ctx.globalAlpha=1;ctx.fillRect(x-3,(H-tall)/2-2,10,2);}
      }
    }else{
      // Zoomed out: the row reads as clips, like the melody rows. Each stretch where the layer plays is one block,
      // and a small bar chart inside it shows how busy each bar is. Silence between blocks is plainly silence.
      let info=barRuns.get(layer.name);
      if(!info){
        const levels=new Map<number,number>();let top=1;
        for(const n of layer.notes){const k=Math.floor(n.time/bar),v=(levels.get(k)??0)+n.volume/(layer.peak||1);levels.set(k,v);top=Math.max(top,v);}
        const keys=[...levels.keys()].sort((a,b)=>a-b),runs:{a:number;b:number}[]=[];
        for(const k of keys){const last=runs.at(-1);if(last&&k-last.b<=2)last.b=k;else runs.push({a:k,b:k});}
        info={levels,top,runs};barRuns.set(layer.name,info);
      }
      const bw=bar*zoom;
      for(const run of info.runs){
        const x0=run.a*bw-sx,x1=(run.b+1)*bw-sx;
        if(x1<0||x0>clipW)continue;
        ctx.globalAlpha=on?.1:.04;ctx.beginPath();ctx.roundRect(x0+.5,5,x1-x0-1,H-10,3);ctx.fill();
        ctx.globalAlpha=on?.4:.12;ctx.strokeStyle=layer.colour;ctx.lineWidth=1;ctx.stroke();
        const barsFrom=Math.max(run.a,Math.floor(sx/bw)),barsTo=Math.min(run.b,Math.ceil((sx+clipW)/bw));
        for(let n=barsFrom;n<=barsTo;n++){
          const level=Math.min(1,(info.levels.get(n)??0)/info.top);
          if(level<=0)continue;
          const tall=2+(H-16)*Math.pow(level,.8);
          ctx.globalAlpha=(on?.85:.2)*(.45+.55*level);
          ctx.fillRect(n*bw-sx+Math.min(1,bw*.12),H-7-tall,Math.max(1,bw-Math.min(2,bw*.24)),tall);
        }
      }
      if(on&&activeNote>=0){
        ctx.globalAlpha=1;ctx.fillStyle="#ffffff";
        ctx.fillRect(layer.notes[activeNote]!.time*zoom-sx-1,2,3,H-4);
      }
    }
    ctx.globalAlpha=1;
  }

  /** Volume bars for the selected layer, one per note, taller is louder; drag a bar to change it. */
  function velTop(layer:Layer<N>){return (origPeak.get(layer.name)??layer.peak??.1)*1.6;}
  function drawVel(){
    if(!perf)return;
    const H=velClip.clientHeight||72,ctx=size(velCanvas,clipW,H),layer=layers.find(l=>l.name===selected);
    grid(ctx,H);
    if(!layer)return;
    // Other visible layers sit behind as thin faint bars, so levels can be compared like the notes above.
    for(const other of layers){
      if(other===layer||!other.pitched||!shown.has(other.name))continue;
      const [a,b]=visible(other,sx/zoom,(sx+clipW)/zoom),otop=velTop(other);
      ctx.fillStyle=other.colour;ctx.globalAlpha=.28;
      for(let i=a;i<b;i++){
        const n=other.notes[i]!,x=n.time*zoom-sx;
        if(x<-2||x>clipW)continue;
        const tall=Math.max(2,clamp(n.volume/otop,0,1)*(H-10));
        ctx.fillRect(x,H-4-tall,2,tall);
      }
    }
    const t0=sx/zoom,t1=(sx+clipW)/zoom,[from,to]=visible(layer,t0,t1),top=velTop(layer),on=audible(state.edits,layer.name);
    for(let i=from;i<to;i++){
      const note=layer.notes[i]!,x=note.time*zoom-sx;
      if(x<-6||x>clipW)continue;
      const level=clamp(note.volume/top,0,1),tall=Math.max(2,level*(H-10)),picked=!!selKey&&keyOf.get(note)===selKey;
      const edited=keyOf.get(note)?.startsWith("add:")||!!state.edits.notes[keyOf.get(note)??""];
      ctx.globalAlpha=(on?1:.3)*(picked?1:.75);
      ctx.fillStyle=picked?"#ffffff":layer.colour;
      ctx.fillRect(x-1,H-4-tall,3,tall);
      ctx.beginPath();ctx.arc(x+.5,H-4-tall,picked?4:3,0,Math.PI*2);ctx.fill();
      if(edited){ctx.globalAlpha=.9;ctx.fillStyle=palette["--accent"]!;ctx.fillRect(x-3,H-3,7,2);}
    }
    ctx.globalAlpha=1;
  }

  function drawMini(){
    if(!perf)return;
    const W=miniClip.clientWidth||clipW,H=34,ctx=size(miniCanvas,W,H),k=W/timeline(),bar=barSeconds();
    perf.sections.forEach((s,i)=>{
      ink(ctx,i%2?.09:.04);ctx.fillRect(s.from*k,0,(s.until-s.from)*k,H);
      ink(ctx,.3,palette["--accent"]);ctx.fillRect(Math.round(s.from*k),0,1,H);
    });
    const lanes=layers.filter(l=>l.pitched&&shown.has(l.name)&&l.notes.length);
    // Pitch maps to height across the shown layers, so each bar becomes a small block at the register it plays in.
    let lo=Infinity,hi=-Infinity;
    for(const l of lanes){lo=Math.min(lo,l.lo);hi=Math.max(hi,l.hi);}
    const span=Math.max(1,hi-lo),focus=selected;
    for(const layer of lanes.sort((a,b)=>Number(a.name===focus)-Number(b.name===focus))){
      const isFocus=layer.name===focus;
      ctx.fillStyle=layer.colour;ctx.globalAlpha=isFocus?.95:layer.sustained?.12:.32;
      let b=-1,pl=0,ph=0;
      const flush=()=>{if(b<0)return;
        const y=3+(1-(ph-lo)/span)*(H-9),h2=Math.max(2,(ph-pl)/span*(H-9)+2);
        ctx.fillRect(b*bar*k,y,Math.max(1,bar*k-.5),h2);};
      for(const n of layer.notes){
        const nb=Math.floor(n.time/bar);
        if(nb!==b){flush();b=nb;pl=ph=n.pitch;}else{pl=Math.min(pl,n.pitch);ph=Math.max(ph,n.pitch);}
      }
      flush();
    }
    drawExtra(ctx,H,k,0);
    // The part of the track on screen, and the playhead.
    ctx.globalAlpha=1;
    const vx=sx/zoom*k,vw=Math.min(W-vx,clipW/zoom*k);
    // Dim what is off screen, so the window you are looking at is simply the bright part.
    ctx.fillStyle=light()?"rgba(255,255,255,.55)":"rgba(8,11,12,.5)";
    ctx.fillRect(0,0,Math.max(0,vx),H);ctx.fillRect(vx+vw,0,Math.max(0,W-vx-vw),H);
    ctx.strokeStyle=palette["--accent"]!;ctx.globalAlpha=.9;ctx.lineWidth=1;ctx.strokeRect(vx+.5,.5,Math.max(3,vw-1),H-1);
    ctx.globalAlpha=1;ctx.fillStyle=palette["--accent"]!;ctx.fillRect(Math.round(player.position()*k),0,1.5,H);
    ctx.globalAlpha=1;
  }
  let miniDrag=false;
  const miniGo=(event:PointerEvent)=>{
    if(!perf)return;
    const rect=miniClip.getBoundingClientRect(),t=(event.clientX-rect.left)/rect.width*timeline();
    hscroll.scrollLeft=Math.max(0,t*zoom-clipW/2);
  };
  miniClip.addEventListener("pointerdown",event=>{miniDrag=true;miniClip.setPointerCapture(event.pointerId);miniGo(event);});
  miniClip.addEventListener("pointermove",event=>{if(miniDrag)miniGo(event);});
  miniClip.addEventListener("pointerup",()=>{miniDrag=false;});
  miniClip.addEventListener("pointercancel",()=>{miniDrag=false;});

  function drawAll(){
    if(!perf)return;
    drawRuler();drawMini();
    if(view==="arrange")for(const row of rows.values())drawLane(row);
    else if(!dockActive()){drawRoll();drawVel();}
  }

  function syncRow(name:string){
    const row=rows.get(name);
    if(!row)return;
    const isPat=!!patternOf(name);
    const edit=rowEdit(name);
    row.pat.setAttribute("aria-pressed",String(isPat));
    row.pat.textContent=isPat?"Pat":"Free";
    row.pat.title=isPat?`${name} is in pattern mode (click for free mode). Double-click a block to edit its pattern.`
      :`${name} is in free mode (click for pattern mode). Double-click the row to open its piano roll.`;
    row.mute.setAttribute("aria-pressed",String(edit.mute));
    showRange(row.vol,edit.volume*100);
    row.led.dataset.state=edit.mute?"muted":"live";
    row.led.setAttribute("aria-pressed",String(edit.mute));
    row.led.title=edit.mute?`${labelOf(row.layer.name)} is muted: click to unmute`:`${labelOf(row.layer.name)} is playing: click to mute`;
    row.solo.setAttribute("aria-pressed",String(edit.solo));
    row.name.dataset.tuned=String(!!edit.preset||edit.volume!==1||edit.pitch!==0||edit.length!==1);
    const voice=instrumentName(row.layer,edit);
    row.name.querySelector("small")!.textContent=voice;
    row.name.title=labelOf(name)+" · "+voice+" · "+row.layer.notes.length+" notes · Right-click for layer settings";
    row.el.dataset.muted=String(!audibleRow(state.edits,name));
    row.el.dataset.selected=String(name===selected);
  }
  /** Header buttons of each family, kept in step with its rows: lit when all are muted or soloed, half-lit when only some are. */
  const groupParts:{el:HTMLElement;mute:HTMLElement;solo:HTMLElement;real:Layer<N>[];members:Layer<N>[];toggle:HTMLElement;count:HTMLElement;fam:string}[]=[];
  function syncGroups(){
    for(const g of groupParts){
      if(!g.el.isConnected)continue;
      const state_=(key:"mute"|"solo")=>{const n=g.real.filter(l=>layerEdit(state.edits,l.name)[key]).length;return n===0?"off":n===g.real.length?"all":"some";};
      const m=state_("mute"),s=state_("solo");
      g.el.dataset.mute=m;g.el.dataset.solo=s;
      g.mute.setAttribute("aria-pressed",String(m==="all"));g.mute.dataset.part=String(m==="some");
      g.solo.setAttribute("aria-pressed",String(s==="all"));g.solo.dataset.part=String(s==="some");
      g.mute.title=m==="all"?`All ${g.el.dataset.family?.toLowerCase()} muted: click to unmute`:`Mute all ${g.el.dataset.family?.toLowerCase()}`;
    }
  }
  function syncRows(){
    for(const name of rows.keys())syncRow(name);
    syncChips();syncGroups();renderPalette();
  }
  /** Keep the note card, undo buttons and hint in step with the selection. */
  function syncNote(){
    undoButton.disabled=!undoStack.length;redoButton.disabled=!redoStack.length;
    noteResetAll.hidden=!noteEditCount(state.edits);
    const found=selKey?findNote(selKey):undefined;
    noteCard.hidden=!found||dockActive();
    const layer=layers.find(l=>l.name===selected);
    velTitle.textContent=layer?layer.name:"";
    if(layer)velTitle.style.color=layer.colour;
    if(!found)return;
    const {layer:owner,note}=found,edit=state.edits.notes[selKey],added=selKey.startsWith("add:");
    noteCard.style.setProperty("--c",owner.colour);
    noteTitle.replaceChildren(h("i"),`${owner.pitched?noteName(note.pitch+shiftOf(owner)):"Hit"} · ${owner.name}`);
    noteMeta.textContent=`bar ${barBeat(note.time)} · ${(note.duration*layerEdit(state.edits,owner.name).length).toFixed(2)} s`+(added?" · added by you":edit?" · edited":"");
    const base=origVolume(selKey);
    const level=note.volume/Math.max(1e-6,base);
    freeControls.sync(note,level);
    showRange(noteVol.input,level*100);
    noteVol.out.textContent=(level*100).toFixed(1)+"%";
    noteRestore.textContent=added?"Remove added note":"Restore original";
    noteRestore.hidden=!added&&!edit;
  }
  function syncView(){
    rememberDock();
    const scroll=rowsV.scrollTop;
    if(stage.dataset.view==="arrange")arrangeTop=scroll;
    stage.dataset.view=view;
    syncDock();renderPalette();if(perf)syncNote();
    for(const button of viewSeg.querySelectorAll<HTMLElement>("[data-v]"))button.setAttribute("aria-pressed",String(button.dataset.v===view));
    requestAnimationFrame(()=>{measure();if(view==="arrange")rowsV.scrollTop=arrangeTop;scheduleDraw();});
  }
  let arrangeTop=0;

  // ---------- zoom, scroll, overlays ----------
  function setZoom(next:number,anchor=clipW/2){
    if(!perf)return;
    const t=(sx+anchor)/zoom;
    zoom=clamp(next,minZoom,MAX_ZOOM);
    hspace.style.width=Math.ceil(timeline()*zoom)+"px";
    sx=Math.max(0,t*zoom-anchor);
    hscroll.scrollLeft=sx;sx=hscroll.scrollLeft;
    showRange(zoomRange,sliderFromZoom(zoom));
    scheduleDraw();
  }
  hscroll.addEventListener("scroll",()=>{sx=hscroll.scrollLeft;scheduleDraw();});
  const clipLeft=()=>rulerClip.getBoundingClientRect().left;
  stage.addEventListener("wheel",event=>{
    if(event.ctrlKey||event.metaKey){
      event.preventDefault();setZoom(zoom*(event.deltaY<0?1.18:1/1.18),event.clientX-clipLeft());
    }else if(event.altKey&&view==="roll"){
      event.preventDefault();rowH=clamp(rowH+(event.deltaY<0?1:-1),6,28);showRange(heightRange,rowH);buildRoll();scheduleDraw();
    }else if(event.target instanceof Node&&dock.contains(event.target)){
      // The pattern editor scrolls itself (up/down natively); sideways does nothing there.
    }else if(event.target instanceof Node&&(ruler.contains(event.target)||mini.contains(event.target))){
      // Over the ruler or overview, either direction moves along the track.
      event.preventDefault();hscroll.scrollLeft+=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
    }else if(event.shiftKey){
      event.preventDefault();hscroll.scrollLeft+=event.deltaY||event.deltaX;
    }else if(event.deltaX){
      // Two-finger sideways (also the sideways part of a diagonal swipe) moves along the track; the up/down part scrolls the rows natively.
      hscroll.scrollLeft+=event.deltaX;
      if(Math.abs(event.deltaX)>Math.abs(event.deltaY))event.preventDefault();
    }
  },{passive:false});

  function positionOverlays(){
    if(!perf)return;
    const x=player.position()*zoom-sx,inside=x>=-2&&x<=clipW+2;
    for(const o of [rollOverlay,rowsOverlay]){
      o.head.style.transform=`translateX(${x}px)`;o.head.hidden=!inside;
      o.box.hidden=!(loop&&looping);
      if(loop){const a=loop.from*zoom-sx;o.box.style.transform=`translateX(${a}px)`;o.box.style.width=(loop.to-loop.from)*zoom+"px";}
    }
    for(const marker of ruler.querySelectorAll<HTMLElement>(".ml-marker"))marker.style.left=Number(marker.dataset.at)*zoom-sx+"px";
  }

  function seekClient(clientX:number,clip:HTMLElement){
    player.seek((sx+clientX-clip.getBoundingClientRect().left)/zoom);paint();
  }

  // Ruler: click to seek, drag to choose a loop.
  rulerClip.addEventListener("pointerdown",event=>{
    if(!perf)return;
    pausePattern();
    const left=rulerClip.getBoundingClientRect().left,startX=event.clientX-left,startSx=sx;
    let dragged=false;
    rulerClip.setPointerCapture(event.pointerId);
    const bar=barSeconds();
    const snap=(x:number)=>clamp(Math.round((sx+x)/zoom/bar)*bar,0,perf!.seconds);
    const move=(e:PointerEvent)=>{
      const x=e.clientX-left;
      if(!dragged&&Math.abs(x-startX)<6)return;
      dragged=true;
      const a=clamp(Math.round((startSx+startX)/zoom/bar)*bar,0,perf!.seconds),b=snap(x);
      loop={from:Math.min(a,b),to:Math.max(a,b)};
      if(loop.to-loop.from<bar*.5)loop=undefined;
      looping=!!loop;applyLoop();positionOverlays();
    };
    const up=()=>{
      rulerClip.removeEventListener("pointermove",move);rulerClip.removeEventListener("pointerup",up);
      if(!dragged){player.seek((startSx+startX)/zoom);paint();}
    };
    rulerClip.addEventListener("pointermove",move);rulerClip.addEventListener("pointerup",up);
  });

  function showTip(event:MouseEvent,title:string,detail:string){
    tip.replaceChildren(h("b",{text:title}),h("span",{text:detail}));
    tip.hidden=false;
    const box=stage.getBoundingClientRect();
    tip.style.left=Math.min(box.width-220,event.clientX-box.left+14)+"px";tip.style.top=Math.max(4,event.clientY-box.top-48)+"px";
  }

  // Arrange lanes: hover any note for what it is.
  function laneTip(event:PointerEvent,layer:Layer<N>,clip:HTMLElement){
    const t=(sx+event.clientX-clip.getBoundingClientRect().left)/zoom,edit=layerEdit(state.edits,layer.name),slack=5/zoom;
    const [from,to]=visible(layer,t-slack,t+slack);
    let best:N|undefined,bestGap=Infinity;
    for(let i=from;i<to;i++){
      const note=layer.notes[i]!,end=note.time+(layer.pitched?note.duration*edit.length:0);
      const gap=t<note.time?note.time-t:t>end?t-end:0;
      if(gap<=slack&&gap<bestGap){best=note;bestGap=gap;}
    }
    if(!best){tip.hidden=true;return;}
    showTip(event,layer.pitched?`${layer.name} · ${noteName(best.pitch+shiftOf(layer))}`:`${layer.name} · hit`,
      `bar ${barBeat(best.time)} · ${layer.pitched?(best.duration*edit.length).toFixed(2)+" s":Math.round(100*best.volume/(layer.peak||1))+"% strength"} · ${instrumentName(layer,edit)}`);
  }

  // Piano roll: click a note to pick its layer, click anywhere to seek, hover for details.
  function hit(event:PointerEvent|MouseEvent){
    if(!perf)return;
    const rect=rollClip.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
    const t=(sx+x)/zoom,pitch=range.hi-Math.floor(y/rowH);
    let found:{layer:Layer<N>;note:N}|undefined;
    for(const layer of layers){
      if(!layer.pitched||!shown.has(layer.name))continue;
      const edit=layerEdit(state.edits,layer.name),shift=shiftOf(layer);
      const [from,to]=visible(layer,t-.01,t+.01);
      for(let i=from;i<to;i++){
        const note=layer.notes[i]!;
        if(Math.round(note.pitch+shift)===pitch&&t>=note.time&&t<=note.time+Math.max(note.duration*edit.length,3/zoom)){
          if(!found||layer.name===selected||(found.layer.name!==selected&&Number(layer.sustained)<Number(found.layer.sustained)))found={layer,note};
        }
      }
    }
    return found;
  }
  const onEdge=(event:MouseEvent,layer:Layer<N>,note:N,surface:HTMLElement=rollClip)=>{
    const end=(note.time+note.duration*layerEdit(state.edits,layer.name).length)*zoom-sx;
    return layer.pitched&&note.duration*zoom>16&&event.clientX-surface.getBoundingClientRect().left>end-7;
  };

  // ---- the same editing, inside the arrange lanes (zoom in past the phrase blocks) ----
  const laneWide=()=>barSeconds()*zoom<36;
  const laneY=(layer:Layer<N>,pitch:number)=>{
    const top=patternOf(layer.name)&&layer.height>=30?19:6,span=Math.max(1,layer.hi-layer.lo)+Math.abs(shiftOf(layer)),nh=layer.height-top>34?7:5;
    return top+(1-(pitch+shiftOf(layer)-layer.lo)/span)*(layer.height-nh-top-6)+nh/2;
  };
  function laneHit(event:MouseEvent,layer:Layer<N>,clip:HTMLElement):N|undefined{
    const rect=clip.getBoundingClientRect(),t=(sx+event.clientX-rect.left)/zoom,y=event.clientY-rect.top;
    const edit=layerEdit(state.edits,layer.name),slack=6/zoom,[from,to]=visible(layer,t-slack,t+slack);
    let best:N|undefined,score=Infinity;
    for(let i=from;i<to;i++){
      const n=layer.notes[i]!,end=n.time+(layer.pitched?n.duration*edit.length:0),gap=t<n.time?n.time-t:t>end?t-end:0;
      if(gap>slack)continue;
      const dy=layer.pitched?Math.abs(y-laneY(layer,n.pitch)):0;
      if(dy>12)continue;
      if(gap*zoom+dy<score){best=n;score=gap*zoom+dy;}
    }
    return best;
  }
  function lanePress(event:PointerEvent,layer:Layer<N>,clip:HTMLElement){
    if(event.button!==0)return;
    if(patternOf(layer.name)){patternPress(event,layer,clip);return;}
    select(layer.name);
    if(laneWide()){seekClient(event.clientX,clip);return;}
    const note=laneHit(event,layer,clip);
    if(!note){selKey="";syncNote();scheduleDraw();seekClient(event.clientX,clip);return;}
    const key=keyOf.get(note)!;
    selKey=key;
    drag={layer,key,mode:onEdge(event,layer,note,clip)?"size":"move",x0:event.clientX,y0:event.clientY,t0:note.time,p0:note.pitch,d0:note.duration,
      v0:note.volume,moved:false,pitch:note.pitch,lane:clip};
    clip.setPointerCapture(event.pointerId);
    void player.audition(note);syncNote();scheduleDraw();
  }
  function laneMove(event:PointerEvent,layer:Layer<N>,clip:HTMLElement){
    if(patternOf(layer.name)||clipDrag){patternMove(event,layer,clip);return;}
    if(drag){dragMove(event);return;}
    if(laneWide()){clip.style.cursor="";laneTip(event,layer,clip);return;}
    const note=laneHit(event,layer,clip);
    clip.style.cursor=!note?"crosshair":onEdge(event,layer,note,clip)?"ew-resize":layer.pitched?"grab":"ns-resize";
    laneTip(event,layer,clip);
  }
  function laneAdd(event:MouseEvent,layer:Layer<N>,clip:HTMLElement){
    if(patternOf(layer.name)){patternDouble(event,layer,clip);return;}
    // A free row: double-click opens it as a piano roll of its own.
    if(layer.notes.length){shown=new Set([layer.name]);syncChips();openEditor(layer.name);return;}
    if(!layer.notes.length||laneHit(event,layer,clip))return;
    const rect=clip.getBoundingClientRect(),unit=snapUnit(),y=event.clientY-rect.top;
    const time=Math.max(0,Math.round(((sx+event.clientX-rect.left)/zoom)/unit)*unit);
    const near=layer.notes.reduce((best,n)=>Math.abs(n.time-time)<Math.abs(best.time-time)?n:best,layer.notes[0]!);
    let pitch=near.pitch;
    if(layer.pitched){
      const span=Math.max(1,layer.hi-layer.lo)+Math.abs(shiftOf(layer)),nh=layer.height>40?7:5;
      pitch=Math.round(layer.lo+(1-(y-6-nh/2)/(layer.height-nh-12))*span)-shiftOf(layer);
    }
    remember();
    const added={id:Math.random().toString(36).slice(2,9),layer:layer.name,time,pitch,
      duration:layer.pitched?Math.max(unit*2,barSeconds()/(perf?.beats||4)):near.duration,
      volume:layer.pitched?near.volume:(origPeak.get(layer.name)||near.volume)*.8};
    state.edits.added.push(added);
    selKey="add:"+added.id;
    noteChanged([layer.name],true);
    const again=findNote(selKey);if(again)void player.audition(again.note);
  }
  // Press a note to pick it (you hear it); drag to move, drag its right edge to resize; press empty space to seek.
  rollClip.addEventListener("pointerdown",event=>{
    if(event.button!==0)return;
    const found=hit(event);
    if(!found){selKey="";syncNote();scheduleDraw();seekClient(event.clientX,rollClip);return;}
    const {layer,note}=found,key=keyOf.get(note)!;
    if(patternOf(layer.name)){
      select(layer.name);selKey="";syncNote();scheduleDraw();
      showTip(event,`${labelOf(layer.name)} is a pattern`,"Edit it in Arrange: double-click one of its blocks.");
      return;
    }
    select(layer.name);selKey=key;
    drag={layer,key,mode:onEdge(event,layer,note)?"size":"move",x0:event.clientX,y0:event.clientY,t0:note.time,p0:note.pitch,d0:note.duration,v0:note.volume,moved:false,pitch:note.pitch};
    rollClip.setPointerCapture(event.pointerId);
    void player.audition(note);syncNote();scheduleDraw();
  });
  rollClip.addEventListener("pointermove",event=>{
    if(drag){dragMove(event);return;}
    const found=hit(event);
    rollClip.style.cursor=!found?"crosshair":onEdge(event,found.layer,found.note)?"ew-resize":"grab";
    if(!found){tip.hidden=true;return;}
    const {layer,note}=found,edit=layerEdit(state.edits,layer.name);
    showTip(event,`${layer.name} · ${noteName(note.pitch+shiftOf(layer))}`,
      `bar ${barBeat(note.time)} · ${(note.duration*edit.length).toFixed(2)} s · volume ${Math.round(100*note.volume/(origPeak.get(layer.name)||1))}%`);
  });
  /** One drag, in the roll or in an arrange lane. Time snaps to half-beats (Alt: free). */
  function dragMove(event:PointerEvent){
    const d=drag;
    if(!d)return;
    const surface=d.lane??rollClip;
    if(!d.moved&&Math.hypot(event.clientX-d.x0,event.clientY-d.y0)<4)return;
    if(!d.moved){remember();d.moved=true;tip.hidden=true;surface.style.cursor="grabbing";}
    const unit=snapUnit(),free=event.altKey,dx=(event.clientX-d.x0)/zoom,len=layerEdit(state.edits,d.layer.name).length;
    const snap=(value:number)=>free?value:Math.round(value/unit)*unit;
    if(d.mode==="size"){
      setNote(d.key,{duration:Math.max(free?.03:unit,snap(d.d0*len+dx))/len});
      noteChanged([d.layer.name],false);
      return;
    }
    const time=Math.abs(event.clientX-d.x0)<4?d.t0:Math.max(0,snap(d.t0+dx));
    if(!d.layer.pitched){
      // A drum hit: sideways moves it in time, up and down makes it louder or softer.
      const peak=origPeak.get(d.layer.name)||d.layer.peak||.1,H=d.layer.height-10;
      setNote(d.key,{time,volume:Math.max(.0005,clamp(d.v0/peak-(event.clientY-d.y0)/H,.02,1.6)*peak)});
      noteChanged([d.layer.name],false);
      return;
    }
    const shift=shiftOf(d.layer);
    let pitch:number;
    if(d.lane){
      const span=Math.max(1,d.layer.hi-d.layer.lo)+Math.abs(shift),nh=d.layer.height>40?7:5;
      pitch=d.p0+Math.round((d.y0-event.clientY)/(d.layer.height-nh-12)*span);
    }else pitch=d.p0+Math.round((d.y0-event.clientY)/rowH);
    pitch=clamp(pitch,range.lo-shift,range.hi-shift);
    setNote(d.key,{time,pitch});
    noteChanged([d.layer.name],false);
    if(pitch!==d.pitch){d.pitch=pitch;const again=findNote(d.key);if(again)void player.audition(again.note);}
  }
  const endDrag=()=>{
    endClipDrag();
    const d=drag;
    drag=undefined;rollClip.style.cursor="crosshair";
    if(d?.lane)d.lane.style.cursor="";
    if(d?.moved)noteChanged([d.layer.name],true);
  };
  rollClip.addEventListener("pointerup",endDrag);
  rollClip.addEventListener("pointercancel",endDrag);
  rollClip.addEventListener("pointerleave",()=>{if(!drag)tip.hidden=true;});
  rollClip.addEventListener("dblclick",event=>{if(!hit(event))addNoteAt(event);});

  // Volume bars: press one to pick it, drag up or down to set how loud it is.
  velClip.addEventListener("pointerdown",event=>{
    const layer=layers.find(l=>l.name===selected);
    if(!layer||event.button!==0)return;
    const rect=velClip.getBoundingClientRect(),t=(sx+event.clientX-rect.left)/zoom,slack=7/zoom;
    const [from,to]=visible(layer,t-slack,t+slack);
    let best:N|undefined,gap=Infinity;
    for(let i=from;i<to;i++){const g=Math.abs(layer.notes[i]!.time-t);if(g<=slack&&g<gap){best=layer.notes[i];gap=g;}}
    if(!best){seekClient(event.clientX,velClip);return;}
    selKey=keyOf.get(best)!;
    velDrag={layer,key:selKey,moved:false,y0:event.clientY};
    velClip.setPointerCapture(event.pointerId);
    void player.audition(best);syncNote();scheduleDraw();
  });
  velClip.addEventListener("pointermove",event=>{
    const d=velDrag;
    if(!d)return;
    if(!d.moved&&Math.abs(event.clientY-d.y0)<3)return;
    if(!d.moved){remember();d.moved=true;}
    const rect=velClip.getBoundingClientRect(),level=clamp((rect.bottom-4-event.clientY)/(rect.height-10),0,1);
    setNote(d.key,{volume:Math.max(.0005,level*velTop(d.layer))});
    noteChanged([d.layer.name],false);
  });
  const endVel=()=>{const d=velDrag;velDrag=undefined;if(d?.moved){noteChanged([d.layer.name],true);const again=findNote(d.key);if(again)void player.audition(again.note);}};
  velClip.addEventListener("pointerup",endVel);
  velClip.addEventListener("pointercancel",endVel);

  function applyLoop(){
    if(looping&&loop)showSet(-1);
    player.setLoop(looping?loop:undefined);
    loopButton.setAttribute("aria-pressed",String(looping&&!!loop));
    const span=loop?`${Math.round(loop.from/barSeconds())+1}–${Math.round(loop.to/barSeconds())}`:"";
    loopButton.textContent=!loop?"Loop":looping?`Looping bars ${span}`:`Loop (bars ${span})`;
  }
  function toggleLoop(){
    if(!perf)return;
    if(!loop){
      // No range chosen yet: loop the section the playhead is in (or four bars from here). Drag the ruler to change it.
      const pos=player.position(),section=perf.sections.find(s=>pos>=s.from&&pos<s.until),bar=barSeconds();
      const from=section?section.from:Math.floor(pos/bar)*bar;
      loop={from,to:Math.min(perf.seconds,section?section.until:from+4*bar)};
      looping=true;
    }else looping=!looping;
    applyLoop();positionOverlays();scheduleDraw();
  }

  const markerLabel=(kind:Marker["kind"])=>kind==="like"?"👍 Works":kind==="dislike"?"👎 Doesn't work":"📝 Note";
  let markerPop:HTMLElement|undefined,markerSel="";
  const closeMarker=()=>{markerPop?.remove();markerPop=undefined;markerSel="";for(const m of ruler.querySelectorAll(".ml-marker"))(m as HTMLElement).dataset.sel="false";};
  const removeMarker=(id:string)=>{state.markers=state.markers.filter(m=>m.id!==id);closeMarker();renderMarkers();syncControls();persist();};
  /** Click a marker: the player jumps to it and a small card opens to change what it says, or take it away. */
  function openMarker(marker:Marker,button:HTMLElement){
    closeMarker();
    markerSel=marker.id;button.dataset.sel="true";
    const kinds=(["like","dislike","note"] as const).map(kind=>h("button",{class:"ml-seg-b","aria-pressed":String(marker.kind===kind),text:markerLabel(kind),
      onclick:()=>{marker.kind=kind;persist();renderMarkers();syncControls();const again=ruler.querySelector<HTMLElement>(`.ml-marker[data-id="${marker.id}"]`);if(again)openMarker(marker,again);}}));
    const text=h("input",{class:"ml-mtext",type:"text",value:marker.text,placeholder:"Add a note…","aria-label":"Marker note",
      onchange:()=>{marker.text=text.value.trim();persist();syncControls();renderMarkers();}}) as HTMLInputElement;
    text.addEventListener("keydown",e=>{e.stopPropagation();if(e.key==="Enter")text.blur();if(e.key==="Escape")closeMarker();});
    const where=h("div",{class:"ml-mwhere",text:`${songClock(marker.at)} · bar ${barBeat(marker.at)}${marker.layer?` · ${labelOf(marker.layer)}`:""}`});
    markerPop=h("div",{class:"ml-mpop",role:"dialog","aria-label":"Marker"},where,h("div",{class:"ml-seg"},...kinds),text,
      h("div",{class:"ml-mrow"},h("button",{class:"ml-btn ml-danger",text:"Delete marker",title:"Remove this marker (Delete)",onclick:()=>removeMarker(marker.id)}),
        h("button",{class:"ml-btn",text:"Done",onclick:closeMarker})));
    stage.append(markerPop);
    const r=button.getBoundingClientRect(),s=stage.getBoundingClientRect();
    markerPop.style.left=clamp(r.left-s.left-100,8,Math.max(8,s.width-230))+"px";markerPop.style.top=r.bottom-s.top+6+"px";
  }
  document.addEventListener("pointerdown",event=>{
    if(markerPop&&event.target instanceof Node&&!markerPop.contains(event.target)&&!(event.target instanceof HTMLElement&&event.target.classList.contains("ml-marker")))closeMarker();
  });
  function renderMarkers(){
    for(const old of ruler.querySelectorAll(".ml-marker"))old.remove();
    for(const marker of state.markers){
      const button=h("button",{class:"ml-marker","data-kind":marker.kind,"data-at":marker.at,"data-id":marker.id,"data-sel":String(marker.id===markerSel),
        "aria-label":`${markerLabel(marker.kind)} at ${songClock(marker.at)}, bar ${barBeat(marker.at)}. Click to edit, right-click to delete.`,
        onclick:(e:Event)=>{e.stopPropagation();player.seek(marker.at);paint();openMarker(marker,button as HTMLElement);}}) as HTMLElement;
      button.addEventListener("pointerdown",e=>e.stopPropagation());
      button.addEventListener("contextmenu",e=>{e.preventDefault();tip.hidden=true;removeMarker(marker.id);});
      // The lab's own tip, not the browser's: what it says, when, and how to change it.
      const tell=(e:MouseEvent)=>{
        showTip(e,`${markerLabel(marker.kind)} · ${songClock(marker.at)} · bar ${barBeat(marker.at)}`,marker.text||"Click to edit · right-click to delete");
        tip.style.top=e.clientY-stage.getBoundingClientRect().top+22+"px";
      };
      button.addEventListener("pointerenter",tell);button.addEventListener("pointermove",tell);
      button.addEventListener("pointerleave",()=>{tip.hidden=true;});
      rulerClip.append(button);
    }
    positionOverlays();
  }

  // ---------- editing ----------
  function patchLayer(name:string,change:Partial<LayerEdit>){
    for(const target of targetsOf(name)){
      const next=clampLayer({...layerEdit(state.edits,target),...change});
      if(layerIsNeutral(next))delete state.edits.layers[target];else state.edits.layers[target]=next;
    }
    commit();
  }
  function patch(change:Partial<LayerEdit>){if(selected)patchLayer(selected,change);}
  function commit(){
    player.setEdits(state.edits,false);
    refreshTones?.();dockTick?.();
    if(view==="roll"&&!dockActive())drawKeys();
    if(preview)patternPlayer.setEdits(state.edits,false);
    syncRows();syncControls();persist();scheduleDraw();paint();
  }
  function select(name:string,reveal=false){
    if(selected!==name){
      selected=name;
      syncRows();syncControls();syncDock();scheduleDraw();
    }
    const layer=layers.find(l=>l.name===name);
    if(reveal){
      if(layer&&collapsed.delete(layer.family)){
        localStorage.setItem("emeris-lab-folded",[...collapsed].join("|"));syncGroupRows();
      }
      if(view==="roll"&&layer?.pitched){
        const mid=(layer.lo+layer.hi)/2+shiftOf(layer);
        rollV.scrollTop=Math.max(0,(range.hi-mid)*rowH-rollV.clientHeight/2);
      }else rows.get(name)?.el.scrollIntoView({block:"nearest"});
    }
  }
  function addMarker(kind:Marker["kind"]){
    if(!perf)return;
    const text=markText.value.trim();
    if(kind==="note"&&!text)return markText.focus();
    state.markers.push({id:Math.random().toString(36).slice(2,9),at:Math.round(player.position()*10)/10,kind,
      ...(attach.checked&&selected?{layer:selected}:{}),text});
    markText.value="";
    renderMarkers();syncControls();persist();
  }

  function syncControls(){
    if(!perf)return;
    const layer=layers.find(l=>l.name===selected);
    if(!layer&&layerCard.matches(":popover-open"))layerCard.hidePopover();
    if(layer){
      const edit=rowEdit(layer.name);
      layerCard.style.setProperty("--c",layer.colour);
      layerTitle.replaceChildren(h("i"),labelOf(layer.name));
      layerMeta.textContent=`${instrumentName(layer,edit)} · ${layer.notes.length} notes · ${layer.family}`+(layer.pitched?` · ${noteName(layer.lo)}–${noteName(layer.hi)}`:"");
      const choices=presetsFor(adapter.id,layer);
      preset.sync(choices,layer.voice,edit.preset,!!choices.length&&!!origByLayer.get(layer.name)?.some(
        note=>"instrument" in note&&note.instrument!==layer.voice));
      showRange(lengthC.input,Math.round(edit.length*100));lengthC.out.textContent=Math.round(edit.length*100)+"%";
      pitchOut.textContent=layer.pitched?(edit.pitch>0?"+":"")+edit.pitch+" semitones":"(drums keep their pitch)";
      pitchControl.dataset.off=String(!layer.pitched);
      layerReset.hidden=targetsOf(layer.name).every(n=>layerIsNeutral(layerEdit(state.edits,n)));
    }
    const shown=edited();
    const bpm=Math.round(info.tempo*shown.tempo);
    showRange(tempoRange,shown.tempo*100);
    tempoOut.textContent=`${bpm} bpm`;
    showRange(masterRange,shown.master*100);masterOut.textContent=decibels(shown.master);
    attachLabel.hidden=!selected;
    const t=state.edits.transpose;
    transposeOut.textContent=(t>0?"+":"")+t;
    modeOut.textContent=`${perf.scale?.mode??""}${t?` → ${noteName(tonic()+t,false)}`:""}`;
    scaleOut.textContent=perf.scale?scaleNames(tonic()+t,perf.scale.steps):"";
    metreOut.textContent=`${perf.beats} beats · ${songClock(perf.seconds)}`;
    keyInfo.title=`Scale: ${scaleOut.textContent} · ${metreOut.textContent}`;
    titleEl.textContent=info.name;document.title=`${info.name} · Emeris Music Lab`;
    keySelect.value=String(state.key);
    if(trackTools.matches(":popover-open"))syncTrackTools();
  }
  function syncTrackTools(){
    if(!perf)return;
    markList.replaceChildren(...[...state.markers].sort((a,b)=>a.at-b.at).map(marker=>h("li",{},
      h("span",{class:`k ${marker.kind}`,text:marker.kind==="like"?"👍":marker.kind==="dislike"?"👎":"•"}),
      h("button",{onclick:()=>{player.seek(marker.at);paint();}},songClock(marker.at)+" · bar "+barBeat(marker.at),
        h("small",{text:[marker.layer,marker.text].filter(Boolean).join(" — ")})),
      h("button",{class:"x","aria-label":"Remove marker",text:"×",onclick:()=>{state.markers=state.markers.filter(m=>m.id!==marker.id);renderMarkers();syncControls();persist();}}))));
    if(!state.markers.length)markList.replaceChildren(h("li",{},h("span"),h("small",{text:"No markers yet. Tap 👍 or 👎 while it plays."}),h("span")));
    const lines=describeState({...state,markers:[]},{bpm:info.tempo,bar:barSeconds(),sections:perf.sections,noteLines:noteSummary(true)});
    changeList.replaceChildren(...(lines.length?lines:["Nothing changed yet."]).map(line=>h("li",{text:line})));
  }

  // ---------- loading ----------
  async function openTrack(id:string,inOrder=false){
    if(trackTools.matches(":popover-open"))trackTools.hidePopover();
    if(layerCard.matches(":popover-open"))layerCard.hidePopover();
    markText.value="";
    const meta=adapter.tracks.find(t=>t.id===id);
    if(!meta)return;
    closeMarker();
    pausePattern();
    if(!inOrder)showSet(-1);
    const ticket=++loadTicket;
    player.pause();
    loading.textContent="Performing…";
    loading.hidden=false;
    await new Promise(resolve=>setTimeout(resolve,20));
    if(disposed||ticket!==loadTicket)return;
    let loaded;
    try{loaded=await store.load(id);}
    catch(error){
      if(disposed||ticket!==loadTicket)return;
      const message="Could not open "+meta.name+". "+String(error);
      if(perf){loading.hidden=true;window.alert(message);}
      else loading.replaceChildren(h("div",{},message," ",h("button",{text:"Retry",onclick:()=>void openTrack(id)})));
      return;
    }
    const {data:raw,dirty}=loaded;
    if(disposed||ticket!==loadTicket)return;
    info=meta;
    state=cleanState(raw,id,defaultSeed(id),meta.keys[0]!);
    store.announce(id,dirty?"draft":"clean");
    if(!meta.keys.includes(state.key))state.key=meta.keys[0]!;
    loop=undefined;looping=false;
    if(!performNow())return;
    selected=[...layers].filter(l=>l.family==="Melody").sort((a,b)=>b.notes.length-a.notes.length)[0]?.name??layers[0]?.name??"";
    shown=new Set(layers.filter(l=>l.pitched).map(l=>l.name));fitted=false;syncDock();fitButton.setAttribute("aria-pressed","false");buildChips();
    syncRows();syncControls();applyLoop();renderTracks();renderMarkers();
    history.replaceState(null,"","#"+id);
    loading.hidden=true;
    // Arrange opens on the whole track, so its shape reads at once. The piano roll opens on about sixteen bars,
    // starting where the chosen layer first sounds.
    requestAnimationFrame(()=>{
      if(disposed||ticket!==loadTicket)return;
      measure();
      if(view==="arrange"){setZoom(minZoom,0);hscroll.scrollLeft=0;sx=0;}
      else{
        setZoom(Math.max(minZoom,clipW/(barSeconds()*16)),0);
        const start=layers.find(l=>l.name===selected)?.first??0;
        hscroll.scrollLeft=Math.max(0,start*zoom-clipW*.08);sx=hscroll.scrollLeft;
      }
      select(selected,true);scheduleDraw();paint();
    });
    return true;
  }

  function refreshSources(){
    if(!perf)return;
    const notes=drumSources(adapter,perf.notes,state.edits);
    indexOriginals(notes);
    layers=groupLayers({...perf,notes});barPeaks.clear();barRuns.clear();
    for(const layer of layers){layer.peak=origPeak.get(layer.name)??layer.peak;if(noteEditCount(state.edits))refreshLayer(layer.name);}
  }
  function rebuildLanes(){
    const scroll=rowsV.scrollTop;
    refreshSources();
    if(!layers.some(l=>l.name===selected))selected=layers[0]?.name??"";
    buildRows();rowsV.scrollTop=scroll;
    player.setEdits(state.edits,false);
    if(preview)patternPlayer.setEdits(state.edits,false);
  }
  function performNow(){
    try{written=adapter.perform(info.id,state.seed,state.key,state.source);perf={...written};}
    catch(error){loading.hidden=false;loading.textContent="Could not perform this track: "+String((error as Error)?.message??error);return;}
    alignToBar(state,perf.bar);
    refreshSources();
    rememberDock();pausePattern();preview=undefined;patternRange=undefined;editPat.clear();arrangeTop=0;rowsV.scrollTop=0;
    selKey="";selClip=undefined;undoStack=[];redoStack=[];
    // Every row is patterns on a timeline. Rows an older save left free (or hand-edited) become patterns of what they play now,
    // and the drums become one kit lane. Nothing audible changes.
    const handEdited=(name:string)=>Object.keys(state.edits.notes).some(k=>k.startsWith(name+"@"))||state.edits.added.some(a=>a.layer===name);
    if(layers.some(l=>l.virtual)&&!kitOn())makeKit(true,kitMembers().some(l=>handEdited(l.name))?"heard":"written");
    for(const layer of layers){
      if(layer.virtual||(kitOn()&&kitMembers().includes(layer))||patternOf(layer.name))continue;
      makePattern(layer.name,true);
    }
    nameDefaults();
    state.patterned=true;
    syncLength(false);
    player.load(perf);
    if(noteEditCount(state.edits))pushNotes();
    player.setEdits(state.edits,false);
    keySelect.replaceChildren(...info.keys.map(k=>h("option",{value:k,text:adapter.keyName(k)})));
    keySelect.value=String(state.key);seedInput.value=state.seed;
    computeRange();
    measure();
    rowH=14;showRange(heightRange,rowH);
    buildRows();buildRoll();syncView();
    sx=0;hscroll.scrollLeft=0;
    zoom=minZoom;hspace.style.width=Math.ceil(timeline()*zoom)+"px";
    scheduleDraw();
    return true;
  }

  async function reperform(keep=true){
    const was=player.playing,at=player.position();
    player.pause();
    performNow();
    player.seek(Math.min(at,(perf?.seconds??0)-.1));
    syncControls();if(keep)persist();renderMarkers();
    if(was)await player.play();
  }

  // ---------- animation ----------
  let lastNow="";
  let meterSamples=new Uint8Array(0);
  function paint(){
    const label=player.playing?"Pause":"Play";
    if(!playButton.firstChild||playButton.getAttribute("aria-label")!==label){
      playButton.replaceChildren(icon(player.playing?PAUSE:PLAY));
      playButton.setAttribute("aria-label",label);
    }
    if(!perf)return;
    const pos=player.position(),section=perf.sections.find(s=>pos>=s.from&&pos<s.until);
    const now=`${songClock(pos)} / ${songClock(perf.seconds)}|bar ${barBeat(pos)}${section?` · ${section.name}`:""}`;
    if(now!==lastNow){
      lastNow=now;const [a,b]=now.split("|");
      clockEl.replaceChildren(a!,h("small",{text:b}));
    }
    if(player.playing&&following){
      const head=pos*zoom;
      if(head-sx>clipW-60||head<sx){hscroll.scrollLeft=Math.max(0,head-clipW*.2);sx=hscroll.scrollLeft;scheduleDraw();}
    }
    positionOverlays();
    if(dockTick&&(player.playing||pos!==lastDockPos)){lastDockPos=pos;dockTick();}
    dockMark?.();
    if(view==="arrange")for(const row of rows.values()){
      const starts=row.layer.starts,i=lowerBound(starts,pos+1e-6)-1;
      const hit=String(i>=0&&player.playing&&pos-starts[i]!<.14&&audibleRow(edited(),row.layer.name));
      if(row.led.dataset.hit!==hit)row.led.dataset.hit=hit;
      if(!row.el.hidden){
        const active=activeIndex(row.layer,pos);
        if(active!==row.active){row.active=active;drawLane(row);}
      }
    }
    if(view==="roll"&&!dockActive()&&player.playing)scheduleDraw();
    const analyser=player.level;
    const bar=meter.firstElementChild as HTMLElement;
    if(analyser&&player.playing){
      if(meterSamples.length!==analyser.fftSize)meterSamples=new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(meterSamples);
      let peak=0;for(const v of meterSamples)peak=Math.max(peak,Math.abs(v-128)/128);
      bar.style.width=Math.min(100,Math.sqrt(peak)*100)+"%";
    }else bar.style.width="0";
  }

  // ---------- keys ----------
  const keydown=(event:KeyboardEvent)=>{
    // Inside the Emeris app the lab can sit hidden behind another tab; it must not answer keys then.
    if(root.offsetParent===null||event.defaultPrevented||event.isComposing)return;
    if(isTyping(event.target))return;
    const key=event.key.toLowerCase();
    if(key==="?"){
      event.preventDefault();if(!event.repeat)shortcuts.togglePopover();return;
    }
    if(!perf||!loading.hidden||!setsPanel.hidden)return;
    if(key==="escape"&&root.querySelector(":popover-open"))return;
    if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&!event.altKey&&key==="d"){
      event.preventDefault();
      if(event.repeat)return;
      if(dockActive()){dockKey?.(event);return;}
      if(!selClip||view!=="arrange")return;
      const row=patternOf(selClip.layer),source=row?.clips.find(c=>c.id===selClip!.id);
      if(!row||!source)return;
      const copy=nextBlock(row,source,Infinity,newId());
      if(!copy){const hint=patBar.querySelector(".ml-pal-hint");if(hint)hint.textContent="No room after this block";return;}
      remember();row.clips.push(copy);selClip.id=copy.id;noteChanged([selClip.layer],true);
      if((copy.at+copy.length)*zoom>sx+clipW)hscroll.scrollLeft=(copy.at+copy.length)*zoom-clipW*.9;
      return;
    }
    if((event.ctrlKey||event.metaKey)&&(key==="z"||key==="y")){
      event.preventDefault();
      if(key==="y"||event.shiftKey)redo();else undo();
      return;
    }
    if(event.ctrlKey||event.metaKey)return;
    if(event.target instanceof HTMLInputElement&&event.target.type==="range"&&
      (key.startsWith("arrow")||["home","end","pageup","pagedown"].includes(key)))return;
    if(event.repeat&&[" ","l","m","s","r"].includes(key)){event.preventDefault();return;}
    if(event.altKey)return;
    if(dockActive()&&dockKey?.(event))return;
    if(event.shiftKey&&key!==" ")return;
    if(markerSel&&(key==="delete"||key==="backspace")){event.preventDefault();removeMarker(markerSel);return;}
    if(markerSel&&key==="escape"){closeMarker();return;}
    if(brushOn&&key==="escape"){brushOn=false;renderPalette();return;}
    if(view==="arrange"&&selClip&&(key==="delete"||key==="backspace")){event.preventDefault();deleteClip();return;}
    if(selClip&&key==="escape"){selClip=undefined;scheduleDraw();return;}
    // With a note picked in the piano roll, the arrow keys and Delete edit it.
    if(!dockActive()&&selKey&&findNote(selKey)){
      const unit=snapUnit();
      if(key==="delete"||key==="backspace"){event.preventDefault();deleteSelected();return;}
      if(key==="arrowup"){event.preventDefault();nudgeNote(0,1);return;}
      if(key==="arrowdown"){event.preventDefault();nudgeNote(0,-1);return;}
      if(key==="arrowright"){event.preventDefault();nudgeNote(unit,0);return;}
      if(key==="arrowleft"){event.preventDefault();nudgeNote(-unit,0);return;}
      if(key==="escape"){selKey="";syncNote();scheduleDraw();return;}
    }
    const local=dockActive()&&!!preview&&patternFocus;
    const usePattern=event.shiftKey?dockActive()&&!!preview&&!local:local;
    // Space plays and pauses. A focused button would also click itself when Space is released, toggling twice and looking stuck.
    if(key===" "){event.preventDefault();(document.activeElement as HTMLElement|null)?.blur?.();if(usePattern)togglePattern();else toggleSong();}
    else if(key==="home"){
      event.preventDefault();
      if(local)seekPattern(patternLoop&&patternRange?patternRange.from:0);
      else{const start=looping&&loop?loop.from:0;player.seek(start);hscroll.scrollLeft=start*zoom;paint();}
    }
    else if(key==="l"){
      if(local){patternLoop=!patternLoop;applyPatternLoop();}else toggleLoop();
    }
    else if(key==="m"&&selected)patch({mute:!rowEdit(selected).mute});
    else if(key==="s"&&selected)patch({solo:!rowEdit(selected).solo});
    else if(key==="r"){view=view==="roll"?"arrange":"roll";localStorage.setItem("emeris-lab-view",view);syncView();}
    else if(key==="escape"){loop=undefined;looping=false;applyLoop();positionOverlays();}
  };
  // Capture Save before numeric and rename fields stop propagation. Blur commits a pending value.
  const saveKey=(event:KeyboardEvent)=>{
    if(root.offsetParent===null||!saveShortcut(event)||event.defaultPrevented)return;
    event.preventDefault();
    if(event.repeat||event.isComposing||!loading.hidden||setsPanel.inert)return;
    const field=document.activeElement;
    if(field instanceof HTMLElement&&root.contains(field)&&isTyping(field))field.blur();
    if(field===markText&&markText.value.trim())addMarker("note");
    saveButton.click();
  };
  window.addEventListener("keydown",saveKey,true);
  window.addEventListener("keydown",keydown);
  const resize=new ResizeObserver(()=>{measure();scheduleDraw();});
  resize.observe(rulerClip);resize.observe(rowsV);

  const frames=playbackFrames(root,()=>player.playing||patternPlayer.playing,()=>{
    if(!player.playing&&patternPlayer.playing)dockTick?.();
    else paint();
  });
  readPalette();
  syncView();
  renderTracks();
  void store.unsaved().then(found=>{unsaved=found;renderTracks();});
  const first=decodeURIComponent(location.hash.slice(1));
  void openTrack(adapter.tracks.some(t=>t.id===first)?first:adapter.tracks[0]!.id).then(frames.refresh);
  options.onReady?.({
    pause:()=>{pausePattern();if(setIndex>=0)stopSet();else player.pause();},
    async open(track){
      pausePattern();
      if(state?.track!==track.id&&!await openTrack(track.id))return;
      history.replaceState(null,"","#"+track.id);
      loop=undefined;looping=false;applyLoop();
      player.seek(track.bars*barSeconds());
      if(track.playing)await player.play();
      requestAnimationFrame(()=>{measure();hscroll.scrollLeft=Math.max(0,player.position()*zoom-clipW*.35);scheduleDraw();});
    }
  });

  return ()=>{disposed=true;frames.dispose();resize.disconnect();window.removeEventListener("keydown",keydown);window.removeEventListener("keydown",saveKey,true);document.removeEventListener("pointerdown",closeSets);document.removeEventListener("keydown",closeSets);patternPlayer.dispose();player.dispose();root.remove();};
}
