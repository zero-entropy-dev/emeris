import {clamp,type Point} from "../composition";
import {LocalWorld} from "./files";
import {blankWorld,form,generateArt,ink,maxBytes,maxPieces,maxPoints,stroke,type OpenWorld,type Piece} from "./open-world";
import {saveFile} from "./save";

const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const copy=(w:OpenWorld):OpenWorld=>({...w,items:w.items.map(p=>({...p,art:{...p.art}}))});
type Gesture={pointer:number;start:Point;last:Point;origin:Point;time:number;path:Point[];
  motion:NonNullable<Piece["motion"]>;preview?:HTMLCanvasElement;light?:Piece};

function draw(canvas:HTMLCanvasElement,p:Piece,redraw=true){
  canvas.style.left=p.x*100+"%";canvas.style.top=p.y*100+"%";
  canvas.style.width=p.size*100*(p.art.type==="image"?Math.min(1,canvas.width/canvas.height):1)+"cqmax";
  if(!redraw)return;
  const a=p.art;
  if(a.type==="image")return;
  if(a.type==="light"){
    canvas.width=canvas.height=1;
    canvas.classList.add("wh-lamp");
    canvas.style.setProperty("--lamp",a.color);
    return;
  }
  const n=a.type==="generated"?800:Math.max(160,Math.round(p.size*1200));
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
  ctx.setTransform(n,0,0,n,n/2,n/2);
  if(a.type==="generated")form(ctx,a);
  else ink(ctx,a.points,a.color,Math.min(.18,.007/p.size));
}

function animate(canvas:HTMLCanvasElement,p:Piece) {
  canvas.getAnimations().forEach(a=>a.cancel());
  const path=p.motion;
  if(!path)return;
  const duration=path[path.length-1].ms;
  canvas.animate(path.map(q=>({offset:q.ms/duration,
    transform:`translate(-50%,-50%) translate(${q.x*100}cqw,${q.y*100}cqh)`})),
    {duration:Math.max(400,duration),direction:"alternate",iterations:Infinity});
}

async function imageData(data:string){
  const image=new Image();
  image.src=data;
  await image.decode();
  if(image.naturalWidth*image.naturalHeight>24000000)throw Error("Choose an image under 24 megapixels.");
  return image;
}

export function mountOpenView(home:HTMLElement){
  const el=<T extends HTMLElement=HTMLElement>(s:string)=>home.querySelector<T>(s)!;
  const btn=(name:string)=>el<HTMLButtonElement>('[data-world="'+name+'"]');
  const area=el(".wh-space"),bar=el(".wh-controls"),menu=el(".wh-menu"),notice=el("output");
  const title=el<HTMLInputElement>(".wh-menu input"),color=el<HTMLInputElement>(".wh-controls [type=color]");
  const shape=el<HTMLInputElement>('[aria-label="Shape"]'),size=el<HTMLInputElement>('[aria-label="Size"]');
  const file=document.createElement("input");
  file.type="file";file.accept="image/png,image/jpeg,image/webp";file.hidden=true;home.append(file);
  let doc=blankWorld(),local=new LocalWorld(),previous=copy(doc),selected=-1;
  const past:OpenWorld[]=[],future:OpenWorld[]=[];
  let mode:"select"|"draw"|"motion"="select",drag:Gesture|undefined,warning="",drawingColor="#8adce6";
  let sprites:HTMLCanvasElement[]=[];
  let zoom=1,left=0,top=0;
  let drawing=false;
  const current=()=>doc.items[selected];
  const point=(e:MouseEvent)=>{
    const box=area.getBoundingClientRect();
    return {x:clamp(e.clientX-box.left,0,box.width)/zoom,y:clamp(e.clientY-box.top,0,box.height)/zoom};
  };
  const unit=(q:Point)=>({x:q.x/area.clientWidth,y:q.y/area.clientHeight});
  const maxSize=()=>Math.max(area.clientWidth,area.clientHeight);
  const defaultSize=()=>.64*Math.min(area.clientWidth,area.clientHeight)/maxSize();
  area.onwheel=e=>{
    if(drag||!menu.hidden||drawing)return;
    e.preventDefault();
    const q=unit(point(e)),next=clamp(zoom*Math.exp(-e.deltaY*(e.deltaMode===1 ? .04 : .002)),1,5);
    left=clamp(left+q.x*(zoom-next),1-next,0);
    top=clamp(top+q.y*(zoom-next),1-next,0);
    zoom=next;
    area.style.transform=`translate(${left*100}%,${top*100}%) scale(${zoom})`;
  };

  function report(message=""){
    const hint=message||(mode==="draw"?"Tap or draw · Esc to cancel":
      mode==="motion"?"Drag to record movement · Esc to cancel":"");
    notice.textContent=[hint,warning].filter(Boolean).join(" · ");
  }
  function controls(){
    const p=current(),a=p?.art;
    home.classList.toggle("wh-empty",!drawing);
    el(".wh-invite").hidden=!!doc.items.length;
    btn("undo").disabled=!past.length;btn("redo").disabled=!future.length;
    el('[data-world="menu"] span').textContent=title.value=doc.title;
    home.classList.toggle("wh-busy",!!doc.items.length||mode==="draw");
    el(".wh-air").style.opacity=String(1/(1+doc.items.length*.9));
    btn("create").setAttribute("aria-pressed",String(mode==="draw"));
    btn("again").hidden=shape.parentElement!.hidden=a?.type!=="generated";
    size.parentElement!.hidden=btn("remove").hidden=btn("motion").hidden=!p;
    btn("motion").textContent=p?.motion?"Remove motion":mode==="motion"?"Cancel motion":"Record motion";
    bar.hidden=!p&&mode!=="draw";
    color.hidden=a?.type==="image";color.value=a&&a.type!=="image"?a.color:drawingColor;
    if(p)size.value=String(p.size*100);
    if(a?.type==="generated")shape.value=String(a.shape);
    area.style.cursor=mode==="select"&&drawing?"default":"crosshair";
    sprites.forEach((node,i)=>node.classList.toggle("active",i===selected));
    report();
  }
  function sprite(p:Piece,image?:HTMLImageElement){
    const canvas=document.createElement("canvas");
    canvas.className="wh-piece";area.append(canvas);
    draw(canvas,p);
    if(p.art.type==="image"){
      const show=(img:HTMLImageElement)=>{
        const factor=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
        canvas.width=Math.max(1,Math.round(factor*img.naturalWidth));
        canvas.height=Math.max(1,Math.round(factor*img.naturalHeight));
        canvas.getContext("2d",{willReadFrequently:true})!.drawImage(img,0,0,canvas.width,canvas.height);
        draw(canvas,p,false);
      };
      if(image)show(image);
      else void imageData(p.art.data).then(show).catch(()=>{if(canvas.isConnected)report("An image could not be displayed.");});
    }
    animate(canvas,p);return canvas;
  }
  function rebuild(){
    area.replaceChildren();sprites=doc.items.map(p=>sprite(p));
    mode="select";selected=-1;controls();
  }
  function store(){
    warning=local.store(doc);report();
  }
  function commit(){
    if(new Blob([JSON.stringify(doc)]).size>maxBytes){
      doc=copy(previous);rebuild();report("Change undone. World files hold up to 8 MB.");return;
    }
    past.push(previous);if(past.length>32)past.shift();
    previous=copy(doc);future.length=0;store();controls();
  }
  function step(redo:boolean){
    const next=(redo?future:past).pop();if(!next)return;
    (redo?past:future).push(previous);previous=next;doc=copy(next);
    store();rebuild();
  }
  function add(p:Piece,image?:HTMLImageElement){
    if(doc.items.length>=maxPieces){report("This study holds up to "+maxPieces+" objects.");return;}
    const node=sprite(p,image);
    selected=doc.items.push(p)-1;sprites.push(node);
    mode="select";commit();
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches)
      node.animate([{opacity:0,scale:".86"},{opacity:1,scale:"1"}],{duration:330,easing:"ease-out"});
  }
  function placement(){
    const n=doc.items.length;
    return n?{x:.5+.23*Math.sin(n*2.4),y:.5-.22*Math.cos(n*2.4)}:{x:.5,y:.5};
  }
  function open(world=blankWorld(),storage=new LocalWorld()){
    drawing=world.items.some(p=>p.art.type!=="light");
    area.setAttribute("aria-label",drawing?"Drag objects to move them.":"Drag to cast light. Drag a light by its centre to move it.");
    zoom=1;left=top=0;area.style.transform="";
    doc=world;local=storage;previous=copy(doc);
    warning="";past.length=future.length=0;
    if(world.items.length)store();
    rebuild();
  }
  function canLeave(){
    return !warning||window.confirm(warning+" Leave without a local copy?");
  }
  title.onchange=()=>{doc.title=title.value.trim()||"Untitled";commit();};

  async function bringIn(f:File,where=placement()){
    if(!["image/png","image/jpeg","image/webp"].includes(f.type)){report("Choose a PNG, JPEG or WebP image.");return;}
    if(f.size>5*1024*1024){report("Choose an image under 5 MB.");return;}
    const world=doc;
    try{
      const data=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(f);
      });
      const image=await imageData(data);
      if(world!==doc||home.hidden)return;
      if(JSON.stringify(doc).length+data.length>maxBytes-65536){report("This image would make the world file too large.");return;}
      add({...where,size:defaultSize(),art:{type:"image",data}},image);
    }catch{report("Could not open that image. Try a smaller PNG, JPEG or WebP.");}
  }
  file.onchange=()=>{const f=file.files?.[0];file.value="";if(f)void bringIn(f);};
  home.ondragover=e=>{e.preventDefault();if(drawing)home.classList.add("wh-drop");};
  home.ondragleave=e=>{if(!home.contains(e.relatedTarget as Node))home.classList.remove("wh-drop");};
  home.ondrop=e=>{
    e.preventDefault();home.classList.remove("wh-drop");
    const f=e.dataTransfer?.files[0];if(f&&!drag&&drawing)void bringIn(f,unit(point(e)));
  };

  async function action(key:string){
    if(drag)return;
    const p=current();
    switch(key){
      case "generate":add({...placement(),size:defaultSize(),art:generateArt(seed())});return;
      case "create":mode=mode==="draw"?"select":"draw";selected=-1;controls();return;
      case "import":file.click();return;
      case "undo":case "redo":step(key==="redo");return;
      case "save":{
        try{
          const name=(doc.title.replace(/[^a-z0-9 _-]/gi,"").trim()||"Untitled")+".world.json";
          report(await saveFile(JSON.stringify(doc),name));
        }catch(e){if((e as Error).name!=="AbortError")report("Could not save the file.");}
        return;
      }
    }
    if(!p)return;
    switch(key){
      case "again":p.art=generateArt(seed());draw(sprites[selected],p);break;
      case "motion":
        if(p.motion){delete p.motion;animate(sprites[selected],p);}
        else{mode=mode==="motion"?"select":"motion";controls();return;}
        break;
      case "remove":
        doc.items.splice(selected,1);sprites.splice(selected,1)[0].remove();selected=-1;break;
      default:return;
    }
    mode="select";commit();
  }
  for(const key of ["undo","redo","save","generate","create","import","again","motion","remove"])
    btn(key).onclick=()=>void action(key);

  bar.oninput=e=>{
    const p=current(),node=sprites[selected];
    if(!p){drawingColor=color.value;return;}
    if(e.target===size){
      p.size=size.valueAsNumber/100;
      draw(node,p,false);
    }else{
      if(p.art.type!=="image")p.art.color=color.value;
      if(p.art.type==="generated")p.art.shape=shape.valueAsNumber;
      draw(node,p);
    }
  };
  bar.onchange=()=>{if(current())commit();};
  function hit(e:PointerEvent){
    for(let i=sprites.length-1;i>=0;i--){
      const node=sprites[i],b=node.getBoundingClientRect();
      if(doc.items[i].art.type==="light"){
        if(Math.hypot(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2)<Math.max(14,b.width*.09))return i;
        continue;
      }
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom||!b.width||!b.height)continue;
      const x=(e.clientX-b.left)*node.width/b.width,y=(e.clientY-b.top)*node.height/b.height;
      const r=Math.min(96,Math.ceil(6*node.width/b.width));
      const pixels=node.getContext("2d")!.getImageData(Math.floor(x)-r,Math.floor(y)-r,r*2+1,r*2+1).data;
      for(let j=3;j<pixels.length;j+=4)if(pixels[j]>12)return i;
    }
    return -1;
  }
  area.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary||drag||!menu.hidden)return;
    area.focus({preventScroll:true});
    const q=point(e);
    if(mode==="select"){
      selected=hit(e);controls();if(selected<0&&drawing)return;
    }
    const p=current();
    const origin=p?{x:p.x,y:p.y}:unit(q);
    drag={pointer:e.pointerId,start:q,last:q,origin,time:e.timeStamp,path:[q],motion:[{x:0,y:0,ms:0}]};
    if(!p&&mode==="select"){
      drag.light={...origin,size:.02,art:{type:"light",color:doc.items.length%2?"#67bce7":"#ffb66f"}};
      drag.preview=sprite(drag.light);
      el(".wh-invite").hidden=true;
    }else if(mode==="draw"){
      const preview=drag.preview=document.createElement("canvas");
      preview.width=area.clientWidth;preview.height=area.clientHeight;
      area.append(preview);ink(preview.getContext("2d")!,[q],drawingColor,maxSize()*.007);
    }
    area.setPointerCapture(e.pointerId);
  };
  function move(e:PointerEvent){
    if(!drag){if(mode==="select")area.style.cursor=hit(e)>=0?"grab":drawing?"default":"crosshair";return;}
    if(drag.pointer!==e.pointerId)return;
    const q=point(e),d=drag;
    if(Math.hypot(q.x-d.last.x,q.y-d.last.y)<2)return;
    d.last=q;
    if(d.light){
      d.light.size=clamp(2*Math.hypot(q.x-d.start.x,q.y-d.start.y)/maxSize(),.02,1.6);
      draw(d.preview!,d.light,false);
    }else if(d.preview){
      if(d.path.length>=maxPoints)return;
      d.path.push(q);
      const ctx=d.preview.getContext("2d")!;
      ctx.clearRect(0,0,d.preview.width,d.preview.height);
      ink(ctx,d.path,drawingColor,maxSize()*.007);
    }else{
      const p=current(),node=sprites[selected];
      const dx=(q.x-d.start.x)/area.clientWidth,dy=(q.y-d.start.y)/area.clientHeight;
      p.x=clamp(d.origin.x+dx,0,1);p.y=clamp(d.origin.y+dy,0,1);
      if(mode==="motion"){
        const ms=Math.round(e.timeStamp-d.time);
        if(ms>d.motion[d.motion.length-1].ms&&ms<=60000&&d.motion.length<maxPoints)
          d.motion.push({x:p.x-d.origin.x,y:p.y-d.origin.y,ms});
      }
      node.style.left=p.x*100+"%";node.style.top=p.y*100+"%";
    }
  }
  area.onpointermove=move;
  area.onpointerup=e=>{
    if(!drag||drag.pointer!==e.pointerId)return;
    move(e);
    const d=drag;drag=undefined;
    if(d.light){
      d.preview!.remove();
      if(d.last!==d.start)add(d.light);else controls();
      return;
    }
    if(d.preview){
      d.preview.remove();add(stroke(d.path,drawingColor,area.clientWidth,area.clientHeight));return;
    }
    if(mode==="motion"){
      const p=current();Object.assign(p,d.origin);
      draw(sprites[selected],p,false);
      if(d.motion.length<2)return;
      p.motion=d.motion;mode="select";animate(sprites[selected],p);
    }else if(d.start===d.last)return;
    commit();
  };
  function cancel(){
    if(drag){drag=undefined;doc=copy(previous);rebuild();}
    else{mode="select";selected=-1;controls();}
  }
  area.onlostpointercapture=()=>{if(drag)cancel();};
  home.addEventListener("keydown",e=>{
    if(e.target instanceof HTMLInputElement||!menu.hidden)return;
    if(e.key==="Escape")cancel();
    else if(drag)return;
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z")step(e.shiftKey);
    else if(e.key==="Delete")void action("remove");
    else return;
    e.preventDefault();
  });
  home.onpointermove=e=>{
    if(doc.items.length)return;
    const b=home.getBoundingClientRect();
    home.style.setProperty("--x",e.clientX-b.left+"px");home.style.setProperty("--y",e.clientY-b.top+"px");
  };
  controls();
  return {open,canLeave};
}
