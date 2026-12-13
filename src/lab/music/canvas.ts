export function size(canvas:HTMLCanvasElement,width:number,height:number){
  const dpr=Math.min(window.devicePixelRatio||1,2);
  const pw=Math.ceil(width*dpr),ph=Math.ceil(height*dpr);
  if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;canvas.style.width=width+"px";canvas.style.height=height+"px";}
  const ctx=canvas.getContext("2d")!;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  return ctx;
}
