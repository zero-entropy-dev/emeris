import { marks,motion,networks,patterns,scales,terrain,voices,type Item,type Kind } from "./definition";
import { distance,harmonics,issues,nearest } from "./generate";
import { maxCount,maxKinds } from "./files";
import { delay,offset,pitch,note } from "./performance";
import type { Book } from "./book";

export function safe(value:string) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}
export const label=(k:Kind)=>safe(k.name||k.id);
export const swatch=(k:Kind)=>`<i style="background:${k.color}"></i>${label(k)}`;
export function button(action:string,text:string,disabled=false){
  return `<button data-do="${action}" ${disabled?"disabled":""}>${text}</button>`;
}
function select(key:string,title:string,value:string,opts:readonly string[],names?:string[]) {
  return `<label>${title}<select data-key="${key}">${opts.map((v,i)=>
    `<option value="${v}" ${v===value?"selected":""}>${names?.[i]??v}</option>`).join("")}</select></label>`;
}
function range(key:string,title:string,value:number,min:number,max:number,step=1) {
  return `<label class="cw-range">${title}<output>${value}</output>
    <input type="range" data-key="${key}" value="${value}" min="${min}" max="${max}" step="${step}" ${min===max?"disabled":""}></label>`;
}
function text(key:string,title:string,value:string,length:number) {
  return `<label>${title}<input type="text" data-key="${key}" maxlength="${length}" value="${safe(value)}"></label>`;
}
export function tally(book:Book,k:Kind){
  const own=book.doc.items.filter(p=>p.kind===k.id);
  const exceptions=own.filter(p=>p.pinned&&issues(book.doc,k,p,book.land).length).length;
  return `<span class="${own.length<k.count||exceptions?"cw-warn":""}">${own.length} / ${k.count}${exceptions?" · "+exceptions+" outside rules":""}</span>`;
}
export function worldPanel(book:Book,brush:number) {
  const {kinds,seed,source:s}=book.doc;
  return `<h3>${s.type==="atlas"?"Landform":"Instrument"}</h3>
    <label>Seed<input data-key="seed" inputmode="numeric" maxlength="10" value="${seed}"></label>
    <div class="cw-row">${button("rebuild","Regenerate")}${button("data","Show data")}</div>
    <p>Regenerate places unpinned items from these rules. Random also changes the seed.</p>
    ${s.type==="atlas" ? `
      ${select("base","Base",s.base??"terrain",["ocean","terrain"],["Flat ocean","Generated terrain"])}
      ${range("sea","Sea level",s.sea,12,85)}
      ${s.base==="ocean"?"":range("scale","Landform scale",s.scale,70,490)}
      <p>Shore lies within 3 of sea level. Summits rise at least 14 above it.</p>
      <h3>Sculpt terrain</h3>
      <div class="cw-row">${button("raise","Raise")}${button("lower","Lower")}${button("wash","Reset paint",!s.relief.length)}</div>
      ${range("brush","Brush radius",brush,12,160)}
      <p>Paint changes elevation before placement and stays across seeds.</p>` :
      `${select("network","Connections",s.network,networks)}
       ${s.network==="tree"?"<p>A shortest tree connects the whole network.</p>":range("reach","Link distance",s.reach,20,500)+`<p>Each node chooses up to ${s.network==="mesh"?3:1} nearest within range. Links work both ways.</p>`}
       ${range("twist","Spiral turn °",s.twist,0,360,.5)}
       ${range("bend","Bend · "+harmonics(seed).waves+" waves",s.bend,0,100)}
       ${range("bpm","Tempo · BPM",s.bpm,36,180)}
       ${select("scale","Scale",s.scale,scales)}
       <p>Higher means higher pitch. Move a clock right to delay its beat. Longer links take more time. Pulses travel up to five links.</p>
       <div class="cw-row">${button("wire","Edit links")}${button("unwire","Reset links",!s.wires.length)}</div>`}
    <h3>Population <small>placed / requested</small></h3>
    ${s.type==="atlas"&&!kinds.length?button("example","Add example population"):""}
    ${kinds.map(k=>`<button class="cw-list" data-kind="${k.id}"><b>${swatch(k)}</b>${tally(book,k)}</button>`).join("")}
    ${button("add","＋ New kind",kinds.length>=maxKinds)}`;
}

export function kindPanel(book:Book,k:Kind) {
  const {kinds,source:s}=book.doc;
  const earlier=kinds.slice(0,kinds.indexOf(k)),atlas=s.type==="atlas";
  const pinned=book.doc.items.filter(p=>p.kind===k.id&&p.pinned).length;
  const actions=atlas?(k.target?motion:motion.slice(0,2)):voices;
  return `<div class="cw-row">${select("kind","Edit",k.id,kinds.map(x=>x.id),kinds.map(label))}
      ${button("add","＋ New",kinds.length>=maxKinds)}</div>
    ${text("name","Name",k.name,40)}
    <div class="cw-row">${button("place","Place")}${button("duplicate","Duplicate",kinds.length>=maxKinds)}${button("data","Show fit")}</div>
    <h3>Placement <small>${tally(book,k)}</small></h3>
    ${range("count","Requested",k.count,pinned,Math.min(maxCount,book.remaining+k.count))}
    ${range("spacing","Minimum gap",k.spacing,0,250)}
    ${select("placement",atlas?"Zone":"Pattern",k.placement,atlas?terrain:patterns)}
    ${earlier.length?select("target","Relate to",k.target,["",...earlier.map(x=>x.id)],["Independent",...earlier.map(label)]):""}
    ${k.target?select("rule","Distance rule",k.rule,["near","apart"],["Within","Further than"])+range("distance","Distance",k.distance,5,900):""}
    <p>${pinned} pinned. Gap applies within this kind. Relationships use earlier kinds. Pins override placement rules.</p>
    <h3>Behaviour</h3>
    ${select("action","Action",k.action,actions)}
    ${atlas&&k.action!=="still"?range("rate","Speed",k.rate,1,120):""}
    ${k.action==="clock"?range("rate","Beats per strike",k.rate,1,16):""}
    <p>${atlas?(k.target?"Seek and avoid follow the nearest target. Distance rules set initial placement.":"Choose a target above to seek or avoid it."):
      "Clocks send pulses. Echoes relay them. Bells ring once. Silent nodes block them."}</p>
    <h3>Shared artwork</h3>
    ${select("mark","Shape",k.mark,marks)}
    <label>Colour<input type="color" data-key="color" value="${k.color}"></label>
    ${range("size","Size",k.size,3,40)}
    ${["star","bloom"].includes(k.mark)?range("points","Points",k.points,3,16):""}
    ${k.mark==="text"?text("text","Glyph",k.text,16):""}
    ${k.mark==="stamp"?`<div class="cw-stamp" style="--ink:${k.color}">${k.stamp.join("").split("").map((v,i)=>
        `<button data-bit="${i}" aria-label="Pixel ${i+1}" aria-pressed="${v==="1"}"></button>`).join("")}</div>${button("clearStamp","Clear stamp")}`:""}
    <p>All <span data-kind-name>${label(k)}</span> share this drawing. Use Stamp to draw your own.</p>
    ${button("dropKind","Remove kind")}`;
}

export function itemPanel(book:Book,p:Item) {
  const {doc,land,links}=book,k=book.kind(p.kind),s=doc.source;
  const i=doc.items.indexOf(p),target=k.target&&nearest(doc.items,k.target,p);
  const exceptions=issues(doc,k,p,land);
  const neighbours=links.filter(e=>e.includes(i)).map(([a,b])=>doc.items[a===i?b:a]);
  const wired=s.type==="resonance"&&s.wires.some(w=>w.a===p.id||w.b===p.id);
  return `<h3>${swatch(k)} · #${p.id}</h3>
    ${text("label","Label",p.label,48)}
    <div class="cw-row">${button("pin",p.pinned?"Unpin":"Pin in place")}${button("focusKind","Edit kind")}</div>
    <p>${p.pinned?"Kept when regenerating.":"Generated. Drag or edit to keep this item across seeds."} ${wired?"Unpinning removes its manual links.":""}</p>
    <h3>Why here?</h3>
    <p>${Math.round(p.x)}, ${Math.round(p.y)} · ${k.placement} · gap ${k.spacing}</p>
    ${land?`<p>Elevation ${land.at(p).toFixed(1)} · sea level ${land.sea}</p>`:""}
    ${k.target?`<p>Nearest ${label(book.kind(k.target))} ${target?`#${target.id} · ${distance(target,p).toFixed(1)} away`:"missing"}. Rule requires ${k.rule==="near"?"at most":"over"} ${k.distance}.</p>`:""}
    ${exceptions.length?`<p class="cw-warn">Outside rules · ${exceptions.join(", ")}</p>`:""}
    <p>${k.action}${s.type==="resonance"?` · ${note(pitch(s,p.y))} · ${neighbours.length} links`:""}</p>
    ${k.action==="clock"?`<p>First strike at beat ${offset(p.x,k.rate)/4} · repeats every ${k.rate} beats.</p>`:""}
    ${button("data","Show fit")}
    ${neighbours.length?`<details><summary>Travel time in beats</summary><p>${neighbours.map(q=>"#"+q.id+" · "+delay(p,q)).join("<br>")}</p></details>`:""}
    ${range("size","Scale %",p.size,25,300)}
    ${range("turn","Rotation °",p.turn,-360,360)}
    <div class="cw-row">${button("copy","Duplicate")}${button("remove","Remove")}</div>`;
}
