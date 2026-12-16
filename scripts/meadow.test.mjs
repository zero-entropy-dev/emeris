import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createWorld, nearestFood, serialize, step } from "../src/sim/index.ts";
import { extendTrail, Meadow } from "../src/lab/world/meadow.ts";
import { MeadowDraft } from "../src/lab/world/meadow-draft.ts";
import { scenePicker } from "../src/lab/world/meadow-scenes.ts";

test("New World starts empty, Random uses a fresh seed and Undo returns to the previous moment",()=>{
  const session = new MeadowDraft(()=>({getItem:()=>null,setItem:()=>{}}));
  assert.equal(session.available,false);
  session.start();
  const edit = session.edit;
  assert.equal(edit.canUndo,false);
  assert.equal(edit.paused,true);
  assert.deepEqual(edit.world.entities.map(e=>e.identity),["day"]);
  edit.place("flower",{x:120,y:80});
  edit.style = "chalk";
  const original = edit.save();
  edit.randomise(42);
  assert.equal(edit.style,"chalk");
  assert.equal(edit.paused,true);
  const repeat = new Meadow();
  repeat.randomise(42);
  assert.deepEqual(edit.world,repeat.world);
  edit.paused = false;
  edit.tick();
  const random = edit.save();
  edit.randomise(98765);
  assert.equal(edit.paused,false);
  assert.equal(edit.style,"chalk");
  assert.equal(edit.world.tick,1);
  assert.equal(edit.world.time,1/60);
  assert.deepEqual(edit.world.entities[0],JSON.parse(random).world.entities[0]);
  assert.notDeepEqual(edit.world.entities,repeat.world.entities);
  edit.tick();
  assert.equal(edit.world.tick,2);
  edit.undo();
  assert.equal(edit.save(),random);
  assert.equal(edit.experiment.name,repeat.experiment.name);
  edit.undo();
  assert.equal(edit.save(),original);
  assert.equal(edit.experiment,undefined);
});

test("Random deals four different experiments before repeating, all editable as ordinary files",()=>{
  const edit = new Meadow(), next = scenePicker();
  let last;
  for(let batch=0;batch<3;batch++) {
    const names = new Set();
    for(let i=0;i<4;i++) {
      edit.randomise(next());
      const {name} = edit.experiment;
      assert.notEqual(name,last);
      last=name;
      names.add(name);
      const copy = new Meadow();
      copy.open(edit.save());
      assert.deepEqual(copy.world,edit.world);
    }
    assert.equal(names.size,4);
  }
});

function run(edit,ticks) {
  edit.paused = false;
  for(let i=0;i<ticks;i++) edit.tick();
}

test("Compass follows the movable tuft, and Restart restores the exact experiment",()=>{
  const edit = new Meadow();
  edit.randomise(12);
  const start = edit.save();
  const animal = edit.world.entities.find(e=>e.identity==="creature");
  const tuft = nearestFood(edit.world,animal.x,animal.y);
  const dx = tuft.x-animal.x, dy = tuft.y-animal.y;
  edit.move(tuft.id,{x:animal.x-dx,y:animal.y-dy});
  run(edit,60);
  const changed = edit.save();
  assert.ok((animal.x-480)*dx+(animal.y-312)*dy<0);
  edit.restart();
  assert.equal(edit.paused,true);
  assert.equal(edit.save(),start);
  run(edit,60);
  const original = edit.find(animal.id);
  assert.ok((original.x-480)*dx+(original.y-312)*dy>0);
  edit.undo();
  assert.equal(edit.save(),changed);
});

test("Twins splits the feeding paths when one garden loses a tuft",()=>{
  for(const cycle of [.3,.93]) {
    const edit = new Meadow();
    edit.world.entities[0].local.cycle=cycle;
    edit.randomise(5);
    const [left,right] = edit.world.entities.filter(e=>e.identity==="creature");
    const target = nearestFood(edit.world,left.x,left.y);
    assert.ok(target.x>left.x);
    edit.erase(target.id);
    const start = left.x;
    run(edit,60);
    assert.ok(left.x<start && right.x<960-start);
  }
});

test("Confluence lets a new patch divert one group from the shared pasture",()=>{
  const edit = new Meadow();
  edit.randomise(42);
  const animals = edit.world.entities.filter(e=>e.identity==="creature");
  const left = animals[0], right = animals.at(-1);
  assert.ok(nearestFood(edit.world,left.x,left.y).x>left.x);
  const x = left.x, other = right.x;
  edit.place("grass",{x:x-56,y:left.y});
  run(edit,24);
  assert.ok(left.x<x && right.x<other);
});

test("Afterglow feeds the centre tuft from wilting flowers within range",()=>{
  const edit = new Meadow();
  edit.randomise(7);
  const tuft = edit.world.entities.find(e=>e.identity==="grass");
  run(edit,105);
  edit.restart();
  edit.move(tuft.id,{x:65,y:80});
  run(edit,105);
  assert.ok(tuft.local.amount-edit.find(tuft.id).local.amount>.1);
});

test("Load restores a paused working copy, and a second window cannot replace newer work",()=>{
  let stored = null;
  const storage = ()=>({getItem:()=>stored,setItem:(_,text)=>{stored=text;}});
  const session = new MeadowDraft(storage);
  session.keep();
  assert.equal(stored,null);
  session.start();
  session.edit.randomise(42);
  session.edit.paused = false;
  session.edit.tick();
  session.edit.style="night ink";
  session.keep();
  const copy = new MeadowDraft(storage);
  assert.ok(copy.available && copy.edit.paused && !copy.edit.canUndo);
  assert.equal(copy.edit.save(),session.edit.save());
  session.edit.place("tree",{x:100,y:100});
  session.keep();
  copy.start();
  copy.keep();
  assert.match(copy.warning,/elsewhere/);
  assert.equal(stored,session.edit.save());
  assert.throws(()=>session.open("bad JSON"));
  assert.equal(stored,session.edit.save());
});

test("damaged or unavailable draft storage leaves the file workflow usable",()=>{
  let damaged = "damaged";
  for(const storage of [
    ()=>{throw Error("blocked");},
    ()=>({getItem:()=>damaged,setItem:(_,text)=>{damaged=text;}}),
    ()=>({getItem:()=>null,setItem:()=>{throw Error("full");}}),
  ]) {
    const session = new MeadowDraft(storage);
    assert.equal(session.available,false);
    const file = new Meadow().save();
    session.open(file);
    session.keep();
    assert.ok(session.available && !session.edit.canUndo);
    assert.match(session.warning,/Save as/);
    assert.equal(session.edit.save(),file);
  }
  assert.equal(damaged,"damaged");
});

test("Fork changes direction when the isolated tuft moves across the clearing",()=>{
  const text = readFileSync(new URL("../lab/Fork.meadow.json",import.meta.url),"utf8");
  const scene = new Meadow();
  scene.openFork(text);
  const baseline = scene.save();
  function follow() {
    scene.paused = false;
    for(let i=0;i<90;i++) scene.tick();
    return scene.world.entities.find(e=>e.identity==="creature").x;
  }
  const tuft = scene.pick({x:609,y:305});
  assert.equal(tuft.identity,"grass");
  scene.move(tuft.id,{x:351,y:310});
  assert.ok(follow()<430);
  scene.undo();
  assert.ok(follow()>530);
  scene.restart();
  assert.equal(scene.save(),baseline);
});

test("a file reopens in a fresh editor at the saved moment and follows the same future",()=>{
  const source = new Meadow(), copy = new Meadow();
  source.style = "night ink";
  source.place("grass",{x:80,y:120},{x:101,y:102});
  source.place("flower",{x:88,y:116});
  for (let i=0;i<360;i++) source.tick();
  const saved = source.save();
  assert.equal(source.paused,false);
  copy.open(saved);
  assert.equal(copy.paused,true);
  copy.tick();
  assert.equal(copy.save(),saved);
  assert.equal(copy.style,"night ink");
  copy.paused=false;
  for (let i=0;i<300;i++) { copy.tick(); source.tick(); }
  assert.equal(serialize(copy.world),serialize(source.world));
});

test("external edits stay editable and opening a scene is reversible, including its style",()=>{
  const editor = new Meadow();
  editor.style = "chalk";
  editor.clear();
  const previous = editor.save();
  const file = JSON.parse(new Meadow().save());
  const tree = file.world.entities.find(e=>e.identity==="tree");
  tree.x = 101;
  editor.open(JSON.stringify(file));
  assert.equal(editor.find(tree.id).x,101);
  editor.move(tree.id,{x:42,y:55});
  assert.equal(editor.find(tree.id).x,42);
  editor.undo();
  assert.equal(editor.find(tree.id).x,101);
  editor.undo();
  assert.equal(editor.save(),previous);
  editor.undo();
  assert.ok(editor.world.entities.length>1);
});

test("invalid files cannot change the live scene, pause it or consume an undo step",()=>{
  const editor = new Meadow();
  const initial = editor.save();
  editor.clear();
  const empty = editor.save();
  assert.throws(()=>editor.open("{"),/JSON/);
  for (const change of [
    f=>f.version++, f=>f.style="unknown", f=>f.world.width=10,
    f=>f.world.entities.shift(), f=>f.world.nextId=1, f=>f.world.rngState=-1,
    f=>f.world.entities[1].id=f.world.entities[0].id,
    f=>f.world.entities[1].identity="other", f=>f.world.entities[1].x=-1,
    f=>f.world.entities.find(e=>e.identity==="creature").local.fullness=2,
  ]) {
    const scenario = JSON.parse(initial);
    change(scenario);
    assert.throws(()=>editor.open(JSON.stringify(scenario)));
  }
  assert.equal(editor.save(),empty);
  assert.equal(editor.paused,false);
  editor.undo();
  assert.equal(editor.save(),initial);
});

test("a fast brush sweep plants the same strip as a slow one and rewinds as one edit",()=>{
  for (const kind of ["grass","flower"]) {
    const meadow = new Meadow();
    meadow.clear();
    const before = serialize(meadow.world);
    const start = {x:50,y:80}, end = {x:260,y:80};
    const fast = [start], slow = [start];
    let cursor = start;
    for (let x=51;x<=260;x++) cursor = extendTrail(slow,kind,cursor,{x,y:80});
    const last = extendTrail(fast,kind,start,end);
    assert.deepEqual(fast,slow);
    assert.ok(fast.length > 5);
    extendTrail(fast,kind,last,start);
    assert.deepEqual(fast,slow);
    assert.equal(serialize(meadow.world),before);
    meadow.place(kind,...fast);
    assert.equal(meadow.world.entities.length,fast.length+1);
    meadow.tick();
    meadow.undo();
    assert.equal(serialize(meadow.world),before);
    meadow.undo();
    assert.equal(meadow.canUndo,false);
  }
});

test("undo after live edits pauses at the exact prior tick and reproduces the unedited future",()=>{
  const meadow = new Meadow(), control = createWorld();
  for(let i=0;i<77;i++){ meadow.tick(); step(control,1/60,{}); }
  const before = serialize(control);
  meadow.place("creature",{x:350,y:240});
  for(let i=0;i<300;i++){ meadow.tick(); step(control,1/60,{}); }
  assert.notEqual(serialize(meadow.world),serialize(control));
  meadow.undo();
  assert.equal(meadow.paused,true);
  meadow.tick();
  assert.equal(serialize(meadow.world),before);
  meadow.paused=false;
  for(let i=0;i<300;i++) meadow.tick();
  assert.equal(serialize(meadow.world),serialize(control));
});

test("empty keeps the clock, accepts all four brushes and lets the simulation take over",()=>{
  const meadow = new Meadow();
  meadow.tick();
  const before = serialize(meadow.world);
  const day = meadow.world.entities.find(e=>e.identity==="day");
  meadow.clear();
  assert.deepEqual(meadow.world.entities,[day]);
  assert.equal(meadow.pick(day),undefined);
  meadow.erase(day.id);
  meadow.move(day.id,{x:40,y:80});
  meadow.clear();
  meadow.undo();
  assert.equal(serialize(meadow.world),before);
  assert.equal(meadow.canUndo,false);
  meadow.clear();
  meadow.place("tree",{x:62,y:160});
  const grass = meadow.place("grass",{x:810,y:340});
  const flower = meadow.place("flower",{x:320,y:160});
  const animal = meadow.place("creature",{x:200,y:340});
  meadow.paused=false;
  for(let i=0;i<360;i++) meadow.tick();
  assert.ok(grass.local.amount > .8);
  assert.ok(flower.local.bloomed);
  assert.ok(animal.local.age > 0);
  assert.notDeepEqual([animal.x,animal.y],[200,340]);
});

test("select, move and erase each respect the original identity and undo boundary",()=>{
  const meadow = new Meadow();
  meadow.clear();
  const tree = meadow.place("tree",{x:80,y:100});
  assert.equal(meadow.pick({x:85,y:60}),tree);
  meadow.move(tree.id,{x:400,y:200});
  meadow.move(tree.id,{x:400,y:200});
  assert.equal(meadow.pick({x:80,y:100}),undefined);
  assert.equal(meadow.pick({x:400,y:200}),tree);
  meadow.erase(tree.id);
  assert.equal(meadow.find(tree.id),undefined);
  meadow.undo();
  assert.equal(meadow.find(tree.id).x,400);
  meadow.undo();
  assert.equal(meadow.find(tree.id).x,80);
  meadow.undo();
  assert.equal(meadow.find(tree.id),undefined);
});
