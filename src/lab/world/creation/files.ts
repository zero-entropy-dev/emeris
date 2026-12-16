import { height,width,type Point } from "../composition";
import { marks,motion,networks,patterns,scales,terrain,voices,type Creation } from "./definition";
import { generate } from "./generate";
import {readOpenWorld,type OpenWorld} from "./open-world";
import {readPlace,type Place} from "../land/ground";
import {readSpace,type Space} from "./space";

export const maxKinds=12, maxCount=120, maxTotal=360, maxPaint=320;
function check(ok:unknown,description:string):asserts ok {
  if(!ok)throw Error("Check "+description+".");
}
function range(n:number,min:number,max:number,whole=false) {
  return Number.isFinite(n) && n>=min && n<=max && (!whole||Number.isInteger(n));
}
const string=(s:string,max:number)=>typeof s==="string"&&s.length<=max;
const point=(p:Point)=>p&&range(p.x,0,width)&&range(p.y,0,height);
const list=(l:unknown,max:number)=>Array.isArray(l)&&l.length<=max;

// A definition without items explicitly requests generation. An empty array is a saved empty scene.
export function readCreation(text:string):Creation {
  const d:Creation=JSON.parse(text);
  check(d?.format==="emeris-world" && d.version===1,"world format and version");
  check(string(d.title,80)&&range(d.seed,0,0xffffffff,true),"title and seed");
  const s=d.source;
  check(s?.type==="atlas"||s?.type==="resonance","world source");
  const atlas=s.type==="atlas";
  if(atlas) {
    check(s.base===undefined||s.base==="ocean"||s.base==="terrain","atlas base");
    check(range(s.scale,70,490)&&range(s.sea,12,85),"land scale and sea level");
    check(list(s.relief,maxPaint)&&s.relief.every(b=>point(b)&&range(b.radius,12,160)&&range(b.amount,-60,60)),"terrain strokes");
  } else {
    check(range(s.bpm,36,180)&&scales.includes(s.scale)&&networks.includes(s.network)&&
      range(s.twist,0,360)&&range(s.bend,0,100)&&range(s.reach,20,500),"tempo, tuning and network");
  }
  const kinds=new Set<string>(), targets=new Map<string,number>();
  check(list(d.kinds,maxKinds),"kinds (up to "+maxKinds+")");
  let count=0;
  for(const [i,k] of d.kinds.entries()){
    check(k && string(k.id,32)&&/^[a-z][a-z0-9_-]*$/.test(k.id)&&!kinds.has(k.id)&&string(k.name,40),"kind "+(i+1)+" name or unique id");
    check(range(k.count,0,maxCount,true)&&range(k.spacing,0,250)&&range(k.distance,5,900)&&
      (k.rule==="near"||k.rule==="apart")&&(!k.target?k.target==="":kinds.has(k.target)),k.id+" counts, distances or target (must be earlier)");
    check((atlas?terrain:patterns).some(v=>v===k.placement)&&(atlas?motion:voices).some(v=>v===k.action)
      && (k.target!=="" || !["seek","avoid"].includes(k.action))&&range(k.rate,1,atlas?120:16,true),k.id+" placement or behaviour");
    check(marks.includes(k.mark)&&string(k.color,7)&&/^#[0-9a-f]{6}$/i.test(k.color)&&
      range(k.size,3,40)&&range(k.points,3,16,true)&&string(k.text,16)&&
      list(k.stamp,9)&&k.stamp.length===9&&k.stamp.every(r=>string(r,9)&&/^[01]{9}$/.test(r)),k.id+" artwork");
    kinds.add(k.id);targets.set(k.id,k.count);count+=k.count;
  }
  check(count<=maxTotal,"total requested (up to "+maxTotal+")");
  if(d.items===undefined){
    check(atlas||list(s.wires,0),"manual wires need saved items");
    d.items=[];generate(d);
  }
  check(list(d.items,maxTotal),"items");
  const seen=new Set<number>(),pinned=new Set<number>();
  for(const [i,p] of d.items.entries()){
    check(point(p)&&range(p.id,1,0x7fffffff,true)&&!seen.has(p.id)&&kinds.has(p.kind)&&
      typeof p.pinned==="boolean"&&string(p.label,48)&&range(p.size,25,300)&&range(p.turn,-360,360),"item "+(i+1));
    const left=targets.get(p.kind)!;
    check(left>0,p.kind+" count is smaller than the saved population");
    targets.set(p.kind,left-1);seen.add(p.id);if(p.pinned)pinned.add(p.id);
  }
  if(!atlas){
    const pairs=new Set<string>();
    check(list(s.wires,500),"wires");
    for(const w of s.wires){
      check(w&&pinned.has(w.a)&&pinned.has(w.b)&&w.a!==w.b&&typeof w.on==="boolean","wire endpoints must be different pinned items");
      const pair=[w.a,w.b].sort().join(".");
      check(!pairs.has(pair),"duplicate wire");pairs.add(pair);
    }
  }
  return d;
}

const prefix="emeris.creation.1.";
export function library() {
  const worlds:{title:string;key:string;type:string;seed?:number}[]=[];
  try {
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(prefix))continue;
      try {
        const {title,source,seed,items}=JSON.parse(localStorage.getItem(key)!);
        worlds.push({key,title:String(title||"Untitled"),type:source.type==="open"?items.length+" objects":String(source.type),seed});
      } catch {worlds.push({key,title:"Unreadable draft",type:""});}
    }
  } catch { /* File import remains available. */ }
  return worlds.reverse();
}

export class LocalWorld {
  private previous:string|null=null;
  constructor(readonly key=prefix+crypto.randomUUID()){}
  load(){
    const text=localStorage.getItem(this.key);
    if(!text)throw Error("This draft is no longer available.");
    const type=JSON.parse(text)?.source?.type;
    const doc=type==="space"?readSpace(text):type==="landscape"?readPlace(text):type==="open"?readOpenWorld(text):readCreation(text);
    this.previous=text;
    return doc;
  }
  store(doc:Creation|OpenWorld|Place|Space) {
    try {
      const text=JSON.stringify(doc);
      if(localStorage.getItem(this.key)!==this.previous)return "Another window changed this draft. Save a file to keep this copy.";
      if(text!==this.previous)localStorage.setItem(this.key,text);
      this.previous=text;
      return "";
    } catch {return "Local storage unavailable or full. Save a file before leaving.";}
  }
}
