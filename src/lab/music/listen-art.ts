/** A deterministic dusk landscape for each track. Draw once on song change. */
export function paintCover(canvas:HTMLCanvasElement,id:string,index:number){
  const c=canvas.getContext("2d");
  if(!c)return;
  let seed=17;
  for(const x of id)seed=Math.imul(seed^x.charCodeAt(0),16777619);
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  const themes=[
    ["#142b37","#437077","#edaf6c","#ffe7ad"],
    ["#292337","#96504a","#f1a061","#ffe3a3"],
    ["#102c34","#496f68","#c69f6a","#f5dfa2"],
    ["#18243b","#495472","#d7907e","#ffe8c4"],
    ["#182737","#426880","#96b8b8","#fff0cf"],
    ["#23253c","#755970","#f4ab77","#ffe7b1"],
  ] as const;
  const [night,mid,glow,sun]=themes[index%themes.length]!;
  const w=canvas.width,h=canvas.height,horizon=421;
  const x0=(rand()>.5?.33:.67)*w+(rand()-.5)*160,y0=148+rand()*105,r=49+rand()*46;
  const sky=c.createLinearGradient(0,0,0,horizon);
  sky.addColorStop(0,night);sky.addColorStop(.54,mid);sky.addColorStop(1,glow);
  c.fillStyle=sky;c.fillRect(0,0,w,h);
  const halo=c.createRadialGradient(x0,y0,r*.7,x0,y0,420);
  halo.addColorStop(0,sun+"67");halo.addColorStop(1,glow+"00");
  c.fillStyle=halo;c.fillRect(0,0,w,horizon);
  for(let i=0;i<150;i++){
    c.fillStyle=sun;c.globalAlpha=rand()*.65;const s=rand()*2.4;
    c.fillRect(rand()*w,rand()*216,s,s);
  }
  c.globalAlpha=1;c.fillStyle=sun;c.beginPath();c.arc(x0,y0,r,0,2*Math.PI);c.fill();
  c.strokeStyle=sun+"52";c.lineWidth=1.2;
  c.beginPath();c.arc(x0,y0,r+16,0,Math.PI*2);c.stroke();
  for(let i=0;i<75;i++){
    const x=rand()*w,y=rand()*145+195;
    c.fillStyle=i%4?sun+"26":mid+"35";c.fillRect(x,y,rand()*230,rand()*3+.6);
  }
  // Subdivide a ridge between large summits to keep the small contours irregular.
  function ridge(left:number,right:number,base:number,rough:number,ink:string){
    const points=[left];
    function path(a:number,b:number,scale:number,depth:number){
      if(!depth){points.push(b);return;}
      const m=(a+b)*.5+(rand()-.5)*scale;
      path(a,m,scale*.59,depth-1);path(m,b,scale*.59,depth-1);
    }
    path(left,base,rough,8);path(base,right,rough,8);
    c!.fillStyle=ink;c!.beginPath();c!.moveTo(0,h);
    points.forEach((y,i)=>c!.lineTo(w*i/(points.length-1),y));
    c!.lineTo(w,h);c!.closePath();c!.fill();
  }
  for(let j=0;j<4;j++){
    const high=142+rand()*92+j*37,low=246+rand()*70+j*27;
    ridge(j%2?low:high,j%2?high:low,305+j*32,198-j*20,night+["55","80","b0","dd"][j]);
  }
  const sea=c.createLinearGradient(0,horizon,0,h);
  sea.addColorStop(0,mid);sea.addColorStop(1,night);
  c.fillStyle=sea;c.fillRect(0,horizon,w,h-horizon);
  for(let j=0;j<1050;j++){
    const d=rand(),x=j%3===0?x0+(rand()-.5)*(120+d*320):rand()*w;
    c.fillStyle=Math.abs(x-x0)<(42+d*92)?sun:rand()<.5?glow:night;
    c.globalAlpha=rand()*.54*(1-d*.77);
    c.fillRect(x,horizon+d*178,rand()*76,1+rand()*2);
  }
  c.globalAlpha=1;
  const ink="#0c1c23";
  const left=x0>w/2;
  ridge(left?286:481,left?481:286,554,85,ink+"dc");
  ridge(left?416:537,left?537:416,625,98,ink);
  // Dark cypresses on the near bank.
  for(let i=0;i<25;i++){
    const d=rand()**1.75,x=left?d*365:w-d*365,y=390+155*d;
    const size=(1-d*.72)*(45+rand()*184);
    c.fillStyle=ink;c.beginPath();
    c.moveTo(x,y-size);
    for(const side of [1,-1]){
      for(let j=0;j<=28;j++){
        const f=side===1?j/28:1-j/28;
        c.lineTo(x+side*size*(.04+rand()*.022)*Math.sin(f*2.5),y-size+size*f);
      }
      if(side===1)c.lineTo(x,y+60);
    }
    c.fill();
  }
  for(let i=0;i<23000;i++){
    c.fillStyle=i%2?"#ffeed91a":"#091a211f";c.fillRect(rand()*w,rand()*h,1.5,1.5);
  }
}
