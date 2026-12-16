/// <reference types="vite/client" />
import "./observatory.css";
import template from "./log.html?raw";
import { landscape } from "./art";
import { watchVisible } from "../../src/lab/visibility";
import { el, button, reader, plain } from "./reader";

const identity={
  emeris:{name:"Emeris",kind:"Engine & creative suite",colour:"#99dfc7"},
  waymark:{name:"Waymark",kind:"Godot · Pilgrimage",colour:"#efbc80"},
  asterion:{name:"Asterion",kind:"Emeris · Exploration",colour:"#a8cff8"}
};
type Entry={label:string;body:string;date:string};
type Project={id:keyof typeof identity;history:Entry[];source:string;focus:string;focusSource:string;
  road:string;roadSource:string;extra?:string;extraSource?:string;exhibit:boolean;missing:string[]};
type View="Dev log"|"Roadmap"|"Research"|"Design"|"Plan";
const api="/api/observatory/";

function devLog(p:Project,signal:AbortSignal){
  const frame=el("iframe","ob-frame");
  frame.title=identity[p.id].name+" development log";
  frame.setAttribute("sandbox","allow-scripts");
  frame.onload=()=>{
    if(signal.aborted)return;
    const channel=new MessageChannel();
    frame.contentWindow!.postMessage("log","*",[channel.port2]);
    let etag="",busy=false,hasData=false,timer:number|undefined;
    function close(){
      disconnect();
      clearInterval(timer);
      channel.port1.close();
      signal.removeEventListener("abort",close);
    }
    async function update(){
      if(signal.aborted||busy)return;
      busy=true;
      try{
        const response=await fetch(api+"log/"+p.id,{signal,cache:"no-store",headers:etag?{"If-None-Match":etag}:{}});
        if(response.status===304)return;
        if(!response.ok)throw Error("Index unavailable");
        const data=await response.json();
        channel.port1.postMessage(data);
        hasData=true;
        etag=response.headers.get("etag")||"";
      }catch{
        if(signal.aborted)return;
        if(!hasData&&p.id==="waymark"&&p.exhibit){
          close();
          frame.onload=null;frame.removeAttribute("srcdoc");frame.src=api+"waymark";
        }else{
          channel.port1.postMessage({error:"Index unavailable · retrying"});
          etag="";
        }
      }finally{busy=false;}
    }
    const disconnect=watchVisible(frame,shown=>{
      clearInterval(timer);
      if(!shown)return;
      timer=window.setInterval(update,4000);
      void update();
    });
    signal.addEventListener("abort",close,{once:true});
  };
  frame.srcdoc=template;
  return frame;
}

function research(){
  const frame=el("iframe","ob-frame");
  frame.title="Emeris direction research";
  frame.setAttribute("sandbox","allow-scripts");
  frame.src=api+"emeris";
  return frame;
}

function workspace(p:Project,home:()=>void,signal:AbortSignal){
  const node=el("div","ob-project");
  const nav=el("nav","ob-nav");
  const meta=identity[p.id];
  node.style.setProperty("--accent",meta.colour);
  nav.setAttribute("aria-label",meta.name);
  nav.append(button("← Observatory",home,"ob-back"),el("strong","",meta.name));
  const panes=new Map<View,HTMLElement>();
  const tabs=new Map<View,HTMLButtonElement>();
  function open(view:View){
    let pane=panes.get(view);
    if(!pane){
      pane=el("div","ob-pane");
      pane.setAttribute("aria-label",view);
      pane.setAttribute("role","region");
      pane.tabIndex=0;
      node.append(pane);panes.set(view,pane);
      if(view==="Dev log")pane.append(devLog(p,signal));
      else if(view==="Plan")pane.append(reader(p.focus,p.focusSource));
      else if(view==="Roadmap")pane.append(reader(p.road,p.roadSource));
      else if(view==="Research"&&p.exhibit)pane.append(research());
      else pane.append(reader(p.extra||"",p.extraSource||""));
    }
    panes.forEach((page,key)=>page.hidden=key!==view);
    tabs.forEach((tab,key)=>tab.setAttribute("aria-pressed",String(key===view)));
  }
  const views:View[]=["Dev log"];
  if(p.id==="emeris"&&p.focus)views.push("Plan");
  views.push("Roadmap");
  if(p.id==="emeris"&&(p.exhibit||p.extra))views.push("Research");
  if(p.id==="asterion"&&p.extra)views.push("Design");
  for(const view of views){
    const tab=button(view,()=>open(view),"ob-tab");
    tabs.set(view,tab);nav.append(tab);
  }
  node.append(nav);
  open("Dev log");
  return {node,open};
}

function dashboard(projects:Project[],reload:()=>void,signal:AbortSignal){
  const root=el("div","ob-root");
  const home=el("div","ob-home ob-pane");
  const wrap=el("div","ob-width");
  const header=el("header","ob-row");
  const title=el("h1","","Observatory");
  const refresh=button("↻  Refresh",reload);
  refresh.title="Reread local files and reset open views";
  header.append(title,refresh);
  const cards=el("div","ob-cards");
  const notes=el("div","ob-notes");
  const workspaces=new Map<Project,ReturnType<typeof workspace>>();
  for(const p of projects){
    const meta=identity[p.id];
    function visit(view?:View){
      let page=workspaces.get(p);
      if(!page){
        page=workspace(p,()=>{
          page!.node.hidden=true;home.hidden=false;card.focus({preventScroll:true});
        },signal);
        root.append(page.node);
        workspaces.set(p,page);
      }
      home.hidden=true;page.node.hidden=false;
      if(view)page.open(view);
      page.node.querySelector("button")?.focus({preventScroll:true});
    }
    const card=button("",()=>visit(),"ob-card");
    card.style.setProperty("--accent",meta.colour);
    card.append(landscape(p.id),el("small","ob-label",meta.kind),el("span","ob-name",meta.name),el("span","ob-arrow","↗"));
    cards.append(card);
    const note=button("",()=>visit("Dev log"),"ob-note");
    note.style.setProperty("--accent",meta.colour);
    const item=p.history.find(entry=>entry.date)||p.history[0];
    note.append(el("strong","",meta.name),el("span","",plain(item?.body||"No dated notes")),el("small","",item?.date||"Undated"));
    notes.append(note);
  }
  wrap.append(header,cards,el("h2","","Latest project notes"),notes);
  home.append(wrap);root.append(home);
  return root;
}

export async function mount(host:HTMLElement){
  let busy=false;
  let current:AbortController|undefined;
  const motion=()=>host.toggleAttribute("data-still",document.hidden||!document.hasFocus());
  window.addEventListener("blur",motion);
  window.addEventListener("focus",motion);
  document.addEventListener("visibilitychange",motion);
  motion();
  async function load(){
    if(busy)return;
    busy=true;
    host.setAttribute("aria-busy","true");
    let message="Could not reach the local Emeris hub.";
    try{
      const response=await fetch(api,{cache:"no-store"});
      if(!response.ok){
        message=response.status===404
          ?"This hub has no Observatory route. Close all Emeris hub windows and reopen Emeris to load the update."
          :"The local hub could not serve project records (HTTP "+response.status+").";
        throw Error(message);
      }
      message="The hub returned unreadable project records.";
      const data:Project[]=await response.json();
      message="Observatory could not display the loaded records.";
      const next=new AbortController();
      const page=dashboard(data,load,next.signal);
      current?.abort();
      current=next;
      host.replaceChildren(page);
    }catch(error){
      console.error("Observatory",error);
      const warning=el("div","ob-empty",message+" ");
      warning.append(button("Try again",load));
      host.querySelector(".ob-empty[data-error]")?.remove();
      warning.dataset.error="";
      host.prepend(warning);
    }finally{
      host.removeAttribute("aria-busy");busy=false;
    }
  }
  await load();
}
