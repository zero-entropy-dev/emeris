import {clamp} from "../composition";
import {LocalWorld} from "../creation/files";
import {saveFile} from "../creation/save";
import {placeControls} from "./controls";
import {cameraFrame,ground,homeCamera,limit,newPlace,pick,side,stamp,terrain,wrap,type Place} from "./ground";
import {renderer} from "./render";

type Mode="space"|"terrain"|"light";
type Position={x:number;z:number};
type Drag={id:number;action:"orbit"|"pan"|"sun"|"paint";x:number;y:number;last?:Position;field?:Float32Array};

export function mountPlace(root:HTMLElement){
  const canvas=placeControls(root);
  const el=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s)!;
  const action=(key:string)=>el<HTMLButtonElement>('[data-world="'+key+'"]');
  const title=el<HTMLInputElement>(".wh-menu input"),output=el("output"),menu=el(".wh-menu");
  const knobs=root.querySelectorAll<HTMLInputElement>("[data-knob]");
  const past:Place[]=[],future:Place[]=[];
  const keys=new Set<string>();
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let doc=newPlace(),current=structuredClone(doc),storage=new LocalWorld(),warning="";
  let base=terrain(doc.seed),field:Float32Array=ground(doc,base),dirty=true;
  let tween:{start:number;from:Float32Array;to:Float32Array}|undefined;
  let aim=homeCamera(),camera={...aim},frame=cameraFrame(camera,field,doc.source.scale);
  let drag:Drag|undefined,hover:Position|undefined,mode:Mode="space",pan=false,lower=false,radius=78;
  let render:ReturnType<typeof renderer>|undefined,request=0,last=0,failed="";
  function report(message=""){
    output.textContent=failed||warning||message;
  }
  function queue(){if(!request&&!root.hidden)request=requestAnimationFrame(tick);}
  function stop(){
    keys.clear();hover=undefined;last=0;
    cancelAnimationFrame(request);request=0;
  }
  function finishTween(){
    if(tween){field=tween.to;tween=undefined;dirty=true;}
  }
  function rebuild(animate=false){
    const next=ground(doc,base);
    if(animate&&!reduced)tween={start:performance.now(),from:field.slice(),to:next};
    else{field=next;tween=undefined;}
    dirty=true;queue();
  }
  function travel(side:number,forward:number){
    const a=aim.yaw,s=Math.sin(a),c=Math.cos(a);
    aim.x+=(side*c+forward*s)/doc.source.scale;
    aim.z+=(side*s-forward*c)/doc.source.scale;
  }
  function tick(time:number){
    request=0;
    if(root.hidden||!canvas.clientWidth||document.hidden){stop();return;}
    const dt=last?Math.min(.05,(time-last)/1000):.016;last=time;
    if(tween){
      const t=clamp((time-tween.start)/620,0,1),f=t*t*(3-2*t);
      for(let i=0;i<field.length;i++)field[i]=tween.from[i]*(1-f)+tween.to[i]*f;
      dirty=true;
      if(t>=1)finishTween();
    }
    if(keys.size&&!drag){
      const speed=dt*(22+aim.range*.55);
      travel((+keys.has("d")-+keys.has("a"))*speed,(+keys.has("w")-+keys.has("s"))*speed);
    }
    let moving=false;
    for(const k of ["x","z","yaw","pitch","range"] as const){
      const d=aim[k]-camera[k];
      if(Math.abs(d)<.0001||reduced)camera[k]=aim[k];
      else{camera[k]+=d*(1-Math.exp(-dt*19));moving=true;}
    }
    if(drag?.action!=="paint")frame=cameraFrame(camera,field,doc.source.scale);
    if(render){
      const s=doc.source.scale;
      render(doc,frame,field,dirty,hover?[hover.x*s,hover.z*s,radius]:undefined);
      dirty=false;
    }
    if(moving||tween||keys.size)queue();else last=0;
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h){stop();return;}
    const factor=Math.min(devicePixelRatio,Math.sqrt(2200000/(w*h)));
    canvas.width=Math.round(w*factor);canvas.height=Math.round(h*factor);
    queue();
  }
  function initialise(){
    try{render=renderer(canvas);dirty=true;failed="";resize();}
    catch(e){failed=e instanceof Error?e.message:"The landscape could not be drawn.";}
    report();
  }
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();render=undefined;failed="Waiting for the graphics device…";report();});
  canvas.addEventListener("webglcontextrestored",initialise);
  new ResizeObserver(resize).observe(canvas);
  document.addEventListener("visibilitychange",()=>document.hidden?stop():queue());

  function updateKnobs(){
    const values={...doc.source,...doc.light,radius};
    for(const knob of knobs){
      const key=knob.dataset.knob as keyof typeof values;
      if(knob.value!==String(values[key]))knob.value=String(values[key]);
      knob.title=knob.value+({height:" m",radius:" m",direction:"°",elevation:"°",scale:" m per sample"}[knob.dataset.knob!]??"");
    }
  }
  function controls(){
    action("undo").disabled=!past.length;action("redo").disabled=!future.length;
    el('[data-world="menu"] span').textContent=title.value=doc.title;
    for(const pane of root.querySelectorAll<HTMLElement>("[data-pane]"))pane.hidden=pane.dataset.pane!==mode;
    for(const b of root.querySelectorAll<HTMLButtonElement>("[data-land]")){
      const a=b.dataset.land!;
      if(["space","terrain","light","pan","orbit","raise","lower"].includes(a))
        b.setAttribute("aria-pressed",String([mode,pan?"pan":"orbit",lower?"lower":"raise"].includes(a)));
    }
    el(".lp-hint").textContent=mode==="terrain"?"Drag on the ground to sculpt · Right-drag to orbit":
      mode==="light"?"Drag to move the sun · Right-drag to orbit":
      "Drag to "+(pan?"move":"orbit")+" · Scroll to zoom · WASD to travel";
    canvas.style.cursor=mode==="space"?"grab":mode==="terrain"?"crosshair":"move";
    updateKnobs();queue();
  }
  function persist(){
    warning=storage.store(doc);report();controls();
  }
  function commit(){
    if(JSON.stringify(current)===JSON.stringify(doc)){controls();return;}
    past.push(current);if(past.length>32)past.shift();
    future.length=0;current=structuredClone(doc);persist();
  }
  function restore(next:Place){
    if(doc.seed!==next.seed)base=terrain(next.seed);
    current=next;doc=structuredClone(next);hover=undefined;rebuild();
  }
  function history(redo:boolean){
    if(drag)return;
    const next=(redo?future:past).pop();if(!next)return;
    (redo?past:future).push(current);
    restore(next);persist();
  }
  action("undo").onclick=()=>history(false);
  action("redo").onclick=()=>history(true);
  action("save").onclick=async()=>{
    try{
      const name=(doc.title.replace(/[^a-z0-9 _-]/gi,"").trim()||"Untitled")+".world.json";
      report(await saveFile(JSON.stringify(doc,null,2)+"\n",name));
    }catch(e){if((e as Error).name!=="AbortError")report("The file could not be saved.");}
  };
  title.onchange=()=>{doc.title=title.value.trim()||"Untitled";commit();};

  for(const b of root.querySelectorAll<HTMLButtonElement>("[data-land]"))b.onclick=()=>{
    if(drag)return;
    hover=undefined;
    const id=b.dataset.land;
    switch(id){
      case "terrain":case "space":case "light":mode=id;break;
      case "pan":case "orbit":pan=id==="pan";break;
      case "raise":case "lower":lower=id==="lower";break;
      case "reset":
        aim=homeCamera();
        for(const k of ["x","z","yaw"] as const){
          const period=k==="yaw"?2*Math.PI:side;
          camera[k]-=Math.round((camera[k]-aim[k])/period)*period;
        }
        break;
      case "flat":doc.source.height=0;doc.source.edits=[];rebuild(true);commit();break;
      case "generate":
        doc.seed=crypto.getRandomValues(new Uint32Array(1))[0];
        base=terrain(doc.seed);doc.source.height||=newPlace().source.height;
        rebuild(true);commit();break;
    }
    controls();canvas.focus({preventScroll:true});
  };
  for(const knob of knobs){
    knob.oninput=()=>{
      const k=knob.dataset.knob!,n=knob.valueAsNumber;
      if(k==="radius")radius=n;
      else if(k==="height"){doc.source.height=n;rebuild();}
      else if(k==="scale")doc.source.scale=n;
      else if(k==="color")doc.light.color=knob.value;
      else if(k==="strength"||k==="direction"||k==="elevation")doc.light[k]=n;
      updateKnobs();queue();
    };
    knob.onchange=commit;
  }

  function point(e:PointerEvent,heights=field){
    const b=canvas.getBoundingClientRect();
    return pick(frame,heights,doc.source.scale,(2*(e.clientX-b.left)-b.width)/b.height,1-2*(e.clientY-b.top)/b.height);
  }
  function sculpt(e:PointerEvent,d:Drag){
    const p=point(e,d.field);hover=p;
    if(!p){d.last=undefined;queue();return;}
    const r=radius/doc.source.scale,from=d.last??p;
    const distance=Math.hypot(p.x-from.x,p.z-from.z);
    // Even spacing keeps the ridge height independent of pointer event frequency.
    const spacing=r*.36,steps=d.last?Math.floor(distance/spacing):1;
    if(!steps){queue();return;}
    if(doc.source.edits.length+steps>limit){report("Stroke limit reached. Undo an edit to keep sculpting.");return;}
    for(let i=1;i<=steps;i++){
      const t=distance?i*spacing/distance:0;
      const x=from.x+(p.x-from.x)*t,z=from.z+(p.z-from.z)*t;
      d.last={x,z};
      const mark={x:wrap(x),z:wrap(z),radius:r,amount:(lower?-1:1)*radius*.17};
      stamp(field,mark);doc.source.edits.push(mark);
    }
    dirty=true;queue();
  }
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||drag||!menu.hidden)return;
    canvas.focus({preventScroll:true});
    const kind=e.shiftKey||e.button===1?"pan":e.button===2?"orbit":
      mode==="terrain"?"paint":mode==="light"?"sun":pan?"pan":"orbit";
    drag={id:e.pointerId,action:kind,x:e.clientX,y:e.clientY};
    if(kind==="paint"){
      finishTween();aim={...camera};frame=cameraFrame(camera,field,doc.source.scale);
      // Hit the original surface throughout a stroke, even as the new ground rises.
      drag.field=field.slice();sculpt(e,drag);
    }else hover=undefined;
    canvas.setPointerCapture(e.pointerId);
  };
  function move(e:PointerEvent){
    if(!drag){
      if(mode==="terrain"){hover=point(e);queue();}
      return;
    }
    if(e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    drag.x=e.clientX;drag.y=e.clientY;
    switch(drag.action){
      case "orbit":aim.yaw-=dx*.005;aim.pitch=clamp(aim.pitch+dy*.004,.015,1.52);break;
      case "pan":travel(-dx*aim.range/canvas.clientHeight,dy*aim.range/canvas.clientHeight);break;
      case "sun":
        doc.light.direction=(doc.light.direction+dx*135/canvas.clientWidth+360)%360;
        doc.light.elevation=clamp(doc.light.elevation-dy*80/canvas.clientHeight,1,90);
        updateKnobs();break;
      case "paint":sculpt(e,drag);break;
    }
    queue();
  }
  canvas.onpointermove=move;
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    move(e);
    const edit=drag.action==="paint"||drag.action==="sun";drag=undefined;
    if(edit)commit();queue();
  };
  function cancel(){
    if(!drag)return;
    const edit=drag.action==="paint"||drag.action==="sun";
    drag=undefined;if(edit)restore(current);controls();
  }
  canvas.onlostpointercapture=cancel;
  canvas.onpointerleave=()=>{if(!drag&&hover){hover=undefined;queue();}};
  canvas.onwheel=e=>{
    e.preventDefault();if(drag)return;
    aim.range=clamp(aim.range*Math.exp(e.deltaY*(e.deltaMode===1 ? .04 : .0015)),12,1050);
    hover=undefined;queue();
  };
  root.addEventListener("keydown",e=>{
    if(!menu.hidden||e.target instanceof HTMLInputElement)return;
    const k=e.key.toLowerCase();
    if(k==="escape")cancel();
    else if((e.ctrlKey||e.metaKey)&&k==="z")history(e.shiftKey);
    else if(!e.ctrlKey&&!e.metaKey&&["a","s","d","w"].includes(k)){keys.add(k);queue();}
    else return;
    e.preventDefault();
  });
  root.addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
  root.addEventListener("focusout",()=>keys.clear());
  window.addEventListener("blur",()=>keys.clear());

  function open(place=newPlace(),local=new LocalWorld()){
    drag=undefined;storage=local;past.length=future.length=0;warning="";
    mode="space";pan=lower=false;aim=homeCamera();camera={...aim};
    restore(place);report();controls();
  }
  initialise();controls();
  return {open,canLeave:()=>!warning||window.confirm(warning+" Leave without a local copy?")};
}
