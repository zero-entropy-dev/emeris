import "./workbench.css";
import { width,height,type Point } from "../composition";
import { parseSeed } from "../session";
import { Book } from "./book";
import { definition,type Creation,type Kind,type Item } from "./definition";
import { LocalWorld, maxKinds } from "./files";
import { distance,inside,issues } from "./generate";
import { button,itemPanel,kindPanel,swatch,worldPanel } from "./panel";
import { Bells,note,Performance,pitch } from "./performance";
import { Picture } from "./render";
import { saveFile } from "./save";

const markup=`<header>
  ${button("menu","← Menu")}<strong></strong><input aria-label="World name" maxlength="80" class="cw-title">
  <div class="cw-brushes" role="group" aria-label="Paint terrain">
    <button data-do="land"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 19 10 4l5 8 3-4 6 11Z"/></svg>Land</button>
    <button data-do="water"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 8q3-4 6 0t6 0 6 0 5 0M1 15q3-4 6 0t6 0 6 0 5 0" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>Water</button>
    <label>Size <input type="range" aria-label="Brush size" min="12" max="160"></label>
  </div>
  ${button("undo","↶ Undo")}${button("redo","↷ Redo")}${button("random","Random")}
  ${button("save","Save as…")}${button("png","Export PNG")}
  ${button("tools","Tools")}
</header>
<div class="cw-body">
  <div class="cw-main">
    <div class="cw-transport">
      ${button("play","▶ Play")}${button("stop","Reset")}${button("take","Keep positions")}
      ${button("audio","Sound off")}<span class="cw-activity"></span>
      ${button("keep","Keep reference")}${button("compare","Compare")}
    </div>
    <div class="cw-stage"><canvas width="1500" height="960" tabindex="0" aria-label="Editable scene. Drag to move and pin. Delete removes the selected item."></canvas></div>
    <div class="cw-palette"></div>
    <div class="cw-guide"><output></output><span></span></div>
  </div>
  <aside>
    <nav>${button("world","World")}${button("kinds","Kinds")}${button("inspect","Inspect")}</nav>
    <div class="cw-info"></div>
    <div class="cw-panel"></div>
  </aside>
</div>
<div class="cw-alert" role="status" hidden></div>`;

type Tool="select"|"place"|"raise"|"lower"|"wire";
type Tab="world"|"kinds"|"inspect";
type Drag={pointer:number;start:Point;last:Point;item?:Item;origin?:Point;paint?:number|"land"|"water"};

export function mountWorkbench(root:HTMLElement,exit:()=>void){
  root.hidden=true;root.className="cw";root.innerHTML=markup;
  const el=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s)!;
  const btn=(s:string)=>el<HTMLButtonElement>('[data-do="'+s+'"]');
  const canvas=el<HTMLCanvasElement>("canvas"),stage=el(".cw-stage"),panel=el(".cw-panel");
  const title=el<HTMLInputElement>(".cw-title"),alert=el(".cw-alert"),palette=el(".cw-palette");
  const picture=new Picture(),bells=new Bells();
  let simple=false;
  let material:"land"|"water"="land";
  const size=el<HTMLInputElement>(".cw-brushes input");
  size.oninput=()=>{brush=size.valueAsNumber;paint();};
  const editorLabel=canvas.getAttribute("aria-label")!;
  let book:Book, storage:LocalWorld;
  let tab:Tab="world",tool:Tool="select",kind="",selected=0,brush=62,wire=0;
  let data=false,ref:Book|undefined,comparing=false,pointer:Point|undefined,drag:Drag|undefined;
  let live:Performance|undefined,running=false,frame=0,last=0,elapsed=0;
  const current=()=>book.get(selected);
  const active=()=>book.kind(kind);
  const resonant=()=>book.doc.source.type==="resonance";
  function warn(message:string){
    alert.hidden=!message;alert.textContent=message;
  }
  function store() { warn(storage.store(book.doc)); }
  function fit(){
    const scale=Math.min(stage.clientWidth/width,stage.clientHeight/height);
    if(scale<=0||!book)return;
    canvas.style.width=width*scale+"px";canvas.style.height=height*scale+"px";
    const pixels=Math.min(2,scale*devicePixelRatio);
    canvas.width=Math.round(width*pixels);canvas.height=Math.round(height*pixels);
    paint();
  }
  function paint(){
    if(!book||root.hidden)return;
    if(simple){
      picture.paint(canvas,book,{clean:true,pointer,radius:brush,ink:material==="land"?"#e3ffaf":"#8af6ff"});
      return;
    }
    if(comparing&&ref){picture.paint(canvas,ref);return;}
    picture.paint(canvas,book,{selected,kind:tab==="world"?"":kind,data,pointer,wire,
      radius:tool==="raise"||tool==="lower"?brush:undefined},live);
  }
  function info(){
    const {doc,land,links}=book;
    const missing=book.total-doc.items.length;
    const exceptions=doc.items.filter(p=>p.pinned&&issues(doc,book.kind(p.kind),p,land).length).length;
    const detail=land?land.land+"% land":links.length+" links";
    const count=tab==="kinds"&&active()?doc.items.filter(p=>p.kind===kind).length+" / "+active().count:doc.items.length+" / "+book.total;
    el(".cw-info").innerHTML=`<b>${count} placed</b> · ${detail}${missing?`<div class="cw-warn">${missing} unplaced in world. Check spacing, zones and targets.</div>`:""}${exceptions?`<div class="cw-warn">${exceptions} pins outside rules</div>`:""}`;
  }
  function controls(){
    const score=resonant();
    root.classList.toggle("cw-simple",simple);
    btn("tools").hidden=score;
    btn("tools").textContent=simple?"More tools":"Back to map";
    btn("tools").setAttribute("aria-expanded",String(!simple));
    btn("random").textContent=simple?"Random terrain":"Random";
    canvas.setAttribute("aria-label",simple?"Drag to paint "+material:editorLabel);
    btn("undo").disabled=!book.canUndo;btn("redo").disabled=!book.canRedo;
    if(simple){
      size.value=String(brush);
      for(const name of ["land","water"])btn(name).setAttribute("aria-pressed",String(name===material));
      canvas.style.cursor="crosshair";return;
    }
    btn("keep").disabled=!!live;
    btn("compare").disabled=!ref;
    btn("compare").textContent=comparing?"Back to current":"Compare";
    btn("audio").hidden=!score;btn("audio").textContent=bells.enabled?"Sound on":"Sound off";
    btn("play").textContent=running?"Ⅱ Pause":live?"▶ Resume":"▶ Play";
    btn("stop").disabled=!live;
    btn("take").hidden=score||!live;
    btn("inspect").disabled=!current();
    btn("kinds").disabled=!book.doc.kinds.length;
    el(".cw-activity").textContent=comparing?`Reference · seed ${ref!.doc.seed} · ${ref!.doc.items.length} items`:live?"Preview · Save keeps the starting state":"";
    for(const b of root.querySelectorAll<HTMLButtonElement>("[data-do]")){
      const a=b.dataset.do;
      b.setAttribute("aria-pressed",String(a===tab||a===tool||a==="data"&&data||a==="compare"&&comparing||a==="audio"&&bells.enabled));
      if(comparing && a!=="compare" && a!=="menu")b.disabled=true;
    }
    panel.inert=palette.inert=title.disabled=comparing;
    canvas.style.cursor=comparing?"default":tool==="select"?"default":"crosshair";
    const guide=comparing?"Reference only. The panel describes your current world.":
      live?(score?"Click a node to strike it. Reset returns to the starting score.":"Keep positions pins moving items where they are now."):
      tool==="wire"?(wire?"Choose the other end. Escape cancels.":"Click two nodes to add or cut a link. Both endpoints will stay pinned."):
      tool==="place"?"Click to place and pin. Escape returns to Select.":
      tool==="raise"||tool==="lower"?"Drag to sculpt. Placement updates as you paint.":
      data?(tab==="world"?(score?"Height determines pitch. Inspect a node to read its note.":"Light is high ground. Move over the map to read elevation."):"Mint areas accept another item of this kind. Pins can go anywhere."):
      !book.doc.kinds.length?"Choose + New kind to make the first element.":score?"Drag to tune · Play to hear with Sound on · Select to inspect":"Drag to pin · Select to inspect · Play to test movement";
    el(".cw-guide output").textContent=guide;
  }
  function sync(top=false){
    const scroll=top?0:panel.scrollTop;
    if(!current()){selected=0;if(tab==="inspect")tab="world";}
    if(!active()){kind=book.doc.kinds[0]?.id??"";if(!kind)tab="world";if(tool==="place")tool="select";}
    if(!book.get(wire))wire=0;
    title.value=book.doc.title;
    el("strong").textContent=resonant()?"Resonance":"Atlas";
    if(simple){controls();paint();return;}
    const offset=palette.scrollLeft;
    palette.innerHTML=button("select","↖ Select")+(resonant()?button("wire","Link"):button("raise","Raise")+button("lower","Lower"))+
      book.doc.kinds.map(k=>`<button data-place="${k.id}" aria-pressed="${kind===k.id&&tool==="place"}">${swatch(k)}</button>`).join("")+button("add","＋ New kind",book.doc.kinds.length>=maxKinds);
    palette.scrollLeft=offset;
    panel.innerHTML=tab==="inspect"?itemPanel(book,current()!):tab==="kinds"?kindPanel(book,active()):worldPanel(book,brush);
    panel.scrollTop=scroll;
    info();controls();picture.invalidate();paint();
  }
  function stop(){
    running=false;live=undefined;last=elapsed=0;cancelAnimationFrame(frame);frame=0;
  }
  function animate(now:number){
    frame=0;
    if(!running||!live||root.hidden||document.hidden||!canvas.clientWidth)return;
    elapsed+=last?Math.min(.1,(now-last)/1000):0;last=now;
    while(elapsed>=1/60){live.step(1/60);elapsed-=1/60;}
    paint();frame=requestAnimationFrame(animate);
  }
  function run(){
    live??=new Performance(book.doc,book.links,book.land,m=>bells.play(m));
    running=true;last=0;
    if(!frame)frame=requestAnimationFrame(animate);
  }
  function pause(){
    running=false;cancelAnimationFrame(frame);frame=0;
  }
  function background(){
    if(!book||root.hidden)return;
    pause();bells.mute();controls();
  }
  new ResizeObserver(()=>{if(!stage.clientWidth)background();else fit();}).observe(stage);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)background();});

  function resetSelection(){
    selected=wire=0;tool="select";data=false;pointer=undefined;
    if(tab==="inspect")tab="world";
  }
  function finish(){
    book.finish();store();sync();
  }
  function error(e:unknown){
    book.cancel();drag=undefined;sync();warn(e instanceof Error?e.message:"Could not update the world.");
  }
  function change(fn:()=>void) {
    stop();book.begin();
    try{fn();finish();}catch(e){error(e);}
  }
  function pickKind(k:Kind,place=false){
    resetSelection();kind=k.id;tab="kinds";tool=place?"place":"select";
    sync(true);
  }
  function history(redo:boolean) {
    stop();resetSelection();book.step(redo);store();sync();
  }
  async function act(a:string) {
    if(drag || (comparing && a!=="compare" && a!=="menu"))return;
    const p=current(),k=active(),s=book.doc.source;
    switch(a){
      case "menu": if(hide())exit();return;
      case "land":case "water":material=a;controls();paint();return;
      case "example":
        if(!book.doc.kinds.length&&s.type==="atlas")change(()=>{
          book.doc.kinds=definition("atlas",book.doc.seed).kinds;
          book.refresh("generate");
        });
        return;
      case "tools":
        stop();resetSelection();tab="world";simple=!simple;
        sync(true);fit();canvas.focus();return;
      case "play": if(running)pause();else{tool="select";wire=0;run();}sync();return;
      case "stop":stop();break;
      case "audio":
        try{if(bells.enabled)bells.mute();else await bells.enable();}
        catch{warn("Sound unavailable here. The visual score still plays.");}
        controls();return;
      case "take":
        if(live){
          const items=live.items;
          change(()=>{
            for(const item of items){
              const start=book.get(item.id)!;
              if(distance(start,item)<.01)continue;
              Object.assign(start,{x:item.x,y:item.y,turn:item.turn%360,pinned:true});
            }
            book.refresh();
          });
        }
        return;
      case "png":case "save":
        try {
          const name=(book.doc.title.replace(/[^a-z0-9 _-]/gi,"").trim()||"Untitled");
          let message:string;
          if(a==="png"){
            const out=document.createElement("canvas");
            out.width=width*2;out.height=height*2;
            new Picture().paint(out,book,{clean:true},live);
            const image=await new Promise<Blob|null>(resolve=>out.toBlob(resolve));
            if(!image)throw Error("Could not render this frame.");
            message=await saveFile(image,name+".png");
          }else message=await saveFile(JSON.stringify(book.doc,null,2)+"\n",name+".world.json");
          el(".cw-guide output").textContent=message;
        }catch(e){if((e as Error).name!=="AbortError")warn("Save failed. "+String(e));}
        return;
      case "keep": ref=new Book(structuredClone(book.doc));break;
      case "compare":
        if(!ref)return;
        pause();comparing=!comparing;
        if(!comparing)for(const b of root.querySelectorAll<HTMLButtonElement>("header button,.cw-transport button,nav button"))b.disabled=false;
        break;
      case "undo":history(false);return;
      case "redo":history(true);return;
      case "random":case "rebuild":{
        const wasRunning=running;
        change(()=>{
          resetSelection();
          if(a==="random")book.reseed(crypto.getRandomValues(new Uint32Array(1))[0]);else book.refresh("generate");
        });
        if(wasRunning){run();controls();}
        return;
      }
      case "world":case "kinds":case "inspect":tab=a;tool="select";wire=0;data=false;sync(true);return;
      case "select":resetSelection();break;
      case "data":data=!data;break;
      case "wire":case "raise":case "lower":case "place":
        stop();resetSelection();tool=a;if(a!=="place")tab="world";break;
      case "wash":if(s.type==="atlas")change(()=>{s.relief=[];book.refresh("terrain");});return;
      case "unwire":if(s.type==="resonance")change(()=>{s.wires=[];book.refresh();});return;
      case "focusKind":pickKind(k);return;
      case "add":case "duplicate":
        change(()=>{kind=book.addKind(a==="duplicate"?k:undefined).id;resetSelection();tab="kinds";});
        panel.scrollTop=0;el<HTMLInputElement>('[data-key="name"]')?.select();return;
      case "clearStamp":change(()=>{k.stamp=Array(9).fill("000000000");});return;
      case "dropKind":
        change(()=>{book.removeKind(kind);resetSelection();tab="world";});return;
      case "pin":if(p)change(()=>book.pin(p,!p.pinned));return;
      case "remove":if(p)change(()=>{book.remove(p.id);resetSelection();});return;
      case "copy":if(p)change(()=>{
        const copy=book.place(k,{x:p.x+(p.x>940?-26:26),y:p.y});
        copy.size=p.size;copy.turn=p.turn;copy.label=p.label;selected=copy.id;
      });return;
    }
    sync();
  }

  root.onclick=e=>{
    const b=(e.target as Element).closest<HTMLButtonElement>("button");
    if(!b||comparing&&b.dataset.do!=="compare"&&b.dataset.do!=="menu")return;
    if(b.dataset.do)void act(b.dataset.do);
    else if(b.dataset.kind)pickKind(book.kind(b.dataset.kind));
    else if(b.dataset.place){stop();pickKind(book.kind(b.dataset.place),true);}
    else if(b.dataset.bit!==undefined){
      const i=Number(b.dataset.bit),y=Math.floor(i/9),x=i%9;
      change(()=>{
        const stamp=active().stamp,row=stamp[y];
        stamp[y]=row.slice(0,x)+(row[x]==="0"?"1":"0")+row.slice(x+1);
      });
    }
  };
  title.onchange=()=>{
    book.begin();
    title.value=book.doc.title=title.value.trim()||"Untitled";
    book.finish();store();controls();
  };
  function input(control:HTMLInputElement|HTMLSelectElement,commit:boolean) {
    const key=control.dataset.key!;
    if(key==="kind"){if(commit)pickKind(book.kind(control.value));return;}
    if(key==="seed"&&!commit)return;
    const n=Number(control.value);
    if(key==="brush"){brush=n;control.previousElementSibling!.textContent=String(n);paint();return;}
    stop();book.begin();
    try{
      let mode:"terrain"|"generate"|"items"="items";
      if(key==="seed"){
        book.doc.seed=parseSeed(control.value);mode="terrain";
      }else{
        const owner=tab==="world"?book.doc.source:tab==="kinds"?active():current()!;
        const numeric=control.type==="range";
        Object.assign(owner,{[key]:numeric?n:control.value});
        if(numeric)control.previousElementSibling!.textContent=control.value;
        if(tab==="inspect")current()!.pinned=true;
        if(tab==="world"){
          if(!resonant())mode="terrain";
          else if(key==="twist"||key==="bend")mode="generate";
        }
        if(tab==="kinds"){
          if(["count","spacing","target","distance","placement","rule"].includes(key))mode="generate";
          if(!active().target&&["seek","avoid"].includes(active().action))active().action="still";
        }
      }
      book.refresh(mode);picture.invalidate();
      if(commit){
        // Text changes fire on blur. Keep the next click's target in the DOM.
        if(key==="name"||key==="text"){
          const k=active();
          el<HTMLSelectElement>('[data-key="kind"]').selectedOptions[0].textContent=k.name||k.id;
          el('[data-place="'+k.id+'"]').innerHTML=swatch(k);
          el("[data-kind-name]").textContent=k.name||k.id;
          book.finish();store();info();controls();paint();
        }else finish();
      }else{info();paint();}
    }catch(e){error(e);}
  }
  panel.oninput=e=>{
    const c=e.target as HTMLInputElement;
    if(c.tagName==="INPUT")input(c,false);
  };
  panel.onchange=e=>input(e.target as HTMLInputElement,true);
  panel.onkeydown=e=>{if(e.key==="Enter" && e.target instanceof HTMLInputElement)e.target.blur();};

  function point(e:PointerEvent){
    const box=canvas.getBoundingClientRect();
    return inside({x:(e.clientX-box.left)*width/box.width,y:(e.clientY-box.top)*height/box.height});
  }
  function hit(p:Point) {
    let best:Item|undefined,d=Infinity;
    for(const q of live?.items??book.doc.items){
      const size=Math.max(13,book.kind(q.kind).size*q.size/100+5),r=distance(p,q);
      if(r<=size&&r<=d){best=q;d=r;}
    }
    return best;
  }
  function measure(p:Point){
    const s=book.doc.source;
    const value=s.type==="atlas"?"Elevation "+book.land!.at(p).toFixed(1):note(pitch(s,p.y));
    el(".cw-guide span").textContent=`${Math.round(p.x)}, ${Math.round(p.y)} · ${value}`;
  }
  canvas.onpointerdown=e=>{
    if(comparing||e.button!==0||!e.isPrimary||drag)return;
    canvas.focus();
    const p=point(e),q=simple?undefined:hit(p);
    if(live){
      if(q&&resonant()){
        live.strike(live.items.indexOf(q));if(!running)run();controls();paint();
      }else if(q){selected=q.id;kind=q.kind;tab="inspect";sync(true);}
      return;
    }
    if(tool==="place"&&active()){
      change(()=>{const item=book.place(active(),p);selected=item.id;});return;
    }
    if(tool==="wire"){
      if(!q)return;
      if(!wire){wire=q.id;controls();paint();return;}
      change(()=>{book.join(book.get(wire)!,q);wire=0;});return;
    }
    if(simple||tool==="raise"||tool==="lower"){
      const amount=simple?material:tool==="raise"?23:-23;
      pointer=p;
      book.begin();drag={pointer:e.pointerId,start:p,last:p,paint:amount};
      try{book.paint(p,brush,amount);if(!simple)info();paint();}catch(err){error(err);return;}
    }else if(q){
      selected=q.id;kind=q.kind;tab="inspect";
      drag={pointer:e.pointerId,start:p,last:p,item:q,origin:{x:q.x,y:q.y}};book.begin();sync(true);
    }else {resetSelection();sync(true);return;}
    canvas.setPointerCapture(e.pointerId);
  };
  function move(e:PointerEvent){
    const p=point(e);pointer=p;if(!simple)measure(p);
    if(!drag||drag.pointer!==e.pointerId){
      if(!live&&(simple||tool==="raise"||tool==="lower"))paint();
      return;
    }
    if(drag.paint){
      if(distance(drag.last,p)<brush*.42)return;
      try{book.paint(p,brush,drag.paint,drag.last);}catch(err){error(err);return;}
      drag.last=p;if(!simple)info();
    }else if(drag.item&&drag.origin&&distance(drag.start,p)>2){
      Object.assign(drag.item,inside({x:drag.origin.x+p.x-drag.start.x,y:drag.origin.y+p.y-drag.start.y}),{pinned:true});
      book.refresh();
    }
    picture.invalidate();paint();
  }
  canvas.onpointermove=move;
  canvas.onpointerup=e=>{
    if(drag?.pointer!==e.pointerId)return;
    move(e);if(!drag)return;
    // Let the coast settle before relocating anything.
    if(simple)book.refresh("coast");
    drag=undefined;finish();
  };
  canvas.onlostpointercapture=()=>{if(drag){drag=undefined;book.cancel();sync();}};
  canvas.onpointerleave=()=>{pointer=undefined;el(".cw-guide span").textContent="";paint();};
  root.onkeydown=e=>{
    if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;
    if(e.key==="Escape"){
      if(comparing)void act("compare");
      else{if(drag){drag=undefined;book.cancel();}resetSelection();sync();}
    }else if(comparing||drag)return;
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z")history(e.shiftKey);
    else if(e.target===canvas&&e.key==="Delete")void act("remove");
    else if(!simple&&e.target===canvas&&e.key===" ")void act("play");
    else return;
    e.preventDefault();
  };
  function hide(){
    if(root.hidden)return true;
    if(drag){drag=undefined;book.cancel();}
    book.finish();
    const problem=storage.store(book.doc);
    if(problem&&!window.confirm(problem+" Leave without a local copy of these changes?")){
      warn(problem);return false;
    }
    stop();bells.mute();root.hidden=true;
    return true;
  }
  function open(doc:Creation,local=new LocalWorld()){
    stop();book=new Book(doc);storage=local;
    simple=!resonant();material="land";brush=62;
    ref=undefined;comparing=false;tab="world";resetSelection();kind=doc.kinds[0]?.id??"";
    root.hidden=false;
    for(const b of root.querySelectorAll<HTMLButtonElement>("button"))b.disabled=false;
    sync(true);fit();store();canvas.focus();
  }
  return {open,hide};
}
