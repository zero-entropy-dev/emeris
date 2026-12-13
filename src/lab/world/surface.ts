import { clamp,connect,distribute,fieldAt,height,width,type Point,type Recipe } from "./composition";

/** Cache the colour wash and isolines together. Point edits leave this surface intact. */
function contours(r:Recipe){
  const canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d")!,image=ctx.createImageData(width,height);
  const step=4,cols=width/step+1;
  const grid=Float32Array.from({length:cols*(height/step+1)},(_,i)=>fieldAt(r,i%cols*step,Math.floor(i/cols)*step));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=Math.floor(y/step)*cols+Math.floor(x/step),u=x%step/step,v=y%step/step;
    const value=(grid[i]!*(1-u)+grid[i+1]!*u)*(1-v)+(grid[i+cols]!*(1-u)+grid[i+cols+1]!*u)*v;
    const line=Math.max(0,1-Math.abs(value*16-Math.round(value*16))*22);
    const high=Math.max(0,(value-.58)*2.38),p=(y*width+x)*4;
    image.data[p]=10+value*24+high*109+line*42;
    image.data[p+1]=18+value*80+high*41+line*55;
    image.data[p+2]=31+value*82+line*57;
    image.data[p+3]=230;
  }
  ctx.putImageData(image,0,0);
  return canvas;
}

export class Surface{
  zoom=1;
  x=width/2;y=height/2;
  sites:ReturnType<typeof distribute>=[];
  links:ReturnType<typeof connect>=[];
  private relief?:HTMLCanvasElement;
  private signature="";
  constructor(public canvas:HTMLCanvasElement){}
  get scale(){return this.zoom*Math.max(.01,Math.min((this.canvas.clientWidth-48)/width,(this.canvas.clientHeight-48)/height));}
  point(px:number,py:number){
    return {x:this.x+(px-this.canvas.clientWidth/2)/this.scale,y:this.y+(py-this.canvas.clientHeight/2)/this.scale};
  }
  hit(p:Point){
    let best=10/this.scale,id:number|undefined;
    for(const site of this.sites){
      const d=Math.hypot(site.x-p.x,site.y-p.y);
      if(d<best){best=d;id=site.id;}
    }
    return id;
  }
  pan(dx:number,dy:number){
    this.x=clamp(this.x-dx/this.scale,0,width);
    this.y=clamp(this.y-dy/this.scale,0,height);
  }
  magnify(factor:number,px=this.canvas.clientWidth/2,py=this.canvas.clientHeight/2){
    const target=this.point(px,py);
    this.zoom=clamp(this.zoom*factor,1,8);
    if(this.zoom===1){this.fit();return;}
    const now=this.point(px,py);
    this.pan((now.x-target.x)*this.scale,(now.y-target.y)*this.scale);
  }
  fit(){this.x=width/2;this.y=height/2;this.zoom=1;}
  update(r:Recipe){
    this.sites=distribute(r);
    this.links=connect(this.sites,r.links,r.reach);
    const key=r.seed+"/"+r.scale;
    if(r.field&&this.signature!==key){this.relief=contours(r);this.signature=key;}
  }
  draw(r:Recipe,pick?:number){
    const canvas=this.canvas,w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio||1,2),s=this.scale;
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const ctx=canvas.getContext("2d")!;
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    ctx.save();ctx.translate(w/2-this.x*s,h/2-this.y*s);ctx.scale(s,s);
    if(r.field&&this.relief)ctx.drawImage(this.relief,0,0);
    ctx.strokeStyle="#77989b32";ctx.lineWidth=1/s;ctx.strokeRect(0,0,width,height);
    ctx.fillStyle="#a1d2cf38";
    const pitch=this.zoom>3?5:20;
    for(let x=0;x<=width;x+=pitch)for(let y=0;y<=height;y+=pitch){
      const d=x%100===0&&y%100===0?1.9:1;
      ctx.fillRect(x-d/2/s,y-d/2/s,d/s,d/s);
    }
    ctx.strokeStyle="#90c8c4aa";
    for(const x of [0,width])for(const y of [0,height]){
      ctx.beginPath();ctx.moveTo(x+(x?-1:1)*12/s,y);ctx.lineTo(x,y);ctx.lineTo(x,y+(y?-1:1)*12/s);ctx.stroke();
    }
    for(const [i,j] of this.links){
      const a=this.sites[i]!,b=this.sites[j]!,lit=a.id===pick||b.id===pick;
      ctx.strokeStyle=lit?"#ffda95":pick!==undefined?"#91d7d448":"#91d7d489";
      ctx.lineWidth=(lit?1.6:1)/s;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    for(const {x,y,id,manual} of this.sites){
      const active=id===pick;
      const radius=(manual?4:3)*Math.min(1.6,Math.sqrt(this.zoom))/s;
      ctx.fillStyle=manual?"#ffce80":"#a7ede6";
      ctx.strokeStyle=active?"#ffe3a7":"#071117";ctx.lineWidth=1.2/s;
      ctx.beginPath();
      if(manual){ctx.moveTo(x,y-radius*1.4);ctx.lineTo(x+radius*1.4,y);ctx.lineTo(x,y+radius*1.4);ctx.lineTo(x-radius*1.4,y);ctx.closePath();}
      else ctx.arc(x,y,radius,0,Math.PI*2);
      ctx.fill();ctx.stroke();
      if(active){ctx.beginPath();ctx.arc(x,y,radius+5/s,0,Math.PI*2);ctx.stroke();}
    }
    if(!this.sites.length&&!r.field){
      ctx.translate(width/2,height/2);ctx.scale(1/s,1/s);
      for(const radius of [38,58,88]){
        ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);
        ctx.strokeStyle=radius===38?"#a3d9d44d":"#9bd5cf1b";ctx.lineWidth=1;ctx.stroke();
      }
      for(let i=0;i<48;i++){
        ctx.rotate(Math.PI/24);ctx.fillStyle=i%12===0?"#e9be80":"#83b7b078";
        ctx.fillRect(-.5,44,1,i%12===0?12:i%4===0?6:2);
      }
      ctx.rotate(Math.PI/4);ctx.strokeStyle="#ffdb99";ctx.strokeRect(-7,-7,14,14);
      ctx.fillStyle="#ffdb99";ctx.fillRect(-2,-2,4,4);
    }
    ctx.restore();
  }
}
