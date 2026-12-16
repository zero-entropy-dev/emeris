/** Linked check. Build in memory, run the shipped worker without a browser or game saves. */
import test from "node:test";
import assert from "node:assert/strict";
import { compileFunction } from "node:vm";
import { build } from "vite";
import { measure } from "../src/lab/world/terrain.ts";
import { Camera } from "../src/lab/world/camera.ts";
import { generateRegion } from "../../games/asterion/src/sim/region/generate.ts";
import { surveyCoast,detailedChartSize } from "../../games/asterion/src/exploration/chart-plate.ts";

import { clients, saltRoad } from "../lab/clients.ts";
import { defaultSeed } from "../src/lab/music/model.ts";
import { analyse } from "../src/lab/music/visualiser/score.ts";

test("the Salt Road visualiser preserves every sounding layer of the linked score",async()=>{
  const adapter=await clients.find(c=>c.id===saltRoad.client).load();
  const song=adapter.tracks.find(t=>t.id===saltRoad.track);
  const music=adapter.perform(song.id,defaultSeed(song.id),song.keys[0]);
  const parts=analyse(adapter,music);
  assert.deepEqual(parts.map(p=>p.title),["Melody","Pads & air","Bass","Drums"]);
  const visible=parts.flatMap(p=>p.voices.flatMap(v=>v.events));
  const heard=music.notes.filter(n=>n.volume>0&&n.duration>0&&n.time<music.seconds);
  assert.deepEqual(new Set(visible),new Set(heard));
});

test("World Lab worker matches the game, varies a fixed seed and returns to it",async()=>{
  const {output}=await build({configFile:"vite.hub.config.ts",build:{write:false,
    rollupOptions:{input:"src/lab/world/view.ts",preserveEntrySignatures:"strict"}},logLevel:"error"});
  const script=output.find(file=>file.type==="asset"&&file.fileName.includes("world-worker")&&file.fileName.endsWith(".js"));
  assert.ok(script,"World Lab must load its own worker");
  const start=compileFunction(String(script.source),["self"]);
  function preview(seed,form="auto"){
    let result,choices;
    const self={postMessage(message,options){
      if(message.kind==="choices")choices=message.choices;
      if(message.kind==="ready"||message.kind==="error")result=structuredClone(message,options);
    }};
    start(self);
    self.onmessage({data:{seed,form}});
    assert.ok(choices.includes("auto"));
    if(result.kind==="error")throw Error(result.message);
    return result.result;
  }
  assert.throws(()=>preview(-1),/seed/i);
  assert.throws(()=>preview(42,"missing"),/unavailable/);
  const first=preview(42);
  for(const seed of [42,1,98765]){
    const region=generateRegion(seed);
    const chart=seed===42?first:preview(seed);
    assert.equal(chart.fingerprint,region.fingerprint);
    const {peak,bounds}=measure(chart);
    assert.ok(peak>0);
    const camera=new Camera(1264,780,chart.halfSize);
    camera.frame([bounds]);
    console.log(seed,chart.name,"fit",camera.zoom.toFixed(2),"peak",Math.round(peak));
    for(const p of [chart.spawn,...chart.sites.map(s=>s.center),...chart.paths.flat()]){
      const {x,y}=camera.screen(p);
      assert.ok(x>=0&&x<=camera.width&&y>=0&&y<=camera.height);
    }
    assert.deepEqual(chart.sites,region.sites);
    assert.deepEqual(chart.spawn,region.spawn);
    assert.deepEqual(chart.paths,region.paths);
    assert.deepEqual(chart.oldPath,region.oldPath);
    assert.equal(chart.size,detailedChartSize);
    const expected=surveyCoast(region,detailedChartSize);
    assert.ok(Buffer.from(chart.pixels.buffer).equals(Buffer.from(expected.pixels.buffer)));
    assert.equal(preview(seed,region.landform??"coast").fingerprint,region.fingerprint);
  }
  const variant=preview(42,first.landform==="basin"?"ridge":"basin");
  assert.notEqual(variant.fingerprint,first.fingerprint);
  assert.deepEqual(preview(42),first);
});
