import "./studio.css";
import { mountBrief } from "./brief";
import { mountMeadow } from "./meadow-view";
import { worldHome } from "./world-home";
import { mountLobby } from "./creation/lobby";
import { mountWorkbench } from "./creation/workbench";
import { initialCount, type Brief } from "./draft";
import { blank,clamp,height,History,width,type Point,type Recipe } from "./composition";
import { Surface } from "./surface";
import { parseSeed } from "./session";

const slider=(key:string,label:string,min:number,max:number)=>`
  <label class="ws-range">${label}<input type="range" data-k="${key}" min="${min}" max="${max}"><output></output></label>`;
const symbol=(path:string)=>`<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="${path}"/></svg>`;
const markup=`
<div class="ws-bar">
  <button data-a="brief">← Brief</button>
  <span class="ws-context"></span>
  <button data-a="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${symbol("M6 3 2 7l4 4M2 7h8a4 4 0 0 1 4 4v2")}</button>
  <button data-a="redo" title="Redo (Ctrl+Y)" aria-label="Redo">${symbol("M10 3l4 4-4 4M14 7H6a4 4 0 0 0-4 4v2")}</button>
  <span class="ws-options">
  <button data-a="clear">Clear</button>
  <span class="ws-line"></span>
  <label>Seed <input data-a="seed" inputmode="numeric" value="1" autocomplete="off"></label>
  <button data-a="vary" title="Try a new seed while keeping placed points">${symbol("M2 4h2c4 0 4 8 8 8h2M2 12h2c4 0 4-8 8-8h2M11 1l3 3-3 3M11 9l3 3-3 3")}Vary</button>
  </span>
  <span class="ws-fill"></span>
  <span class="ws-options">
  <button data-a="keep">Keep reference</button>
  <button data-a="compare" aria-pressed="false">Compare</button>
  <span class="ws-line"></span><button data-a="examples">Examples ↗</button>
  </span>
  <button data-a="tools" aria-expanded="false" aria-controls="ws-panel">Layout tools</button>
</div>
<div class="ws-work">
  <div class="ws-stage">
    <canvas tabindex="0" aria-label="Place a point with a click. Drag points to move. Drag open space to pan. Scroll to zoom."></canvas>
    <div class="ws-hint"><span></span>Click to mark a place. Drag to move it.</div>
    <div class="ws-ref" hidden>Reference · Read only</div>
    <div class="ws-nav"><button data-a="out" aria-label="Zoom out">−</button><button data-a="fit" title="Fit canvas (Home)">100%</button><button data-a="in" aria-label="Zoom in">+</button></div>
  </div>
  <div class="ws-panel" id="ws-panel">
    <fieldset><legend>01 <b>Arrange points</b></legend>
      <label>Pattern<select data-k="pattern"><option value="scatter">Scatter</option><option value="even">Even</option><option value="clusters">Clusters</option></select></label>
      ${slider("count","Count",0,320)}
      ${slider("spread","Spread",0,100)}
      <button data-a="populate">+ Scatter points</button>
      <p class="ws-note"></p>
    </fieldset>
    <fieldset><legend>02 <b>Guide placement</b></legend>
      <label><input type="checkbox" data-k="field"> Influence field</label>
      ${slider("scale","Scale",45,450)}
      ${slider("pull","Pull",0,100)}
      <p>Higher pull favours brighter regions.</p>
    </fieldset>
    <fieldset><legend>03 <b>Connect points</b></legend>
      <label>Rule<select data-k="links"><option value="none">None</option><option value="neighbours">Nearest</option><option value="tree">Spanning tree</option><option value="mesh">Local mesh</option></select></label>
      ${slider("reach","Reach",10,360)}
      <p class="ws-rule"></p>
    </fieldset>
    <div class="ws-inspect" hidden><output></output><button data-a="remove">Remove point</button></div>
  </div>
</div>
<div class="ws-status"><output></output><span class="ws-help">Drag to move · Scroll to zoom</span><span class="ws-fill"></span><span class="ws-position"></span><span>Session only</span></div>`;

export function mountWorld(root:HTMLElement,playStudy?:()=>void){
  const studio=document.createElement("div"),examples=document.createElement("div");
  studio.id="ws";studio.innerHTML=markup;
  examples.id="wl-samples";examples.hidden=true;
  const intro=document.createElement("div");
  intro.id="wb";studio.hidden=true;
  const meadow=document.createElement("div");
  intro.hidden=true;
  const home=worldHome(),landscape=worldHome("landscape"),workshop=document.createElement("div");
  root.replaceChildren(home,landscape,workshop,meadow,intro,studio,examples);
  const leave=()=>lobby.show();
  const meadowPage=mountMeadow(meadow,()=>{
    meadow.hidden=true;intro.hidden=false;
    intro.querySelector<HTMLButtonElement>("[data-meadow]")!.focus();
  },leave);
  const bench=mountWorkbench(workshop,leave);
  const lobby=mountLobby(home,landscape,meadowPage,bench.open);
  const el=<T extends HTMLElement=HTMLElement>(selector:string)=>studio.querySelector<T>(selector)!;
  const button=(name:string)=>el<HTMLButtonElement>('[data-a="'+name+'"]');
  const seed=el<HTMLInputElement>('[data-a="seed"]');
  const canvas=el<HTMLCanvasElement>("canvas"),surface=new Surface(canvas),history=new History();
  const controls=studio.querySelectorAll<HTMLInputElement|HTMLSelectElement>("[data-k]");
  let reference:Recipe|undefined,comparing=false,selected:number|undefined,hover:number|undefined;
  const shown=()=>comparing?reference!:history.current;
  let frame=0,dirty=true;
  function paint(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if(dirty){surface.update(shown());dirty=false;}
      surface.draw(shown(),hover??selected);
      button("fit").textContent=Math.round(100*surface.zoom)+"%";
      el(".ws-hint").hidden=!!surface.sites.length||shown().field||surface.zoom!==1||surface.x!==width/2||surface.y!==height/2;
      el(".ws-status output").textContent=surface.sites.length+" points   /   "+surface.links.length+" links";
      const index=surface.sites.findIndex(p=>p.id===(hover??selected)),p=surface.sites[index];
      el(".ws-inspect").hidden=!p;
      if(p){
        const links=surface.links.filter(pair=>pair.includes(index)).length;
        el(".ws-inspect output").textContent=(p.manual?"Pinned":"Generated")+" · "+links+" links\nX "+Math.round(p.x)+"   Y "+Math.round(p.y)+(shown().field?"   F "+p.value.toFixed(2):"");
      }
      button("remove").hidden=comparing||selected===undefined;
    });
  }
  const rules={none:"Choose a rule to connect points.",neighbours:"One nearest neighbour within reach.",tree:"Join all points with minimum total length.",mesh:"Up to three nearby choices per point."};
  function sync(){
    const r=shown();
    dirty=true;hover=undefined;
    if(document.activeElement!==seed)seed.value=String(r.seed);
    seed.disabled=comparing;
    for(const control of controls){
      const k=control.dataset.k as keyof Recipe;
      if(control instanceof HTMLInputElement&&control.type==="checkbox")control.checked=r.field;
      else control.value=String(r[k]);
      const output=control.parentElement!.querySelector("output");
      if(output)output.textContent=String(r[k]);
      control.parentElement!.hidden=(k==="spread"&&r.pattern==="scatter")||(k==="reach"&&r.links!=="mesh"&&r.links!=="neighbours");
      control.disabled=comparing||(!r.field&&(k==="scale"||k==="pull"));
    }
    el(".ws-note").textContent=r.pattern==="clusters"?"Placed points guide the clusters.":"Drag a point to pin it across variations.";
    el(".ws-rule").textContent=rules[r.links];
    button("populate").hidden=r.count>0;
    button("populate").textContent=r.pattern==="clusters"?"+ Grow clusters":r.pattern==="even"?"+ Place grid":"+ Scatter points";
    if(brief.scale)button("populate").textContent+=" · "+initialCount(brief);
    button("undo").disabled=comparing||!history.past.length;
    button("redo").disabled=comparing||!history.future.length;
    button("tools").disabled=comparing;
    button("compare").disabled=!reference;
    button("compare").textContent=comparing?"Back to current":"Compare";
    button("compare").setAttribute("aria-pressed",String(comparing));
    button("keep").textContent=reference?"Replace reference":"Keep reference";
    for(const name of ["clear","keep","populate","vary"])button(name).disabled=comparing;
    button("vary").disabled=comparing||(!r.count&&!r.field);
    el(".ws-ref").hidden=!comparing;
    paint();
  }
  function change(edit:(r:Recipe)=>void){
    if(comparing)return;
    history.checkpoint();edit(history.current);selected=undefined;sync();
  }
  function step(redo=false){
    if(comparing)return;
    history.step(redo);selected=undefined;sync();
  }
  function remove(){
    const id=selected;
    if(id===undefined)return;
    change(r=>{
      if(id<0)r.anchors.splice(-id-1,1);
      else{delete r.moves[id];r.removed.push(id);}
    });
  }
  for(const control of controls){
    let editing=false;
    control.oninput=()=>{
      if(comparing)return;
      if(!editing)history.checkpoint();
      editing=true;
      const r=history.current,k=control.dataset.k!;
      if(k==="field")r.field=(control as HTMLInputElement).checked;
      else if(k==="pattern")r.pattern=control.value as Recipe["pattern"];
      else if(k==="links")r.links=control.value as Recipe["links"];
      else if(k==="count"||k==="spread"||k==="scale"||k==="pull"||k==="reach"){
        r[k]=Number(control.value);
        if(k==="count"){
          r.removed=r.removed.filter(i=>i<r.count);
          for(const id of Object.keys(r.moves))if(Number(id)>=r.count)delete r.moves[Number(id)];
        }
      }
      selected=undefined;sync();
    };
    control.onchange=()=>{editing=false;};
  }
  seed.onchange=()=>{
    try{
      const value=parseSeed(seed.value);
      if(value!==history.current.seed)change(r=>r.seed=value);
      seed.value=String(value);
    }catch{seed.value=String(history.current.seed);seed.setCustomValidity("Seed must be a whole number from 0 to 4294967295.");seed.reportValidity();}
  };
  seed.oninput=()=>seed.setCustomValidity("");
  seed.onkeydown=e=>{if(e.key==="Enter")seed.blur();};
  button("undo").onclick=()=>step();button("redo").onclick=()=>step(true);
  button("clear").onclick=()=>{change(()=>history.current=blank());surface.fit();};
  let brief:Brief={};
  const back=mountBrief(intro,draft=>{
    brief=draft;
    el(".ws-context").textContent=[brief.title||"Untitled world",brief.scale,brief.camera,brief.play,brief.genre].filter(Boolean).join(" · ");
    el(".ws-hint span").textContent=brief.idea??"";
    intro.hidden=true;studio.hidden=false;
    sync();canvas.focus();
  },playStudy);
  function showMeadow(){
    intro.hidden=studio.hidden=examples.hidden=true;
    lobby.hide();
    if(!bench.hide())return;
    meadowPage.enter();
  }
  intro.querySelector<HTMLButtonElement>("[data-meadow]")!.onclick=showMeadow;
  button("brief").onclick=()=>{studio.hidden=true;intro.hidden=false;back();};
  button("tools").onclick=()=>{
    const expanded=studio.classList.toggle("ws-expanded");
    button("tools").setAttribute("aria-expanded",String(expanded));
    button("tools").textContent=expanded?"Hide tools":"Layout tools";
  };
  button("populate").onclick=()=>change(r=>r.count=initialCount(brief));
  button("vary").onclick=()=>change(r=>r.seed=crypto.getRandomValues(new Uint32Array(1))[0]!);
  button("keep").onclick=()=>{reference=structuredClone(history.current);sync();};
  button("compare").onclick=()=>{comparing=!comparing;selected=undefined;sync();};
  button("remove").onclick=remove;
  button("examples").onclick=async()=>{
    if(!examples.childElementCount){
      try{
        const {mountExamples}=await import("./view");
        if(!examples.childElementCount)mountExamples(examples,()=>{examples.hidden=true;studio.hidden=false;paint();});
      }catch{button("examples").textContent="Retry examples";return;}
    }
    if(!studio.hidden){studio.hidden=true;examples.hidden=false;}
  };
  button("fit").onclick=()=>{surface.fit();paint();};
  button("in").onclick=()=>{surface.magnify(1.4);paint();};
  button("out").onclick=()=>{surface.magnify(1/1.4);paint();};
  canvas.onwheel=e=>{
    e.preventDefault();surface.magnify(Math.exp(-Math.sign(e.deltaY)*.16),e.offsetX,e.offsetY);paint();
  };
  const inside=(p:Point)=>p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height;
  const position=el(".ws-position");
  let drag:{x:number;y:number;id?:number;moved:boolean;pointer:number}|undefined;
  canvas.onpointerdown=e=>{
    if(e.button||drag)return;
    canvas.focus();canvas.setPointerCapture(e.pointerId);
    const id=surface.hit(surface.point(e.offsetX,e.offsetY));
    drag={x:e.clientX,y:e.clientY,id,moved:false,pointer:e.pointerId};
    selected=id;hover=undefined;paint();
  };
  canvas.onpointermove=e=>{
    const p=surface.point(e.offsetX,e.offsetY);
    position.textContent=inside(p)?"X "+Math.round(p.x)+"  Y "+Math.round(p.y):"";
    if(!drag){
      const id=surface.hit(p);
      canvas.style.cursor=id!==undefined?"grab":comparing?"default":"crosshair";
      if(id!==hover){hover=id;paint();}
      return;
    }
    if(drag.pointer!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<3)return;
    const id=drag.id;
    if(id===undefined||comparing){
      if(surface.zoom>1||surface.sites.length||shown().field)surface.pan(dx,dy);
    }
    else{
      if(!drag.moved)history.checkpoint();
      const point={x:clamp(p.x,0,width),y:clamp(p.y,0,height)};
      if(id<0)history.current.anchors[-id-1]=point;
      else history.current.moves[id]=point;
      dirty=true;
    }
    drag.x=e.clientX;drag.y=e.clientY;drag.moved=true;paint();
  };
  canvas.onpointerup=e=>{
    if(!drag||drag.pointer!==e.pointerId)return;
    const p=surface.point(e.offsetX,e.offsetY);
    if(!drag.moved&&drag.id===undefined&&inside(p)&&!comparing){
      change(r=>r.anchors.push(p));selected=-history.current.anchors.length;
    }
    drag=undefined;sync();
  };
  canvas.onlostpointercapture=()=>{if(drag){drag=undefined;sync();}};
  canvas.onpointerleave=()=>{hover=undefined;position.textContent="";paint();};
  studio.onkeydown=e=>{
    if(e.target===seed||drag)return;
    const key=e.key.toLowerCase();
    if((e.ctrlKey||e.metaKey)&&(key==="z"||key==="y"))step(key==="y"||e.shiftKey);
    else if(e.target===canvas&&key==="home"){surface.fit();paint();}
    else if(e.target===canvas&&(key==="delete"||key==="backspace"))remove();
    else if(key==="escape"){selected=undefined;comparing=false;sync();}
    else return;
    e.preventDefault();
  };
  new ResizeObserver(paint).observe(canvas);
  return showMeadow;
}
