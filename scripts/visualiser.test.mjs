import test from "node:test";
import assert from "node:assert/strict";
import { analyse,visible } from "../src/lab/music/visualiser/score.ts";
import { layout,row } from "../src/lab/music/visualiser/layout.ts";
import { draw,spectrum } from "../src/lab/music/visualiser/draw.ts";
import { pulse } from "../src/lab/music/visualiser/pulse.ts";
import { activity,bands } from "../src/lab/music/visualiser/energy.ts";
import { envelope,locationLabel } from "../src/lab/music/visualiser/overview.ts";
import { bakeTrack } from "../src/lab/music/bake.ts";
import { neutralEdits,neutralLayer } from "../src/lab/music/model.ts";

const adapter={id:"test",describe:(_,name)=>({family:name,pitched:name!=="Drums"&&name!=="Transitions"})};
const hit=(layer,time,pitch,duration=.3)=>({layer,time,pitch,duration,volume:.12});
const music={bar:2,beats:4,seconds:40,sections:[],notes:[
  hit("Pads & air",0,52,19),hit("Melody",4,67),hit("Melody",4,64),
  hit("Bass",4,36),hit("Drums",4,0),hit("Transitions",4,0),hit("Melody",26,72)
]};

test("simultaneous parts, chords and already sounding notes share one cursor",()=>{
  const parts=analyse(adapter,music);
  assert.equal(parts.length,4);
  const current=parts.map(p=>p.voices.flatMap(v=>visible(v,4.1,4.1)));
  assert.deepEqual(current.map(notes=>notes.length),[2,1,1,2]);
  assert.equal(current[1][0],music.notes[0]);
  assert.equal(visible(parts[1].voices[0],19.1,32).length,0);
  assert.notEqual(row(parts[3],parts[3].voices[0],0,0),row(parts[3],parts[3].voices[1],1,0));
});

test("visualisation uses Listen's tempo, mute and transpose without writing to the mix",()=>{
  const edits=neutralEdits();
  edits.tempo=1.25;edits.transpose=2;edits.layers.Bass={...neutralLayer(),mute:true};
  const before=structuredClone({edits,music});
  const perf={...music,...bakeTrack(adapter,music,{edits})};
  const parts=analyse(adapter,perf);
  assert.deepEqual(parts.map(p=>p.title),["Melody","Pads & air","Drums"]);
  assert.deepEqual(visible(parts[0].voices[0],3.2,3.2).map(n=>n.pitch),[69,66]);
  assert.deepEqual({edits,music},before);
  edits.master=0;
  assert.deepEqual(analyse(adapter,{...music,...bakeTrack(adapter,music,{edits})}),[]);
});

test("the scrolling and reduced motion layouts keep the playhead on screen across seeks",()=>{
  for(const w of [340,780,1280,1920])for(const time of [0,1,16,21,39.9,40])for(const reduced of [false,true]){
    const grid=layout(music,time,w,reduced);
    assert.ok(grid.head>=grid.left&&grid.head<=w+.00001);
    assert.ok(grid.from>=0&&grid.to<=music.seconds);
    if(reduced&&grid.to<40)assert.equal(grid.from%music.bar,0);
  }
});

test("only analyser data drives the spectrum, and the score renders in a compact window",()=>{
  const heights=[];
  let depth=0;
  const ctx=new Proxy({}, {get:(_,name)=>(...args)=>{
    for(const n of args)if(typeof n==="number")assert.ok(Number.isFinite(n),String(name));
    if(name==="save")depth++;
    if(name==="restore")depth--;
    if(name==="fillRect")heights.push(args[3]);
    if(name==="createLinearGradient"||name==="createRadialGradient")return {addColorStop(){}};
    if(name==="measureText")return {width:args[0].length*7};
  }});
  const bins=new Uint8Array(512);
  spectrum(ctx,bins,800,90,100);
  assert.equal(Math.max(...heights),1);
  bins[10]=200;
  spectrum(ctx,bins,800,90,100);
  assert.ok(Math.max(...heights)>30);
  for(const [w,h] of [[340,245],[900,430],[1800,880]]){
    for(const t of [0,4.1,20,39.7,40])draw(ctx,w,h,music,analyse(adapter,music),t,bins,false);
    draw(ctx,w,h,music,[],0,bins,true);
    for(const t of [0,4.1,20,39.7,40]){
      pulse(ctx,w,h,music,analyse(adapter,music),t,bins,false);
      pulse(ctx,w,h,music,analyse(adapter,music),t,bins,true);
    }
    pulse(ctx,w,h,music,[],0,bins,true);
  }
  assert.equal(depth,0);
});

test("Pulse follows simultaneous attacks, held notes and releases even across seeks",()=>{
  const parts=analyse(adapter,music);
  const at=time=>parts.map(part=>activity(part,time,music.bar));
  const first=at(4.1);
  assert.deepEqual(first.map(p=>p.strikes.length),[2,0,1,2]);
  assert.ok(first[0].strikes[0].pitch>first[0].strikes[1].pitch);
  assert.ok(first.every(p=>p.level>.8));
  assert.ok(first[3].attack>.45);
  const later=at(8);
  assert.equal(later[1].level,1);
  assert.equal(later[3].level,0);
  assert.ok(at(3).every(p=>!p.strikes.length));
  assert.deepEqual(at(4.1),first);
  assert.deepEqual(analyse(adapter,{...music,notes:[music.notes[3]]}).map(p=>p.slot),[2]);
});

test("Pulse reads low and high frequency bins, with zero energy for silence",()=>{
  const bins=new Uint8Array(512);
  assert.ok(bands(bins,100).every(value=>value===0));
  bins[1]=255;bins[511]=128;
  const levels=bands(bins,100);
  assert.equal(levels[0],1);
  assert.ok(Math.abs(levels[99]-128/255)<1e-5);
  assert.ok(levels.slice(1,-1).every(value=>value===0));
});

test("layers in unison have separate lights, note lengths and releases",()=>{
  const source={...music,notes:[hit("Lead",3,67,.12),hit("Echo",3,67,2),hit("Lead",15,69)]};
  const [part]=analyse({describe:()=>({family:"Melody",pitched:true})},source);
  const first=activity(part,3.1,2);
  assert.equal(first.strikes[0].pitch,first.strikes[1].pitch);
  assert.notEqual(first.strikes[0].lane,first.strikes[1].lane);
  assert.ok(first.strikes[0].length<first.strikes[1].length);
  assert.ok(first.voices.every(v=>v.attack>.4));
  const held=activity(part,4.5,2);
  assert.ok(held.voices[0].level<.05&&held.voices[1].level>.95);
  assert.ok(activity(part,1,2).voices.every(v=>v.attack===0&&v.level===0));
});

test("adjacent bass bins light distinct spokes at laptop and desktop sizes",()=>{
  const bins=new Uint8Array(2048);
  bins[1]=255;bins[2]=120;
  for(const count of [165,240,264]){
    const values=bands(bins,count);
    assert.equal(values[0],1);
    assert.ok(Math.abs(values[1]-120/255)<1e-5);
    assert.ok(values.slice(2).every(x=>x===0));
  }
});

test("the overview preserves brief attacks, sustained notes, silence and section boundaries",()=>{
  const notes=[hit("Bass",0,40,3),{...hit("Drums",3,0),volume:0},hit("Drums",4,0,.012)];
  const source={...music,seconds:6,notes,sections:[{name:"A",from:0,until:4},{name:"B",from:4,until:6}]};
  const values=envelope(source,6);
  assert.ok(values[0]>values[1]&&values[1]>0);
  assert.equal(values[1],values[2]);
  assert.equal(values[3],0);
  assert.ok(values[4]>0);
  assert.equal(values[5],0);
  assert.ok(envelope({...source,notes:[]},120).every(x=>x===0));
  assert.match(locationLabel(source,3.99),/A.+Bar 2$/);
  assert.match(locationLabel(source,4),/B.+Bar 3$/);
  assert.match(locationLabel(source,6),/End$/);
});
