import { random } from "../../../sim/spine";
import { clamp, connect, fieldAt, height, width, type Point, type Link } from "../composition";
import { instance, type Atlas, type Creation, type Item, type Kind } from "./definition";

const tau = 2*Math.PI;
export const distance = (a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
// Leave space for a full generation even when a hand-edited file used the largest ID.
export function nextId(items:Item[]){
  const next=items.reduce((n,p)=>Math.max(n,p.id),0)+1;
  if(next<=0x7fffffff-360)return next;
  let first=1;
  for(const id of items.map(p=>p.id).sort((a,b)=>a-b)){
    if(id-first>=360)break;
    first=id+1;
  }
  return first;
}
export const inside = (p:Point)=>({x:clamp(p.x,0,width),y:clamp(p.y,0,height)});

const cols=500,rows=320;
const oceanFloor=25;
let cache:{seed:number;scale:number;values:Float32Array}|undefined;
function base(seed:number,scale:number) {
  if(cache?.seed===seed && cache.scale===scale)return cache.values;
  // Sample the smooth components at 8-unit intervals. Sea and paint edits reuse this field.
  const stride=cols/4+1, grid=new Float32Array(stride*(rows/4+1));
  const large={seed,scale},fine={seed:seed^711,scale:scale*.24};
  for(let j=0;j<=rows/4;j++)for(let i=0;i<=cols/4;i++){
    const x=i*8,y=j*8,bend=fieldAt(large,x+774,y-314)-.5;
    grid[j*stride+i]=.11+.88*fieldAt(large,x+bend*95,y+65*bend)+.21*(fieldAt(fine,x,y)-.5);
  }
  const values=new Float32Array(cols*rows);
  const stream={rngState:seed};
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const i=(y>>2)*stride+(x>>2),a=(x%4)/4,b=(y%4)/4;
    const u=x*2/cols-1,v=y*2/rows-1;
    const top=grid[i]*(1-a)+grid[i+1]*a,bottom=grid[i+stride]*(1-a)+grid[i+stride+1]*a;
    values[y*cols+x]=100*(top*(1-b)+bottom*b-.34*(u*u*u*u+v*v*v*v))+(random(stream)-.5)*.76;
  }
  cache={seed,scale,values};
  return values;
}
type Stamp=Atlas["relief"][number];
function weight(x:number,y:number,cx:number,cy:number,r:number){
  const t=Math.max(0,1-((x-cx)**2+(y-cy)**2)/(r*r));
  return t*t;
}
// Match the unclipped field, including earlier dabs of this stroke. A deep sea
// and a shallow bay should both yield an island on the first touch.
export function coast(source:Atlas,seed:number,p:Point,radius:number,land:boolean):Stamp[]{
  const x=Math.min(cols-1,Math.floor(p.x/2)),y=Math.min(rows-1,Math.floor(p.y/2));
  let here=source.base==="ocean"?oceanFloor:base(seed,source.scale)[y*cols+x];
  for(const b of source.relief)here+=b.amount*weight(2*x,2*y,b.x,b.y,b.radius);
  const level=source.sea+(land?13:-10);
  const delta=land?Math.max(0,level-here):Math.min(0,level-here);
  // Keep ordinary editable stamps, including the per-stamp file limit.
  const n=Math.ceil(Math.abs(delta)/60);
  return Array.from({length:n},()=>({x:x*2,y:y*2,radius,amount:delta/n}));
}

// Painting changes the height samples used by both the map and the placement rules.
export function landscape(source:Atlas, seed:number) {
  const heights=source.base==="ocean"?new Float32Array(cols*rows).fill(oceanFloor):base(seed,source.scale).slice();
  for(const b of source.relief){
    const r=b.radius/2, cx=b.x/2, cy=b.y/2;
    for(let j=Math.max(0,Math.floor(cy-r));j<=Math.min(rows-1,cy+r);j++)
      for(let i=Math.max(0,Math.floor(cx-r));i<=Math.min(cols-1,cx+r);i++){
        heights[j*cols+i]+=b.amount*weight(i,j,cx,cy,r);
      }
  }
  let land=0;
  for(let i=0;i<heights.length;i++){
    heights[i]=clamp(heights[i],0,100);
    if(heights[i]>=source.sea)land++;
  }
  const at=(p:Point)=>heights[clamp(Math.floor(p.y/2),0,rows-1)*cols+clamp(Math.floor(p.x/2),0,cols-1)];
  return {cols,rows,heights,at,sea:source.sea,land:Math.round(land/heights.length*100)};
}
export type Land = ReturnType<typeof landscape>;
export function surface(doc:Creation) {
  return doc.source.type==="atlas"?landscape(doc.source,doc.seed):undefined;
}

export function inZone(kind:Kind,p:Point,land?:Land) {
  if(!land)return true;
  const h=land.at(p)-land.sea;
  switch(kind.placement) {
    case "land":return h>=0;
    case "sea":return h<0;
    case "shore":return Math.abs(h)<=3;
    case "summit":return h>=14;
    default:return true;
  }
}

export function nearest(items:Item[],kind:string,p:Point) {
  let best:Item|undefined, d=Infinity;
  for(const other of items)if(other.kind===kind) {
    const test=distance(p,other);
    if(test<d){best=other;d=test;}
  }
  return best;
}

export function matches(k:Kind,p:Point,items:Item[]) {
  if(!k.target)return true;
  const target=nearest(items,k.target,p);
  const close=!!target && distance(target,p)<=k.distance;
  return k.rule==="near"?close:!close;
}

export function issues(doc:Creation,k:Kind,item:Item,land?:Land) {
  const reasons:string[]=[];
  if(!inZone(k,item,land))reasons.push("outside zone");
  if(!matches(k,item,doc.items))reasons.push("target distance");
  if(doc.items.some(p=>p.kind===k.id && p.id!==item.id && distance(item,p)<k.spacing))reasons.push("spacing");
  return reasons;
}

// Each kind draws from a separate stream. Editing one kind leaves unrelated kinds alone.
function hash(id:string) {
  let h=2166136261;
  for(const c of id)h=Math.imul(h^c.charCodeAt(0),16777619);
  return h;
}
// One shared distortion makes the different voices follow the same bends.
export function harmonics(seed:number) {
  const stream={rngState:seed^0xacf3};
  return {waves:2+Math.floor(random(stream)*5),phase:random(stream)*tau,
    shear:random(stream)*2-1,swirl:random(stream)*2-1};
}
export function generate(doc:Creation,land=surface(doc),keepSuitable=false) {
  const items=doc.items.filter(p=>p.pinned);
  const {waves,phase,shear,swirl}=harmonics(doc.seed);
  const bend=doc.source.type==="resonance"?doc.source.bend/100:0;
  let id=nextId(keepSuitable?doc.items:items);
  for(const k of doc.kinds) {
    const own=items.filter(p=>p.kind===k.id), targets=items.filter(p=>p.kind===k.target);
    if(k.target && !targets.length && k.rule==="near")continue;
    // A local change of coast shouldn't shuffle a distant settlement.
    if(keepSuitable){
      for(const p of doc.items){
        if(p.pinned||p.kind!==k.id||!inZone(k,p,land)||!matches(k,p,items))continue;
        if(own.some(q=>distance(q,p)<k.spacing))continue;
        own.push(p);items.push(p);
      }
    }
    const stream={rngState:doc.seed^hash(k.id)}, roll=()=>random(stream);
    const turn=roll()*tau, twist=doc.source.type==="resonance"?doc.source.twist*Math.PI/180:0;
    const centres=Array.from({length:4},()=>({x:170+660*roll(),y:130+380*roll()}));
    // Bounded retries. If nothing fits, report the shortfall instead of violating a rule.
    for(let slot=own.length;slot<k.count;slot++){
      for(let attempt=0;attempt<120;attempt++){
        const u=roll(),v=roll(),a=tau*v;
        let x=24+u*(width-48),y=24+v*(height-48);
        if(k.placement==="spiral" || k.placement==="orbit"){
          const spiral=k.placement==="spiral";
          const angle=turn+(spiral?slot*twist:slot*tau/k.count)+(u-.5)*(.07+attempt*.025);
          const r=(spiral ? .88*Math.sqrt((slot+.5)/k.count) : .92)+(v-.5)*(.1+attempt*.008);
          const theta=angle+swirl*bend*2.6*r;
          const radial=r*(1-bend*(.22+.27*Math.sin(waves*theta+phase)));
          const dx=radial*Math.cos(theta),dy=radial*Math.sin(theta);
          x=500+462*(dx+bend*.16*Math.cos(dy*4+phase));
          y=320+288*(dy+bend*shear*.32*Math.sin(dx*4+phase));
        }else if(k.placement==="cluster"){
          const c=centres[Math.floor(roll()*centres.length)];
          x=c.x+Math.cos(a)*Math.sqrt(u)*150;y=c.y+Math.sin(a)*Math.sqrt(u)*120;
        }else if(k.target && k.rule==="near"){
          const c=targets[Math.floor(roll()*targets.length)],r=k.distance*Math.sqrt(u);
          x=c.x+Math.cos(a)*r;y=c.y+Math.sin(a)*r;
        }
        const p={x:Math.round(x),y:Math.round(y)};
        if(p.x<20||p.y<20||p.x>980||p.y>620||!inZone(k,p,land))continue;
        if(own.some(q=>distance(q,p)<k.spacing)||!matches(k,p,items))continue;
        // Prefer legible nodes, even when distortion is zero. Tight user rules take priority.
        if(doc.source.type==="resonance" && attempt<90 && items.some(q=>q.kind!==k.id&&distance(q,p)<32))continue;
        const q=instance(k.id,id++,p,false);
        if(k.action==="seek"||k.action==="avoid"){
          const target=nearest(targets,k.target,q);
          if(target)q.turn=Math.atan2(target.y-q.y,target.x-q.x)*180/Math.PI+(k.action==="avoid"?180:0);
        }
        own.push(q);items.push(q);break;
      }
    }
  }
  doc.items=items;
}

// Explicit edits are between pinned items, so a new seed cannot silently rewire them.
export function connections(doc:Creation):Link[] {
  const s=doc.source;
  if(s.type!=="resonance")return [];
  const edges=connect(doc.items,s.network,s.reach);
  const ids=new Map(doc.items.map((p,i)=>[p.id,i]));
  for(const w of s.wires){
    const a=ids.get(w.a),b=ids.get(w.b);
    if(a===undefined||b===undefined)continue;
    const i=edges.findIndex(([u,v])=>(u===a&&v===b)||(u===b&&v===a));
    if(w.on&&i===-1)edges.push([a,b]);
    if(!w.on&&i!==-1)edges.splice(i,1);
  }
  return edges;
}
export function wire(doc:Creation,a:Item,b:Item) {
  const s=doc.source;
  if(s.type!=="resonance"||a===b)return;
  const on=!connections(doc).some(([i,j])=>{
    const x=doc.items[i],y=doc.items[j];
    return (x===a&&y===b)||(x===b&&y===a);
  });
  s.wires=s.wires.filter(w=>!(w.a===a.id&&w.b===b.id || w.a===b.id&&w.b===a.id));
  if(s.wires.length>=500)throw Error("Up to 500 manual connections");
  s.wires.push({a:a.id,b:b.id,on});
  a.pinned=b.pinned=true;
}
