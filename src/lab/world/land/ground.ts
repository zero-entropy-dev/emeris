import {random} from "../../../sim/spine";
import {clamp} from "../composition";

// A seamless square of samples. X and Z count samples, Y is always metres.
export const side=512,limit=4096;
export type Stamp={x:number;z:number;radius:number;amount:number};
export type Place={
  format:"emeris-world";version:1;title:string;seed:number;
  source:{type:"landscape";height:number;scale:number;edits:Stamp[]};
  light:{direction:number;elevation:number;strength:number;color:string};
};
export function newPlace(seed=128):Place{
  return {format:"emeris-world",version:1,title:"Untitled",seed,
    source:{type:"landscape",height:97,scale:4,edits:[]},
    light:{direction:24,elevation:8,strength:1,color:"#ffab72"}};
}
export function readPlace(text:string):Place{
  const d:Place=JSON.parse(text),s=d?.source,l=d?.light;
  const range=(n:number,a:number,b:number)=>Number.isFinite(n)&&n>=a&&n<=b;
  if(d?.format!=="emeris-world"||d.version!==1||s?.type!=="landscape"||
    typeof d.title!=="string"||d.title.length>80||!Number.isInteger(d.seed)||!range(d.seed,0,0xffffffff)||
    !range(s.height,0,180)||!range(s.scale,2,8)||!Array.isArray(s.edits)||s.edits.length>limit||
    !s.edits.every(b=>b&&range(b.x,0,side)&&range(b.z,0,side)&&range(b.radius,1,80)&&range(b.amount,-60,60)))
    throw Error("Check the landscape seed, scale and terrain edits.");
  if(!l||!range(l.direction,0,360)||!range(l.elevation,1,90)||!range(l.strength,0,2)||
    typeof l.color!=="string"||!/^#[a-f0-9]{6}$/i.test(l.color))throw Error("Check the landscape light.");
  return d;
}
export const wrap=(t:number)=>t-side*Math.floor(t/side);
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const smooth=(t:number)=>t*t*(3-2*t);
const mask=side-1;
export function sample(data:Float32Array,x:number,z:number){
  const i=Math.floor(x),j=Math.floor(z),a=x-i,b=z-j;
  const u=i&mask,v=(i+1)&mask,r=(j&mask)*side,s=((j+1)&mask)*side;
  return mix(mix(data[r+u],data[r+v],a),mix(data[s+u],data[s+v],a),b);
}

export function terrain(seed:number){
  const stream={rngState:seed},roll=()=>random(stream);
  const table=Float32Array.from({length:side*side},()=>roll()*2-1);
  const noise=(x:number,z:number,n:number,offset:number)=>{
    const a=Math.floor(x),b=Math.floor(z),u=smooth(x-a),v=smooth(z-b);
    const i=a&(n-1),j=(a+1)&(n-1),p=(b&(n-1))*side+offset,q=((b+1)&(n-1))*side+offset;
    return mix(mix(table[p+i],table[p+j],u),mix(table[q+i],table[q+j],u),v);
  };
  const data=new Float32Array(side*side),warp=.5+roll(),ridge=roll(),stretch=roll()>.65?2:1;
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=i/side,z=j/side;
    const u=8*x+warp*noise(4*x,4*z,4,28)+.17*noise(16*x,16*z,16,42);
    const v=8*z+warp*noise(4*x,4*z,4,33)+.17*noise(16*x,16*z,16,62);
    const a=noise(u*.5,v*.5*stretch,4,4),b=noise(u,v,8,13);
    let h=.67*a+.51*b+.29*noise(2*u,2*v,16,84);
    h=mix(h,.75-Math.abs(h+.08)*1.65,ridge*.76);
    const detail=.14*noise(4*u,4*v,32,126)+.064*noise(8*u,8*v,64,166)
      +.027*noise(16*u,16*v,128,242)+.012*noise(32*u,32*v,256,0);
    data[j*side+i]=h+detail*(.5+.48*ridge+.25*h);
  }
  return data;
}
export function stamp(field:Float32Array,b:Stamp){
  const r=b.radius;
  for(let z=Math.ceil(b.z-r);z<=b.z+r;z++)for(let x=Math.ceil(b.x-r);x<=b.x+r;x++){
    const t=1-((x-b.x)**2+(z-b.z)**2)/(r*r);
    if(t>0)field[(x&mask)+(z&mask)*side]+=b.amount*t*t*t;
  }
}
export function ground(d:Place,base=terrain(d.seed)){
  const out=new Float32Array(base.length);
  for(let i=0;i<base.length;i++)out[i]=base[i]*d.source.height;
  for(const b of d.source.edits)stamp(out,b);
  return out;
}

export const homeCamera=()=>({x:256,z:256,yaw:0,pitch:.155,range:315});
export type Camera=ReturnType<typeof homeCamera>;
export const focal=1.96;
export function cameraFrame(camera:Camera,heights:Float32Array,scale:number){
  const {x,z,yaw,pitch,range}=camera;
  const sn=Math.sin(yaw),cs=Math.cos(yaw),dist=range*Math.cos(pitch);
  const ex=x-dist*sn/scale,ez=z+dist*cs/scale;
  const y=sample(heights,x,z);
  const eye=Math.max(y+range*Math.sin(pitch),sample(heights,ex,ez)+4);
  const tilt=Math.atan2(eye-y,dist);
  return {x:ex,z:ez,eye,sn,cs,up:Math.cos(tilt),down:Math.sin(tilt)};
}
export type Frame=ReturnType<typeof cameraFrame>;

// Screen coordinates measured in half-heights from the centre, positive Y up.
export function pick(f:Frame,field:Float32Array,scale:number,x:number,y:number){
  const forward=f.up+y*f.down/focal;
  const dx=(f.sn*forward+f.cs*x/focal)/scale,dz=(-f.cs*forward+f.sn*x/focal)/scale;
  const dy=y*f.up/focal-f.down;
  const above=(t:number)=>f.eye+dy*t-sample(field,f.x+dx*t,f.z+dz*t);
  let lo=0;
  const stride=clamp(1/Math.hypot(dx,dz),.8,5);
  for(let hi=stride;hi<1900;hi+=stride){
    if(above(hi)<=0){
      for(let j=0;j<10;j++){
        const mid=(hi+lo)/2;
        if(above(mid)>0)lo=mid;else hi=mid;
      }
      return {x:f.x+dx*hi,z:f.z+dz*hi};
    }
    lo=hi;
  }
}
