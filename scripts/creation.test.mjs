import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Book } from "../src/lab/world/creation/book.ts";
import { definition, instance, makeKind } from "../src/lab/world/creation/definition.ts";
import { generate, issues, inZone, connections, nearest } from "../src/lab/world/creation/generate.ts";
import { Performance, pitch, offset } from "../src/lab/world/creation/performance.ts";
import { LocalWorld, readCreation } from "../src/lab/world/creation/files.ts";
import { blankWorld,generateArt,readOpenWorld,stroke } from "../src/lab/world/creation/open-world.ts";
import { cameraFrame,ground,homeCamera,newPlace,pick,readPlace,sample,side,stamp,terrain } from "../src/lab/world/land/ground.ts";
import { lighting } from "../src/lab/world/land/render.ts";
import { newSpace,readSpace,zoomAt,interval,atmosphere,regionAt,regionsAt,defineRegion,grow,extent,reshape } from "../src/lab/world/creation/space.ts";
import { influence,renderField } from "../src/lab/world/creation/region-field.ts";

test("a region can cross different surroundings without changing either",()=>{
  const space=newSpace();
  const box=x=>[[x,-2],[x+4,-2],[x+4,2],[x,2]].map(([x,y])=>({x,y}));
  const sample=()=>{
    const data=new Uint8ClampedArray(36);
    renderField(space,{x:0,y:0,scale:1},9,1,{width:9,height:1,data});
    return data;
  };
  const left=defineRegion(space,box(-4));
  left.appearance.base="#b76526";
  space.regions.push(left);
  const before=sample();
  space.regions.push(defineRegion(space,box(-2)));
  assert.deepEqual(sample(),before);
  const saved=readSpace(JSON.stringify(space));
  assert.deepEqual(regionsAt(saved,-1,0),[0,1]);
  assert.deepEqual(regionsAt(saved,1,0),[1]);
  assert.deepEqual(regionsAt(saved,3,0),[]);
  space.regions[1].appearance.base="#00eeff";
  assert.notDeepEqual(sample(),before);
  delete space.regions[1].appearance.base;
  assert.deepEqual(sample(),before);
});

test("stored outlines survive stale recipes, movement, resizing and repeated reloads",()=>{
  const space=newSpace();
  const growth={x:0,y:0,seed:35,radius:12,variation:60};
  const r=defineRegion(space,grow(growth));
  assert.equal(r.growth,undefined);
  const original=structuredClone(r);
  space.regions.push(original,{...r,growth,appearance:{base:"#335599"}});
  r.outline[0].x+=2;
  const load=s=>readSpace(JSON.stringify(s));
  const loaded=load(space),edited=loaded.regions[1];
  assert.deepEqual(edited.outline,r.outline);
  assert.deepEqual(regionsAt(loaded,0,0),[0,1]);
  assert.ok(reshape(edited,edited.outline,{...extent(edited.outline),x:50}));
  assert.equal(edited.growth,undefined);
  assert.deepEqual(regionsAt(loaded,0,0),[0]);
  const moved=load(loaded),second=moved.regions[1];
  assert.ok(reshape(second,second.outline,{x:50,y:4,width:20,height:12}));
  const final=load(moved);
  assert.deepEqual(final.regions[0],original);
  assert.deepEqual(final.regions[1],second);
  assert.deepEqual(final.regions[1].appearance,{base:"#335599"});
  assert.deepEqual(extent(final.regions[1].outline),{x:50,y:4,width:20,height:12});
});

test("generated regions round-trip their shape, soft edge and sparse overrides",()=>{
  const space=newSpace();
  const growth={x:3,y:12,seed:456,radius:15,variation:70};
  const r={name:"Reach",growth,outline:grow(growth),feather:50,strength:67,appearance:{tint:"#ddbb99"}};
  space.regions.push(r);
  assert.deepEqual(readSpace(JSON.stringify(space)),space);
  assert.notDeepEqual(grow({...growth,variation:10}),r.outline);
  assert.ok(influence(r,3,12)>0);
  for(const patch of [{feather:101},{strength:-1},{growth:{...growth,radius:0}}]){
    assert.throws(()=>readSpace(JSON.stringify({...space,regions:[{...r,...patch}]})));
  }
});

test("overlaps change only local properties and soft edges stay fixed in world coordinates",()=>{
  const space=newSpace();
  const outline=[[-10,-10],[10,-10],[10,10],[-10,10]].map(([x,y])=>({x,y}));
  const pixel=(x,scale=6)=>{
    const data=new Uint8ClampedArray(4);
    renderField(space,{x,y:0,scale},1,1,{width:1,height:1,data});
    return Array.from(data);
  };
  space.appearance={base:"#000000",tint:"#ffffff",texture:0};
  const r={name:"Inner",outline,appearance:{base:"#ff0000"},feather:50};
  space.regions.push(r);
  assert.deepEqual(pixel(0),[255,0,0,255]);
  const edge=pixel(8);
  assert.ok(edge[0]>0&&edge[0]<255);
  assert.deepEqual(pixel(8,25),edge);
  space.regions.push({name:"Upper",outline,appearance:{texture:0}});
  assert.deepEqual(pixel(0),[255,0,0,255]);
  space.regions[1].appearance.base="#0000ff";
  space.regions[1].strength=50;
  assert.deepEqual(pixel(0),[128,0,128,255]);
  delete r.appearance.base;
  space.appearance.base="#00ff00";
  assert.deepEqual(pixel(0),[0,128,128,255]);
  assert.deepEqual(pixel(12),[0,255,0,255]);
});

test("regions retain concave outlines, local appearance and overlap order in world units",()=>{
  const space=newSpace();
  const outline=[[0,0],[8,0],[8,8],[6,8],[6,2],[2,2],[2,8],[0,8]].map(([x,y])=>({x,y}));
  space.regions.push({name:"Inlet",outline,scale:.4,appearance:{base:"#321234",tint:"#ffaaee",texture:24}});
  assert.equal(regionAt(space,4,6),-1);
  assert.equal(regionAt(space,1,6),0);
  assert.equal(regionAt(space,7,6),0);
  space.regions.push({...space.regions[0],name:"Spur",outline:outline.map(p=>({...p,x:p.x+.5}))});
  const loaded=readSpace(JSON.stringify(space));
  assert.deepEqual(loaded,space);
  assert.equal(regionAt(loaded,1,6),1);
  loaded.source.bounded=true;loaded.source.width=8;
  assert.equal(regionAt(loaded,7,6),-1);
  for(const patch of [{name:""},{scale:0},{appearance:null},{outline:[{}, {}, {}]},{outline:outline.slice(0,2)}]){
    assert.throws(()=>readSpace(JSON.stringify({...space,regions:[{...space.regions[0],...patch}]})));
  }
});

test("new spaces persist just a solid colour while earlier textures survive loading",()=>{
  const space=newSpace();
  const pixels=s=>{
    const data=new Uint8ClampedArray(64);
    renderField(s,{x:0,y:0,scale:1},16,1,{width:16,height:1,data});
    return data;
  };
  const plain=readSpace(JSON.stringify(space));
  assert.deepEqual(plain.appearance,{base:"#101820"});
  assert.deepEqual([...pixels(plain)],Array(16).fill([16,24,32,255]).flat());
  space.appearance={base:"#101820",tint:"#70aaa2",texture:46,scale:1,detail:60};
  const previous=readSpace(JSON.stringify(space));
  assert.deepEqual(previous,space);
  assert.deepEqual(pixels(previous),pixels(space));
  assert.notDeepEqual(pixels(previous),pixels(plain));
});

test("a space keeps its extent and appearance without contents or a camera",()=>{
  const space=newSpace();
  assert.equal(space.source.bounded,false);
  space.source.width=233;
  space.appearance={base:"#a76654",tint:"#024554",texture:82};
  assert.deepEqual(readSpace(JSON.stringify(space)),space);
  assert.equal("items" in space,false);
  assert.equal("camera" in space,false);
  for(const patch of [{width:0},{height:10001},{height:1.2}]){
    assert.throws(()=>readSpace(JSON.stringify({...space,source:{...space.source,...patch}})));
  }
  for(const patch of [{base:"transparent"},{tint:"#888"},{angle:361},{texture:-1},{texture:101}]){
    assert.throws(()=>readSpace(JSON.stringify({...space,appearance:{...space.appearance,...patch}})));
  }
});

test("older spaces keep their boundaries and directional blend",()=>{
  const old={format:"emeris-world",version:1,title:"First",source:{type:"space",width:123,height:89},
    appearance:{base:"#123456",tint:"#654321",angle:214}};
  const loaded=readSpace(JSON.stringify(old));
  assert.deepEqual(loaded.source,{...old.source,bounded:true});
  assert.deepEqual(loaded.appearance,{...old.appearance,texture:0});
  assert.deepEqual(readSpace(JSON.stringify(loaded)),loaded);
});

test("zoom preserves the world position under the pointer and ruler units follow scale",()=>{
  const start={x:-51.5,y:18,scale:6};
  const sample=c=>atmosphere(c.x+120/c.scale,c.y-45/c.scale);
  for(const scale of [.02,.7,5,32,1000]){
    const c=zoomAt(start,120,45,scale);
    assert.ok(Math.abs(sample(c)-sample(start))<1e-10);
    assert.ok(interval(scale)*scale>=55&&interval(scale)*scale<=141);
    const back=zoomAt(c,120,45,start.scale);
    assert.ok(Math.hypot(back.x-start.x,back.y-start.y)<1e-9);
  }
  assert.notEqual(sample(start),sample({...start,x:0}));
});

test("a landscape reproduces the same ground without saving the camera or baking in the light",()=>{
  const doc=newPlace(128);
  doc.source.edits.push({x:15,z:20,radius:11,amount:9});
  const a=ground(doc),before=lighting(doc.light);
  const camera=homeCamera();
  camera.yaw+=.65;cameraFrame(camera,a,doc.source.scale);
  doc.light.direction+=50;
  assert.notDeepEqual(lighting(doc.light).sun,before.sun);
  const saved=readPlace(JSON.stringify(doc));
  assert.deepEqual(ground(saved),a);
  assert.ok(!("camera" in saved));
  const fresh=terrain(++saved.seed);
  assert.notEqual(fresh[0]*saved.source.height,a[0]);
  const edited=ground(saved,fresh);
  assert.ok(Math.abs(sample(edited,15,20)-fresh[20*side+15]*saved.source.height-9)<.001);
});

test("brush and camera agree on the ground, including across a tile edge",()=>{
  const camera={...homeCamera(),x:.25,z:side-.5,yaw:.8,pitch:.4};
  const flat=new Float32Array(side*side);
  for(const scale of [2,4,8]){
    const frame=cameraFrame(camera,flat,scale);
    const p=pick(frame,flat,scale,0,0);
    assert.ok(Math.hypot(p.x-camera.x,p.z-camera.z)<.01);
    assert.equal(pick(frame,flat,scale,0,1),undefined);
  }
  stamp(flat,{x:0,z:0,radius:8,amount:22});
  assert.ok(sample(flat,-1,-1)>16);
  assert.equal(sample(flat,-1,-1),sample(flat,side-1,side-1));
  assert.equal(sample(flat,0,0),22);
  stamp(flat,{x:0,z:0,radius:8,amount:-22});
  assert.equal(sample(flat,0,0),0);
});

test("landscape files validate geometry and light before replacing the current world",()=>{
  for(const change of [
    d=>d.seed=-1,d=>d.source.scale=0,d=>d.source.height=200,
    d=>d.source.edits.push({x:20,z:30,radius:0,amount:10}),
    d=>d.light.color="white",d=>d.light.elevation=-3,d=>d.light.strength=5
  ]){
    const doc=newPlace();change(doc);
    assert.throws(()=>readPlace(JSON.stringify(doc)));
  }
});

test("an open world has no preselected contents and carries each object's artwork and motion",()=>{
  const doc=blankWorld();
  assert.deepEqual(doc.items,[]);
  const drawing=stroke([{x:120,y:30},{x:240,y:90}],"#fac678",600,300);
  assert.equal(drawing.x,.3);assert.equal(drawing.y,.2);
  assert.equal(drawing.art.points[0].x*drawing.size*600,-60);
  doc.items.push(drawing,{x:.5,y:.5,size:.3,art:generateArt(808)},
    {x:0,y:1,size:.1,art:{type:"image",data:"data:image/png;base64,AA=="}},
    {x:.25,y:.5,size:.6,art:{type:"light",color:"#ffb66f"}});
  for(const p of doc.items)p.motion=[{x:0,y:0,ms:0},{x:.1,y:-.2,ms:450}];
  const loaded=readOpenWorld(JSON.stringify(doc));
  assert.deepEqual(loaded,doc);
  assert.deepEqual(generateArt(loaded.items[1].art.seed),doc.items[1].art);
  assert.notDeepEqual(generateArt(809),doc.items[1].art);
});

test("world files reject external image references, invalid strokes and broken motion",()=>{
  const doc=blankWorld();
  doc.items.push(stroke([{x:9,y:10}],"#77aaff",100,80));
  for(const change of [
    p=>p.art={type:"image",data:"https://example.com/test.jpg"},
    p=>p.art={type:"image",data:"data:image/svg+xml;base64,AA=="},
    p=>p.motion=[{x:0,y:0,ms:0},{x:.2,y:0,ms:0}],
    p=>p.art.points=[],p=>p.size=-1,p=>p.art.color="no"
  ]){
    const bad=structuredClone(doc);change(bad.items[0]);
    assert.throws(()=>readOpenWorld(JSON.stringify(bad)));
  }
});

function create(type,seed=22) {
  const book = new Book(definition(type,seed));
  book.refresh("generate");
  return book;
}
const roundTrip=doc=>readCreation(JSON.stringify(doc));
const run=(live,n)=>{for(let i=0;i<n;i++)live.step(1/60);};

test("a file-authored instrument generates, plays and becomes an editable snapshot",()=>{
  const text=readFileSync(new URL("../lab/Rain Canon.world.json",import.meta.url),"utf8");
  const doc=readCreation(text),notes=[];
  assert.ok(doc.items.length>45);
  const live=new Performance(doc,connections(doc),undefined,m=>notes.push(m));
  run(live,600);
  assert.ok(new Set(notes).size>4);
  doc.items[0].label="A persistent mark";
  assert.deepEqual(roundTrip(doc),doc);
  assert.deepEqual(readCreation(text).items[0].label,"");
});

test("a blank atlas stays empty through file load, drawing and terrain generation",()=>{
  const book=new Book(roundTrip(definition("atlas",22,true)));
  const p={x:500,y:320};
  assert.equal(book.land.land,0);
  assert.deepEqual(book.doc.kinds,[]);
  assert.deepEqual(book.doc.items,[]);
  book.paint(p,62,"land");book.refresh("coast");
  assert.ok(book.land.at(p)>book.land.sea);
  const painted=roundTrip(book.doc);
  assert.deepEqual(new Book(painted).land.heights,book.land.heights);
  book.begin();book.reseed(106);book.finish();
  assert.ok(book.land.land>10);
  assert.deepEqual(book.doc.items,[]);
  assert.deepEqual(book.doc.source.relief,painted.source.relief);
  book.step();assert.deepEqual(book.doc,painted);
  book.paint(p,44,"water");book.refresh("coast");
  assert.ok(book.land.at(p)<book.land.sea);
});

test("older Atlas files retain their terrain and inhabitants",()=>{
  const book=create("atlas");
  delete book.doc.source.base;
  const loaded=new Book(roundTrip(book.doc));
  assert.deepEqual(loaded.land.heights,book.land.heights);
  assert.deepEqual(loaded.doc.items,book.doc.items);
  loaded.doc.source.base="unknown";assert.throws(()=>roundTrip(loaded.doc));
});

test("a touch can turn deep sea into land and back without displacing distant harbours",()=>{
  const book=create("atlas",22),p={x:210,y:502};
  const harbours=book.doc.items.filter(q=>q.kind==="harbour");
  const original=structuredClone(book.doc);
  assert.ok(book.land.at(p)<book.land.sea);
  book.begin();
  book.paint(p,52,"land");
  book.paint({x:350,y:525},52,"land",p);
  book.refresh("coast");book.finish();
  assert.ok(book.land.at(p)>book.land.sea);
  assert.deepEqual(book.doc.items.filter(q=>q.kind==="harbour"),harbours);
  for(const q of book.doc.items)assert.deepEqual(issues(book.doc,book.kind(q.kind),q,book.land),[]);
  assert.deepEqual(roundTrip(book.doc),book.doc);
  book.begin();book.paint(p,52,"water");book.refresh("coast");book.finish();
  assert.ok(book.land.at(p)<book.land.sea);
  book.step();assert.ok(book.land.at(p)>book.land.sea);
  book.step();assert.deepEqual(book.doc,original);
});

test("one fast brush drag makes a continuous ridge and undoes in one step",()=>{
  const book=new Book(definition("atlas",106,true));
  book.begin();
  book.paint({x:500,y:190},30,23,{x:100,y:190});
  book.finish();
  const path=book.doc.source.relief;
  assert.equal(path.at(-1).x,500);
  assert.ok(path.length>25&&path.every((p,i)=>!i||p.x-path[i-1].x<15));
  book.step();
  assert.deepEqual(book.doc.source.relief,[]);
});

test("an empty instrument can start with just one kind",()=>{
  const book=new Book(definition("resonance",3,true));
  book.addKind();
  const notes=[];
  run(new Performance(book.doc,book.links,undefined,m=>notes.push(m)),200);
  assert.ok(notes.length>=3);
});

test("bend affects curved patterns only, and the largest valid pinned ID leaves room to generate",()=>{
  const book=create("resonance");
  book.doc.kinds.forEach(k=>k.placement="scatter");
  Object.assign(book.doc.items[0],{id:0x7fffffff,pinned:true});
  book.refresh("generate");
  const saved=roundTrip(book.doc);
  book.doc.source.bend=0;
  book.refresh("generate");
  assert.deepEqual(book.doc.items,saved.items);
});

test("seeds reproduce each complete world and obey constraints at generation",()=>{
  for(const type of ["atlas","resonance"]){
    const layouts = new Set();
    for(const seed of [0,1,22,106,1250,0xffffffff]){
      const book = create(type,seed),{doc,land}=book;
      const a=structuredClone(doc);
      generate(doc,land);
      assert.deepEqual(doc,a);
      assert.deepEqual(roundTrip(doc),a);
      assert.ok(doc.items.length>=30);
      for (const p of doc.items)assert.deepEqual(issues(doc,book.kind(p.kind),p,land),[]);
      layouts.add(JSON.stringify(doc.items.map(p=>[p.x,p.y])));
    }
    assert.equal(layouts.size,6);
  }
});

test("painting a seamount changes the actual placement field. Pins survive unsuitable terrain and a reroll",()=>{
  const doc=definition("atlas",72,true);
  doc.kinds.push(makeKind("atlas","reef",{placement:"summit",count:6,spacing:24}));
  doc.source.sea=85;
  const book=new Book(doc);
  book.refresh("generate");
  const low = {x:500,y:320};
  book.begin();
  book.paint(low,158,60);book.paint(low,158,60);
  book.finish();
  assert.equal(book.land.at(low),100);
  assert.ok(doc.items.length>0);
  const p=book.place(doc.kinds[0],low);
  const original=structuredClone(doc);
  book.begin();book.paint(low,158,-60);book.paint(low,158,-60);book.paint(low,158,-60);
  book.reseed(25);book.finish();
  assert.deepEqual(book.get(p.id),p);
  assert.ok(issues(doc,doc.kinds[0],p,book.land).includes("outside zone"));
  assert.equal(doc.items.length,1);
  book.step();assert.deepEqual(book.doc,original);
  book.step(true);assert.equal(book.doc.seed,25);
});

test("impossible conditions give honest shortfalls, and removing a parent clears dependent rules",()=>{
  const doc=definition("atlas",18,true);
  doc.kinds.push(makeKind("atlas","home",{count:0}),
    makeKind("atlas","flock",{count:18,action:"seek",target:"home",distance:40,spacing:30}));
  const book=new Book(doc);
  book.refresh("generate");assert.equal(doc.items.length,0);
  book.place(doc.kinds[0],{x:500,y:320});book.refresh("generate");
  assert.ok(doc.items.length>1 && doc.items.length<19);
  const flock=doc.items.find(p=>p.kind==="flock");
  assert.equal(nearest(doc.items,"home",flock).kind,"home");
  doc.kinds[1].rule="apart";book.refresh("generate");
  for(const p of doc.items.slice(1))assert.deepEqual(issues(doc,doc.kinds[1],p,book.land),[]);
  book.removeKind("home");
  assert.equal(doc.kinds[0].target,"");
  assert.equal(doc.kinds[0].action,"still");
  assert.deepEqual(roundTrip(doc),doc);
});

test("changing a family's drawing leaves other items alone. Copying creates independent artwork",()=>{
  const book=create("atlas");
  const copy=book.addKind(book.kind("orchard"));
  copy.stamp[0]="111111111";
  assert.notEqual(book.kind("orchard").stamp[0],copy.stamp[0]);
  const original=structuredClone(book.doc.items);
  copy.color="#ffaaaa";copy.mark="stamp";book.refresh();
  assert.deepEqual(book.doc.items,original);
  book.begin();book.removeKind(copy.id);book.cancel();
  assert.deepEqual(roundTrip(book.doc).items,original);
});

test("a file can specify only the definition or preserve the exact hand-edited result",()=>{
  const book=create("resonance");
  const bare=structuredClone(book.doc);delete bare.items;
  assert.deepEqual(roundTrip(bare),book.doc);
  bare.items=[];
  assert.deepEqual(roundTrip(bare).items,[]);
  const edited=structuredClone(book.doc);
  edited.items[0].x=104;
  assert.equal(roundTrip(edited).items[0].x,104);
  for(const corrupt of [
    d=>d.source.bpm=0,d=>d.source.wires=[{a:1,b:2,on:true}],
    d=>d.items[1].id=d.items[0].id,d=>d.items[0].kind="unknown",d=>d.items[0].x=-1,
    d=>d.kinds[0].target=d.kinds[1].id,d=>d.kinds[0].color="red",
    d=>d.kinds[1].stamp[0]="",d=>d.kinds[0].count=1000,d=>d.seed=0x100000000,
    d=>d.kinds[0].action="seek",d=>d.version=9
  ]){
    const bad=structuredClone(edited);corrupt(bad);assert.throws(()=>roundTrip(bad));
  }
});

test("manual connections and cuts persist across seeds and release cleanly",()=>{
  const book=create("resonance");
  const {doc}=book;
  const [i,j]=book.links[0],a=doc.items[i],b=doc.items[j];
  const joined=()=>book.links.some(([u,v])=>[doc.items[u],doc.items[v]].includes(a)&&[doc.items[u],doc.items[v]].includes(b));
  book.join(a,b);assert.ok(!joined()&&a.pinned&&b.pinned);
  book.reseed(82);assert.ok(!joined());
  book.join(a,b);book.reseed(83);assert.ok(joined());
  assert.deepEqual(roundTrip(doc),doc);
  book.pin(b,false);assert.deepEqual(doc.source.wires,[]);
  book.join(a,b);book.remove(a.id);assert.deepEqual(doc.source.wires,[]);
});

test("position sets pitch, clock phase and travel. A bell stops a pulse, an echo relays it",()=>{
  const d=definition("resonance",1,true);
  Object.assign(d.source,{network:"mesh",bpm:60,reach:100});
  for(const [i,action] of ["clock","bell","bell"].entries()){
    d.kinds.push(makeKind("resonance","voice"+i,{count:1,action}));
    d.items.push(instance("voice"+i,i+1,{x:20+i*85,y:320-i*20}));
  }
  assert.equal(offset(20,4),0);
  assert.equal(offset(500,4),8);
  assert.ok(pitch(d.source,50)>pitch(d.source,610));
  const notes=[];
  let live=new Performance(d,connections(d),undefined,n=>notes.push(n));
  run(live,50);assert.equal(notes.length,2);assert.equal(live.hit[2],-100);
  d.kinds[1].action="echo";
  live=new Performance(d,connections(d));
  run(live,12);assert.equal(live.hit[1],-100);
  run(live,38);assert.ok(live.hit[2]>live.hit[1]);
  d.items[0].x=500;
  live=new Performance(d,connections(d));run(live,100);
  assert.equal(live.hit[0],-100);run(live,40);assert.ok(live.hit[0]>=2);
});

test("Atlas preview moves on the authored surface without changing the source. Fixed steps replay",()=>{
  const book=create("atlas",22);
  const data=JSON.stringify(book.doc);
  const play=()=>{const live=new Performance(book.doc,book.links,book.land);run(live,180);return live.items;};
  const positions=play();
  assert.deepEqual(positions,play());assert.equal(JSON.stringify(book.doc),data);
  assert.notDeepEqual(positions,book.doc.items);
  for(const p of positions)assert.ok(inZone(book.kind(p.kind),p,book.land));
});

test("conflicting edits never overwrite another window's local draft",()=>{
  const data=new Map();
  globalThis.localStorage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
  try {
    const a=new LocalWorld("a"),b=new LocalWorld("a"),doc=definition("atlas",1,true);
    a.store(doc);const other=b.load();
    doc.title="Elsewhere";a.store(doc);
    other.title="Local";
    assert.match(b.store(other),/Another window/);
    assert.equal(a.load().title,doc.title);
  }finally{delete globalThis.localStorage;}
});
