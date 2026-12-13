import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { EventEmitter } from 'node:events';
import { runInNewContext } from 'node:vm';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lifeline } from './lifeline.mjs';
import { exportGame } from './export-game.mjs';
import { nativeHelpers } from '../companion/task-runner.mjs';

// Exercise the real plugin without a browser or real timers.
let clock = 1000, sweep, endpoint, documentRequest, closed, shutdown = [];
const originalInterval = globalThis.setInterval, originalClear = globalThis.clearInterval;
globalThis.setInterval = fn => { sweep = fn; return 123; };
globalThis.clearInterval = id => { closed = id; };
try {
  const middlewares = { use(path, handler) {
    if (path === '/__lifeline') endpoint = handler;
    else if (typeof path === 'function') documentRequest = path;
  } };
  const plugin = lifeline({ key: 'test', now: () => clock, onShutdown: reason => shutdown.push(reason) });
  let closeHandler;
  plugin.configureServer({ middlewares, httpServer: { once: (_event, fn) => closeHandler = fn } });
  const request = path => {
    let body;
    endpoint({ url: path }, { setHeader() {}, end(value) { body = value; } }); return body;
  };
  assert.equal(JSON.parse(request('/id')).test, true);
  clock += 29000; sweep(); assert.equal(shutdown.length, 0);
  request('/ping?id=a'); request('/ping?id=b'); request('/bye?id=a'); sweep();
  assert.equal(shutdown.length, 0, 'another window holds server alive');
  request('/bye?id=b'); sweep(); clock += 500; request('/ping?id=c'); sweep();
  assert.equal(shutdown.length, 0, 'reload reattaches within grace');
  request('/bye?id=c'); sweep(); clock += 5100; sweep();
  assert.deepEqual(shutdown, ['window closed']); closeHandler(); assert.equal(closed, 123);
  shutdown = [];
  const startup = lifeline({ now: () => clock, onShutdown: reason => shutdown.push(reason) });
  startup.configureServer({ middlewares: { use() {} } }); clock += 30001; sweep();
  assert.deepEqual(shutdown, ['no page ever connected']);
  shutdown = [];
  const silent = lifeline({ now: () => clock, onShutdown: reason => shutdown.push(reason) });
  silent.configureServer({ middlewares }); request('/ping?id=a');
  clock += 2600; sweep(); assert.equal(shutdown.length, 0); clock += 2600; sweep();
  assert.deepEqual(shutdown, ['window closed']);

  shutdown = [];
  const navigation = lifeline({ now: () => clock, onShutdown: reason => shutdown.push(reason) });
  navigation.configureServer({ middlewares });
  const advance = ms => { clock += ms; sweep(); };
  const response = () => Object.assign(new EventEmitter(), {
    setHeader() {}, writeHead() {}, flushHeaders() {}, write() { return true; }, end() {},
  });
  const watch = () => {
    const stream = response();
    endpoint({ url: '/watch', method: 'GET', headers: {} }, stream);
    return stream;
  };
  for (const headers of [{ 'sec-fetch-dest': 'document' }, { accept: 'text/html' }]) {
    const title = watch(), otherWindow = watch();
    advance(45*60*1000);
    assert.deepEqual(shutdown, [], 'an idle open title retains the local server');
    otherWindow.emit('close'); advance(10000);
    assert.deepEqual(shutdown, [], 'another open game still owns the server');
    title.emit('close'); advance(100); advance(1600);
    assert.deepEqual(shutdown, [], 'the next document has time to request the Lab');
    const lab = response(); let passed = false;
    documentRequest({url:'/region-lab.html?seed=7', method:'GET', headers}, lab, () => { passed = true; });
    assert(passed, 'Vite serves the requested document');
    advance(12000);
    assert.deepEqual(shutdown, [], 'a slow Lab response survives the navigation grace');
    lab.emit('finish'); lab.emit('close');
    advance(100); advance(1500);
    assert.deepEqual(shutdown, [], 'the new page can initialise after its HTML finishes');
    const next = watch();
    advance(500); next.emit('close');
  }
  documentRequest({url:'/assets/slow-module.js',method:'GET',headers:{accept:'*/*'}}, response(), () => {});
  advance(100); advance(5100);
  assert.deepEqual(shutdown, ['window closed'], 'the last disconnected window frees the port');

  // WebView may restore a previous document from the back/forward cache.
  // Exercise the served script so restoration actually reconnects its watch.
  const tag = navigation.transformIndexHtml()[0], events = new EventTarget(), streams = [];
  class EventSource {
    constructor(url) { assert.equal(url, '/__lifeline/watch'); this.closed = false; streams.push(this); }
    close() { this.closed = true; }
  }
  const browser = { EventSource, addEventListener:events.addEventListener.bind(events) };
  browser.window = browser;
  assert.equal(tag.injectTo, 'head-prepend');
  runInNewContext(tag.children, browser);
  assert.equal(streams.length, 1);
  events.dispatchEvent(new Event('pageshow')); assert.equal(streams.length, 1, 'the first pageshow reuses the watch');
  events.dispatchEvent(new Event('pagehide')); assert(streams[0].closed);
  events.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));
  assert.equal(streams.length, 2, 'back/forward restores the connection');
  events.dispatchEvent(new Event('pagehide')); assert(streams[1].closed);
} finally { globalThis.setInterval = originalInterval; globalThis.clearInterval = originalClear; }

// A foreign listener must survive, with no server/game launch attempted.
const listener = createServer((_req,res) => res.end('{}'));
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
try {
  const port = listener.address().port;
  const source = `import { runDev } from './scripts/dev.mjs'; await runDev({root:process.cwd(),port:${port},key:'audit',title:'Audit'});`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', source], { env: {...process.env, AUDIT_NO_OPEN:'1'}, stdio:['ignore','pipe','pipe'] });
  let output = ''; child.stderr.on('data', data => output += data);
  assert.notEqual(await new Promise(resolve => child.on('exit', resolve)), 0);
  assert.match(output, /belongs to another application/);
  assert.equal((await fetch(`http://127.0.0.1:${port}`)).status, 200);
} finally { await new Promise(resolve => listener.close(resolve)); }

// Vite and tsx can use different nested esbuild versions on the same project.
// Native helpers must follow the actual task's dependency tree and coexist.
const tooling = await mkdtemp(join(tmpdir(), 'emeris-native-check-'));
try {
  const root=join(tooling,'project');
  for(const [relative,name,version] of [
    ['', 'fixture', '1.0.0'],
    ['node_modules/vite','vite','6.4.3'],
    ['node_modules/vite/node_modules/esbuild','esbuild','0.25.12'],
    ['node_modules/rollup','rollup','4.62.5'],
    ['node_modules/tsx','tsx','4.23.12'],
    ['node_modules/esbuild','esbuild','0.28.2'],
  ]){
    const folder=join(root,relative);await mkdir(folder,{recursive:true});
    await writeFile(join(folder,'package.json'),JSON.stringify({name,version}));
  }
  const play=nativeHelpers(root,'Play','win32','x64'),checks=nativeHelpers(root,'Checks','win32','x64');
  assert.equal(play.find(tool=>tool.tool==='esbuild').version,'0.25.12');
  assert.equal(checks.find(tool=>tool.tool==='esbuild').version,'0.28.2');
  assert.notEqual(play.find(tool=>tool.tool==='esbuild').helperRoot,checks.find(tool=>tool.tool==='esbuild').helperRoot);
  assert.deepEqual(nativeHelpers(root,'Build','win32','x64'),play);
  assert.deepEqual(nativeHelpers(root,'Release','win32','x64'),play);
  assert.match(nativeHelpers(root,'Play','win32','arm64')[0].name,/arm64/);

  // The shared launcher must load this project's Vite, not Emeris's installation.
  const vite=join(root,'node_modules/vite');
  await writeFile(join(vite,'package.json'),JSON.stringify({name:'vite',type:'module',exports:{'./package.json':'./package.json'}}));
  await mkdir(join(vite,'dist/node'),{recursive:true});
  await writeFile(join(vite,'dist/node/index.js'),"export async function createServer({root}) { return {listen: async()=>{},printUrls:()=>console.log('project-vite:'+root)}; }");
  const source=`import {runDev} from './scripts/dev.mjs';await runDev({root:${JSON.stringify(root)},port:0,key:'fixture',title:'Fixture'});`;
  const child=spawn(process.execPath,['--input-type=module','-e',source],{env:{...process.env,FIXTURE_NO_OPEN:'1',MEADOW_OPEN_EXTERNAL:'0'},stdio:['ignore','pipe','pipe'],windowsHide:true});
  let output='';child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>output+=data);
  assert.equal(await new Promise(resolve=>child.on('exit',resolve)),0,output);
  assert(output.includes('project-vite:'+root),output);
} finally {await rm(tooling,{recursive:true,force:true});}

const temporary = await mkdtemp(join(tmpdir(), 'emeris-export-check-'));
try {
  const root = join(temporary,'project'), shell = join(temporary,'shell'), dest = join(temporary,'export');
  await mkdir(join(root,'dist'),{recursive:true}); await mkdir(shell);
  await writeFile(join(root,'dist/index.html'), '<h1>Fixture</h1>');
  for (const file of ['EmerisShell.exe','EmerisShell.runtimeconfig.json']) await writeFile(join(shell,file),'fixture');
  await exportGame({ root, dest, shell, title:'Test Game', key:'test' });
  assert.match(await readFile(join(dest,'Play.cmd'),'utf8'), /--content "%~dp0game"/);
  assert.match(await readFile(join(dest,'game/index.html'),'utf8'), /Fixture/);
  await assert.rejects(exportGame({root,dest,shell,title:'Test Game',key:'test'}), /EEXIST/);
  await assert.rejects(exportGame({root,dest:join(temporary,'unsafe'),shell,title:'bad & command',key:'test'}));
  assert.match(await readFile(join(dest,'game/index.html'),'utf8'), /Fixture/);
} finally { await rm(temporary,{recursive:true,force:true}); }
const bundleCheck = await mkdtemp(join(tmpdir(),'emeris-bundle-check-'));
try {
 const root=join(bundleCheck,'root'),shell=join(bundleCheck,'shell'),wv=join(bundleCheck,'wv');await mkdir(join(root,'dist'),{recursive:true});await mkdir(shell);await mkdir(wv);
 await writeFile(join(root,'dist/index.html'),'fixture');
 for(const file of ['EmerisShell.exe','EmerisShell.runtimeconfig.json','coreclr.dll','hostfxr.dll'])await writeFile(join(shell,file),'fixture');await writeFile(join(wv,'msedgewebview2.exe'),'fixture');
 const dest=join(bundleCheck,'player');await exportGame({root,shell,webview:wv,dest,title:'Game',key:'game'});
 assert.match(await readFile(join(dest,'README.txt'),'utf8'),/no Node/i);assert.equal(JSON.parse(await readFile(join(dest,'game.json'),'utf8')).title,'Game');assert.equal(JSON.parse(await readFile(join(dest,'BUILD-REPORT.json'),'utf8')).cleanMachineVerified,false);
 await assert.rejects(exportGame({root,shell,webview:join(bundleCheck,'missing'),dest:join(bundleCheck,'fail'),title:'Game',key:'game'}));
} finally {await rm(bundleCheck,{recursive:true,force:true});}
console.log('runtime smoke: occupied-port ownership, reload, multiple windows, silent/startup exit, timer cleanup and non-overwriting export pass');
