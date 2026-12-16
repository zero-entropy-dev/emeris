import "./listen.css";
import { songSpan } from "./song-length";
import "./controls.css";
import {bindRanges,showRange} from "./ranges";
import { bakeTrack } from "./bake";
import { alignToBar, cleanState, clock, defaultSeed, type LabAdapter, type LabNote, type LabTrackInfo, type TrackState } from "./model";
import { LabPlayer } from "./player";
import { playbackFrames } from "../visibility";
import { LabStore } from "./store";
import type { SetInfo } from "./sets";
import { visualiser } from "./visualiser/view";
import { overview } from "./visualiser/overview";
import { paintCover } from "./listen-art";
import type { TrackPosition } from "./view";

export type ListeningPage={enter:(at?:TrackPosition)=>Promise<void>;pause:()=>void};

const icons={
  play:"M7 4v16l13-8z",pause:"M6 4h4v16H6zM14 4h4v16h-4z",
  prev:"M5 5h2v14H5zM19 5v14L8 12z",next:"M17 5h2v14h-2zM5 5v14l11-7z",
  volume:"M3 9v6h4l5 4V5L7 9zM15 7a6 6 0 0 1 0 10l-1-1.7a4 4 0 0 0 0-6.6zM18 4a10 10 0 0 1 0 16l-1-1.7a8 8 0 0 0 0-12.6z",
  muted:"M3 9v6h4l5 4V5L7 9zM15 8l3 3 3-3 1 1-3 3 3 3-1 1-3-3-3 3-1-1 3-3-3-3z",
};
const svg=(key:keyof typeof icons)=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[key]}"/></svg>`;
const number=(n:number)=>String(n).padStart(2,"0");

export function mountListener<N extends LabNote>(host:HTMLElement,adapter:LabAdapter<N>,edit:(at?:TrackPosition)=>void):ListeningPage{
  const root=document.createElement("div");
  root.className="listen";
  bindRanges(root);
  root.innerHTML=`
    <div class="ls-head">
      <div><small>Listen</small><h1></h1></div>
      <label>Saved set <select aria-label="Choose a saved set"></select></label>
      <button class="ls-back">← Studio</button>
    </div>
    <p class="ls-status" role="status"></p>
    <div class="ls-body">
      <section class="ls-deck" aria-label="Now playing">
        <canvas class="ls-cover" width="1440" height="600" aria-hidden="true"></canvas>
        <div class="ls-title">
          <div><small class="ls-part"></small><h2 aria-live="polite"></h2></div>
          <div class="ls-modes" role="group" aria-label="Visualiser style">
            <button data-mode="pulse" aria-pressed="true">Pulse</button>
            <button data-mode="score" aria-pressed="false">Score</button>
          </div>
          <div class="ls-actions"><button class="ls-view" aria-pressed="false">Visualise</button><button class="ls-edit" title="Open this bar in the working version without restoring the set">Open working track ↗</button></div>
        </div>
        <canvas class="ls-visualiser" role="img" aria-label="Music visualiser with live spectrum and simultaneous instrument parts"></canvas>
        <div class="ls-seek">
          <canvas aria-hidden="true"></canvas>
          <span class="ls-preview" hidden aria-hidden="true"></span>
          <input type="range" aria-label="Seek in track" min="0" max="1" step=".01" value="0">
        </div>
        <div class="ls-times"><time>0:00</time><span></span><time>0:00</time></div>
        <div class="ls-controls">
          <button class="ls-repeat" aria-pressed="false" title="Repeat this track">Repeat</button>
          <div class="ls-transport">
            <button class="ls-prev" aria-label="Previous track">${svg("prev")}</button>
            <button class="ls-play" aria-label="Play">${svg("play")}</button>
            <button class="ls-next" aria-label="Next track">${svg("next")}</button>
          </div>
          <div class="ls-volume"><button aria-label="Mute">${svg("volume")}</button><input aria-label="Listening volume" type="range" min="0" max="100" value="100"></div>
        </div>
        <div class="ls-notice" role="status"></div>
      </section>
      <section class="ls-side" aria-label="Running order">
        <div class="ls-summary"><span></span><button>Play all</button></div>
        <ol></ol>
      </section>
    </div>`;
  host.append(root);
  const el=<T extends HTMLElement=HTMLElement>(q:string)=>root.querySelector<T>(q)!;
  el("h1").textContent=adapter.title;
  el(".ls-back").onclick=()=>edit();
  const status=el(".ls-status");
  function notice(text:string){
    status.textContent=text;
    if(text)visual.show(false);
  }
  const store=new LabStore(adapter.id,()=>{},adapter);
  let sources:SetInfo[]=[];
  const source=el<HTMLSelectElement>("select"),list=el("ol"),message=el(".ls-notice");
  const seek=el<HTMLInputElement>(".ls-seek input"),volume=el<HTMLInputElement>(".ls-volume input");
  const play=el<HTMLButtonElement>(".ls-play"),prev=el<HTMLButtonElement>(".ls-prev"),next=el<HTMLButtonElement>(".ls-next");
  const repeat=el(".ls-repeat"),editButton=el<HTMLButtonElement>(".ls-edit");
  let tracks:readonly LabTrackInfo[]=[],index=-1,request=0,collection=0,repeatOne=false,active=false;
  let snapshot:Record<string,TrackState>={},rows:HTMLButtonElement[]=[],lastVolume=100;
  let ready=false,finished=false;
  const player=new LabPlayer(adapter,paint,()=>{
    if(repeatOne){void toggle();return;}
    if(index+1<tracks.length)void select(index+1,true);
    else{finished=true;paint();}
  });

  const visual=visualiser(root,adapter,paint);
  const drawProgress=overview(root,paint);
  const frames=playbackFrames(root,()=>active&&player.playing,draw);
  function paint(){frames.refresh();}
  function draw(){
    if(!active)return;
    const running=player.playing;
    const label=running?"Pause":"Play";
    if(play.getAttribute("aria-label")!==label){
      play.setAttribute("aria-label",label);play.innerHTML=svg(running?"pause":"play");
    }
    if(root.dataset.playing!==String(running))root.dataset.playing=String(running);
    const perf=player.performance;
    if(perf&&ready){
      const t=finished?perf.seconds:player.position();
      seek.value=String(t);
      const section=perf.sections.find(s=>t>=s.from&&t<s.until);
      const time=clock(t);
      if(el(".ls-times time").textContent!==time){
        el(".ls-times time").textContent=time;
        seek.setAttribute("aria-valuetext",time+" of "+clock(perf.seconds));
      }
      const part=finished?"End of set":section?.name??"Ending";
      if(el(".ls-times span").textContent!==part)el(".ls-times span").textContent=part;
      drawProgress(perf,t);
      if(!host.hidden)visual.paint(perf,t,running?player.level:undefined);
    }
  }
  async function trackData(t:LabTrackInfo){
    const raw=snapshot[t.id];
    if(!raw)throw Error("Track missing from saved set.");
    const state=cleanState(raw,t.id,defaultSeed(t.id),t.keys[0]!);
    if(!t.keys.includes(state.key))state.key=t.keys[0]!;
    const perf=adapter.perform(t.id,state.seed,state.key,state.source);
    return {state,perf};
  }
  async function select(i:number,autoplay:boolean,at=0){
    const track=tracks[i];
    if(!track)return;
    if(autoplay)pendingVisual=undefined;
    const ticket=++request;
    player.pause();ready=false;finished=false;
    visual.clear();
    play.disabled=seek.disabled=editButton.disabled=true;
    prev.disabled=i===0;next.disabled=i===tracks.length-1;
    rows[index]?.removeAttribute("aria-current");index=i;
    rows[i]!.setAttribute("aria-current","true");
    if(list.scrollHeight>list.clientHeight){
      const y=rows[i]!.getBoundingClientRect().top-list.getBoundingClientRect().top;
      if(y<0||y+rows[i]!.offsetHeight>list.clientHeight)list.scrollTop+=y-list.clientHeight*.33;
    }
    el("h2").textContent=track.name;
    el(".ls-part").textContent="Track "+number(i+1)+" / "+number(tracks.length);
    message.textContent="";
    try{
      const [{state,perf}]=await Promise.all([trackData(track),autoplay?player.prepare():undefined]);
      if(ticket!==request)return;
      alignToBar(state,perf.bar);
      const audio=bakeTrack(adapter,perf,state);
      player.load({...perf,...audio});
      paintCover(el<HTMLCanvasElement>(".ls-cover"),track.id,adapter.tracks.indexOf(track));
      seek.max=String(audio.seconds);
      el(".ls-times time:last-child").textContent=clock(audio.seconds);
      const bpm=Math.round(perf.beats*60/audio.bar);
      el(".ls-part").textContent+=`   ·   ${bpm} BPM${perf.scale?"   ·   "+perf.scale.mode:""}`;
      history.replaceState(null,"","#"+encodeURIComponent(track.id));
      ready=true;play.disabled=seek.disabled=editButton.disabled=false;
      player.seek(Math.min(at*audio.bar,audio.seconds));
      if(autoplay)await player.play();
    }catch(error){
      if(ticket!==request)return;
      message.textContent="Could not play "+track.name+". "+String(error);
      play.disabled=false;
    }
  }
  async function toggle(){
    if(!ready||finished){await select(finished?0:index,true);return;}
    try{await player.toggle();}catch(error){player.pause();message.textContent=String(error);}
  }
  function jump(to:number){if(ready){finished=false;player.seek(to);paint();}}
  play.onclick=()=>void toggle();
  prev.onclick=()=>void select(index-1,true);
  next.onclick=()=>void select(index+1,true);
  el(".ls-summary button").onclick=()=>{
    repeatOne=false;repeat.setAttribute("aria-pressed","false");void select(0,true);
  };
  repeat.onclick=()=>{repeatOne=!repeatOne;repeat.setAttribute("aria-pressed",String(repeatOne));};
  seek.oninput=()=>jump(Number(seek.value));
  editButton.onclick=()=>{
    const song=tracks[index],perf=player.performance;
    if(!ready||!song||!perf)return;
    edit({id:song.id,bars:player.position()/perf.bar,playing:false});
  };
  const mute=el(".ls-volume button");
  function setLevel(level:number){
    showRange(volume,level);
    if(level)lastVolume=level;
    mute.innerHTML=svg(level?"volume":"muted");mute.setAttribute("aria-label",level?"Mute":"Unmute");
    player.setMonitor(level/100);
  }
  showRange(volume,100);
  volume.oninput=()=>setLevel(Number(volume.value));
  mute.onclick=()=>setLevel(Number(volume.value)?0:lastVolume);
  window.addEventListener("keydown",event=>{
    if(!active||host.hidden||status.textContent||root.dataset.busy==="true"||event.ctrlKey||event.metaKey||event.altKey)return;
    if(event.target instanceof HTMLSelectElement)return;
    if(event.key===" "){event.preventDefault();if(!event.repeat)void toggle();}
    else if(event.key==="ArrowRight"||event.key==="ArrowLeft"){
      if(event.target instanceof HTMLInputElement)return;
      event.preventDefault();
      const by=event.key==="ArrowRight"?1:-1;
      if(event.shiftKey)void select(index+by,true);
      else jump(player.position()+by*10);
    }
  });

  async function lengths(token:number){
    let total=0,complete=true;
    for(const [i,t] of tracks.entries()){
      if(token!==collection)return;
      try{
        const {state,perf}=await trackData(t);
        if(token!==collection)return;
        alignToBar(state,perf.bar);
        const seconds=songSpan(perf,state.edits).seconds/state.edits.tempo;
        total+=seconds;
        rows[i]!.querySelector("time")!.textContent=clock(seconds);
      }catch{complete=false;}
      // Give the browser time to paint between performances of a large set.
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    if(token===collection&&complete){
      const min=Math.round(total/60);
      el(".ls-summary span").textContent+=min>=60?` · ${Math.floor(min/60)} h ${min%60} min`:` · ${min} min`;
    }
  }
  let pendingVisual:TrackPosition|undefined;
  async function populate(at?:TrackPosition){
    const token=++collection;
    ++request;player.pause();ready=false;
    const name=source.value;
    root.dataset.busy="true";
    root.querySelectorAll<HTMLButtonElement>(".ls-body button").forEach(b=>b.disabled=true);
    seek.disabled=true;
    try{
      const ref=sources.find(s=>s.id===name);
      if(!ref)throw Error("Set unavailable. Reopen Listen.");
      const data=await store.readSet(ref);
      if(token!==collection)return;
      const choices=adapter.tracks.filter(t=>data[t.id]);
      if(!choices.length)throw Error("No playable tracks in this set.");
      snapshot=data;tracks=choices;
      notice("");
      rows=tracks.map((t,i)=>{
        const item=document.createElement("li"),row=document.createElement("button");
        row.innerHTML=`<span>${number(i+1)}</span><strong></strong><time></time>`;
        row.querySelector("strong")!.textContent=t.name;
        row.onclick=()=>void select(i,true);
        item.append(row);
        return row;
      });
      list.replaceChildren(...rows.map(r=>r.parentElement!));
      el(".ls-summary span").textContent=tracks.length+(tracks.length===1?" track":" tracks");
      root.querySelectorAll<HTMLButtonElement>("button").forEach(b=>b.disabled=false);
      const chosen=tracks.findIndex(t=>t.id===at?.id);
      pendingVisual=at?.visualise&&chosen<0?at:undefined;
      if(at?.visualise&&chosen>=0)visual.show(true);
      await select(Math.max(0,chosen),!!at?.playing,chosen<0?0:at?.bars);
      if(token===collection&&pendingVisual&&ready)message.textContent="The requested track isn’t in this set. Choose another saved set.";
      if(token===collection)void lengths(token);
    }catch(error){if(token===collection)notice(String(error));}
    finally{if(token===collection)root.dataset.busy="false";}
  }
  source.onchange=()=>{
    const perf=player.performance;
    const at=ready&&perf?{id:tracks[index]!.id,bars:player.position()/perf.bar,playing:player.playing}:undefined;
    void populate(pendingVisual??at);
  };
  let visits=0;
  return {
    async enter(at){
      if(active&&!at){paint();return;}
      active=true;
      pendingVisual=undefined;
      const visit=++visits;
      const id=source.value;
      if(!at&&ready&&tracks[index]&&player.performance){
        at={id:tracks[index]!.id,bars:player.position()/player.performance.bar,playing:player.playing};
      }
      ready=false;
      source.replaceChildren();
      notice("Loading saved sets…");
      try{
        const saved=await store.listeningSets();
        if(visit!==visits)return;
        sources=saved;
        if(!saved.length){
          notice("No saved sets yet. In Studio, open Sets, enter a name and choose Save new.");
          return;
        }
        source.replaceChildren(...saved.map(s=>new Option(s.name,s.id)));
        if(saved.some(s=>s.id===id))source.value=id;
        await populate(at??{id:decodeURIComponent(location.hash.slice(1)),bars:0,playing:false});
      }catch(error){if(visit===visits)notice(String(error));}
    },
    pause(){
      active=false;++visits;++collection;++request;player.pause();frames.refresh();
    }
  };
}
