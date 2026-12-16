import { height,width,type Point } from "../composition";
import type { Book } from "./book";
import type { Item,Kind } from "./definition";
import { distance,inZone,matches,nearest,type Land } from "./generate";
import { pitchSteps,type Performance } from "./performance";

type Pen=CanvasRenderingContext2D;
const tau=Math.PI*2;
const ramp=[
  [-60,10,26,47],[-22,20,61,83],[-8,28,100,120],[-2,69,157,157],[0,152,209,185],
  [1.7,236,213,164],[5,142,173,114],[12,66,123,92],[19,45,88,76],
  [26,128,133,104],[32,188,168,140],[38,240,232,206],[100,250,247,225]
];
function relief(ctx:Pen,land:Land,data:boolean) {
  const {heights,cols,rows,sea}=land;
  const img=ctx.createImageData(cols,rows);
  let grit=5;
  for(let i=0;i<heights.length;i++){
    const h=heights[i]-sea;
    const diff=(heights[i-1]??heights[i])-(heights[i+1]??heights[i])+
      (heights[i-cols]??heights[i])-(heights[i+cols]??heights[i]);
    grit=(Math.imul(grit,1664525)+1013904223)>>>0;
    const contour=(Math.floor(h/5)!==Math.floor(((heights[i+cols]??heights[i])-sea)/5));
    let j=1;
    while(j<ramp.length-1 && h>ramp[j][0])j++;
    const a=ramp[j-1],b=ramp[j],t=Math.max(0,(h-a[0])/(b[0]-a[0]));
    const light=Math.max(-32,Math.min(32,diff*(h<0?1:5)))+(grit/4294967296-.5)*10+
      (contour?(h<0?8:-16):0);
    for(let c=0;c<3;c++){
      img.data[i*4+c]=data?heights[i]*2.15+(contour?42:0):a[c+1]*(1-t)+b[c+1]*t+light;
    }
    img.data[i*4+3]=255;
  }
  ctx.putImageData(img,0,0);
}

function sky(ctx:Pen) {
  const gradient=ctx.createRadialGradient(470,295,45,460,300,600);
  gradient.addColorStop(0,"#20314e");gradient.addColorStop(.76,"#101725");gradient.addColorStop(1,"#090f19");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
  ctx.fillStyle="#bceaff49";
  for(let x=10;x<width;x+=20)for(let y=10;y<height;y+=20)ctx.fillRect(x,y,1,1);
  ctx.lineWidth=1;ctx.strokeStyle="#97b5de16";
  for(const r of [86,172,258]){
    ctx.beginPath();ctx.ellipse(500,320,r*1.6,r,0,0,tau);ctx.stroke();
  }
}

function dot(ctx:Pen,p:Point,r:number) {
  ctx.beginPath();ctx.arc(p.x,p.y,r,0,tau);
}
function line(ctx:Pen,a:Point,b:Point) {
  ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
}
export function drawMark(ctx:Pen,k:Kind,p:Item) {
  const r=k.size*p.size/100;
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.turn*Math.PI/180);
  ctx.fillStyle=k.color;ctx.strokeStyle="#102029";ctx.lineJoin="round";ctx.lineWidth=1.4;
  if(k.mark==="stamp"){
    const step=2*r/9;
    for(let y=0;y<9;y++)for(let x=0;x<9;x++)if(k.stamp[y][x]==="1")ctx.fillRect(x*step-r,y*step-r,step+.25,step+.25);
  } else if(k.mark==="text"){
    ctx.font="600 "+2*r+"px Georgia, serif";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.strokeText(k.text,0,0);ctx.fillText(k.text,0,0);
  } else {
    ctx.beginPath();
    switch(k.mark){
      case "bloom":
        for(let i=0;i<k.points;i++){
          ctx.rotate(tau/k.points);ctx.moveTo(0,0);
          ctx.bezierCurveTo(-.55*r,-1.25*r,.55*r,-1.25*r,0,0);
        }
        break;
      case "ring":
        ctx.arc(0,0,r,0,tau);ctx.moveTo(r*.60,0);ctx.arc(0,0,r*.60,0,tau,true);
        break;
      case "spire":
        ctx.moveTo(-.8*r,.48*r);ctx.lineTo(0,-1.3*r);ctx.lineTo(.8*r,.48*r);
        ctx.moveTo(-r,.75*r);ctx.lineTo(r,.75*r);ctx.lineTo(r,r);ctx.lineTo(-r,r);
        break;
      case "kite":
        ctx.moveTo(r*1.35,0);ctx.lineTo(-r,r*.76);ctx.lineTo(-r*.48,0);ctx.lineTo(-r,-r*.76);
        break;
      case "star":
        for(let i=0;i<k.points*2;i++){
          const a=i*Math.PI/k.points-Math.PI/2, d=i%2?r*.39:r*1.18;
          ctx.lineTo(Math.cos(a)*d,Math.sin(a)*d);
        }
        break;
    }
    ctx.closePath();ctx.stroke();ctx.fill();
    ctx.fillStyle=k.mark==="ring"?k.color:"#26333a";
    ctx.beginPath();ctx.arc(0,0,Math.max(1.2,r*.21),0,tau);ctx.fill();
  }
  ctx.restore();
}

type View = {selected?:number; kind?:string; data?:boolean; pointer?:Point; radius?:number; wire?:number; clean?:boolean; ink?:string};
export class Picture {
  private backdrop=document.createElement("canvas");
  private key="";
  private land?:Land;
  private mask=document.createElement("canvas");
  private masked?:Kind;
  invalidate(){this.masked=undefined;}
  paint(canvas:HTMLCanvasElement,book:Book,view:View={},live?:Performance) {
    const ctx=canvas.getContext("2d")!;
    const {doc,land,links}=book,items=live?.items??doc.items,s=doc.source;
    const key=s.type+String(view.data);
    if(key!==this.key||this.land!==land){
      this.key=key;this.land=land;this.invalidate();
      this.backdrop.width=land?.cols??width;this.backdrop.height=land?.rows??height;
      const layer=this.backdrop.getContext("2d")!;
      if(land)relief(layer,land,!!view.data);else sky(layer);
    }
    ctx.save();
    ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
    ctx.drawImage(this.backdrop,0,0,width,height);
    const focus=items.find(p=>p.id===view.selected), kind=view.kind?book.kind(view.kind):undefined;
    if(view.data&&kind){
      if(this.masked!==kind){
        this.masked=kind;
        this.mask.width=200;this.mask.height=128;
        const layer=this.mask.getContext("2d")!;
        layer.fillStyle="#081020b8";layer.fillRect(0,0,200,128);
        layer.fillStyle="#59f6c754";
        for(let y=0;y<128;y++)for(let x=0;x<200;x++){
          const p={x:x*5+2,y:y*5+2};
          if(!inZone(kind,p,land)||!matches(kind,p,doc.items))continue;
          if(doc.items.some(q=>q.kind===kind.id&&distance(p,q)<kind.spacing))continue;
          layer.clearRect(x,y,1,1);layer.fillRect(x,y,1,1);
        }
      }
      ctx.drawImage(this.mask,0,0,width,height);
    }
    if(s.type==="resonance") {
      if(view.data){
        ctx.lineWidth=1;ctx.strokeStyle="#a9c6eb42";
        const steps=pitchSteps(s);
        for(let i=0;i<=steps;i++)line(ctx,{x:0,y:i*height/steps},{x:width,y:i*height/steps});
      }
      for(const [a,b] of links){
        const u=items[a],v=items[b];
        const selected=focus===u||focus===v;
        ctx.lineWidth=selected?2:1.15;ctx.strokeStyle=selected?"#ffe6b8":"#90cbd451";
        line(ctx,u,v);
      }
      for(const beat of live?.pulses??[]){
        const a=items[beat.from],b=items[beat.to],t=(live!.time-beat.start)/(beat.end-beat.start);
        const p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
        ctx.fillStyle="#ffe9bd";ctx.shadowColor="#ffcb66";ctx.shadowBlur=8;
        dot(ctx,p,3);ctx.fill();ctx.shadowBlur=0;
      }
    }
    ctx.save();ctx.lineWidth=1.4;ctx.setLineDash([4,5]);
    for(const p of items){
      const k=book.kind(p.kind);
      if(!k.target || !(p===focus||(!focus&&view.data&&kind===k)))continue;
      const target=nearest(items,k.target,p);
      if(target){
        ctx.strokeStyle="#fff2b5dc";line(ctx,p,target);
        if(focus){dot(ctx,target,k.distance);ctx.stroke();}
      }
    }
    ctx.restore();
    items.forEach((p,i)=>{
      const k=book.kind(p.kind), r=k.size*p.size/100;
      if(s.type==="resonance"){
        const glow=live?Math.max(0,1-(live.time-live.hit[i])*2):0;
        ctx.fillStyle=k.color+"16";dot(ctx,p,r+6+glow*14);ctx.fill();
        if(glow>0){
          ctx.save();ctx.globalAlpha=glow;ctx.lineWidth=2;ctx.strokeStyle=k.color;
          dot(ctx,p,r+5+22*(1-glow));ctx.stroke();ctx.restore();
        }
      }
      drawMark(ctx,k,p);
      if(p.pinned&&!live&&!view.clean){
        ctx.fillStyle="#fff3cb";ctx.strokeStyle="#14222a";ctx.lineWidth=1;
        dot(ctx,{x:p.x+r*.84,y:p.y-r*.84},3.4);ctx.fill();ctx.stroke();
      }
      if(p===focus||p.id===view.wire){
        dot(ctx,p,r+6);ctx.strokeStyle="#11232e";ctx.lineWidth=4;ctx.stroke();
        ctx.strokeStyle="#ffdd87";ctx.lineWidth=2;ctx.stroke();
      }
      if(p.label){
        ctx.font="600 13px Georgia, serif";ctx.textAlign="center";
        ctx.strokeStyle="#102433";ctx.lineWidth=3;ctx.fillStyle="#fff9df";
        ctx.strokeText(p.label,p.x,p.y+r+17);ctx.fillText(p.label,p.x,p.y+r+17);
      }
    });
    if(view.pointer&&view.radius){
      const ink=view.ink??"#fff7c4";
      dot(ctx,view.pointer,view.radius);
      if(view.ink){
        ctx.fillStyle=ink+"20";ctx.fill();
        ctx.strokeStyle="#0e252e88";ctx.lineWidth=3;ctx.stroke();
      }
      ctx.strokeStyle=ink;ctx.lineWidth=1.5;ctx.stroke();
    }
    ctx.restore();
  }
}
