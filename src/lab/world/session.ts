export type Recipe={seed:number;form:string};
type Point={x:number;y:number;z:number};
/** Data for this region viewer alone. No game objects cross the worker boundary. */
export type Survey={
  terrain:{heights:Int32Array;cells:number;water:number};
  recipe:Recipe;gameVersion:string;name:string;version:number;ecology?:number;
  history:string;landform?:string;halfSize:number;spawn:Point;
  sites:{id:string;kind:string;center:Point}[];paths:Point[][];oldPath:Point[];
  fingerprint:string;metres:number;pixels:Uint8ClampedArray;size:number;
};
export type Reply={kind:"progress";stage:string;fraction:number}|{kind:"choices";choices:string[]}|
  {kind:"ready";result:Survey}|{kind:"error";message:string};
export function parseSeed(raw:string){
  const n=Number(raw);
  if(!/^\d+$/.test(raw.trim())||!Number.isInteger(n)||n>0xffffffff)throw Error("Use a whole seed from 0 to 4294967295.");
  return n;
}

/** Only a completed preview can replace a result. The camera belongs to the viewer. */
export class Comparison<T>{
  recent:T[]=[];
  constructor(private same:(a:T,b:T)=>boolean=Object.is){}
  current?:T;
  reference?:T;
  comparing=false;
  get visible(){return this.comparing?this.reference:this.current;}
  keep(){if(this.current!==undefined){this.reference=this.current;this.comparing=false;}}
  accept(value:T){
    this.recent=[value,...this.recent.filter(item=>!this.same(item,value))].slice(0,4);
    this.current=value;this.comparing=false;
  }
  toggle(){if(this.reference!==undefined&&this.reference!==this.current)this.comparing=!this.comparing;}
}
