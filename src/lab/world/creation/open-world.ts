import {clamp,type Point} from "../composition";
import {random} from "../../../sim/spine";

type Art=
  | {type:"light";color:string}
  | {type:"generated";seed:number;shape:number;color:string}
  | {type:"stroke";points:Point[];color:string}
  | {type:"image";data:string};

export type Piece=Point & {
  size:number;art:Art;
  motion?: (Point & {ms:number})[];
};
export type OpenWorld={
  format:"emeris-world";version:1;source:{type:"open"};title:string;items:Piece[];
};
export const blankWorld=():OpenWorld=>({
  format:"emeris-world",version:1,source:{type:"open"},title:"Untitled",items:[]
});
export const maxPieces=48;
export const maxPoints=600;
export const maxBytes=8*1024*1024;

export function readOpenWorld(text:string):OpenWorld {
  const doc:OpenWorld=JSON.parse(text);
  const within=(v:number,lo:number,hi:number)=>Number.isFinite(v)&&v>=lo&&v<=hi;
  const vector=(p:Point)=>p&&within(p.x,-1,1)&&within(p.y,-1,1);
  const list=(p:Point[])=>Array.isArray(p)&&p.length>0&&p.length<=maxPoints&&p.every(vector);
  if(text.length>maxBytes||doc?.format!=="emeris-world"||doc.version!==1||doc.source?.type!=="open"||
    typeof doc.title!=="string"||doc.title.length>80||!Array.isArray(doc.items)||doc.items.length>maxPieces)
    throw Error("Check the world file and version.");
  for(const [i,item] of doc.items.entries()){
    const a=item?.art,m=item?.motion;
    const ok=a?.type==="image"?typeof a.data==="string"&&/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(a.data):
      a&&typeof a.color==="string"&&/^#[a-f\d]{6}$/i.test(a.color)&&(a.type==="light"|| (a.type==="stroke"?list(a.points):
      a.type==="generated"&&Number.isInteger(a.seed)&&within(a.seed,0,0xffffffff)&&within(a.shape,0,100)));
    if(!ok||!within(item.x,0,1)||!within(item.y,0,1)||!within(item.size,.02,1.6)||
      (m!==undefined&&(!list(m)||m.length<2||m[0].ms!==0||m[0].x!==0||m[0].y!==0||
       !m.every((p,j)=>within(p.ms,0,60000)&&(!j||p.ms>m[j-1].ms)))))
      throw Error("Check object "+(i+1)+" in this world.");
  }
  return doc;
}

export function generateArt(seed:number):Art {
  const rng={rngState:seed};
  const colors=["#ffad69","#77e1bd","#9aa7ff","#ff7688","#65d5ff","#ec9aff"];
  return {type:"generated",seed,shape:50,color:colors[Math.floor(random(rng)*colors.length)]};
}

// A drawn line retains its local geometry when the window or the object changes size.
export function stroke(points:Point[],color:string,w:number,h:number):Piece{
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const x=(Math.min(...xs)+Math.max(...xs))/2,y=(Math.min(...ys)+Math.max(...ys))/2;
  const span=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys),32)+24;
  return {x:clamp(x/w,0,1),y:clamp(y/h,0,1),size:clamp(span/Math.max(w,h),.02,1.6),
    art:{type:"stroke",color,points:points.map(p=>({x:(p.x-x)/span,y:(p.y-y)/span}))}};
}

type Pen=CanvasRenderingContext2D;
// A family of nested curves. Every line changes phase, radius and colour along the same field.
export function form(ctx:Pen,art:Extract<Art,{type:"generated"}>){
  const rng={rngState:art.seed},roll=()=>random(rng),tau=Math.PI*2;
  const petals=2+Math.floor(roll()*7),fold=1+Math.floor(roll()*5),start=roll()*tau;
  const twist=(roll()-.5)*3,depth=roll()*.32+.08,tilt=.52+.48*roll();
  const bend=art.shape/100;
  ctx.save();ctx.rotate(start);
  const ink=ctx.createLinearGradient(-.24,-.3,.24,.3);
  ink.addColorStop(0,"#fff6dc");ink.addColorStop(.35,art.color);ink.addColorStop(.8,art.color);ink.addColorStop(1,"#edeaff");
  ctx.strokeStyle=ink;
  for(let j=0;j<78;j++){
    const t=j/77,phase=twist*t,amp=.08+.34*t;
    ctx.beginPath();
    for(let i=0;i<=200;i++){
      const a=tau*i/200, wave=Math.sin(petals*a+phase);
      const r=amp*(.75+depth*wave+.14*Math.cos(fold*a+t*4));
      const u=a+phase*bend+.15*Math.sin(fold*a+t*2);
      const x=r*Math.cos(u),y=r*Math.sin(u)*tilt;
      ctx.lineTo(x*.92,(y+bend*.16*Math.cos(2*a+start+t*4))*.87);
    }
    ctx.closePath();
    ctx.lineWidth=j%9===0?.0028:.0014;
    ctx.globalAlpha=.23+.42*(.5+.5*Math.sin(t*19+start));
    ctx.stroke();
  }
  ctx.restore();
}

export function ink(ctx:Pen,points:Point[],color:string,thickness:number){
  ctx.save();
  ctx.lineJoin=ctx.lineCap="round";
  ctx.fillStyle=ctx.strokeStyle=color;
  const p=points[0];
  if(points.length===1){
    ctx.beginPath();ctx.arc(p.x,p.y,thickness,0,Math.PI*2);ctx.fill();
  }else{
    ctx.beginPath();ctx.moveTo(p.x,p.y);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      ctx.quadraticCurveTo(a.x,a.y,(a.x+b.x)/2,(a.y+b.y)/2);
    }
    const end=points[points.length-1];ctx.lineTo(end.x,end.y);
    ctx.lineWidth=thickness*1.8;ctx.globalAlpha=.24;ctx.stroke();
    ctx.lineWidth=thickness;ctx.globalAlpha=1;ctx.stroke();
    ctx.lineWidth=thickness*.26;ctx.strokeStyle="#ffffff70";ctx.stroke();
  }
  ctx.restore();
}
