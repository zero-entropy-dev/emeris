import "./space.css";
import {clamp} from "../composition";
import {LocalWorld} from "./files";
import {saveFile} from "./save";
import {extent,reshape,interval,newSpace,zoomAt,hasArea,maxRegions,maxVertices,defineRegion,regionsAt,grow,type Growth,type Position,type Space} from "./space";
import {renderField} from "./region-field";
import {colourMixer} from "./colour-mixer";

// Sparse registration marks at fixed world positions. Crossfade between scales.
function guideMarks(canvas:HTMLCanvasElement,w:number,h:number,ox:number,oy:number,scale:number){
  const density=Math.min(window.devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*density)||canvas.height!==Math.round(h*density)){
    canvas.width=Math.round(w*density);canvas.height=Math.round(h*density);
  }
  const ctx=canvas.getContext("2d")!;
  ctx.setTransform(density,0,0,density,0,0);ctx.clearRect(0,0,w,h);
  const level=Math.log2(78/scale);
  for(let n=Math.floor(level);n<=Math.ceil(level);n++){
    const step=scale*2**n;
    for(let i=Math.floor(-ox/step);i<(w-ox)/step;i++)
      for(let j=Math.floor(-oy/step);j<(h-oy)/step;j++){
        let code=Math.imul(i+43,73856093)^Math.imul(j-29,19349663)^Math.imul(n,83492791);
        code=Math.imul(code^(code>>>16),0x45d9f3b);
        const x=ox+(i+(code&255)/256)*step,y=oy+(j+((code>>>8)&255)/256)*step;
        ctx.globalAlpha=(1-Math.abs(level-n))*(.14+.33*(code>>>24)/255);
        ctx.fillStyle=code&1?"#c0e0e2":"#f1dabc";
        ctx.fillRect(x,y,1.4,1.4);
        if(!(code&15)){ctx.fillRect(x-2,y+.3,5,.7);ctx.fillRect(x+.3,y-2,.7,5);}
      }
  }
  ctx.globalAlpha=1;
}

const icon=(path:string)=>`<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4"><path d="${path}"/></svg>`;
export function mountSpace(root:HTMLElement){
  const el=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s)!;
  const button=(id:string)=>el<HTMLButtonElement>('[data-world="'+id+'"]');
  const input=(id:string)=>el<HTMLInputElement>('[name="'+id+'"]');
  root.classList.add("space-lab");
  button("undo").innerHTML=icon("M8 4 3 9l5 5M3 9h9a5 5 0 0 1 5 5v2");
  button("redo").innerHTML=icon("M12 4l5 5-5 5m5-5H8a5 5 0 0 0-5 5v2");
  const globe=icon("M2 10a8 8 0 1 0 16 0 8 8 0 1 0-16 0M2 10h16M10 2c-5 4-5 12 0 16 5-4 5-12 0-16Z");
  const shape=icon("M3 9 8 3l9 2 1 9-8 4-7-4Z");
  button("menu").insertAdjacentHTML("afterbegin",globe+"<b>World</b>");
  button("menu").querySelector("small")!.innerHTML=icon("m6 8 4 4 4-4");
  button("undo").title="Undo (Ctrl+Z)";button("redo").title="Redo (Ctrl+Shift+Z)";
  button("save").insertAdjacentHTML("afterbegin",icon("M3 3h11l3 3v11H3ZM6 3v5h7V3M6 17v-6h8v6"));
  button("undo").insertAdjacentHTML("beforebegin",`
    <div class="sl-tools" role="group" aria-label="Region tools">
      <button data-world="addRegion" aria-expanded="false" aria-controls="sl-outline sl-grow">${icon("M3 10h14M10 3v14")}Region</button>
      <button id="sl-outline" data-world="draw" hidden aria-pressed="false" title="Trace a region boundary">${icon("M3 17l1-4L15 2l3 3L7 16zM12 5l3 3")}Outline</button>
      <button id="sl-grow" data-world="grow" hidden aria-pressed="false" title="Drag from the centre to grow a region">${icon("M2 9Q5 1 10 4T18 9Q17 18 10 16T2 9Z")}Grow</button>
    </div>`);
  const labels={base:"Background",tint:"Texture tint"};
  const axes=["x","y","width","height"] as const;
  const dimensions=axes.map((key,i)=>{
    const label=["Centre X","Centre Y","Width","Height"][i];
    return `<label title="${label} in world units">${["X","Y","W","H"][i]}
      <input aria-label="${label}" type="number" step="any" name="region-${key}" ${i>1?'min="0"':""}></label>`;
  }).join("");
  const colour=(key:"base"|"tint")=>`<div class="sl-row"><span>${labels[key]}</span>
    <div class="sl-colour">
      <button data-swatch="${key}" aria-label="Mix ${labels[key]} colour" title="Mix ${labels[key]} colour" aria-expanded="false"></button>
      <input name="${key}Hex" aria-label="${labels[key]} hex value" maxlength="7" spellcheck="false">
    </div></div>`;
  const slider=(key:string,label:string,max=100,min=0,step=1)=>`
    <div class="sl-row sl-adjust">
      <label data-adjust="${key}" for="sl-${key}" title="Drag left or right · Shift for fine adjustment">${label}</label>
      <div class="sl-value"><input id="sl-${key}" name="${key}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}"><small>%</small></div>
    </div>`;
  root.insertAdjacentHTML("beforeend",`
    <div class="sl-body">
      <div class="sl-stage">
        <div class="sl-view" tabindex="0" aria-label="Drag regions to move. Drag empty space or Alt-drag to pan. Scroll to zoom. Home returns to the origin.">
          <canvas aria-hidden="true"></canvas><canvas class="sl-flecks" aria-hidden="true"></canvas><div class="sl-grid" hidden></div>
          <div class="sl-origin" aria-hidden="true"></div>
          <svg class="sl-trace" aria-hidden="true"><path class="sl-empty" fill="none"/><polygon class="sl-hover"/><polygon class="sl-selected" fill-rule="evenodd"/></svg>
          <div class="sl-frame" hidden>${["nw","ne","sw","se"].map(c=>`<i data-corner="${c}" title="Resize · Shift keeps proportions"></i>`).join("")}</div>
          <span class="sl-readout" hidden></span>
          <div class="sl-plane">${["nw","ne","sw","se"].map(c=>`<i data-edge="${c}" title="Drag to resize world"></i>`).join("")}</div>
        </div>
        <div class="sl-foot">
          <span class="sl-position" title="View centre"></span><span class="sl-ruler"></span>
          <span class="sl-place" title="Regions at the view centre" hidden></span>
          <button data-world="grid" title="Toggle grid (G)" aria-pressed="false">${icon("M3 3h14v14H3zM10 3v14M3 10h14")}Grid</button>
          <button data-world="fit" title="Return to the origin (Home)">${icon("M10 1v5m0 8v5M1 10h5m8 0h5M10 3a7 7 0 1 0 .01 0")}Origin</button>
        </div>
      </div>
      <aside aria-label="Inspector">
        <section class="sl-scope">
          <button data-world="world" title="Return to world properties (Esc)">${icon("M17 10H3m6-6-6 6 6 6")}World</button>
          <h3></h3>
          <div class="sl-naming">
            <input name="region" aria-label="Region name" maxlength="48">
            <button data-world="locate" aria-label="Find region" title="Find region (F)">${icon("M2 8V3h5m6 0h5v5m0 4v5h-5m-6 0H2v-5M7 10h6m-3-3v6")}</button>
            <button data-world="removeRegion" aria-label="Remove region" title="Remove region (Delete)">${icon("M3 5h14M8 3h4M5 5l1 12h8l1-12M9 8v6m3-6v6")}</button>
          </div>
        </section>
        <section class="sl-grow" hidden><h3>Grow tool</h3>${slider("variation","Irregularity")}</section>
        <section class="sl-space">
          <label>Boundaries<input type="checkbox" name="bounded"></label>
          <label>Width<input name="width" type="number" min="1" max="10000"></label>
          <label>Height<input name="height" type="number" min="1" max="10000"></label>
        </section>
        <section class="sl-look"><h3>World appearance</h3>
          ${colour("base")}${colour("tint")}${slider("texture","Texture")}
        </section>
        <section class="sl-geometry">
          <div class="sl-axis">${dimensions}</div>
          <small>Drag inside to move · Drag corners to resize</small>
        </section>
        <section class="sl-regions"><h3>Regions</h3><div class="sl-list"></div></section>
      </aside>
    </div>`);
  const panel=el("aside"),view=el(".sl-view"),plane=el(".sl-plane"),notice=el("output");
  const title=el<HTMLInputElement>(".wh-menu input");
  let doc=newSpace(),saved=structuredClone(doc),storage=new LocalWorld(),warning="";
  const list=el(".sl-list"),trace=root.querySelector(".sl-selected")!,hoverPath=root.querySelector(".sl-hover")!;
  let hovered=-1,scope=-1;
  const place=el(".sl-place"),draw=button("draw");
  let selected=-1,drawing=false,outline:Position[]=[];
  const region=()=>doc.regions[selected];
  const refreshMixer=colourMixer(root,(key,value)=>{doc.appearance[key]=value;appearance();},()=>commit());
  let variation=60;
  input("variation").value=String(variation);
  let growth:Growth|undefined,growing=false;
  type Snapshot={space:Space;selection:number};
  const past:Snapshot[]=[],future:Snapshot[]=[];
  const canvas=el<HTMLCanvasElement>(".sl-view canvas"),ctx=canvas.getContext("2d")!;
  const grid=el(".sl-grid"),origin=el(".sl-origin"),bounds=input("bounded");
  const position=el(".sl-position"),ruler=el(".sl-ruler");
  let camera={x:0,y:0,scale:6},frame=0;
  let drag:{id:number;edge:string;cx:number;cy:number;x:number;y:number;w:number;h:number;
    corner:string;index:number;previous:number;pan:boolean;moved:boolean}|undefined;
  const frameBox=el(".sl-frame"),readout=el(".sl-readout");
  let scrub:{id:number;field:HTMLInputElement;start:number;x:number;value:number;moved:boolean}|undefined;
  let pixels:ImageData,traceOnly=false;
  function render(){
    frame=0;
    const w=view.clientWidth,h=view.clientHeight;
    if(!w||!h)return;
    const surface=el<HTMLCanvasElement>(".sl-flecks");
    const {width,height,bounded}=doc.source;
    const {x,y,scale}=camera;
    const ox=w/2-x*scale,oy=h/2+y*scale;
    const points=(path:Position[])=>path.map(p=>(ox+p.x*scale)+","+(oy-p.y*scale)).join(" ");
    trace.setAttribute("points",drawing?points(outline):region()?points(region().outline):"");
    frameBox.hidden=drawing||!region();
    if(!frameBox.hidden){
      const b=extent(region().outline);
      Object.assign(frameBox.style,{left:ox+(b.x-b.width/2)*scale+"px",top:oy-(b.y+b.height/2)*scale+"px",
        width:b.width*scale+"px",height:b.height*scale+"px"});
    }
    const here=regionsAt(doc,x,y);
    place.hidden=!here.length;place.textContent=here.map(i=>doc.regions[i].name).join("  /  ");
    if(traceOnly){traceOnly=false;return;}
    el(".sl-empty").setAttribute("d",doc.regions.filter(r=>drawing||r!==region())
      .map(r=>"M"+points(r.outline)+"Z").join(""));
    highlight(-1);
    origin.style.transform=`translate(${ox}px,${oy}px)`;
    plane.hidden=!bounded;
    plane.classList.toggle("sl-locked",!!region()||drawing);
    Object.assign(plane.style,{left:ox-width*scale/2+"px",top:oy-height*scale/2+"px",
      width:width*scale+"px",height:height*scale+"px"});
    const step=interval(scale),spacing=step*scale;
    grid.style.backgroundSize=spacing+"px "+spacing+"px";
    grid.style.backgroundPosition=(ox-spacing/2)+"px "+(oy-spacing/2)+"px";
    position.textContent="X  "+x.toFixed(2)+"     Y  "+y.toFixed(2);
    position.title="View centre · "+Math.hypot(x,y).toFixed(1)+" u from origin";
    ruler.textContent=step+" u";ruler.style.width=spacing+"px";
    const stride=Math.max(1.25,Math.sqrt(w*h/162000));
    const cols=Math.ceil(w/stride),rows=Math.ceil(h/stride);
    if(canvas.width!==cols||canvas.height!==rows||!pixels){
      canvas.width=cols;canvas.height=rows;pixels=ctx.createImageData(cols,rows);
    }
    renderField(doc,camera,w,h,pixels);
    guideMarks(surface,w,h,ox,oy,scale);
    ctx.putImageData(pixels,0,0);
  }
  function paint(){
    traceOnly=false;
    if(!frame)frame=requestAnimationFrame(render);
  }
  function updateTrace(){
    if(!frame){traceOnly=true;frame=requestAnimationFrame(render);}
  }
  const ranges=["texture","variation"] as const;
  const closeMixer=()=>root.querySelector<HTMLButtonElement>('[data-swatch][aria-expanded=true]')?.click();
  function highlight(index:number){
    if(index===hovered)return;
    hovered=index;
    const r=doc.regions[index];
    hoverPath.setAttribute("points",r&&index!==selected?r.outline.map(p=>
      (view.clientWidth/2+(p.x-camera.x)*camera.scale)+","+(view.clientHeight/2+(camera.y-p.y)*camera.scale)).join(" "):"");
    list.querySelector(".preview")?.classList.remove("preview");
    list.children[index]?.classList.add("preview");
    view.classList.toggle("sl-hit",!!r);
  }
  function appearance(){
    const values=doc.appearance;
    for(const key of ["base","tint"] as const){
      const hex=input(key+"Hex");
      const value=values[key]??values.base,swatch=el('[data-swatch="'+key+'"]');
      swatch.style.background=value;swatch.dataset.value=value;
      if(document.activeElement!==hex)hex.value=value.toUpperCase();
    }
    for(const k of ranges){
      const f=input(k);
      f.closest<HTMLElement>(".sl-row")!.style.setProperty("--fill",100*(Number(f.value)-Number(f.min))/(Number(f.max)-Number(f.min))+"%");
    }
    paint();
  }
  function properties(){
    const editing=!!region();
    if(scope!==selected){
      closeMixer();scope=selected;panel.scrollTop=0;
    }
    panel.classList.toggle("sl-edit",editing);
    button("world").hidden=!editing;
    el(".sl-space").hidden=editing;
    el(".sl-look").hidden=editing;
    el(".sl-naming").hidden=el(".sl-geometry").hidden=!editing;
    el(".sl-scope h3").textContent=editing?"Region":"World properties";
    el(".sl-regions").hidden=!doc.regions.length;
    el(".sl-regions h3").textContent="Regions · "+doc.regions.length;
    while(list.childElementCount>doc.regions.length)list.lastElementChild!.remove();
    doc.regions.forEach((r,i)=>{
      let item=list.children[i] as HTMLButtonElement;
      if(!item){
        item=document.createElement("button");item.innerHTML=shape+"<span></span>";
        item.onclick=()=>select(i);
        item.onpointerenter=item.onfocus=()=>highlight(i);
        item.onpointerleave=item.onblur=()=>highlight(-1);
        list.append(item);
      }
      item.querySelector("span")!.textContent=r.name;
      item.title=r.name;
      item.setAttribute("aria-pressed",String(i===selected));
    });
  }
  function select(i:number){
    highlight(-1);selected=i;drawMode(false);sync();
  }
  function sync(){
    el('[data-world="menu"] span').textContent=title.value=doc.title;
    button("menu").setAttribute("aria-label",doc.title+" · World menu");
    bounds.checked=doc.source.bounded;
    for(const key of ["width","height"])input(key).parentElement!.hidden=!bounds.checked;
    if(!region())selected=-1;
    properties();
    input("region").value=region()?.name??"";
    syncExtent();
    regionTools();
    for(const key of ["width","height"] as const)input(key).value=String(doc.source[key]);
    input("tintHex").closest<HTMLElement>(".sl-row")!.hidden=doc.appearance.tint===undefined;
    input("texture").closest<HTMLElement>(".sl-row")!.hidden=doc.appearance.texture===undefined;
    input("texture").value=String(doc.appearance.texture??0);
    button("undo").disabled=!past.length;button("redo").disabled=!future.length;
    appearance();refreshMixer();
  }
  function persist(){
    warning=storage.store(doc);notice.textContent=warning;sync();
  }
  function commit(previousSelection=selected){
    if(JSON.stringify(saved)===JSON.stringify(doc)){sync();return;}
    past.push({space:saved,selection:previousSelection});if(past.length>32)past.shift();
    future.length=0;saved=structuredClone(doc);persist();
  }
  function history(redo:boolean){
    if(drag||scrub)return;
    const next=(redo?future:past).pop();if(!next)return;
    (redo?past:future).push({space:saved,selection:selected});
    drawMode(false);selected=next.selection;
    saved=next.space;doc=structuredClone(saved);persist();
  }
  button("undo").onclick=()=>history(false);
  button("redo").onclick=()=>history(true);
  title.onchange=()=>{doc.title=title.value.trim()||"Untitled";commit();};
  button("save").onclick=async()=>{
    try{
      const name=(doc.title.replace(/[^a-z0-9 _-]/gi,"").trim()||"Untitled")+".world.json";
      notice.textContent=await saveFile(JSON.stringify(doc,null,2),name);
    }catch(e){if((e as Error).name!=="AbortError")notice.textContent="Could not save the file.";}
  };
  bounds.onchange=()=>{doc.source.bounded=bounds.checked;commit();if(bounds.checked)home();};
  for(const key of ["width","height",...ranges] as const){
    const field=input(key);
    field.oninput=()=>{
      if(!field.value||!field.validity.valid)return;
      const value=field.valueAsNumber;
      if(key==="width"||key==="height")doc.source[key]=value;
      else if(key==="texture")doc.appearance.texture=value;
      appearance();
    };
    field.onchange=()=>{
      if(!field.value||!field.validity.valid){
        if(key==="variation")field.value=String(variation);
        doc=structuredClone(saved);sync();notice.textContent="Enter a value from "+field.min+" to "+field.max;return;
      }
      if(key==="variation")variation=field.valueAsNumber;
      else commit();
    };
    field.onkeydown=e=>{if(e.key==="Enter")field.blur();};
  }
  for(const key of ["base","tint"] as const){
    const hex=input(key+"Hex");
    hex.oninput=()=>{
      const value=hex.value.replace(/^#/,"");
      if(/^[\da-f]{6}$/i.test(value)){
        doc.appearance[key]="#"+value.toLowerCase();appearance();refreshMixer();
      }
    };
    hex.onblur=()=>{
      if(!/^#?[\da-f]{6}$/i.test(hex.value))doc=structuredClone(saved);
      hex.value=(doc.appearance[key]??doc.appearance.base).toUpperCase();commit();
    };
    hex.onfocus=()=>hex.select();
    hex.onkeydown=e=>{if(e.key==="Enter")hex.blur();};
  }
  function syncExtent(){
    if(!region())return;
    const b=extent(region().outline);
    for(const k of axes)input("region-"+k).value=String(+b[k].toFixed(5));
  }
  for(const k of axes){
    const field=input("region-"+k);
    field.onchange=()=>{
      const r=region();
      if(!r)return;
      const b=extent(r.outline);
      if(!field.value||!field.validity.valid||field.valueAsNumber===+b[k].toFixed(5)||
        !reshape(r,r.outline,{...b,[k]:field.valueAsNumber})){syncExtent();return;}
      commit();
    };
    field.onkeydown=e=>{if(e.key==="Enter")field.blur();};
  }

  function regionTools(){
    const add=button("addRegion");
    add.disabled=doc.regions.length>=maxRegions;
    add.title=add.disabled?"Limit of "+maxRegions+" regions reached":
      drawing?"Cancel region creation (Esc)":"Define an optional area in this world";
    add.setAttribute("aria-expanded",String(drawing));
    add.innerHTML=drawing?icon("M4 4l12 12M16 4 4 16")+"Cancel":icon("M3 10h14M10 3v14")+"Region";
    draw.hidden=button("grow").hidden=!drawing;
    draw.setAttribute("aria-pressed",String(drawing&&!growing));
    button("grow").setAttribute("aria-pressed",String(growing));
  }
  function drawMode(on:boolean,procedural=false){
    highlight(-1);
    drawing=on;outline=[];growing=procedural;growth=undefined;
    view.classList.toggle("sl-drawing",on);
    el(".sl-grow").hidden=!growing;
    if(growing)panel.scrollTop=0;
    regionTools();
    notice.textContent=on?(growing?"Drag to grow · Scroll while dragging for irregularity · Esc cancels":"Trace the boundary · Release to close · Esc to cancel"):warning;
    if(on)view.focus({preventScroll:true});
    paint();
  }
  button("addRegion").onclick=()=>drawMode(!drawing);
  draw.onclick=()=>drawMode(true);
  button("grow").onclick=()=>drawMode(true,true);
  input("region").onchange=()=>{region().name=input("region").value.trim()||region().name;commit();};
  input("region").onkeydown=e=>{if(e.key==="Enter")input("region").blur();};

  button("removeRegion").onclick=()=>{
    if(!region()||drag)return;
    const previous=selected;
    doc.regions.splice(selected,1);selected=-1;drawMode(false);commit(previous);
    view.focus({preventScroll:true});
  };
  button("locate").onclick=()=>{
    const {x,y,width,height}=extent(region().outline);
    camera={x,y,scale:clamp(.68*Math.min(view.clientWidth/width,view.clientHeight/height),.02,1000)};
    drawMode(false);
  };
  button("world").onclick=()=>select(-1);
  button("grid").onclick=()=>{
    grid.hidden=!grid.hidden;
    button("grid").setAttribute("aria-pressed",String(!grid.hidden));paint();
  };
  function home(){
    const {width,height,bounded}=doc.source;
    const fit=.84*Math.min(view.clientWidth/width,view.clientHeight/height);
    camera={x:0,y:0,scale:bounded&&fit ? fit : 6};
    paint();
  }
  button("fit").onclick=home;
  function worldPoint(e:PointerEvent){
    const b=view.getBoundingClientRect();
    return {x:camera.x+(e.clientX-b.left-b.width/2)/camera.scale,
      y:camera.y-(e.clientY-b.top-b.height/2)/camera.scale};
  }
  function feedback(e:PointerEvent,field:HTMLInputElement){
    const rect=view.getBoundingClientRect();
    readout.hidden=false;
    readout.textContent="↔  "+field.labels![0].textContent+"   "+field.value+field.nextElementSibling!.textContent;
    readout.style.left=clamp(e.clientX-rect.left+14,4,Math.max(4,rect.width-readout.offsetWidth-8))+"px";
    readout.style.top=clamp(e.clientY-rect.top-40,6,Math.max(6,rect.height-38))+"px";
  }
  function endScrub(cancelled=false){
    if(!scrub)return;
    const {field,start,moved}=scrub;
    scrub=undefined;readout.hidden=true;
    root.classList.remove("sl-adjusting");
    if(field===input("variation")){
      if(cancelled)field.value=String(start);
      variation=field.valueAsNumber;
      appearance();return;
    }
    if(cancelled||!moved||field.valueAsNumber===start){
      doc=structuredClone(saved);sync();
    }else commit();
  }
  root.querySelectorAll<HTMLElement>("[data-adjust]").forEach(handle=>{
    const field=input(handle.dataset.adjust!);
    handle.onpointerdown=e=>{
      if(e.button!==0||drag||scrub)return;
      e.stopPropagation();e.preventDefault();
      view.focus({preventScroll:true});highlight(-1);
      scrub={id:e.pointerId,field,start:field.valueAsNumber,value:field.valueAsNumber,x:e.clientX,moved:false};
      handle.setPointerCapture(e.pointerId);
      root.classList.add("sl-adjusting");
      feedback(e,field);paint();
    };
    handle.onpointermove=e=>{
      e.stopPropagation();
      if(!scrub)return;
      if(scrub.id!==e.pointerId)return;
      const dx=e.clientX-scrub.x;
      if(!scrub.moved&&Math.abs(dx)<2)return;
      scrub.moved=true;
      const step=Number(field.step),speed=(Number(field.max)-Number(field.min))/(e.shiftKey?900:180);
      scrub.value=clamp(scrub.value+dx*speed,Number(field.min),Number(field.max));
      scrub.x=e.clientX;
      const next=Math.round(scrub.value/step)*step;
      if(+next.toFixed(3)!==field.valueAsNumber){
        field.value=String(+next.toFixed(3));field.dispatchEvent(new Event("input"));
      }
      feedback(e,field);
    };
    handle.onpointerleave=()=>{if(!scrub)readout.hidden=true;};
    handle.onpointerup=e=>{
      if(scrub?.id!==e.pointerId)return;
      const focus=!scrub.moved;
      endScrub();
      if(focus){field.focus();field.select();}
    };
    handle.onlostpointercapture=e=>{if(e.pointerId===scrub?.id)endScrub(true);};
    handle.onclick=e=>e.preventDefault();
  });
  function extend(e:PointerEvent){
    const p=worldPoint(e),s=doc.source;
    if(growing){
      growth??={...p,radius:0,seed:crypto.getRandomValues(new Uint32Array(1))[0],variation};
      growth.radius=Math.hypot(p.x-growth.x,p.y-growth.y);
      outline=growth.radius*camera.scale>=5?grow(growth):[];
      updateTrace();return;
    }
    if(s.bounded){
      p.x=clamp(p.x,-s.width/2,s.width/2);
      p.y=clamp(p.y,-s.height/2,s.height/2);
    }
    const last=outline[outline.length-1];
    if(last&&Math.hypot(last.x-p.x,last.y-p.y)*camera.scale<3)return;
    if(outline.length>=maxVertices)outline=outline.filter((_,i)=>i%2===0);
    outline.push(p);updateTrace();
  }
  view.onwheel=e=>{
    if(drag&&growing&&growth){
      e.preventDefault();
      variation=growth.variation=clamp(growth.variation-Math.sign(e.deltaY)*5,0,100);
      input("variation").value=String(growth.variation);
      if(outline.length)outline=grow(growth);
      appearance();return;
    }
    if(drag||scrub)return;
    e.preventDefault();
    const b=view.getBoundingClientRect(),cx=e.clientX-b.left,cy=e.clientY-b.top;
    const next=clamp(camera.scale*Math.exp(-e.deltaY*(e.deltaMode===1 ? .05 : .002)),.02,1000);
    camera=zoomAt(camera,cx-b.width/2,cy-b.height/2,next);paint();
  };
  view.onpointerdown=e=>{
    if(drag||scrub||(e.button!==0&&(drawing||e.button!==1))||!el(".wh-menu").hidden)return;
    highlight(-1);
    if(drawing){
      const p=worldPoint(e),s=doc.source;
      if(s.bounded&&(Math.abs(p.x)>s.width/2||Math.abs(p.y)>s.height/2)){
        notice.textContent="Start inside the world boundary.";return;
      }
      extend(e);
    }
    view.focus({preventScroll:true});
    const {edge="",corner=""}=(e.target as HTMLElement).dataset;
    const pan=e.altKey||e.button===1,p=worldPoint(e);
    const hits=pan||drawing||edge?[]:regionsAt(doc,p.x,p.y);
    const index=(!pan&&corner)||hits.includes(selected) ? selected : hits[hits.length-1]??-1;
    if(pan)e.preventDefault();
    drag={id:e.pointerId,edge:pan?"":edge,corner:pan?"":corner,index,previous:selected,pan,moved:false,
      cx:e.clientX,cy:e.clientY,x:camera.x,y:camera.y,w:doc.source.width,h:doc.source.height};
    view.setPointerCapture(e.pointerId);
  };
  view.onpointermove=e=>{
    const d=drag;
    if(!d){
      if(!drawing&&doc.regions.length){
        const p=worldPoint(e),hits=regionsAt(doc,p.x,p.y);
        highlight(hits.includes(selected)?selected:hits[hits.length-1]??-1);
      }
      return;
    }
    if(d.id!==e.pointerId)return;
    if(drawing){extend(e);return;}
    const dx=(e.clientX-d.cx)/camera.scale,dy=(e.clientY-d.cy)/camera.scale;
    if(!d.moved&&Math.hypot(dx,dy)*camera.scale<3)return;
    d.moved=true;
    if(d.index>=0){
      if(selected!==d.index)select(d.index);
      const original=saved.regions[d.index].outline;
      const b=extent(original),to={...b};
      if(d.corner){
        const sx=d.corner.endsWith("w")?-1:1,sy=d.corner.startsWith("n")?1:-1;
        to.width=Math.max(Math.min(b.width,8/camera.scale),b.width+sx*dx);
        to.height=Math.max(Math.min(b.height,8/camera.scale),b.height-sy*dy);
        if(e.shiftKey){
          const factor=Math.abs(dx)>Math.abs(dy)?to.width/b.width:to.height/b.height;
          to.width=b.width*factor;to.height=b.height*factor;
        }
        to.x+=sx*(to.width-b.width)/2;to.y+=sy*(to.height-b.height)/2;
      }else{
        to.x+=dx;to.y-=dy;
      }
      if(!reshape(region(),original,to))return;
      syncExtent();
      readout.hidden=false;
      readout.textContent=d.corner?to.width.toFixed(2)+" × "+to.height.toFixed(2)+" u":
        "X "+to.x.toFixed(2)+"   Y "+to.y.toFixed(2);
      readout.style.left=clamp(e.clientX-view.getBoundingClientRect().left+16,5,Math.max(5,view.clientWidth-readout.offsetWidth-6))+"px";
      readout.style.top=clamp(e.clientY-view.getBoundingClientRect().top-38,5,Math.max(5,view.clientHeight-36))+"px";
      if(region().scale!==undefined||Object.keys(region().appearance).length)paint();
      else updateTrace();
      return;
    }
    if(!d.edge){
      camera.x=d.x-dx;camera.y=d.y+dy;paint();return;
    }
    const west=d.edge.endsWith("w"),north=d.edge.startsWith("n");
    const w=clamp(d.w+Math.round((west?-dx:dx)*2),1,10000);
    const h=clamp(d.h+Math.round((north?-dy:dy)*2),1,10000);
    doc.source.width=w;doc.source.height=h;sync();
  };
  view.onpointerleave=()=>highlight(-1);
  view.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const d=drag;drag=undefined;
    if(drawing){
      extend(e);
      if(outline.length<3||!hasArea(outline)){
        outline=[];growth=undefined;paint();notice.textContent="Drag farther to enclose an area.";return;
      }
      const previous=selected;selected=doc.regions.length;
      doc.regions.push(defineRegion(doc,outline));
      drawMode(false);commit(previous);return;
    }
    readout.hidden=true;
    if(d.edge){commit();return;}
    if(d.index>=0&&d.moved){commit(d.previous);return;}
    if(!d.moved&&!d.pan&&!d.corner){
      const p=worldPoint(e);
      const hits=regionsAt(doc,p.x,p.y),index=hits.indexOf(selected);
      select(hits[index>0?index-1:hits.length-1]??-1);
    }
  }
  function cancel(){
    if(drawing)drawMode(false);
    if(!drag)return;
    readout.hidden=true;selected=drag.previous;
    camera.x=drag.x;camera.y=drag.y;drag=undefined;doc=structuredClone(saved);sync();
  }
  view.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancel();};
  const held=new Set<string>();
  let last=0,travelFrame=0;
  function travel(time:number){
    const dx=+held.has("ArrowRight")-+held.has("ArrowLeft"),dy=+held.has("ArrowUp")-+held.has("ArrowDown");
    const distance=400*Math.min(.05,(time-last)/1000)/camera.scale/Math.max(1,Math.hypot(dx,dy));
    last=time;
    if(!drag&&!scrub){camera.x+=dx*distance;camera.y+=dy*distance;paint();}
    travelFrame=requestAnimationFrame(travel);
  }
  function stop(){held.clear();cancelAnimationFrame(travelFrame);travelFrame=0;}
  view.onkeydown=e=>{
    if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key)||drag||scrub)return;
    e.preventDefault();held.add(e.key);
    if(!travelFrame){last=performance.now()-16;travel(last+16);}
  };
  view.onkeyup=e=>{held.delete(e.key);if(!held.size)stop();};
  view.onblur=stop;window.addEventListener("blur",()=>{stop();endScrub(true);});
  root.addEventListener("keydown",e=>{
    if(scrub){
      if(e.key==="Escape")endScrub(true);
      e.preventDefault();return;
    }
    if(!el(".wh-menu").hidden)return;
    const field=e.target instanceof HTMLInputElement?e.target:null;
    if(field&&field.type!=="range"&&field.type!=="checkbox"){
      if(e.key==="Escape"){
        doc=structuredClone(saved);sync();
        if(field===input("variation"))field.value=String(variation);
        for(const k of ["base","tint"] as const)if(field===input(k+"Hex"))field.value=doc.appearance[k]??doc.appearance.base;
        field.blur();
      }
      return;
    }
    const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
    if(e.key==="Escape"){
      if(root.querySelector('[data-swatch][aria-expanded=true]'))closeMixer();
      else if(!drawing&&!drag)select(-1);
      else cancel();
    }
    else if(mod&&key==="z")history(e.shiftKey);
    else if(mod&&key==="y")history(true);
    else if(mod||e.altKey||drag||field)return;
    else if(e.key==="Home")button("fit").click();
    else if(key==="g"&&!e.repeat)button("grid").click();
    else if(key==="f"&&region()&&!drawing)button("locate").click();
    else if(e.key==="Delete"&&region()&&!drawing&&!e.repeat)button("removeRegion").click();
    else return;
    e.preventDefault();
  });
  new ResizeObserver(paint).observe(view);
  function open(space=newSpace(),local=new LocalWorld()){
    selected=-1;drawMode(false);
    doc=space;saved=structuredClone(doc);storage=local;
    past.length=future.length=0;warning=notice.textContent="";home();sync();
  }
  sync();
  return {open,canLeave:()=>!warning||window.confirm(warning+" Leave without a local copy?")};
}
