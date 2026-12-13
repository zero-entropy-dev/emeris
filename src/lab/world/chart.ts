import type { Survey } from "./session";
import { Camera } from "./camera";
import { measure,relief } from "./terrain";

export const title=(id:string)=>id.replaceAll("-"," ").replace(/\b\w/g,c=>c.toUpperCase());
export function prepare(survey:Survey){
  const {pixels,size,terrain,...data}=survey;
  const {bounds,peak}=measure(survey);
  const plate=document.createElement("canvas");
  plate.width=plate.height=size;
  const ctx=plate.getContext("2d")!;
  const image=ctx.createImageData(size,size);
  image.data.set(pixels);
  ctx.putImageData(image,0,0);
  const places=[{id:"arrival",kind:"Start",center:data.spawn},...data.sites];
  return {...data,plate,places,bounds,peak,tint:relief(terrain,peak)};
}
export type Chart=ReturnType<typeof prepare>;
export function draw(canvas:HTMLCanvasElement,camera:Camera,data:Chart,
  routes:boolean,labels:boolean,selected:string,hover:string,elevation:boolean){
  const {width:w,height:h,half,scale}=camera;
  if(!w||!h)return;
  const ctx=canvas.getContext("2d")!,ratio=Math.min(devicePixelRatio||1,2);
  const width=Math.round(w*ratio),height=Math.round(h*ratio);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  const origin=camera.screen({x:half,z:half}),size=half*scale*2;
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(data.plate,origin.x,origin.y,size,size);
  if(elevation){
    const pad=size/(data.tint.width-1)/2;
    ctx.drawImage(data.tint,origin.x-pad,origin.y-pad,size+2*pad,size+2*pad);
  }
  if(routes){
    const trace=(points:Chart["oldPath"],colour:string)=>{
      ctx.beginPath();
      points.forEach((p,i)=>{
        const {x,y}=camera.screen(p);
        if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      });
      ctx.lineWidth=3;ctx.strokeStyle="#26261f70";ctx.stroke();
      ctx.lineWidth=1.45;ctx.strokeStyle=colour;ctx.stroke();
    };
    ctx.setLineDash([5,4]);trace(data.oldPath,"#ffb088");ctx.setLineDash([]);
    for(const path of data.paths)trace(path,"#ffefab");
  }
  const places=data.places.map(p=>({...camera.screen(p.center),id:p.id,kind:p.kind}));
  const boxes=places.map(p=>({left:p.x-8,right:p.x+8,top:p.y-8,bottom:p.y+8}));
  ctx.textBaseline="middle";ctx.lineJoin="round";
  const priority=(id:string)=>id===hover?3:id===selected?2:id==="arrival"?1:0;
  for(const {x,y,id,kind} of places.sort((a,b)=>priority(b.id)-priority(a.id))){
    const active=id===selected||id===hover,start=id==="arrival";
    if(x<0||x>w||y<0||y>h)continue;
    if(active){
      ctx.beginPath();ctx.arc(x,y,11,0,2*Math.PI);ctx.strokeStyle="#fff0b3";ctx.lineWidth=2;ctx.stroke();
    }
    ctx.beginPath();
    if(start)ctx.arc(x,y,5,0,2*Math.PI);
    else if(kind==="grove"){ctx.moveTo(x,y-6);ctx.lineTo(x+5,y+4);ctx.lineTo(x-5,y+4);ctx.closePath();}
    else if(kind==="ruin")ctx.rect(x-3.5,y-3.5,7,7);
    else{ctx.moveTo(x,y-5);ctx.lineTo(x+4.5,y);ctx.lineTo(x,y+5);ctx.lineTo(x-4.5,y);ctx.closePath();}
    ctx.fillStyle=start?"#93f5e7":active?"#fff1c4":kind==="grove"?"#a7d68e":"#ffc477";ctx.fill();
    ctx.strokeStyle="#242a29";ctx.lineWidth=1.5;ctx.stroke();
    if(!labels&&!active)continue;
    ctx.font=active?"600 13px Segoe UI, sans-serif":"600 12px Segoe UI, sans-serif";
    const name=title(id),width=Math.ceil(ctx.measureText(name).width)+(active?14:6);
    for(const [dx,dy] of [[13,-10],[-width-13,-10],[-width/2,-34],[-width/2,14],[10,-28],[-width-10,-28],[10,9],[-width-10,9]] as const){
      const left=x+dx,top=y+dy,right=left+width,bottom=top+20;
      if(left<2||right>w-2||top<2||bottom>h-2)continue;
      if(!active&&boxes.some(b=>left<b.right+2&&right>b.left-2&&top<b.bottom+2&&bottom>b.top-2))continue;
      boxes.push({left,right,top,bottom});
      if(active){
        ctx.beginPath();ctx.roundRect(left,top,width,20,5);
        ctx.fillStyle="#142321ed";ctx.fill();
        ctx.fillStyle="#ffe3ab";ctx.fillText(name,left+7,top+10);
      }else{
        ctx.lineWidth=3;ctx.strokeStyle="#fff4d9ce";ctx.strokeText(name,left+3,top+10);
        ctx.fillStyle="#202724";ctx.fillText(name,left+3,top+10);
      }
      break;
    }
  }
  const metres=[500,200,100,50,20,10,5].find(m=>m*scale<105)??1;
  ctx.font="12px Segoe UI, sans-serif";
  ctx.fillStyle="#101b20d9";ctx.fillRect(12,h-48,metres*scale+22,36);
  ctx.fillStyle="#e6e3cc";ctx.fillText(metres+" m",23,h-36);
  ctx.fillRect(23,h-24,metres*scale,2);
  for(const x of [23,23+metres*scale])ctx.fillRect(x,h-28,1,6);
}
