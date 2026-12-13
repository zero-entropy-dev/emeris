type Point={x:number;z:number};
export type Bounds={left:number;right:number;top:number;bottom:number};
const limit=(v:number,bound:number)=>Math.max(-bound,Math.min(bound,v));

/** The chart in Asterion reads from positive X and Z towards negative X and Z. */
export class Camera{
  x=0;z=0;zoom=1;
  constructor(public width=1,public height=1,public half=900){}
  get scale(){return Math.max(1,Math.min(this.width,this.height)-36)*this.zoom/(2*this.half);}
  screen(p:Point){
    return {x:this.width/2+(this.x-p.x)*this.scale,y:this.height/2+(this.z-p.z)*this.scale};
  }
  point(x:number,y:number){
    return {x:this.x+(this.width/2-x)/this.scale,z:this.z+(this.height/2-y)/this.scale};
  }
  pan(dx:number,dy:number){
    this.x=limit(this.x+dx/this.scale,this.half);
    this.z=limit(this.z+dy/this.scale,this.half);
  }
  magnify(factor:number,x=this.width/2,y=this.height/2){
    const target=this.point(x,y);
    this.zoom=Math.max(1,Math.min(8,this.zoom*factor));
    if(this.zoom===1){this.fit();return;}
    const after=this.screen(target);
    this.pan(x-after.x,y-after.y);
  }
  focus(p:Point){this.x=p.x;this.z=p.z;this.zoom=Math.max(2.5,this.zoom);}
  /** Both sides of a comparison share one frame, including after resizing. */
  frame(bounds:Bounds[]){
    this.fit();
    if(!bounds.length||!this.width||!this.height)return;
    const left=Math.min(...bounds.map(b=>b.left)),right=Math.max(...bounds.map(b=>b.right));
    const top=Math.min(...bounds.map(b=>b.top)),bottom=Math.max(...bounds.map(b=>b.bottom));
    const scale=Math.min((this.width-80)/(right-left),(this.height-72)/(bottom-top));
    this.zoom=Math.max(1,Math.min(3,scale/this.scale));
    if(this.zoom>1){this.x=(left+right)/2;this.z=(top+bottom)/2;}
  }
  fit(){this.zoom=1;this.x=this.z=0;}
}
