import test from "node:test";
import assert from "node:assert/strict";
import { build } from "vite";
import { blank,width,height,History,connect,distribute } from "../src/lab/world/composition.ts";
import { Surface } from "../src/lab/world/surface.ts";
import { initialCount,readDraft } from "../src/lab/world/draft.ts";

test("a brief is optional, portable and only sizes a new distribution",()=>{
  assert.deepEqual(readDraft(null),{});
  assert.equal(initialCount({}),96);
  const draft={title:"The deep",genre:"Exploration",camera:"Isometric",play:"Single player",scale:"Room",idea:"Lost railways"};
  assert.deepEqual(readDraft(JSON.stringify(draft)),draft);
  assert.deepEqual(["Room","Level","Region","World"].map(scale=>initialCount({scale})),[12,36,96,192]);
  assert.throws(()=>readDraft('{"scale":"unknown"}'));
  assert.throws(()=>readDraft('{"idea":42}'));
  assert.throws(()=>readDraft('[]'));
});

test("the canvas builds without linked games or example modules",async()=>{
  const {output}=await build({configFile:false,logLevel:"error",build:{write:false,
    rollupOptions:{input:"src/lab/world/studio.ts",preserveEntrySignatures:"strict",external:["./view"]}}});
  const modules=output.filter(c=>c.type==="chunk").flatMap(c=>c.moduleIds);
  assert.ok(modules.some(id=>id.endsWith("/composition.ts")));
  assert.ok(!modules.some(id=>id.includes("/games/")||id.endsWith("/src/lab/world/view.ts")));
});

test("canvas starts empty and all distributions repeat across independent sessions",()=>{
  assert.deepEqual(distribute(blank()),[]);
  for(const pattern of ["even","scatter","clusters"]){
    const r={...blank(),count:320,pattern,field:true,seed:0xffffffff};
    const sites=distribute(r);
    assert.equal(sites.length,320);
    assert.ok(sites.every(p=>p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height&&p.value>=0&&p.value<=1));
    assert.deepEqual(distribute(structuredClone(r)),sites);
    assert.notDeepEqual(distribute({...r,seed:0}),sites);
  }
});

test("pull favours higher values and seed changes keep manual edits intact",()=>{
  const r={...blank(),count:200,anchors:[{x:50,y:30}],moves:{2:{x:62,y:71}},removed:[4]};
  const low=distribute(r),high=distribute({...r,field:true,pull:100});
  assert.deepEqual(low,distribute({...r,field:true,pull:0}));
  const sum=sites=>sites.reduce((n,p)=>n+p.value,0);
  assert.ok(sum(high)>sum(low)+12);
  for(const sites of [low,high,distribute({...r,seed:23})]){
    assert.deepEqual(sites.filter(p=>p.manual).map(({x,y})=>[x,y]),[[50,30],[62,71]]);
    assert.ok(!sites.some(p=>p.id===4));
  }
});

test("links are unique, local rules respect reach and trees span coincident points",()=>{
  const sites=[{x:0,y:0},{x:0,y:0},{x:8,y:0},{x:20,y:0}];
  for(const mode of ["neighbours","mesh"]){
    const links=connect(sites,mode,9);
    assert.ok(links.every(([a,b])=>a!==b&&Math.abs(sites[a].x-sites[b].x)<=9));
    assert.equal(new Set(links.map(([a,b])=>[a,b].sort().join())).size,links.length);
  }
  const tree=connect(sites,"tree",0);
  assert.equal(tree.length,sites.length-1);
  assert.equal(new Set(tree.flat()).size,sites.length);
});

test("undo restores placed points and a new edit drops the redo branch",()=>{
  const h=new History();
  h.checkpoint();h.current.anchors.push({x:1,y:2});
  h.checkpoint();h.current.anchors[0].x=11;
  h.step();assert.equal(h.current.anchors[0].x,1);
  h.step(true);assert.equal(h.current.anchors[0].x,11);
  h.step();h.checkpoint();h.current.count=4;
  assert.equal(h.future.length,0);
});

test("picking and cursor-centred zoom share a stable logical plane",()=>{
  const s=new Surface({clientWidth:990,clientHeight:620});
  const anchor=s.point(333,222);
  s.update({...blank(),anchors:[anchor]});
  s.magnify(2,333,222);
  assert.equal(s.hit(s.point(333,222)),-1);
  s.pan(20,10);
  assert.equal(s.hit(s.point(353,232)),-1);
  s.fit();assert.equal(s.hit(s.point(333,222)),-1);
});
