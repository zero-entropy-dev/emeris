import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { mkdtemp, mkdir, writeFile, readFile, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { catalogue, project } from "./projects.mjs";
import { Camera } from "../src/lab/world/camera.ts";
import { Comparison,parseSeed } from "../src/lab/world/session.ts";
import { odds } from "../src/lab/world/rewards.ts";
import { commit, labStore } from "./lab-store.mjs";
import { nextBlock, nextNote, saveShortcut } from "../src/lab/music/shortcuts.ts";
import { arrangeRows, cleanState, neutralLayer } from "../src/lab/music/model.ts";
import { presetsFor, presetInfo, presetNotes } from "../src/lab/music/presets.ts";
import { bakeTrack } from "../src/lab/music/bake.ts";
import { songSpan,changeSongBars } from "../src/lab/music/song-length.ts";
import { LabPlayer } from "../src/lab/music/player.ts";
import { playbackFrames } from "../src/lab/visibility.ts";
import { LabStore } from "../src/lab/music/store.ts";
import { detachPlacement } from "../src/lab/music/pattern-length.ts";
import { pitchGuide,sharedTones } from "../src/lab/music/theory.ts";
import { rollLayout } from "../src/lab/music/roll-layout.ts";
import { mergeKit, removeHits } from "../src/lab/music/kit.ts";
import { bindNotes } from "../src/lab/music/roll-input.ts";
import { bindRanges, rangeAt } from "../src/lab/music/ranges.ts";
import { bindRuler } from "../src/lab/music/roll-ruler.ts";
import { drawPatternRoll } from "../src/lab/music/roll-render.ts";
import { createWorld,serialize,deserialize } from "../src/sim/world.ts";
import { start,localHub } from "./hub-api.mjs";
import { observatory } from "./observatory.mjs";
import { activityPath, calendar, fileDates } from "./observatory-activity.mjs";
import { scan } from "./recovery.mjs";
import { EventEmitter } from "node:events";

test("Play only succeeds for a matching game server, including early launcher exits",async()=>{
  const game={key:"test",root:"C:/sample",port:5188};
  const spawn=()=>{
    const child=Object.assign(new EventEmitter(),{stderr:new Readable({read(){this.push(null);}}),unref(){}});
    queueMicrotask(()=>child.emit("exit",0));
    return child;
  };
  const fail=await start(game,spawn,async()=>false);
  assert.equal(fail.ok,false);
  const ready=await start(game,spawn,async(url,key,root)=>url==="http://127.0.0.1:5188/"&&key===game.key&&root===game.root);
  assert.equal(ready.ok,true);
});

const temp=()=>mkdtemp(join(tmpdir(),"emeris-test-"));
const save=(dir,id,value)=>writeFile(join(dir,id+".json"),JSON.stringify(value));
const track=(id,key=1)=>({version:1,track:id,key,seed:"one",edits:{layers:{}},markers:[]});
const disk=async(dir,id)=>JSON.parse(await readFile(join(dir,id+".json"),"utf8"));

test("explicit metadata, literal fallback, bad launchers and duplicate identities",async()=>{
  const root=await temp(),games=join(root,"games");
  async function fixture(dir,source,meta){
    await mkdir(join(dir,"scripts"),{recursive:true});
    await writeFile(join(dir,"scripts","run.mjs"),source);
    if(meta){
      await mkdir(join(dir,".emeris"));
      await save(join(dir,".emeris"),"project",meta);
    }
  }
  const meta={schema:1,key:"demo",title:"Demo",port:5180};
  await fixture(root,"throw Error()",meta);
  const old=join(games,"old");
  await fixture(old,'runDev({port: 5173,key: "old",title:"Old"})',{schema:1,engineMode:"linked"});
  assert.equal(project(old).legacy,true);
  await fixture(join(games,"broken"),'runDev({port: 5000+2,key:"x",title:"X"})');
  await fixture(join(games,"invalid"),"",{...meta,port:70000});
  await fixture(join(games,"another"),"",meta);
  const result=catalogue(root,games);
  assert.deepEqual(result.games.map(x=>x.key),["old"]);
  assert.equal(result.issues.length,3);
  assert.ok(result.issues.some(s=>s.includes("Duplicate")));
});

function client(dir){
  let handler;
  labStore({roots:{test:dir}}).configureServer({config:{root:dir},middlewares:{use:(_path,fn)=>handler=fn}});
  const drafts=new Map();
  globalThis.localStorage={get length(){return drafts.size;},key:i=>[...drafts.keys()][i],getItem:k=>drafts.get(k)??null,setItem:(k,v)=>drafts.set(k,v),removeItem:k=>drafts.delete(k)};
  globalThis.fetch=async(url,options={})=>{
    let result;
    const req=Readable.from(options.body?[Buffer.from(options.body)]:[]);
    req.method=options.method??"GET";req.url=url.slice("/__lab".length);
    await handler(req,{setHeader(){},end(body){result=new Response(body,{status:this.statusCode});}});
    return result;
  };
  return new LabStore("test",()=>{},{tracks:[{id:"a"},{id:"b"}]});
}

test("Observatory keeps local file dates across changes, deduplicates observations and excludes private records",async()=>{
  const folder=await mkdtemp(join(tmpdir(),"emeris-file-dates-"));
  const today="2026-12-14";
  const retain=fileDates(folder,"emeris");
  await retain([["src/a.ts","2026-12-11"]],today);
  const files=await fileDates(folder,"emeris")([["src/a.ts",today],["src/a.ts","2026-12-11"]],today);
  assert.equal(files.length,2);
  const observations={
    "2026-12-11":{"src/a.ts":false,"src/b.ts":true,"research/private.md":false},
    "2026-12-12":{"../private.md":false,".env":false,"app/build/index.html":false},
    "2026-12-15":{"src/c.ts":false}
  };
  const versions=[{kind:"release",date:"2026-12-13"},{kind:"now",date:today}];
  const days=calendar({id:"emeris",today,files,observations,versions,history:[
    {date:"2026-12-07",body:"Launch"}, {date:"",body:"Undated"}, {date:"2026-02-31",body:"Invalid"}
  ]});
  assert.deepEqual(days.map(x=>x.d),["2026-12-07","2026-12-11","2026-12-13",today]);
  assert.deepEqual(days[1].seen,["src/a.ts"]);
  assert.deepEqual(days[1].estimated,["src/b.ts"]);
  assert.deepEqual(days[2].commits,[0]);
  assert.deepEqual(days[3].commits,[]);
  assert.deepEqual(days[3].estimated,["src/a.ts"]);
  assert.equal(activityPath("asterion","lab-data/asterion/salt-road-v2.json"),true);
  assert.equal(activityPath("asterion","lab-data/asterion/.pending-restore.json"),false);
  assert.equal(activityPath("waymark","tools/devlog/devlog.html"),false);
});

test("Observatory reads only selected records and separates undated work from milestones",async()=>{
  const root=await mkdtemp(join(tmpdir(),"emeris-observatory-"));
  const engine=join(root,"emeris"),game=join(root,"games","waymark");
  await mkdir(engine);await mkdir(join(game,"tools","devlog"),{recursive:true});
  const serve=observatory(engine);
  async function read(url="/",method="GET",site="same-origin",etag){
    const response={headers:{},setHeader(name,value){this.headers[name]=value;},
      writeHead(status){this.status=status;},end(data){this.body=String(data);}};
    await serve({method,url,headers:{"sec-fetch-site":site,"if-none-match":etag}},response);
    return response;
  }
  await writeFile(join(engine,"HISTORY.md"),"- New work\n- **2026-05-02:** Detail\n| **0.1.0 — 2026-04-01** | First |");
  await writeFile(join(engine,"PLAN.md"),"## Next work\n\n### First\nFocus\n### Other work\nLater");
  await writeFile(join(game,"CHANGELOG.md"),"## Pace\n### 2026-04-09\n- Walk\n## Shipped\n- **0.2** (2026-04-05) — Start");
  await writeFile(join(game,"tools","devlog","devlog.html"),"snapshot");
  const [emeris,waymark,asterion]=JSON.parse((await read()).body);
  assert.deepEqual(emeris.history.map(item=>item.date),["","2026-05-02","2026-04-01"]);
  assert.equal(emeris.focus,"### First\nFocus");
  assert.deepEqual(waymark.history.map(item=>item.label),["Day log","v0.2"]);
  assert.equal(waymark.history[0].body,"- Walk");
  assert.equal(asterion.history.length,0);
  assert.ok(asterion.missing.includes("docs/roadmap.md"));
  const frame=await read("/waymark");
  assert.equal(frame.body,"snapshot");
  assert.match(frame.headers["Content-Security-Policy"],/sandbox allow-scripts;/);
  assert.equal((await read("/../PLAN.md")).status,404);
  assert.equal((await read("/","POST")).status,405);
  assert.equal((await read("/","GET","cross-site")).status,403);
  assert.equal((await read("/log/unknown")).status,404);

  // The current atlas and dated notes work even without a Git checkout.
  await mkdir(join(engine,"src"));
  await writeFile(join(engine,"src","one.ts"),'import { two } from "./two";\nexport function one(){return two()}');
  await writeFile(join(engine,"src","two.ts"),"export function two(){return 2}");
  const indexed=await read("/log/emeris");
  const log=JSON.parse(indexed.body);
  assert.equal(log.versions.at(-1).files,2);
  assert.deepEqual(log.days.filter(d=>d.e.length).map(d=>d.d),["2026-04-01","2026-05-02"]);
  assert.deepEqual(log.recent,["New work"]);
  assert.deepEqual(log.outlines["src/one.ts"].links["src/two.ts"],["import",1]);
  assert.deepEqual(log.outlines["src/one.ts"].methods,[["one",2,1]]);
  assert.equal((await read("/log/emeris","GET","same-origin",indexed.headers.ETag)).status,304);
  await writeFile(join(engine,"src","one.css"),"body{}");
  const changed=await read("/log/emeris","GET","same-origin",indexed.headers.ETag);
  assert.equal(changed.status,200);
  assert.ok(JSON.parse(changed.body).days.some(d=>d.estimated.includes("src/one.css")));
  assert.equal(JSON.parse(changed.body).versions.at(-1).files,2);
  await writeFile(join(engine,"src","two.ts"),"export function changed(){return 3}");
  assert.match((await read("/log/emeris","GET","same-origin",indexed.headers.ETag)).body,/changed/);

  await mkdir(join(game,"docs"));
  await mkdir(join(game,"core"));
  await writeFile(join(game,"docs","releases.md"),"## Daily log\n### 2026-04-02\n- Began");
  await writeFile(join(game,"project.godot"),'[autoload]\nPlayer="*res://core/player.gd"');
  await writeFile(join(game,"core","player.gd"),"signal moved");
  await writeFile(join(game,"core","scene.gd"),"func walk():\n    Player.move()");
  const gd=JSON.parse((await read("/log/waymark")).body);
  assert.deepEqual(gd.days.filter(d=>d.e.length).map(day=>day.d),["2026-04-02","2026-04-05","2026-04-09"]);
  assert.equal(gd.outlines["core/scene.gd"].links["core/player.gd"][1],2);
  assert.equal(gd.outlines["core/player.gd"].signals[0][0],"moved");
});

test("hub accepts local reads and same-origin commands only",()=>{
  const host="127.0.0.1:5170";
  function allowed(method,origin,address=host){
    let ok=false;
    localHub({method,headers:{host:address,origin}},{end(){}},()=>ok=true);
    return ok;
  }
  assert.ok(allowed("GET"));
  assert.ok(allowed("POST","http://"+host));
  assert.ok(!allowed("POST","http://127.0.0.1:5173"));
  assert.ok(!allowed("POST"));
  assert.ok(!allowed("GET",undefined,"example.invalid"));
});

test("capture refuses a pending Set rollback until Music Lab recovers",async()=>{
  const dir=await temp(),store=client(dir),prefix="games/test/lab-data/test/";
  await save(dir,"a",track("a",2));
  await save(dir,".pending-restore",{before:{a:track("a")},writes:{a:track("a",2)}});
  assert.throws(()=>scan(dir,prefix),/Unfinished Music Lab/);
  await store.load("a");
  const copy=scan(dir,prefix);
  assert.deepEqual(JSON.parse(Buffer.from(copy[prefix+"a.json"],"base64").toString()),track("a"));
});

test("track loading distinguishes absent, unreadable and invalid files",async()=>{
  const dir=await temp(),store=client(dir);
  assert.equal((await store.load("a")).data,undefined);
  await writeFile(join(dir,"a.json"),"{");
  await assert.rejects(store.load("a"),/Could not read/);
  await save(dir,"a",track("b"));
  await assert.rejects(store.load("a"),/Invalid track/);
});

test("drafts preserve timing and row modes and survive newer disk revisions",async()=>{
  const dir=await temp(),store=client(dir);
  await save(dir,"a",track("a"));
  await store.load("a");
  for(const change of [{bar:2},{patterned:true},{drumsFree:true}]){
    store.draft({...track("a"),...change});
    assert.equal((await store.load("a")).dirty,true);
  }
  store.draft({...track("a",2),updated:"2026-01-01"});
  await save(dir,"a",{...track("a",3),updated:"2026-02-01"});
  assert.equal((await store.load("a")).data.key,2);
  assert.equal((await disk(dir,"a")).key,3);
});

test("restore backs up disk and drafts, resets missing tracks and supports undo",async()=>{
  const dir=await temp(),store=client(dir);
  await save(dir,"a",track("a"));await save(dir,"b",track("b"));
  await save(dir,"set-1",{kind:"set",tracks:{a:track("a",4)}});
  await store.load("a");store.draft(track("a",2));
  await store.restoreSet("set-1");
  assert.equal((await disk(dir,"a")).key,4);
  assert.equal(await disk(dir,"b"),null);
  const sets=await store.sets();
  const previous=sets.find(s=>s.name==="Before restore");
  assert.equal((await store.readSet(previous.id)).a.key,1);
  await store.restoreSet(sets.find(s=>s.id.endsWith("-drafts")).id);
  assert.equal((await disk(dir,"a")).key,2);
  assert.equal((await disk(dir,"b")).key,1);
  await store.saveSet("Recovered");
  assert.ok((await store.sets()).some(s=>s.name==="Recovered"));
});
test("named sets stay separate from reversible archives and legacy recovery files",async()=>{
  const dir=await temp(),store=client(dir);
  await save(dir,"a",track("a"));
  const legacy={kind:"set",name:"Before phrasing · 12 Dec",tracks:{a:track("a")}};
  await save(dir,"set-1",legacy);
  await save(dir,"set-1-drafts-xyz",{...legacy,name:"Old + browser edits"});
  await save(dir,"set-2",{...legacy,name:"Before sunrise"});
  await assert.rejects(store.saveSet("   "),/name/);
  await store.saveSet("My mix");
  await assert.rejects(store.saveSet(" my MIX "),/Update/);
  const sets=await store.sets(),id=sets.find(s=>s.name==="My mix").id;
  assert.equal(sets.filter(s=>s.group==="saved").length,2);
  assert.equal(sets.filter(s=>s.group==="recovery").length,2);
  await assert.rejects(store.archiveSet("set-1",true));
  await assert.rejects(store.saveSet("New","set-1"));
  const saved=await disk(dir,id);
  await store.archiveSet(id,true);
  assert.equal((await store.sets()).find(s=>s.id===id).group,"archive");
  await assert.rejects(store.saveSet("My mix",id));
  await assert.rejects(store.saveSet("My mix"),/Archive/);
  await store.archiveSet(id,false);
  assert.deepEqual(await disk(dir,id),saved);
  await save(dir,"a",track("a",2));
  await store.saveSet("My mix",id);
  assert.equal((await disk(dir,id)).tracks.a.key,2);
  assert.equal((await store.sets()).length,4);
  assert.deepEqual(await disk(dir,"set-1"),legacy);
});

test("Listen reads saved tracks only, leaving drafts and missing tracks alone",async()=>{
  const dir=await temp(),store=client(dir);
  const mix={kind:"set",name:"Night",tracks:{a:track("a",4)}};
  await save(dir,"set-1",mix);
  await save(dir,"set-2",{...mix,group:"archive"});
  await save(dir,"recovery-1",{...mix,group:"recovery"});
  await save(dir,"a",track("a"));await save(dir,"b",track("b"));
  await store.load("a");store.draft(track("a",2));
  const choices=await store.listeningSets();
  assert.deepEqual(choices.map(s=>s.id),["set-1"]);
  const snapshot=await store.readSet(choices[0]);
  assert.equal(snapshot.a.key,4);
  assert.equal(snapshot.b,undefined);
  assert.equal((await store.load("a")).data.key,2);
  await store.archiveSet(choices[0],true);
  assert.deepEqual(await store.listeningSets(),[]);
});

test("matching browser and restore recovery points are reused",async()=>{
  const dir=await temp(),store=client(dir),beforeSet="set-20261212130000";
  await save(dir,beforeSet,{kind:"set",name:"Before arrangement · 12 Dec",tracks:{a:track("a",2)}});
  await save(dir,"a",{...track("a"),beforeSet});
  store.draft(track("a",3));
  await store.unsaved();await store.unsaved();
  const sets=await store.sets();
  assert.equal(sets.length,2);
  assert.ok(sets.every(s=>s.group==="recovery"));
  const snapshot=sets.find(s=>s.id.startsWith("recovery-"));
  assert.equal((await store.readSet(snapshot.id)).a.key,3);
  await store.restoreSet(beforeSet);
  await store.restoreSet(beforeSet);
  const n=(await store.sets()).length;
  await store.restoreSet(beforeSet);
  assert.equal((await store.sets()).length,n);
});

test("track save requires the dedicated shortcut, leaving plain S for solo",()=>{
  const key={key:"s",ctrlKey:false,metaKey:false,shiftKey:false,altKey:false};
  assert.equal(saveShortcut(key),false);
  assert.equal(saveShortcut({...key,ctrlKey:true}),true);
  assert.equal(saveShortcut({...key,metaKey:true,key:"S"}),true);
  assert.equal(saveShortcut({...key,ctrlKey:true,shiftKey:true}),false);
  assert.equal(saveShortcut({...key,ctrlKey:true,altKey:true}),false);
  assert.equal(saveShortcut({...key,ctrlKey:true,key:"z"}),false);
});

test("unique placements retain trims and hidden notes without editing their siblings",()=>{
  const original={id:"a",name:"Call",length:4,notes:[{pitch:60,fadeIn:.25}],tail:[{pitch:64}]};
  const clip={id:"second",pattern:"a",at:5,length:2,trim:2};
  const row={patterns:[original],clips:[{...clip,id:"first",at:0},clip]};
  const copy=detachPlacement(row,clip,"b");
  assert.deepEqual(clip,{id:"second",pattern:"b",at:5,length:2,trim:2});
  assert.equal(row.clips[0].pattern,"a");assert.deepEqual(copy.notes,original.notes);
  copy.notes[0].pitch++;copy.tail.length=0;
  assert.equal(original.notes[0].pitch,60);assert.equal(original.tail.length,1);
  assert.equal(detachPlacement(row,clip,"c"),undefined);
});
test("roll guidance follows sounding pitch and limits backing cues to this placement",()=>{
  const scale=[0,2,3,5,7,8,10];
  assert.equal(pitchGuide(60,2,62,scale).home,true);
  assert.equal(pitchGuide(61,2,62,scale).inScale,false);
  assert.equal(pitchGuide(62,-2,62,scale).label,"C4");
  assert.equal(pitchGuide(62,-2,62,scale).octave,true);
  const notes=[1,3.5,7,9].map(time=>({time,duration:1,volume:.5,pitch:50}));
  assert.deepEqual(sharedTones(notes,4,4,-2,2),[{start:0,end:1.5,pc:0},{start:3,end:4,pc:0}]);
});
class Surface extends EventTarget {
  style={};
  getBoundingClientRect(){return {left:-73,top:31};}
  setPointerCapture(){}
  focus(){}
  pointer(type,x,y=0){
    this.dispatchEvent(Object.assign(new Event(type),{button:0,clientX:x-73,clientY:y+31,pointerId:1}));
  }
}
const rollOptions={voices:[],kit:false,pitched:true,len:4,beat:.5,unit:.125,peak:1,dockWidth:840,room:420};

test("clips extend the song and the final section, with optional empty bars and tempo applied once",()=>{
  const perf={seconds:9.2,bar:2,beats:4,notes:[],sections:[{name:"Ending",from:6,until:9.2}]};
  const block={id:"one",pattern:"a",at:8,length:4};
  const row={patterns:[{id:"a",name:"Bass",length:4,notes:[]}],clips:[block]};
  const state=cleanState({version:1,edits:{tempo:1.5,patterns:{bass:row},layers:{}}},"a","s",62);
  const edits=state.edits,span=()=>songSpan(perf,edits);
  assert.equal(span().bars,6);
  assert.equal(bakeTrack({},perf,state).seconds,8);
  assert.equal(bakeTrack({},perf,state).sections[0].until,8);
  assert.equal(perf.sections[0].until,9.2);
  edits.songBars=changeSongBars(span(),perf.bar,4);
  assert.equal(span().seconds,20);
  assert.equal(cleanState(JSON.parse(JSON.stringify(state)),"a","s",62).edits.songBars,10);
  edits.songBars=changeSongBars(span(),perf.bar,-4);
  assert.equal(span().seconds,12);
  const clips=edits.patterns.bass.clips;
  clips.push(nextBlock(edits.patterns.bass,clips[0],Infinity,"two"));
  assert.equal(span().seconds,16);
  edits.songBars=changeSongBars(span(),perf.bar,-4);
  assert.equal(span().seconds,16);
  clips.length=0;
  assert.equal(span().seconds,9.2);
});

test("hidden music views sleep while audio advances, then repaint once at the audible beat",t=>{
  const doc=new EventTarget(),pending=new Map(),draws=[];
  let resize,shown=true,id=0;
  const root={getClientRects:()=>shown?[{}]:[]};
  const globals={
    document:doc,
    ResizeObserver:class{
      constructor(fn){resize=fn;}
      observe(node){assert.equal(node,root);}
      disconnect(){resize=undefined;}
    },
    requestAnimationFrame:fn=>{pending.set(++id,fn);return id;},
    cancelAnimationFrame:key=>pending.delete(key)
  };
  for(const [key,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key];});
    Object.defineProperty(globalThis,key,{value,configurable:true});
  }
  const player=new LabPlayer({},()=>frames.refresh());
  const frames=playbackFrames(root,()=>player.playing,()=>draws.push(player.position()));
  player.load({seconds:60,bar:2,beats:4,notes:[],sections:[]});
  assert.equal(pending.size,0);
  player.context={currentTime:10};
  player.running=true;
  player.begin(0,10,false);
  frames.refresh();frames.refresh();
  assert.equal(pending.size,1);
  const [[key,draw]]=pending;
  pending.delete(key);player.context.currentTime=11;draw();
  assert.equal(draws.at(-1),1);
  assert.equal(pending.size,1);
  shown=false;resize();
  assert.equal(pending.size,0);
  const before=draws.length;
  player.context.currentTime=24;
  frames.refresh();
  doc.hidden=true;doc.dispatchEvent(new Event("visibilitychange"));
  shown=true;resize();
  assert.equal(draws.length,before);
  doc.hidden=false;doc.dispatchEvent(new Event("visibilitychange"));resize();
  assert.equal(draws.length,before+1);
  assert.equal(draws.at(-1),14);
  assert.equal(pending.size,1);
  doc.hidden=true;doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(pending.size,0);
  player.context.currentTime=73;
  player.tick();
  assert.equal(player.playing,false);
  doc.hidden=false;doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(draws.at(-1),0);
  assert.equal(pending.size,0);
  player.starting=true;frames.refresh();
  assert.equal(pending.size,1);
  frames.dispose();frames.refresh();
  assert.equal(pending.size,0);
  assert.equal(resize,undefined);
});

test("an in-place BPM change keeps the transport on the same beat",()=>{
  const player=new LabPlayer({},()=>{});
  const {edits}=cleanState({version:1,edits:{layers:{}}},"a","s",62);
  player.load({seconds:100,bar:2,beats:4,notes:[],sections:[]});
  player.setEdits(edits,false);
  player.context={currentTime:20};
  player.running=true;
  player.begin(10,10,false);
  assert.equal(player.position(),20);
  edits.tempo=1.5;
  player.setEdits(edits,false);
  assert.equal(player.position(),20);
  player.context.currentTime+=2;
  assert.equal(player.position(),23);
  edits.tempo=.5;
  player.setEdits(edits,false);
  player.context.currentTime+=2;
  assert.equal(player.position(),24);
});

test("slider presses inside the thumb take effect immediately and settle once",t=>{
  for(const [width,knob,min,max] of [[96,12,50,160],[180,9,0,200],[54,10,0,200],[250,0,0,60]]){
    const at=x=>rangeAt(x,width,knob,min,max);
    assert.equal(at(-10),min);
    assert.equal(at(width+10),max);
    assert.equal(at(width/2),(min+max)/2);
    assert.ok(at(width/2-1)<at(width/2)&&at(width/2+1)>at(width/2));
  }
  class Range extends Surface {
    type="range";min="0";max="100";isConnected=true;
    value="50";style={getPropertyValue:()=>"",setProperty(){}};
    set valueAsNumber(n){this.value=String(Math.round(n));}
    get valueAsNumber(){return Number(this.value);}
    getBoundingClientRect(){return {left:20,width:112};}
  }
  const range=new Range(),seen=[];
  const old=Object.getOwnPropertyDescriptors(globalThis);
  for(const [key,value] of Object.entries({HTMLInputElement:Range,getComputedStyle:()=>({getPropertyValue:()=>"12px"})})){
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(old[key])Object.defineProperty(globalThis,key,old[key]);else delete globalThis[key];});
  }
  bindRanges(range);
  for(const name of ["input","change"])range.addEventListener(name,()=>seen.push([name,range.valueAsNumber]));
  const send=(name,x)=>range.dispatchEvent(Object.assign(new Event(name,{cancelable:true}),{
    button:0,isPrimary:true,pointerId:1,clientX:x}));
  assert.equal(send("pointerdown",77),false);
  assert.deepEqual(seen,[["input",51]]);
  send("pointermove",78);send("pointerup",78);send("lostpointercapture",78);send("pointermove",95);
  assert.deepEqual(seen,[["input",51],["input",52],["change",52]]);
});

test("kit lanes survive reload, silent additions, preset changes and shortened patterns",()=>{
  const adapter={drums:{template:layer=>({time:0,duration:.12,pitch:0,volume:.1,instrument:"default",layer}),
    voice:(n,lane)=>({...n,instrument:lane.sound,pitch:n.pitch+lane.tune})},
    describe:()=>({family:"Drums",pitched:false,sustained:false})};
  const perf={notes:[],bar:2,beats:4,seconds:8,sections:[]};
  const hit={t:.137,voice:"drum-x",pitch:34,duration:.1,volume:.08};
  const row={patterns:[{id:"beat",name:"Beat",length:2,notes:[hit],tail:[{...hit,t:3}]}],
    clips:[{at:0,id:"a",pattern:"beat",length:2}]};
  const original=[{id:"drum-x",sound:"log",name:"Log",tune:3},{id:"rim",sound:"rim",name:"Rim",tune:0}];
  const {lanes,volumes}=mergeKit(original,[{...original[0],id:"other",sound:"wood",volume:.5},
    {id:"hat",name:"Hat",sound:"hat",tune:0,volume:1}],()=>"new");
  assert.equal(original[0].sound,"log");
  assert.deepEqual(lanes.map(l=>l.id),["drum-x","rim","new"]);
  const edits={layers:{"drum-x":{...neutralLayer(),volume:volumes.get("drum-x")}},drumLanes:lanes,patterns:{kit:row}};
  const state=cleanState(JSON.parse(JSON.stringify({version:1,track:"a",seed:"s",key:62,edits,markers:[]})),"a","s",62);
  const render=()=>bakeTrack(adapter,perf,state).notes;
  assert.deepEqual(render().map(n=>[n.time,n.instrument,n.pitch,n.volume]),[[.137,"wood",37,.04]]);
  state.edits.layers["drum-x"].mute=true;
  assert.equal(render().length,0);
  const kit=state.edits.patterns.kit;
  assert.equal(kit.patterns[0].tail.length,1);
  removeHits(kit,"drum-x");
  assert.deepEqual([kit.patterns[0].notes,kit.patterns[0].tail],[[],[]]);
});

test("kit steps toggle on click and retain timing on velocity drag",()=>{
  const canvas=new Surface(),notes=[];
  const layout=rollLayout({...rollOptions,notes,kit:true,pitched:false,voices:["kick","rim"],controls:true});
  bindNotes(canvas,new Surface(),layout,{notes,length:4},{sel:-1},{
    remember(){},commit(){},focus(){},draw(){},audition(){},grid:()=>.125,placeTime:t=>t,
    peakOf:()=>1,hit:(voice,t)=>({voice,t,pitch:44,duration:.12,volume:.5})});
  const x=layout.noteX(0),y=layout.laneH+15;
  const click=()=>{canvas.pointer("pointerdown",x,y);canvas.pointer("pointerup",x,y);};
  click();
  assert.equal(notes[0].voice,"rim");
  canvas.pointer("pointerdown",x,y);
  canvas.pointer("pointermove",x,y+5);
  canvas.pointer("pointerup",x,y+5);
  assert.ok(notes[0].volume<.5);
  assert.equal(notes[0].t,0);
  click();
  assert.equal(notes.length,0);
});

test("roll rendering and picking share the same coordinates across row types",t=>{
  const previous=globalThis.window;
  globalThis.window={devicePixelRatio:1.25};
  t.after(()=>{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;});
  for(const mode of ["pitched","kit","level"]){
    const notes=[{t:.875,duration:.5,pitch:60,volume:.55,voice:"bell"}];
    const layout=rollLayout({...rollOptions,notes,voices:["kick","bell"],kit:mode==="kit",pitched:mode==="pitched"});
    const marks=[];
    const context={setTransform(){},clearRect(){},fillRect(){},fillText(){},save(){},restore(){},
      beginPath(){},moveTo(){},lineTo(){},fill(){},stroke(){},
      roundRect(x,y,w,h){
        // The kit also paints empty grid cells. Count the full-height played hits.
        if(mode!=="kit"||h===layout.laneH-4)marks.push([x+w/2,y+h/2]);
      },arc(x,y){marks.push([x,y]);}};
    const surface=()=>Object.assign(new Surface(),{getContext:()=>context});
    drawPatternRoll({layout,notes,selection:{sel:-1},canvas:surface(),keys:surface(),timebar:surface(),
      palette:{},colour:"gold",shift:0,home:60,tones:[],peakOf:()=>1,labelOf:v=>v,muted:()=>false,
      bar:2,beats:4,divisions:4,localBeat:()=>1,loopActive:false,sounding:-1,position:0,showPattern:true});
    assert.equal(marks.length,1);
    assert.equal(layout.find(...marks[0],-1),0,mode);
    assert.equal(layout.timeAt(layout.noteX(.875)),.875);
  }
});

test("vertical pitch drag preserves off-grid timing and commits once, then Ctrl+D repeats",()=>{
  const canvas=new Surface(),selection={sel:-1},notes=[{t:.83,duration:.5,pitch:60,volume:.5}];
  const layout=rollLayout({...rollOptions,notes});
  const calls=[];
  const key=bindNotes(canvas,new Surface(),layout,{notes,length:4},selection,{
    remember:()=>calls.push("undo"),commit:()=>calls.push("save"),focus(){},draw(){},audition(){},grid:()=>.125});
  const x=layout.noteX(1.08),y=layout.rowY(60)+8;
  canvas.pointer("pointerdown",x,y);
  canvas.pointer("pointermove",x,y-layout.rowPx);
  canvas.pointer("pointerup",x,y-layout.rowPx);
  assert.deepEqual(calls,["undo","save"]);
  assert.equal(notes[0].pitch,61);
  assert.equal(notes[0].t,.83);
  assert.ok(key({key:"d",ctrlKey:true}));
  assert.equal(notes[1].t,notes[0].t+.5);
});

test("pattern ruler respects the key gutter, reverse loops and cancellation",()=>{
  const canvas=new Surface(),layout=rollLayout({...rollOptions,notes:[]}),calls=[];
  bindRuler(canvas,layout,{placeTime:v=>v,preview(){},seekPattern:t=>calls.push(t),loop:r=>calls.push(r)});
  canvas.pointer("pointerdown",12);
  canvas.pointer("pointerup",12);
  for(const end of ["pointercancel","pointerup"]){
    canvas.pointer("pointerdown",layout.noteX(3));
    canvas.pointer("pointermove",layout.noteX(1));
    canvas.pointer(end,layout.noteX(1));
  }
  assert.deepEqual(calls,[0,{from:1,to:3}]);
});

test("authored reward odds reflect all weights without mutating the table",()=>{
  const table=Object.freeze([1,2,1]);
  assert.deepEqual(odds(table),[25,50,25]);
  assert.deepEqual(odds([2,2,1]),[40,40,20]);
  assert.equal(odds([0,0]),undefined);
  assert.throws(()=>odds([-1,2]));
});

test("World Lab accepts unsigned seeds without rounding or wrapping",()=>{
  for(const bad of [""," ","-1","1.5","4e3","4294967296","0xff"])assert.throws(()=>parseSeed(bad));
  assert.equal(parseSeed("000"),0);
  assert.equal(parseSeed("4294967295"),0xffffffff);
});

test("World Lab keeps the original reference and camera while comparing",()=>{
  const camera=new Camera(990,600,900),pair=new Comparison();
  const original={name:"A"},variation={name:"B"};
  pair.accept(original);pair.keep();
  const cursor=camera.point(367,213);
  camera.magnify(2,367,213);
  const zoomed=camera.screen(cursor);
  assert.ok(Math.hypot(zoomed.x-367,zoomed.y-213)<1e-8);
  camera.pan(-80,22);
  const at=camera.screen(cursor);
  pair.accept(variation);pair.toggle();
  assert.equal(pair.visible,original);
  assert.deepEqual(camera.screen(cursor),at);
  pair.toggle();assert.equal(pair.visible,variation);
  pair.keep();pair.accept(original);pair.toggle();assert.equal(pair.visible,variation);
  camera.fit();
  assert.deepEqual(camera.screen({x:900,z:900}),{x:213,y:18});
  camera.focus(cursor);
  assert.deepEqual(camera.screen(cursor),{x:495,y:300});
});

test("World Lab fits both coastlines and keeps only four recent charts plus a reference",()=>{
  const camera=new Camera(1180,730,900);
  const a={left:-516,right:552,top:-654,bottom:528},b={left:-650,right:800,top:-600,bottom:575};
  camera.frame([a,b]);
  assert.ok(camera.zoom>1.25);
  for(const bounds of [a,b]){
    const p=camera.screen({x:bounds.right,z:bounds.bottom}),q=camera.screen({x:bounds.left,z:bounds.top});
    assert.ok(p.x>=39&&p.y>=35&&q.x<=1141&&q.y<=695);
  }
  const session=new Comparison();
  session.accept(0);session.keep();
  for(const item of [1,2,3,4,5,4])session.accept(item);
  assert.deepEqual(session.recent,[4,5,3,2]);
  assert.equal(session.reference,0);
});

test("World Lab baseline: regenerated Meadow seeds match after other worlds and reload",()=>{
  const seeds=[1,42,98765];
  const make=seed=>createWorld(960,600,seed);
  const samples=seeds.map(seed=>serialize(make(seed)));
  assert.equal(new Set(seeds.map(seed=>JSON.stringify(make(seed).entities))).size,seeds.length);
  for(const [i,seed] of seeds.entries()){
    assert.equal(serialize(make(seed)),samples[i]);
    assert.equal(serialize(deserialize(samples[i])),samples[i]);
    for(const {x,y} of make(seed).entities)assert(x>=0&&x<=960&&y>=0&&y<=600);
  }
});
test("repeat retains note expression and clip trims without overwriting neighbours",()=>{
  const n={t:0,duration:.4,pitch:62,volume:.32,fadeIn:.1,fadeOut:.45};
  const def={length:.8,notes:[n]};
  const copy=nextNote(def,0,.4);
  assert.deepEqual(copy,{...n,t:.4});
  assert.equal(nextNote(def,0,.41),undefined);
  def.notes.push(copy);
  assert.equal(nextNote(def,0,.4),undefined);
  assert.equal(nextNote(def,1,.4),undefined);
  assert.equal(nextNote(def,-1,.4),undefined);
  const clip={at:0,length:2,trim:2,id:"a",pattern:"theme"};
  const row={clips:[clip]};
  assert.deepEqual(nextBlock(row,clip,4,"b"),{...clip,at:2,id:"b"});
  assert.equal(nextBlock(row,clip,3,"b"),undefined);
  row.clips.push({...clip,at:3,id:"c"});
  assert.equal(nextBlock(row,clip,6,"b"),undefined);
  assert.equal(row.clips.length,2);
});

test("arrangement headers count the rows they reveal, including sparse voices",()=>{
  const kit={virtual:true,family:"Drums",pitched:false};
  const voices=["kick","ending"].map(name=>({name,family:"Drums",pitched:false}));
  assert.deepEqual(arrangeRows([kit,...voices],true),[kit]);
  assert.deepEqual(arrangeRows([kit,...voices],false),voices);
  assert.deepEqual(arrangeRows(voices.slice(1),true),voices.slice(1));
  const pads=["drone","pad","wash","air"].map(name=>({name,family:"Pads & air",pitched:name!=="air"}));
  assert.deepEqual(arrangeRows(pads,true),pads);
});

test("instrument presets survive Sets, preserve the score and reset independently",async()=>{
  const dir=await temp(),store=client(dir);
  const voice={pitched:true,sustained:false},pad={pitched:true,sustained:true};
  const adapter={id:"asterion",describe:()=>voice};
  const note={layer:"lead",instrument:"clay-pipe",pitch:64,duration:.5,time:1,volume:.08,pan:.2};
  assert.deepEqual(presetNotes(note,"other",voice,"wood-key"),[note]);
  assert.deepEqual(presetNotes(note,adapter.id,pad,"wood-key"),[note]);
  assert.deepEqual(presetNotes(note,adapter.id,{pitched:false,sustained:false},"wood-key"),[note]);
  for(const shape of [voice,pad])for(const id of presetsFor(adapter.id,shape)){
    const info=presetInfo(id);
    assert(info.character&&info.group);
    const parts=presetNotes(note,adapter.id,shape,id);
    assert.equal(parts.length,info.blend?2:1);
    assert(Math.abs(parts.reduce((sum,n)=>sum+n.volume,0)-note.volume)<1e-9);
    for(const n of parts){
      assert(presetsFor(adapter.id,shape).includes(n.instrument)&&!presetInfo(n.instrument).blend);
      assert.equal(n.pitch,note.pitch);assert.equal(n.time,note.time);
    }
  }
  assert(presetsFor(adapter.id,pad).includes("cloud-veil"));
  const state=track("a");
  state.edits.layers.lead={...neutralLayer(),pitch:2,preset:"wood-key"};
  await save(dir,"a",state);await store.saveSet("Timber");
  const [set]=await store.sets();
  const loaded=cleanState((await store.readSet(set)).a,"a","one",1);
  const render=()=>bakeTrack(adapter,{notes:[note],seconds:4,bar:2,sections:[]},loaded).notes[0];
  assert.deepEqual(render(),{...note,instrument:"wood-key",pitch:66});
  loaded.edits.layers.lead.preset="felt-keys";
  const blended=bakeTrack(adapter,{notes:[note],seconds:4,bar:2,sections:[]},loaded);
  assert.deepEqual(blended.notes.map(n=>n.instrument),["wood-key","gut-pluck"]);
  assert(blended.notes.every(n=>n.pitch===66));
  delete loaded.edits.layers.lead.preset;
  assert.deepEqual(render(),{...note,pitch:66});
  assert.equal(note.instrument,"clay-pipe");
  state.edits.layers.lead={preset:"unknown"};
  assert.deepEqual(cleanState(state,"a","one",1).edits.layers,{});
});

test("malformed input leaves the browser and disk untouched",async()=>{
  const dir=await temp(),store=client(dir);
  await save(dir,"set-1",{kind:"set",tracks:{a:track("a"),b:{}}});
  store.draft(track("a",2));
  await assert.rejects(store.restoreSet("set-1"),/Invalid track/);
  assert.equal((await store.load("a")).dirty,true);
  assert.equal(await store.savedTrack("a"),null);
});
test("Set preview and commands respect the displayed revision across edits and renames",async()=>{
  const dir=await temp(),store=client(dir);
  await save(dir,"a",track("a"));
  await store.saveSet("Early mix");
  const [seen]=await store.sets();
  assert.equal((await store.readSet(seen)).a.key,1);
  const external={...await disk(dir,seen.id),tracks:{a:track("a",5)}};
  await save(dir,seen.id,external);
  await store.load("a");store.draft(track("a",3));
  for(const action of [()=>store.readSet(seen),()=>store.archiveSet(seen,true),
    ()=>store.restoreSet(seen),()=>store.saveSet("Early mix",seen)])
    await assert.rejects(action,/changed on disk/);
  assert.deepEqual(await disk(dir,seen.id),external);
  assert.equal((await disk(dir,"a")).key,1);
  assert.equal((await store.load("a")).data.key,3);
  const [fresh]=await store.sets();
  assert.equal((await store.readSet(fresh)).a.key,5);
  await rename(join(dir,seen.id+".json"),join(dir,"set-moved.json"));
  await assert.rejects(store.restoreSet(fresh),/missing or renamed/);
  await assert.rejects(store.saveSet("Early mix",fresh),/missing or renamed/);
  assert.deepEqual(await disk(dir,"set-moved"),external);
  assert.equal((await store.load("a")).dirty,true);
});
test("middle write failure rolls back, stale requests preserve external changes",async()=>{
  const dir=await temp();
  const before={a:track("a"),b:track("b")},writes={a:track("a",2),b:track("b",2)};
  for(const key in before)await save(dir,key,before[key]);
  await assert.rejects(commit(dir,{before,writes},async(folder,key,value)=>{
    if(key==="b")throw Error("disk full");
    await save(folder,key,value);
  }),/disk full/);
  assert.deepEqual(await disk(dir,"a"),before.a);
  await save(dir,"a",track("a",5));
  await assert.rejects(commit(dir,{before,writes}),/changed on disk/);
  assert.equal((await disk(dir,"a")).key,5);
});
test("restart replays an interrupted journal before reads, preserving outside edits",async()=>{
  const dir=await temp(),store=client(dir);
  const before={a:track("a"),b:track("b")},writes={a:track("a",2),b:track("b",2)};
  await save(dir,".pending-restore",{before,writes});
  await save(dir,"a",writes.a);await save(dir,"b",track("b",6));
  assert.equal((await store.savedTrack("a")).key,1);
  assert.equal((await store.savedTrack("b")).key,6);
  assert.equal(await disk(dir,".pending-restore"),null);
});
