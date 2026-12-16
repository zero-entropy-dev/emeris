import { random } from "../../sim/spine";

// Logical units stay fixed across different window sizes and zoom levels.
export const width=1000,height=640;
export type Point={x:number;y:number};
export type Site=Point&{id:number;manual:boolean;value:number};
export type Recipe={
  seed:number;count:number;pattern:"scatter"|"even"|"clusters";spread:number;
  field:boolean;scale:number;pull:number;links:"none"|"neighbours"|"tree"|"mesh";
  reach:number;anchors:Point[];moves:Record<number,Point>;removed:number[];
};
export const blank=():Recipe=>({
  seed:1,count:0,pattern:"scatter",spread:65,field:false,scale:210,pull:60,
  links:"none",reach:96,anchors:[],moves:{},removed:[]
});
export const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const smooth=(x:number)=>x*x*(3-2*x);
function lattice(x:number,y:number,seed:number){
  let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(seed,1442695041);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967296;
}
function noise(x:number,y:number,s:number){
  const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
  const row=(r:number)=>mix(lattice(i,r,s),lattice(i+1,r,s),u);
  return mix(row(j),row(j+1),v);
}
export function fieldAt(r:Pick<Recipe,"seed"|"scale">,x:number,y:number){
  const u=x/r.scale,v=y/r.scale;
  return .62*noise(u,v,r.seed+1)+.27*noise(u*2.1,v*2.1,r.seed+2)+.11*noise(u*4.3,v*4.3,r.seed+3);
}
export function distribute(r:Recipe){
  const sites:Site[]=[];
  const put=(p:Point,id:number,manual:boolean)=>sites.push({...p,id,manual,value:fieldAt(r,p.x,p.y)});
  r.anchors.forEach((p,i)=>put(p,-1-i,true));
  if(!r.count)return sites;
  const centres={rngState:r.seed^0x5a50};
  const groups=r.anchors.length?r.anchors:Array.from({length:7},()=>({
    x:100+random(centres)*(width-200),y:80+random(centres)*(height-160)
  }));
  const cols=Math.ceil(Math.sqrt(r.count*width/height)),rows=Math.ceil(r.count/cols);
  for(let i=0;i<r.count;i++){
    if(r.removed.includes(i))continue;
    if(r.moves[i]){put(r.moves[i]!,i,true);continue;}
    // Each point has its own stream. Pulling towards a field never rerolls its neighbours.
    const stream={rngState:r.seed^Math.imul(i+1,0x9e3779b1)},roll=()=>random(stream);
    const group=groups[Math.floor(roll()*groups.length)]!;
    function candidate(){
      const u=roll(),v=roll(),amount=r.spread/100;
      if(r.pattern==="even"){
        const row=Math.floor(i/cols),n=Math.min(cols,r.count-row*cols);
        return {x:(i%cols+.5+(u-.5)*amount)*width/n,y:(row+.5+(v-.5)*amount)*height/rows};
      }
      if(r.pattern==="clusters"){
        const radius=(12+amount*160)*Math.sqrt(-Math.log(1-.99*u)),angle=v*2*Math.PI;
        return {x:group.x+radius*Math.cos(angle),y:group.y+radius*Math.sin(angle)};
      }
      return {x:u*width,y:v*height};
    }
    let best:Point|undefined,score=-Infinity;
    const pull=r.field?r.pull/100:0;
    for(let j=0;j<32;j++){
      const p=candidate();
      if(p.x<0||p.y<0||p.x>width||p.y>height)continue;
      const weight=pull*fieldAt(r,p.x,p.y)-j*.015;
      if(weight>score){best=p;score=weight;}
      if(!pull||j>=12)break;
    }
    put(best??group,i,false);
  }
  return sites;
}
export type Link=[number,number];
const distance=(a:Point,b:Point)=>(a.x-b.x)**2+(a.y-b.y)**2;
/** Links address the current array only. They never change the point data. */
export function connect(sites:Point[],mode:Recipe["links"],reach:number):Link[]{
  const links:Link[]=[],n=sites.length;
  if(n<2||mode==="none")return links;
  if(mode==="tree"){
    const costs=Array<number>(n).fill(Infinity),parents=Array<number>(n).fill(0);
    let at=0;
    for(let k=1;k<n;k++){
      costs[at]=-1;
      let next=0,min=Infinity;
      for(let j=0;j<n;j++){
        if(costs[j]===-1)continue;
        const d=distance(sites[at]!,sites[j]!);
        if(d<costs[j]!){costs[j]=d;parents[j]=at;}
        if(costs[j]!<min){min=costs[j]!;next=j;}
      }
      links.push([parents[next]!,next]);at=next;
    }
    return links;
  }
  const seen=new Set<number>(),limit=mode==="mesh"?3:1;
  for(let i=0;i<n;i++){
    const near:{j:number;d:number}[]=[];
    for(let j=0;j<n;j++){
      if(i===j)continue;
      const d=distance(sites[i]!,sites[j]!);
      if(d>reach*reach||near.length===limit&&d>=near[limit-1]!.d)continue;
      near.push({j,d});near.sort((a,b)=>a.d-b.d);
      if(near.length>limit)near.pop();
    }
    for(const {j} of near){
      const key=Math.min(i,j)*n+Math.max(i,j);
      if(!seen.has(key)){seen.add(key);links.push([i,j]);}
    }
  }
  return links;
}

export class History{
  current=blank();
  past:Recipe[]=[];
  future:Recipe[]=[];
  checkpoint(){
    this.past.push(structuredClone(this.current));
    if(this.past.length>60)this.past.shift();
    this.future=[];
  }
  step(redo=false){
    const next=(redo?this.future:this.past).pop();
    if(!next)return;
    (redo?this.past:this.future).push(this.current);
    this.current=next;
  }
}
