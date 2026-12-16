import {random} from "../../../sim/spine";

// Draw at twice display resolution so the fine lines also survive the compact palette.
export function emblem(canvas:HTMLCanvasElement,action:string){
  const c=canvas.getContext("2d")!;
  canvas.width=canvas.height=240;
  c.setTransform(2,0,0,2,120,120);
  if(action==="generate"){
    const rng={rngState:714},r=()=>random(rng);
    c.rotate(-.52);c.scale(1,.76);
    const light=c.createRadialGradient(0,0,1,0,0,47);
    light.addColorStop(0,"#ffe1ac");light.addColorStop(.18,"#ffb45269");light.addColorStop(1,"#faaa3500");
    c.fillStyle=light;c.fillRect(-50,-50,100,100);
    c.fillStyle="#ffdfa5";
    for(let i=0;i<1900;i++){
      const t=r(),d=t*53,a=i%3*Math.PI*2/3+t*5+r()*.45;
      const spread=t*t*28+2;
      const x=d*Math.cos(a)+(r()-.5)*spread,y=d*Math.sin(a)+(r()-.5)*spread;
      c.globalAlpha=(1-t*.78)*r();c.beginPath();c.arc(x,y,.28+r()**6*1.3,0,Math.PI*2);c.fill();
    }
    return;
  }
  c.lineJoin="round";c.lineWidth=1.1;
  if(action==="create"){
    const p=[[0,-48],[44,-16],[32,35],[0,49],[-32,35],[-44,-16],[0,-3],[22,20],[-22,20],[0,30],[19,-21],[-19,-21]];
    for(const face of [[0,1,2,3,4,5],[0,10,11],[0,1,10],[0,11,5],[1,7,10],[2,7,1],[4,8,5],[5,11,8],[11,6,10],[6,10,7],[6,11,8],[6,7,8],[7,2,9],[4,8,9],[2,3,9],[3,4,9]]){
      c.beginPath();
      for(const i of face)c.lineTo(p[i][0],p[i][1]);
      c.closePath();
      const g=c.createLinearGradient(-26,-38,16,30);
      g.addColorStop(0,"#c8ecff7a");g.addColorStop(.57,"#4779f62b");g.addColorStop(1,"#5abbff80");
      c.fillStyle=g;c.fill();c.strokeStyle="#abe0ffad";c.stroke();
    }
    for(const [x,y] of p){c.fillStyle="#effeff";c.fillRect(x-1,y-1,2,2);}
  }else{
    c.translate(-43,-26);
    for(let i=0;i<3;i++){
      const g=c.createLinearGradient(0,-6,42,15);
      g.addColorStop(0,"#d3c5ff");g.addColorStop(.26,"#9679f1");g.addColorStop(1,"#372c68");
      c.beginPath();c.moveTo(0,0);c.lineTo(47,-22);c.lineTo(47,36);c.lineTo(0,58);c.closePath();
      c.fillStyle=g;c.fill();c.strokeStyle="#e3d6ffba";c.stroke();c.translate(20,9);
    }
    c.translate(4,8);c.strokeStyle="#f4ebff";c.lineWidth=2;
    c.beginPath();c.moveTo(0,0);c.lineTo(0,23);c.moveTo(-7,16);c.lineTo(0,23);c.lineTo(7,16);c.stroke();
  }
}
