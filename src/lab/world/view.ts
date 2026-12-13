import "./world.css";
import { Comparison,parseSeed,type Recipe,type Reply } from "./session";
import { Camera } from "./camera";
import { draw,prepare,title,type Chart } from "./chart";
import { mountRewards } from "./rewards";

export function mountExamples(root:HTMLElement,back:()=>void){
  root.innerHTML=`
    <div class="wl-tools">
      <button type="button" data-id="back">← Canvas</button>
      <select class="wl-subject" aria-label="World Lab experiment">
        <option value="region">Asterion · Region</option>
        <option value="rewards">Rewards · Example</option>
      </select>
      <form class="wl-controls">
      <label>Seed <input name="seed" value="42" inputmode="numeric" required autocomplete="off"></label>
      <button type="button" data-id="random" title="Generate a random seed" aria-label="Generate a random seed">⚄</button>
      <label>Landform <select name="form"><option value="auto">Game default</option></select></label>
      <button class="wl-go" type="submit">Generate</button>
      <button type="button" data-id="stop" hidden>Cancel</button>
      <span class="wl-space"></span>
      <button type="button" data-id="keep" disabled>Keep reference</button>
      <button type="button" data-id="compare" aria-pressed="false" disabled>Reference</button>
      </form>
    </div>
    <div class="wl-rewards" hidden></div>
    <div class="wl-body">
      <aside>
        <div class="wl-meta">
          <small data-id="mode">Asterion · Region</small>
          <h2 data-id="name">Surveying…</h2>
          <div data-id="recipe"></div>
          <p data-id="stats"></p>
        </div>
        <div class="wl-recent" hidden><small>Recent · Session only</small><div data-id="recent"></div></div>
        <div class="wl-heading"><small>Landmarks</small><span>Height</span></div>
        <div data-id="list" class="wl-list"></div>
        <div class="wl-detail" data-id="detail" hidden></div>
      </aside>
      <div class="wl-stage">
        <canvas tabindex="0" aria-label="Region chart. Drag or use arrow keys to pan. Scroll or use plus and minus to zoom. Home fits the chart."></canvas>
        <div class="wl-zoom">
          <button data-id="out" aria-label="Zoom out">−</button>
          <button data-id="fit" title="Fit chart (Home)">Fit</button>
          <button data-id="in" aria-label="Zoom in">+</button>
        </div>
        <div class="wl-layers">
          <button data-id="routes" aria-pressed="true">Routes</button>
          <button data-id="labels" aria-pressed="true">Names</button>
          <button data-id="elevation" aria-pressed="false">Elevation</button>
        </div>
        <div class="wl-key-height" hidden>0 m <i></i> <span data-id="peak"></span></div>
        <span data-id="badge" hidden>Reference</span>
        <div class="wl-status" role="status" hidden></div>
      </div>
    </div>
    `;
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('[data-id="'+id+'"]')!;
  const button=(id:string)=>get<HTMLButtonElement>(id);
  const form=root.querySelector("form")!,seed=form.querySelector("input")!,shape=form.querySelector("select")!;
  const subject=root.querySelector<HTMLSelectElement>(".wl-subject")!;
  const rewards=root.querySelector<HTMLElement>(".wl-rewards")!;
  subject.onchange=()=>{
    const example=subject.value==="rewards";
    if(example&&!rewards.childElementCount)mountRewards(rewards);
    rewards.hidden=!example;
    form.hidden=root.querySelector<HTMLElement>(".wl-body")!.hidden=example;
    if(!example){if(!session.current&&!worker)generate();else paint();}
    else cancel();
  };
  const canvas=root.querySelector("canvas")!,status=root.querySelector<HTMLElement>(".wl-status")!;
  const keep=button("keep"),compare=button("compare"),stop=button("stop");
  const enabled=(id:string)=>button(id).getAttribute("aria-pressed")==="true";
  const key=root.querySelector<HTMLElement>(".wl-key-height")!;
  let hover="",autoFrame=true;
  const session=new Comparison<Chart>((a,b)=>a.fingerprint===b.fingerprint&&a.recipe.form===b.recipe.form),camera=new Camera();
  let worker:Worker|undefined,selected="",frame=0;
  function paint(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      const data=session.visible;
      if(!data)return;
      camera.width=canvas.clientWidth;camera.height=canvas.clientHeight;camera.half=data.halfSize;
      if(autoFrame){
        const bounds=[session.current!.bounds];
        if(session.reference)bounds.push(session.reference.bounds);
        camera.frame(bounds);
      }
      draw(canvas,camera,data,enabled("routes"),enabled("labels"),selected,hover,enabled("elevation"));
      button("fit").textContent=autoFrame?"Fit":Math.round(camera.zoom*100)+"%";
    });
  }
  function choose(id:string,centre=true){
    const place=session.visible?.places.find(p=>p.id===id);
    selected=place?.id??"";
    if(place&&centre){autoFrame=false;camera.focus(place.center);}
    inspect();
    for(const row of get("list").querySelectorAll("button")){
      row.setAttribute("aria-pressed",String(row.value===selected));
      if(!centre&&row.value===selected)row.scrollIntoView({block:"nearest"});
    }
    paint();
  }
  function describe(data:Chart){
    return data.recipe.seed+" · "+title(data.landform??data.history);
  }
  function inspect(){
    const data=session.visible,detail=get("detail");
    const place=data?.places.find(p=>p.id===(hover||selected));
    detail.hidden=!data;
    if(!data||!place){detail.textContent="Hover to inspect · Select a name to centre";return;}
    const {x,y,z}=place.center;
    const heading=document.createElement("strong"),info=document.createElement("span");
    heading.textContent=title(place.id)+" · "+title(place.kind);
    const distance=Math.round(Math.hypot(x-data.spawn.x,z-data.spawn.z));
    info.textContent=Math.round(y)+" m high"+(distance?" · "+distance+" m from arrival":"");
    detail.replaceChildren(heading,info);
  }
  function highlight(id:string){
    if(hover===id)return;
    hover=id;inspect();paint();
    for(const row of get("list").querySelectorAll("button"))row.classList.toggle("wl-hover",row.value===id);
  }
  function gallery(){
    const recent=get("recent");
    recent.parentElement!.hidden=session.recent.length<2;
    recent.replaceChildren(...session.recent.map(item=>{
      const pick=document.createElement("button"),image=document.createElement("canvas");
      image.width=image.height=112;
      image.getContext("2d")!.drawImage(item.plate,0,0,112,112);
      pick.title=item.name+" · "+describe(item);
      pick.setAttribute("aria-label",pick.title);
      pick.setAttribute("aria-pressed",String(item===session.visible));
      pick.append(image);
      pick.onclick=()=>{
        cancel();session.current=item;session.comparing=false;
        seed.value=String(item.recipe.seed);shape.value=item.recipe.form;
        selected="";show();
      };
      return pick;
    }));
  }
  function show(){
    const data=session.visible;
    if(!data)return;
    hover="";gallery();
    get("peak").textContent=Math.round(data.peak)+" m";
    key.hidden=!enabled("elevation");
    get("name").textContent=data.name;
    get("recipe").textContent="Seed "+describe(data);
    get("mode").textContent=data.recipe.form==="auto"?"Game default":"Lab variation";
    get("stats").textContent=data.sites.length+" sites · "+(data.metres/1000).toFixed(2)+" km of routes";
    get("mode").title="Asterion "+data.gameVersion+" · Region v"+data.version+" · Ecology "+(data.ecology??"–")+" · "+data.fingerprint;
    const ref=session.reference;
    keep.disabled=session.comparing||ref===session.current;
    keep.textContent=ref===session.current?"Reference kept":ref?"Replace reference":"Keep reference";
    compare.disabled=!ref||ref===session.current;
    compare.textContent=session.comparing?"Show current":ref?"Reference · "+ref.recipe.seed:"Reference";
    compare.title=ref?ref.name+" · "+describe(ref):"Keep a reference, then generate a variation";
    compare.setAttribute("aria-pressed",String(session.comparing));
    get("badge").hidden=!session.comparing;
    const list=get("list");
    list.replaceChildren(...data.places.map(p=>{
      const row=document.createElement("button"),height=document.createElement("span");
      row.value=p.id;row.title=title(p.kind)+" · "+title(p.id);
      row.dataset.kind=p.kind;
      row.onpointerenter=()=>highlight(p.id);
      row.onpointerleave=()=>highlight("");
      height.textContent=Math.round(p.center.y)+" m";
      row.append(title(p.id),height);row.onclick=()=>choose(p.id);return row;
    }));
    choose(selected,false);
  }
  keep.onclick=()=>{session.keep();show();};
  compare.onclick=()=>{
    cancel();
    session.toggle();
    const recipe=session.visible?.recipe;
    if(recipe){seed.value=String(recipe.seed);shape.value=recipe.form;}
    show();
  };
  for(const id of ["routes","labels","elevation"])button(id).onclick=()=>{
    button(id).setAttribute("aria-pressed",String(!enabled(id)));
    key.hidden=!session.visible||!enabled("elevation");paint();
  };
  function notice(text="",error=false){
    status.hidden=!text;status.textContent=text;status.classList.toggle("wl-error",error);
  }
  function cancel(){
    worker?.terminate();worker=undefined;stop.hidden=true;notice();
    if(!session.visible)get("name").textContent="No region";
  }
  stop.onclick=cancel;
  function generate(){
    cancel();
    if(!session.visible)get("name").textContent="Surveying…";
    const fail=(message:string)=>{cancel();notice(message,true);};
    try{
      const recipe:Recipe={seed:parseSeed(seed.value),form:shape.value};
      seed.value=String(recipe.seed);
      notice("Preparing Asterion…");stop.hidden=false;
      const job=new Worker(new URL("../../../lab/world-worker.ts",import.meta.url),{type:"module"});
      worker=job;
      job.onerror=e=>{if(worker===job)fail(e.message||"Asterion is unavailable. Retry when the project is ready.");};
      job.onmessage=({data}:MessageEvent<Reply>)=>{
        if(worker!==job)return;
        if(data.kind==="choices"){
          const chosen=shape.value;
          shape.replaceChildren(...data.choices.map(id=>new Option(id==="auto"?"Game default":title(id),id)));
          shape.value=data.choices.includes(chosen)?chosen:"auto";
        }else if(data.kind==="progress")notice(data.stage+" · "+Math.round(100*Math.min(.99,data.fraction))+"%");
        else if(data.kind==="error")fail(data.message);
        else{
          try{
            const result=prepare(data.result);
            cancel();session.accept(result);selected="";show();
          }catch(error){fail(String(error));}
        }
      };
      job.postMessage(recipe);
    }catch(error){fail(error instanceof Error?error.message:String(error));}
  }
  form.onsubmit=e=>{e.preventDefault();generate();};
  shape.onchange=generate;
  button("random").onclick=()=>{seed.value=String(crypto.getRandomValues(new Uint32Array(1))[0]);generate();};
  const fit=()=>{autoFrame=true;choose("");};
  button("fit").onclick=fit;
  button("in").onclick=()=>{autoFrame=false;camera.magnify(1.4);paint();};
  button("out").onclick=()=>{autoFrame=false;camera.magnify(1/1.4);paint();};
  canvas.onwheel=e=>{
    e.preventDefault();
    autoFrame=false;camera.magnify(Math.exp(-Math.sign(e.deltaY)*.16),e.offsetX,e.offsetY);paint();
  };
  canvas.onkeydown=e=>{
    const delta=64;
    switch(e.key){
      case "ArrowLeft":camera.pan(delta,0);break;
      case "ArrowRight":camera.pan(-delta,0);break;
      case "ArrowUp":camera.pan(0,delta);break;
      case "ArrowDown":camera.pan(0,-delta);break;
      case "+":case "=":camera.magnify(1.4);break;
      case "-":camera.magnify(1/1.4);break;
      case "Home":fit();break;
      default:return;
    }
    autoFrame=e.key==="Home";e.preventDefault();paint();
  };
  let drag:{x:number;y:number;moved:boolean}|undefined;
  canvas.onpointerdown=e=>{
    if(e.button||!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,moved:false};
  };
  function nearest(e:PointerEvent){
    let distance=15,id="";
    for(const p of session.visible?.places??[]){
      const {x,y}=camera.screen(p.center),d=Math.hypot(e.offsetX-x,e.offsetY-y);
      if(d<distance){distance=d;id=p.id;}
    }
    return id;
  }
  canvas.onpointerleave=()=>highlight("");
  canvas.onpointermove=e=>{
    if(!drag){highlight(nearest(e));canvas.style.cursor=hover?"pointer":"grab";return;}
    if(!canvas.hasPointerCapture(e.pointerId))return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<3)return;
    autoFrame=false;highlight("");camera.pan(dx,dy);drag={x:e.clientX,y:e.clientY,moved:true};paint();
  };
  canvas.onpointerup=e=>{
    if(!drag||!e.isPrimary)return;
    if(!drag.moved)choose(nearest(e),false);
    drag=undefined;
  };
  canvas.onlostpointercapture=()=>{drag=undefined;};
  new ResizeObserver(paint).observe(canvas);
  button("back").onclick=()=>{cancel();back();};
  subject.value="rewards";
  subject.dispatchEvent(new Event("change"));
}
