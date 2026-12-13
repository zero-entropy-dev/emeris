import test from "node:test";
import assert from "node:assert/strict";
import { audit } from "./docs-check.mjs";

function check(body, limits = [100,200]) {
  return audit(new Map([["a.md","# Title\n"+body]]),{smoke:"test"},{"a.md":limits},()=>false);
}
test("budgets warn above target and fail above ceiling",()=>{
  assert.equal(check("one",[3,4]).warnings.length,0);
  assert.equal(check("one two",[3,4]).warnings.length,1);
  assert.equal(check("one two three",[3,4]).errors.length,1);
});
test("missing owners fail except private notes",()=>{
  assert.deepEqual(audit(new Map(),{},{"AGENTS.md":[1,2],"PLAN.md":[1,2]}).errors,["PLAN.md missing"]);
});
test("links, encoded anchors and scripts",()=>{
  assert.deepEqual(check("## Game play\n[ok](#game%2Dplay) [site](https://example.org) npm run smoke").errors,[]);
  assert.equal(check("[x](none.md) [x](#absent) [x](bad%ZZ) npm run gone").errors.length,4);
});
test("examples do not supply headings or commands",()=>{
  assert.equal(check("~~~md\n## Example\nnpm run fake\n~~~\n[x](#example)").errors.length,1);
});
test("repeated prose warns and the overview needs a working section",()=>{
  const sentence="word ".repeat(25);
  assert.equal(check(sentence+"\n\n"+sentence).warnings.length,1);
  assert.equal(audit(new Map([["PLAN.md","# Plan"]]),{},{"PLAN.md":[10,20]}).errors.length,1);
});
