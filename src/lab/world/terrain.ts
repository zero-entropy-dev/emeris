import type { Survey } from "./session";

/** Heights are centimetres in row-major order. Both chart axes run backwards. */
export function measure({terrain,halfSize,sites,spawn,paths,oldPath}:Survey){
  const {heights,cells,water}=terrain,step=2*halfSize/cells;
  let left=spawn.x,right=spawn.x,top=spawn.z,bottom=spawn.z,peak=0;
  function include(x:number,z:number){
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,z);bottom=Math.max(bottom,z);
  }
  heights.forEach((cm,i)=>{
    const metres=cm/100-water;
    if(metres<=0)return;
    peak=Math.max(peak,metres);
    include(i%(cells+1)*step-halfSize,Math.floor(i/(cells+1))*step-halfSize);
  });
  for(const {center} of sites)include(center.x,center.z);
  for(const line of [...paths,oldPath])for(const p of line)include(p.x,p.z);
  return {peak,bounds:{left:left-step,right:right+step,top:top-step,bottom:bottom+step}};
}

export function relief({heights,cells,water}:Survey["terrain"],peak:number){
  const layer=document.createElement("canvas");
  layer.width=layer.height=cells+1;
  const ctx=layer.getContext("2d")!,image=ctx.createImageData(cells+1,cells+1);
  heights.forEach((cm,i)=>{
    const h=cm/100-water;
    if(h<=0)return;
    const k=(heights.length-1-i)*4,t=h/peak;
    image.data[k]=38+216*Math.min(1,t*1.6);
    image.data[k+1]=128+75*Math.sin(t*Math.PI)-20*t;
    image.data[k+2]=132-65*t;
    image.data[k+3]=156;
  });
  ctx.putImageData(image,0,0);
  return layer;
}
