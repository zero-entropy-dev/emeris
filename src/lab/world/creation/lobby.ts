import type { mountMeadow } from "../meadow-view";
import { maxFileBytes } from "../meadow-file";
import type { Creation } from "./definition";
import { LocalWorld,library,readCreation } from "./files";
import { mountOpenView } from "./open-view";
import { readOpenWorld,type OpenWorld } from "./open-world";
import { readPlace,type Place } from "../land/ground";
import { mountPlace } from "../land/view";
import {worldHome} from "../world-home";
import {mountSpace} from "./space-view";
import {readSpace,type Space} from "./space";

export function mountLobby(home:HTMLElement, landscape:HTMLElement,meadow:ReturnType<typeof mountMeadow>,
  open:(doc:Creation,storage?:LocalWorld)=>void) {
  const action = (key:string) => home.querySelector<HTMLButtonElement>('[data-world="'+key+'"]')!;
  const view=mountSpace(home);
  const drawing=worldHome("drawing");
  home.after(drawing);
  const old=mountOpenView(drawing);
  drawing.querySelector<HTMLButtonElement>('[data-world="menu"]')!.onclick=()=>{if(old.canLeave())show();};
  let land:ReturnType<typeof mountPlace>|undefined;
  function showLand(doc?:Place,storage?:LocalWorld){
    toggle(false);home.hidden=true;landscape.hidden=false;
    land??=mountPlace(landscape);
    if(doc)land.open(doc,storage);
  }
  action("landscape").onclick=()=>{if(view.canLeave())showLand();};
  landscape.querySelector<HTMLButtonElement>('[data-world="menu"]')!.onclick=()=>{if(land?.canLeave())show();};
  const menu=home.querySelector<HTMLElement>(".wh-menu")!;
  const loadOptions = home.querySelector<HTMLElement>(".wh-load")!;
  const notice = home.querySelector("output")!;
  const file = document.createElement("input");
  file.type="file";file.accept=".json,application/json";file.hidden=true;home.append(file);
  const list=document.createElement("div");
  loadOptions.prepend(list);
  function loadWorld(doc:Space|Place|Creation|OpenWorld,storage?:LocalWorld){
    show();
    if("appearance" in doc){view.open(doc,storage);return;}
    if("light" in doc){showLand(doc,storage);return;}
    if(!("kinds" in doc)){drawing.hidden=false;old.open(doc,storage);}
    else open(doc,storage);
    home.hidden=true;
  }
  function expand(on:boolean){
    loadOptions.hidden=!on;
    action("load").setAttribute("aria-expanded",String(on));
  }
  function report(error:unknown){
    notice.textContent=error instanceof Error?error.message:"Unable to load this file.";
  }
  function show() {
    home.hidden=false;drawing.hidden=landscape.hidden=true;
    toggle(false);
  }
  function toggle(on:boolean){
    menu.hidden=!on;
    action("menu").setAttribute("aria-expanded",String(on));
    expand(false);
    if(!on)return;
    action("draft").hidden=!meadow.draft.available;
    action("draft").querySelector("small")!.textContent=meadow.draft.edit.paused?"Paused":"Resume";
    list.replaceChildren();
    for(const entry of library()){
      const row=document.createElement("div"),load=document.createElement("button"),remove=document.createElement("button");
      load.textContent=entry.title;
      const subtitle=document.createElement("small");
      subtitle.textContent=entry.seed===undefined?entry.type:entry.type+" · "+entry.seed;
      load.append(subtitle);
      load.onclick=()=>{
        try {
          const local=new LocalWorld(entry.key);
          const doc=local.load();
          if(!view.canLeave())return;
          loadWorld(doc,local);
        } catch(error){report(error);}
      };
      remove.textContent="×";remove.title="Remove local draft";
      remove.setAttribute("aria-label","Remove local draft "+entry.title);
      remove.onclick=()=>{
        if(!window.confirm("Remove the local draft “"+entry.title+"”? Saved files will be kept."))return;
        try{localStorage.removeItem(entry.key);toggle(true);expand(true);}catch(error){report(error);}
      };
      row.className="wh-saved";row.append(load,remove);list.append(row);
    }
    action("load").querySelector("small")!.textContent=list.childElementCount||meadow.draft.available?"Local drafts or a saved file":"Choose a saved world";
  }
  action("draft").onclick=()=>{home.hidden=true;meadow.enter();};
  action("menu").onclick=()=>toggle(menu.hidden);
  home.addEventListener("click",e=>{
    if(!menu.hidden&&!menu.contains(e.target as Node)&&!action("menu").contains(e.target as Node))toggle(false);
  });
  action("new").onclick=()=>{if(view.canLeave()){show();view.open();}};
  file.setAttribute("aria-label","Load a saved world");
  action("load").setAttribute("aria-controls",loadOptions.id);
  action("load").onclick=()=>{
    if(!list.childElementCount&&!meadow.draft.available)file.click();
    else expand(loadOptions.hidden);
  };
  home.onkeydown=e=>{
    if(e.key!=="Escape"||menu.hidden)return;
    if(!loadOptions.hidden){expand(false);action("load").focus();}
    else {toggle(false);action("menu").focus();}
    e.stopImmediatePropagation();
  };
  action("file").onclick=()=>file.click();
  file.onchange=async()=>{
    const chosen=file.files?.[0];file.value="";
    if(!chosen)return;
    home.inert=true;
    try {
      if(chosen.size>maxFileBytes)throw Error("World files support up to 8 MB.");
      const text=await chosen.text();
      const data=JSON.parse(text);
      if(!view.canLeave())return;
      if(data?.format==="emeris-meadow"){meadow.open(text);home.hidden=true;}
      else if(data?.source?.type==="space")loadWorld(readSpace(text));
      else if(data?.source?.type==="landscape")loadWorld(readPlace(text));
      else if(data?.source?.type==="open")loadWorld(readOpenWorld(text));
      else loadWorld(readCreation(text));
    } catch(error){report(error);} finally {home.inert=false;}
  };
  show();
  return {show,hide:()=>{home.hidden=drawing.hidden=landscape.hidden=true;}};
}
