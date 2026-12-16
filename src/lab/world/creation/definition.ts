import type { Point } from "../composition";

export const marks = ["bloom","spire","star","ring","kite","text","stamp"] as const;
export const terrain = ["anywhere","land","sea","shore","summit"] as const;
export const patterns = ["scatter","spiral","orbit","cluster"] as const;
export const motion = ["still","wander","seek","avoid"] as const;
export const voices = ["clock","echo","bell","silent"] as const;
export const scales = ["pentatonic","minor","whole tone"] as const;
export const networks = ["tree","neighbours","mesh"] as const;
export type Atlas = {
  type:"atlas"; sea:number; scale:number; base?:"ocean"|"terrain";
  relief:(Point & {radius:number; amount:number})[];
};
export type Resonance = {
  type:"resonance"; bpm:number; scale:typeof scales[number]; network:typeof networks[number];
  reach:number; twist:number; bend:number;
  wires:{a:number; b:number; on:boolean}[];
};
export type Kind = {
  id:string; name:string; count:number; spacing:number;
  placement:typeof terrain[number] | typeof patterns[number];
  target:string; rule:"near"|"apart"; distance:number;
  mark:typeof marks[number]; color:string; size:number; points:number; text:string; stamp:string[];
  action:typeof motion[number] | typeof voices[number];
  rate:number;
};
export type Item = Point & {
  id:number; kind:string; pinned:boolean; label:string; size:number; turn:number;
};
export type Creation = {
  format:"emeris-world"; version:1; title:string; seed:number;
  source:Atlas | Resonance; kinds:Kind[]; items:Item[];
};
export type Medium = Creation["source"]["type"];

export function makeKind(type:Medium, id:string, patch:Partial<Kind>={}):Kind {
  return {id,name:"New kind",count:8,spacing:28,placement:type==="atlas"?"anywhere":"scatter",
    target:"",rule:"near",distance:128,mark:"bloom",color:"#ffc9ae",size:12,points:6,text:"✦",
    stamp:["000010000","001010100","011111110","001111100","111101111","001111100","011111110","001010100","000010000"],
    action:type==="atlas"?"still":"echo",rate:type==="atlas"?24:4,...patch};
}

export function definition(type:Medium, seed:number, empty=false):Creation {
  const kind=(id:string,patch:Partial<Kind>)=>makeKind(type,id,patch);
  const atlas = type==="atlas";
  const source:Creation["source"] = atlas
    ? {type,sea:47,scale:238,base:empty?"ocean":"terrain",relief:[]}
    : {type,bpm:88,network:"mesh",reach:173,twist:137.5,bend:74,scale:"pentatonic",wires:[]};
  const kinds = empty ? [] : atlas ? [
    kind("harbour",{name:"Harbours",placement:"shore",count:7,spacing:138,mark:"spire",color:"#ffe7af",size:15}),
    kind("orchard",{name:"Orchards",placement:"land",count:44,spacing:22,target:"harbour",distance:106,
      color:"#ffc19c",size:8,points:5}),
    kind("sail",{name:"Sails",placement:"sea",count:14,spacing:46,target:"harbour",distance:210,
      mark:"kite",color:"#fff8d7",size:10,action:"seek",rate:32}),
    kind("watch",{name:"Lookouts",placement:"summit",count:6,spacing:86,mark:"star",color:"#28393d",size:13,points:4})
  ] : [
    kind("heart",{name:"Hearts",placement:"cluster",count:3,spacing:185,mark:"star",size:19,points:8,
      action:"clock",rate:4,color:"#ffbc78"}),
    kind("prism",{name:"Prisms",placement:"spiral",count:32,spacing:58,mark:"ring",size:11,
      action:"echo",color:"#7bdfdd"}),
    kind("chime",{name:"Chimes",placement:"orbit",count:17,spacing:52,mark:"bloom",size:13,
      points:5,action:"bell",color:"#dbabff"})
  ];
  return {format:"emeris-world",version:1,title:empty?"Untitled":atlas?"The Salt Gardens":"Drifting Choir",
    seed,source,kinds,items:[]};
}

export function instance(kind:string,id:number,p:Point,pinned=true):Item {
  return {kind,id,x:p.x,y:p.y,pinned,label:"",size:100,turn:0};
}

export function removeItem(doc:Creation,id:number) {
  const item=doc.items.find(p=>p.id===id);
  if(!item)return;
  doc.items=doc.items.filter(p=>p.id!==id);
  const kind=doc.kinds.find(k=>k.id===item.kind)!;
  kind.count=Math.max(0,kind.count-1);
  if(doc.source.type==="resonance")doc.source.wires=doc.source.wires.filter(w=>w.a!==id&&w.b!==id);
}

export function removeKind(doc:Creation,id:string) {
  for(const p of doc.items.filter(p=>p.kind===id))removeItem(doc,p.id);
  doc.kinds=doc.kinds.filter(k=>k.id!==id);
  for(const k of doc.kinds)if(k.target===id) {
    k.target="";
    if(k.action==="seek"||k.action==="avoid")k.action="still";
  }
}
