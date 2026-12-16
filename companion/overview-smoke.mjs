/** Exercise the shipped interface with native-shaped project messages. No browser or game launch. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./ui/index.html',import.meta.url),'utf8');
const ids=[...html.matchAll(/id="([^"]+)"/g)].map(match=>match[1]);
assert.equal(ids.length,new Set(ids).size,'Unique IDs');
for(const rejected of ['brief-open','desk-focus','note-form','task-form','notebook-reload-dialog'])assert(!ids.includes(rejected),'Rejected feature removed: '+rejected);
assert(html.includes('src="emeris.ico"'));assert(!html.includes('class="emblem"'));assert(!html.includes('orbit-art'));
assert(readFileSync(new URL('./Companion.csproj',import.meta.url),'utf8').includes('Link="ui/emeris.ico"'));
assert.deepEqual(readFileSync(new URL('./emeris.ico',import.meta.url)),readFileSync(new URL('../hub/public/emeris.ico',import.meta.url)));
class Element {
 children=[];style={};dataset={};attributes={};events={};hidden=false;open=false;value='';textContent='';scrollTop=0;scrollLeft=0;scrollHeight=0;clientHeight=0;classList={toggle(){}};
 constructor(id=''){this.id=id;}
 setAttribute(key,value){this.attributes[key]=value;}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 addEventListener(name,callback){this.events[name]=callback;}
 querySelector(name){return this[name]??=new Element();}
 showModal(){this.open=true;}
 close(){this.open=false;}
 focus(){}
 scrollIntoView(){this.scrolled=true;}
}
const elements=new Map(ids.map(id=>[id,new Element(id)]));
const get=id=>{assert(elements.has(id),'Known element '+id);return elements.get(id);};
let receive;const messages=[];
const document={events:{},getElementById:get,createElement:()=>new Element(),querySelector:selector=>selector==='dialog[open]'?[...elements.values()].find(element=>element.open):new Element(),addEventListener(name,fn){this.events[name]=fn;}};
const window={chrome:{webview:{postMessage:message=>messages.push(message),addEventListener:(_event,callback)=>receive=callback}}};
const context=vm.createContext({document,window,Date,console});
import { resourceStatus } from '../src/lab/resource.js';
for(const script of ['app.js','overview.js'])vm.runInContext(readFileSync(new URL('./ui/'+script,import.meta.url),'utf8'),context);
context.startCompanion(resourceStatus);
const emit=data=>receive({data:JSON.parse(JSON.stringify(data))});
assert.equal(messages[0].action,'ready');
const now=new Date().toISOString();
const project={name:'Asterion',root:'C:/project',contentRevision:'r1',files:2,lastScan:now,baseline:{id:'base',name:'Before edits',created:now},checkpoints:[{id:'base',name:'Before edits',created:now}],changes:[{path:'src/main.ts',kind:'Modified',size:12}],checks:[]};
const idle={kind:'Idle',running:false,exitCode:null,logs:[]};
const state=(p=project,task=idle)=>({type:'state',project:p,recent:['C:/project','C:/other'],task});
const excerpt={path:'README.md',heading:'Playable build',text:'Three classes.\n\n<script>literal project content</script>',table:{columns:['Feature','State'],rows:[['Equipment','Five slots']]},truncated:false};
const overview={root:project.root,revision:'r1',description:'Actual game description',current:excerpt,direction:{...excerpt,path:'docs/design.md',heading:'Identity',text:'Committed combat.',table:null},priorities:{...excerpt,path:'docs/roadmap.md',heading:'Next priorities',text:'Review first.',table:{columns:['Priority','Deliver'],rows:[['Balance','Inspect losses']]}},areas:[{path:'src',files:1,bytes:500,changed:1},{path:'.',files:1,bytes:50,changed:0}],keyFiles:[{path:'src/main.ts',role:'Application entry',size:500}],documents:[{path:'README.md',role:'Start here',size:50}],commands:[{name:'smoke',command:'exit 0'}],warnings:[]};
emit(state());assert(messages.some(message=>message.action==='overview'));assert.equal(get('overview-view').hidden,false);
let mark=messages.length;emit(state());assert(!messages.slice(mark).some(message=>message.action==='overview'),'Deduplicate pending overview requests');
overview.atlas=[{path:'src/main.ts',size:50},{path:'src/theme.css',size:25}];
overview.history={entries:[{day:'2026-01-02',files:[{path:'src/main.ts',section:'Code',inferred:true,present:true}]}]};
emit({type:'overview',root:project.root,overview});
assert.equal(get('atlas-map').children.length,2);
get('atlas-edits').onclick();assert.equal(get('atlas-map').children.length,1);
get('atlas-all').onclick();get('atlas-query').value='theme';get('atlas-query').oninput();
assert.equal(get('atlas-map').children[0].children[0].textContent,'theme.css');
get('log-bars').children[0].onclick();assert(get('log-summary').textContent.includes('timestamps'));
get('log-now').onclick();assert(get('log-summary').textContent.includes(project.baseline.name));
assert.equal(get('overview-description').textContent,'Actual game description');
assert.equal(get('overview-current').children[0].children[1].textContent,'<script>literal project content</script>','Documents remain literal text');
assert.equal(get('current-source').textContent,'README.md ↗');
assert.equal(get('overview-priorities').children[0].className,'table-scroll','Actual priorities table is visible first');
assert.equal(get('overview-areas').children.length,2);assert.equal(get('overview-key-files').children.length,1);
assert.equal(get('overview-commands').children[0].children[0].textContent,'npm run smoke');
mark=messages.length;const original=get('overview-current').children[0];emit(state());assert.equal(get('overview-current').children[0],original,'Heartbeats preserve reader DOM');assert(!messages.slice(mark).some(message=>message.action==='overview'));
get('current-source').onclick();assert.equal(messages.at(-1).action,'file');assert.equal(messages.at(-1).path,'README.md');
emit({type:'file',root:project.root,file:{path:'README.md',size:50,content:'# Project\n\n## Playable build\nCurrent',binary:false,truncated:false}});
assert.equal(get('doc-body').children[1].scrolled,true,'Source links jump to the extracted heading');get('docs-close').onclick();
get('overview-areas').children[0].onclick();assert.equal(get('browser-view').hidden,false);assert.equal(get('browser-search').value,'src/');
get('overview-changed-files').children[0].onclick();assert.equal(get('changes-view').hidden,false);assert.equal(get('changes-search').value,'src/main.ts');assert.equal(messages.at(-1).action,'review');
get('overview-tab').onclick();
const checks=[{id:'one',revision:'r1',finished:now,outcome:'success',summary:'Checks passed'}];
emit(state({...project,checks}));assert.equal(get('overview-check-result').textContent,'Passed');assert.match(get('overview-check-freshness').textContent,/matches/);
emit(state({...project,checks,contentRevision:'r2'}));assert.equal(messages.at(-1).action,'overview');assert.match(get('overview-check-freshness').textContent,/changed/);
emit({type:'overview',root:project.root,overview});assert.equal(messages.at(-1).action,'overview','A stale response is not adopted');
emit({type:'overview',root:project.root,overview:{...overview,revision:'r2',current:{...excerpt,text:'Updated source',table:null}}});assert.equal(get('overview-current').children[0].children[0].textContent,'Updated source');
emit(state({...project,checks,contentRevision:'r2',scanError:'Scan failed'}));assert.match(get('overview-check-freshness').textContent,/unverified/);assert.match(get('overview-status').textContent,/last known/);
get('changes-tab').onclick();mark=messages.length;emit(state({...project,contentRevision:'r3'}));assert(!messages.slice(mark).some(message=>message.action==='overview'),'Hidden overview does not poll source');
get('overview-tab').onclick();emit({type:'overview-error',root:project.root,message:'Missing source'});assert.match(get('overview-status').textContent,/Missing source/);
mark=messages.length;emit(state({...project,contentRevision:'r3'}));assert(!messages.slice(mark).some(message=>message.action==='overview'),'Avoid repeated failed reads');
get('overview-refresh').onclick();assert.equal(messages.at(-1).action,'overview');
emit(state({...project,root:'C:/other',name:'Other',contentRevision:'b1'}));emit({type:'overview',root:project.root,overview});assert.notEqual(get('overview-description').textContent,'Actual game description','Old project cannot populate a new overview');
emit({type:'overview',root:'C:/other',overview:{...overview,root:'C:/other',revision:'b1',description:'Other project',current:null,direction:null,priorities:null}});assert.match(get('overview-current').children[0].textContent,/No current-build/);
emit({type:'catalog',root:'C:/other',revision:'b1',files:[{path:'src/main.ts',section:'Code',role:'Application entry',size:500}]});
get('command-open').onclick();get('command-query').value='src/main';get('command-query').oninput();get('command-query').onkeydown({key:'Enter',preventDefault(){}});assert.equal(messages.at(-1).path,'src/main.ts');
get('source-copy-path').onclick();assert.equal(messages.at(-1).text,'C:/other/src/main.ts');
assert(!messages.some(message=>['journal','journal-save'].includes(message.action)),'Overview never loads or writes notebooks');
const css=readFileSync(new URL('./ui/overview.css',import.meta.url),'utf8');assert(css.includes('prefers-reduced-motion'));assert(css.includes('@media(max-width:1100px)'));assert(!css.includes('orbit'));assert(!css.includes('https://'));
console.log('Project overview UI OK: source excerpts, actual priorities, source links, folder navigation, changes, checks, live refresh, stale/missing responses, project isolation, original logo and no notebook workflow.');

// Shared navigation should leave ordinary editor shortcuts alone.
let navigate;
vm.runInNewContext(readFileSync(new URL('./ui/controls.js',import.meta.url),'utf8'),{
  document:{addEventListener:(name,fn)=>{if(name==='keydown')navigate=fn;}}
});
let focus=-1;
const group={id:'atlas-map',querySelectorAll:()=>buttons};
const buttons=[0,1,2].map(i=>({matches:()=>true,closest:()=>group,getClientRects:()=>[{}],focus:()=>focus=i}));
const move=(index,key,extra={})=>navigate({key,target:buttons[index],preventDefault(){},stopPropagation(){},...extra});
move(0,'ArrowLeft');assert.equal(focus,2);assert.equal(buttons[2].tabIndex,0);
move(2,'Home');assert.equal(focus,0);
move(0,'End');assert.equal(focus,2);
move(2,'ArrowRight',{shiftKey:true});assert.equal(focus,2);
move(2,'ArrowRight');assert.equal(focus,0);
navigate({key:'ArrowRight',target:{closest:()=>null}});
assert.equal(focus,0);

// Exercise the same local compiler script as WebView2, without starting a browser.
import { analyse,compare } from './ui/simulation-graph.js';
import { installArchitecture } from './ui/architecture.js';
import { readdirSync } from 'node:fs';
const sandbox={};
assert.match(readFileSync(new URL('./ui/log.css',import.meta.url),'utf8'),/#architecture\s*\{[^}]*max-width:\s*none/,'Architecture needs the full working width');
vm.runInNewContext(readFileSync(new URL('../node_modules/typescript/lib/typescript.js',import.meta.url),'utf8'),sandbox);
const sim=new URL('../src/sim/',import.meta.url);
const sources=Object.fromEntries(readdirSync(sim).filter(n=>n.endsWith('.ts')).map(n=>['src/sim/'+n,readFileSync(new URL(n,sim),'utf8')]));
const world='src/sim/world.ts',rng='src/sim/rng.ts',step='src/sim/step.ts';
const live=analyse(sandbox.ts,sources);
assert(live.get(world).imports.has(rng)&&live.get(rng).users.has(world));
assert(live.get(world).users.has(step)&&live.get(world).users.has('src/sim/index.ts'));
for(const file of live.values()){
  assert.equal(file.warnings.length,0);assert.equal(file.unresolved.size,0);
  for(const fn of file.functions)assert(file.text.split(/\r?\n/)[fn.line-1].includes(fn.name));
}
const old={[world]:"// import './ignored'\nimport './gone'; import './absent'; import('lib');\nconst build = () => 1;",
  'src/sim/gone.ts':'export function gone(){}'};
const previous=analyse(sandbox.ts,old);
assert.deepEqual([...previous.get(world).unresolved],['./absent','lib']);
assert.equal(previous.get(world).functions[0].line,3);
const delta=compare(previous,live);
assert(delta.find(r=>r.path===world).links.some(l=>!l.added&&l.target.endsWith('gone.ts')));
assert(delta.some(r=>r.path===rng&&r.status==='Added'));
let handler,request;
globalThis.document={...document,createElementNS:()=>new Element(),head:{append:script=>script.onload()}};
globalThis.window={ts:sandbox.ts,chrome:{webview:{addEventListener:(_,fn)=>handler=fn}}};
globalThis.Option=class {constructor(text,value){this.text=text;this.value=value;}};
installArchitecture(()=>project,(_,payload)=>request=payload);
get('architecture-open').onclick();
assert.equal(request.from,'base');
const reply={type:'architecture',...request,pair:{before:old,after:sources}};
await handler({data:{...reply,requestId:'obsolete'}});
assert.equal(get('arch-files').children.length,0);
await handler({data:reply});
assert.equal(get('arch-files').children.length,delta.length,get('arch-summary').textContent);
const detailButton=name=>get('arch-details').children.find(b=>b.textContent.startsWith(name));
detailButton('createWorld').onclick();
assert(get('arch-code').children[1].textContent.includes('createWorld'));
detailButton('rng.ts').onclick();assert(get('arch-path').textContent.includes(rng));
get('arch-files').children.find(b=>b.dataset.path===world).onclick();
get('arch-details').children[0].children[0].onclick();
assert.equal(get('arch-code').textContent,old[world]);
assert(detailButton('./absent'));
console.log('Architecture Lab OK:',live.size,'simulation files,', [...live.values()].reduce((n,f)=>n+f.imports.size,0),'links, selection, snapshots, missing imports and function jumps');
