import {crossings,atmosphere,type Region,type Space,type Camera,type Position} from "./space";

// Cache distances in the outline's own frame. Moving the camera never moves the fade.
const side=192;
const cache=new WeakMap<Position[],ReturnType<typeof distances>>();
function distances(points:Position[]){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const x=Math.min(...xs),y=Math.min(...ys);
  const w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const cell=Math.max(w,h)/(side-3);
  const field=new Float32Array(side*side);
  for(let j=1;j<side-1;j++){
    const cuts=crossings(points,y+(j-1)*cell);
    for(let k=0;k<cuts.length;k+=2){
      const start=Math.ceil((cuts[k]-x)/cell),end=Math.ceil((cuts[k+1]-x)/cell);
      field.fill(side,j*side+1+start,j*side+1+end);
    }
  }
  // Two passes propagate distances inward from the empty cells.
  for(const step of [1,-1]){
    const row=step*side;
    for(let j=1;j<side-1;j++)for(let i=1;i<side-1;i++){
      const p=step>0?j*side+i:field.length-1-j*side-i;
      if(field[p])field[p]=Math.min(field[p],1+field[p-step],1+field[p-row],
        Math.SQRT2+field[p-row-step],Math.SQRT2+field[p-row+step]);
    }
  }
  return {x,y,cell,field,radius:.5*Math.min(w,h)/cell};
}

export function influence(r:Region,x:number,y:number){
  const power=(r.strength??100)/100;
  if(!r.feather)return power;
  let map=cache.get(r.outline);
  if(!map){map=distances(r.outline);cache.set(r.outline,map);}
  const u=(x-map.x)/map.cell+1,v=(y-map.y)/map.cell+1;
  const i=Math.floor(u),j=Math.floor(v);
  if(i<0||j<0||i>=side-1||j>=side-1)return 0;
  const f=map.field,p=j*side+i,a=u-i,b=v-j;
  const d=(f[p]*(1-a)+f[p+1]*a)*(1-b)+(f[p+side]*(1-a)+f[p+side+1]*a)*b;
  const t=Math.min(1,d/Math.max(1,map.radius*r.feather/100));
  return power*t*t*(3-2*t);
}

const rgb=(s:string)=>s.slice(1).match(/../g)!.map(v=>parseInt(v,16));
export function renderField(doc:Space,camera:Camera,w:number,h:number,image:ImageData){
  const {width,height,bounded}=doc.source,{angle}=doc.appearance;
  const {width:cols,height:rows,data}=image;
  const {scale}=camera,ox=w/2-camera.x*scale,oy=h/2+camera.y*scale;
  const footprint=w/cols/scale;
  const base=rgb(doc.appearance.base),tint=rgb(doc.appearance.tint??doc.appearance.base);
  const layers=doc.regions.filter(r=>r.scale!==undefined||Object.keys(r.appearance).length).map(r=>({r,base:r.appearance.base&&rgb(r.appearance.base),
    tint:r.appearance.tint&&rgb(r.appearance.tint)}));
  const row=new Uint16Array(cols);
  const col=(wx:number)=>Math.max(0,Math.ceil((ox+wx*scale)*cols/w-.5));
  const rad=(angle??0)*Math.PI/180;
  const dx=Math.sin(rad),dy=Math.cos(rad),span=width*Math.abs(dx)+height*Math.abs(dy);
  for(let j=0,k=0;j<rows;j++){
    const y=(oy-(j+.5)*h/rows)/scale;
    row.fill(0);
    if(!bounded||Math.abs(y)<=height/2){
      for(let n=0;n<layers.length;n++){
        const cuts=crossings(layers[n].r.outline,y);
        for(let q=0;q<cuts.length;q+=2){
          const start=col(bounded?Math.max(-width/2,cuts[q]):cuts[q]);
          const end=Math.min(cols,col(bounded?Math.min(width/2,cuts[q+1]):cuts[q+1]));
          for(let i=start;i<end;i++)row[i]|=1<<n;
        }
      }
    }
    for(let i=0;i<cols;i++){
      const x=((i+.5)*w/cols-ox)/scale;
      let br=base[0],bg=base[1],bb=base[2],tr=tint[0],tg=tint[1],tb=tint[2];
      let texture=doc.appearance.texture??0,s=doc.appearance.scale??1,pattern=-1;
      let detail=doc.appearance.detail??60;
      let blend=angle===undefined?0:Math.min(1,Math.max(0,.5+(x*dx+y*dy)/span));
      // Later regions override only the properties they define.
      for(let bits=row[i];bits;bits&=bits-1){
        const index=31-Math.clz32(bits&-bits),layer=layers[index],r=layer.r;
        const a=influence(r,x,y);
        if(layer.base){
          br+=(layer.base[0]-br)*a;bg+=(layer.base[1]-bg)*a;bb+=(layer.base[2]-bb)*a;
          blend*=1-a;
        }
        if(layer.tint){
          tr+=(layer.tint[0]-tr)*a;tg+=(layer.tint[1]-tg)*a;tb+=(layer.tint[2]-tb)*a;
        }
        texture+=((r.appearance.texture??texture)-texture)*a;
        // Crossfade two samples rather than sliding the texture at a soft edge.
        if((r.scale!==undefined||r.appearance.detail!==undefined)&&a){
          const nextScale=r.scale??s,nextDetail=r.appearance.detail??detail;
          if(a===1){s=nextScale;detail=nextDetail;pattern=-1;}
          else{
            if(pattern<0)pattern=atmosphere(x/s,y/s,footprint/s,detail);
            pattern+=(atmosphere(x/nextScale,y/nextScale,footprint/nextScale,nextDetail)-pattern)*a;
          }
        }
      }
      const value=!texture?0:pattern<0?atmosphere(x/s,y/s,footprint/s,detail):pattern;
      const t=blend+(1-blend)*value*texture/100;
      data[k++]=br+(tr-br)*t;data[k++]=bg+(tg-bg)*t;data[k++]=bb+(tb-bb)*t;data[k++]=255;
    }
  }
}
