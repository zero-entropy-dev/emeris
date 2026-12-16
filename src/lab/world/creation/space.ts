export type Position={x:number;y:number};
export type Appearance={base:string;tint?:string;texture?:number;angle?:number;scale?:number;detail?:number};
export type Growth=Position & {radius:number;seed:number;variation:number};
export type Region={name:string;outline:Position[];appearance:Partial<Appearance>;scale?:number;
  feather?:number;strength?:number;growth?:Growth};
export const maxRegions=16,maxVertices=512;
export type Space={
  format:"emeris-world";version:2;title:string;
  source:{type:"space";bounded:boolean;width:number;height:number};
  appearance:Appearance;regions:Region[];
};
export function newSpace():Space{
  return {format:"emeris-world",version:2,title:"Untitled",source:{type:"space",bounded:false,width:160,height:100},
    appearance:{base:"#101820"},regions:[]};
}

export function defineRegion(space:Space,outline:Position[]):Region{
  let n=space.regions.length+1;
  while(space.regions.some(r=>r.name==="Region "+n))n++;
  return {name:"Region "+n,outline,appearance:{}};
}

export function extent(points:Position[]){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const left=Math.min(...xs),bottom=Math.min(...ys);
  const width=Math.max(...xs)-left,height=Math.max(...ys)-bottom;
  return {x:left+width/2,y:bottom+height/2,width,height};
}

// Work from the gesture's starting outline so repeated motion never accumulates rounding.
export function reshape(r:Region,original:Position[],to:ReturnType<typeof extent>){
  const from=extent(original);
  if(!(to.width>0&&to.height>0))return false;
  const next=original.map(p=>({
    x:to.x+(p.x-from.x)*(to.width/from.width),
    y:to.y+(p.y-from.y)*(to.height/from.height)
  }));
  if(!hasArea(next)||next.some(p=>Math.abs(p.x)>1e10||Math.abs(p.y)>1e10))return false;
  r.outline=next;
  delete r.growth;
  return true;
}

export function readSpace(text:string):Space{
  const d=JSON.parse(text),s=d?.source,a=d?.appearance;
  const length=(n:number)=>Number.isInteger(n)&&n>=1&&n<=10000;
  const colour=(v:string)=>typeof v==="string"&&/^#[a-f0-9]{6}$/i.test(v);
  const old=d?.version===1;
  const percent=(n:number)=>Number.isInteger(n)&&n>=0&&n<=100;
  const scale=(n?:number)=>n===undefined||Number.isFinite(n)&&n>=.1&&n<=4;
  if(d?.format!=="emeris-world"||(!old&&d.version!==2)||s?.type!=="space"||
    typeof d.title!=="string"||d.title.length>80||!length(s.width)||!length(s.height)||
    !colour(a?.base)||((old||a.tint!==undefined||a.texture!==undefined||a.angle!==undefined)&&!colour(a.tint))||
    !scale(a.scale)||(a.detail!==undefined&&!percent(a.detail))||
    (!old&&((a.texture!==undefined&&!percent(a.texture))||typeof s.bounded!=="boolean"))||
    ((old||a.angle!==undefined)&&(!Number.isInteger(a.angle)||a.angle<0||a.angle>360)))
    throw Error("Check the space dimensions, colours and file version.");
  const regions:Region[]=d.regions===undefined?[]:d.regions;
  if(!Array.isArray(regions)||regions.length>maxRegions)throw Error("Check the region list.");
  for(const r of regions){
    if(typeof r?.name!=="string"||!r.name.trim()||r.name.length>48||
      !scale(r.scale)||!r.appearance||typeof r.appearance!=="object"||Array.isArray(r.appearance)||
      (r.appearance.base!==undefined&&!colour(r.appearance.base))||
      (r.appearance.tint!==undefined&&!colour(r.appearance.tint))||
      (r.appearance.texture!==undefined&&!percent(r.appearance.texture))||
      (r.appearance.detail!==undefined&&!percent(r.appearance.detail))||
      (r.feather!==undefined&&!percent(r.feather))||(r.strength!==undefined&&!percent(r.strength))||
      !Array.isArray(r.outline)||r.outline.length>maxVertices||r.outline.length<3||
      !r.outline.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p.y))||!hasArea(r.outline))
      throw Error("Check the region name, outline and appearance.");
    if(r.growth!==undefined){
      const g=r.growth;
      if(!g||!Number.isFinite(g.x)||!Number.isFinite(g.y)||!Number.isFinite(g.radius)||g.radius<=0||
        !Number.isSafeInteger(g.seed)||!percent(g.variation))throw Error("Check the generated boundary.");
      // Older files include the recipe. The stored outline is always authoritative.
    }
    if(r.outline.some(p=>Math.abs(p.x)>1e10||Math.abs(p.y)>1e10))throw Error("Region coordinates too large.");
  }
  return {format:d.format,version:2,title:d.title,source:{type:"space",bounded:old||s.bounded,width:s.width,height:s.height},regions,
    appearance:{base:a.base,...(a.tint===undefined?{}:{tint:a.tint}),
      ...(old?{texture:0}:a.texture===undefined?{}:{texture:a.texture}),...(a.scale===undefined?{}:{scale:a.scale}),
      ...(a.detail===undefined?{}:{detail:a.detail}),...(a.angle===undefined?{}:{angle:a.angle})}};
}

export function hasArea(points:Position[]){
  const a=points[0];
  let area=0;
  for(let i=2;i<points.length;i++){
    const b=points[i-1],c=points[i];
    area+=Math.abs((b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y));
  }
  return Number.isFinite(area)&&area>0;
}

// Pairs of crossings give the interior spans, including concave outlines.
export function crossings(points:Position[],y:number){
  const xs:number[]=[];
  let a=points[points.length-1];
  for(const b of points){
    if((a.y>y)!==(b.y>y))xs.push(a.x+(b.x-a.x)*((y-a.y)/(b.y-a.y)));
    a=b;
  }
  return xs.sort((a,b)=>a-b);
}
// Membership is independent of what, if anything, a region overrides.
export function regionsAt(space:Space,x:number,y:number){
  const s=space.source;
  const hits:number[]=[];
  if(s.bounded&&(Math.abs(x)>s.width/2||Math.abs(y)>s.height/2))return hits;
  for(let i=0;i<space.regions.length;i++){
    const xs=crossings(space.regions[i].outline,y);
    for(let j=0;j<xs.length;j+=2)if(x>=xs[j]&&x<xs[j+1]){hits.push(i);break;}
  }
  return hits;
}
export function regionAt(space:Space,x:number,y:number){
  const hits=regionsAt(space,x,y);
  return hits[hits.length-1]??-1;
}

// Camera position is the centre of the view. Positive Y points up.
export type Camera={x:number;y:number;scale:number};
export function zoomAt(c:Camera,dx:number,dy:number,scale:number){
  const shift=1/c.scale-1/scale;
  return {x:c.x+dx*shift,y:c.y-dy*shift,scale};
}
export function interval(scale:number){
  const unit=10**Math.floor(Math.log10(72/scale));
  return Number(([1,2,5,10].find(n=>n*unit*scale>=56)!*unit).toPrecision(3));
}

function hash(x:number,y:number){
  let n=Math.imul(x,374761393)+Math.imul(y,668265263);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}
const samples=Float32Array.from({length:512*512},(_,i)=>hash(i&511,i>>9));
function noise(x:number,y:number){
  const i=Math.floor(x),j=Math.floor(y);
  x-=i;y-=j;x*=x*(3-2*x);y*=y*(3-2*y);
  const a=i&511,b=(i+1)&511,c=(j&511)*512,d=((j+1)&511)*512;
  return (1-y)*((1-x)*samples[c+a]+x*samples[c+b])+y*((1-x)*samples[d+a]+x*samples[d+b]);
}
// Sample in world units. The view and its optional guides never enter the field.
export function atmosphere(x:number,y:number,footprint=0,detail=60){
  // Fade detail below the sampling resolution so distant texture doesn't flicker.
  const broad=footprint>1?noise(x/540+1.8,y/540+6.1):0;
  const a=noise(x/38+3.2,y/38-2.7);
  const b=noise(x/13+a,y/13-a);
  const c=noise((x+y)/4+b,(y-x)/4);
  const far=Math.min(1,Math.max(0,footprint-1)/51);
  const near=.53*a+.36*(b+(.5-b)*Math.min(1,footprint/12))+.11*(c+(.5-c)*Math.min(1,footprint/3));
  const phase=(a+.35*b)*12;
  const line=Math.max(0,1-Math.abs(phase-Math.round(phase))*8);
  const fine=Math.max(0,1-footprint/1.3)*detail/60;
  const grain=fine?noise(x*1.45,y*1.45):.5;
  return Math.min(1,.82*(near*(1-far)+broad*far)**2*(1+fine*(grain-.5)*.72)+.14*line*fine);
}

// One radial boundary, sampled from a continuous field around the seed.
export function grow(g:Growth):Position[]{
  return Array.from({length:128},(_,i)=>{
    const theta=i*Math.PI/64,x=Math.cos(theta),y=Math.sin(theta);
    const field=.7*noise(g.seed+x*2.2,y*2.2)+.3*noise(x*6,g.seed+y*6);
    const radius=g.radius*(1+g.variation*.014*(field-.5));
    return {x:g.x+x*radius,y:g.y+y*radius};
  });
}
