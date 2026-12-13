/** Headless message/interaction checks, not a visual acceptance test. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./ui/index.html',import.meta.url),'utf8');
class Element {
  dataset={};children=[];hidden=false;open=false;value='';textContent='';attributes={};events={};classList={toggle(){}};scrollTop=0;scrollLeft=0;scrollHeight=0;clientHeight=0;
  constructor(id=''){this.id=id;}
  setAttribute(k,v){this.attributes[k]=v;}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  addEventListener(name,fn){this.events[name]=fn;}
  querySelector(name){return this[name]??=new Element();}
  showModal(){this.open=true;}
  focus(){}
  close(){this.open=false;}
  scrollIntoView(){}
}
const elements=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element(m[1])]));
const get=id=>{assert(elements.has(id),`UI element ${id} exists`);return elements.get(id);};
const messages=[];let receive;
const document={getElementById:get,createElement:()=>new Element(),querySelector:()=>new Element()};
const window={chrome:{webview:{postMessage:m=>messages.push(m),addEventListener:(_name,fn)=>receive=fn}}};
import { resourceStatus } from '../src/lab/resource.js';
const context=vm.createContext({document,window,Date,console});
vm.runInContext(readFileSync(new URL('./ui/app.js',import.meta.url),'utf8'),context);
context.startCompanion(resourceStatus);
assert.equal(messages[0].action,'ready');
const project={name:'Test',root:'C:/test',files:2,lastScan:new Date().toISOString(),baseline:{id:'baseline',name:'Before',created:new Date().toISOString()},checkpoints:[{id:'baseline',name:'Before',created:new Date().toISOString()}],changes:[{path:'src/test.ts',kind:'Modified',before:'old',after:'reviewed',size:20}]};
const state={type:'state',project,recent:['C:/test'],task:{kind:'Idle',running:false,exitCode:null,logs:[]}};
receive({data:state});assert.equal(get('welcome').hidden,true);assert.equal(get('change-count').textContent,1);
receive({data:{...state,recent:['C:/other','C:/test']}});
const [top,bottom]=get('recent').children;
assert.equal(top.children[1].disabled,true);assert.equal(bottom.children[2].disabled,true);
assert.equal(bottom.className,'selected');
bottom.children[1].onclick();
assert.equal(messages.at(-1).action,'move-project');assert.equal(messages.at(-1).step,-1);
assert.equal(messages.at(-1).root,project.root);
top.children[0].onclick();assert.equal(messages.at(-1).action,'recent');
receive({data:state});
get('files').children[0].onclick();assert.equal(messages.at(-1).action,'review');
receive({data:{type:'review',checkpointId:'baseline',review:{path:'src/test.ts',expectedHash:'reviewed',beforeExists:true,beforeSize:12,afterSize:20,binary:false,lines:[{kind:'removed',text:'old'},{kind:'added',text:'<script>untrusted text</script>'}]}}});
assert.equal(get('diff').children[1].textContent,'+ <script>untrusted text</script>');
get('restore').onclick();assert.equal(get('restore-dialog').open,true);
receive({data:{type:'review',checkpointId:'baseline',review:{path:'src/test.ts',expectedHash:'unreviewed'}}});
get('restore-dialog').returnValue='restore';get('restore-dialog').open=false;get('restore-dialog').events.close();
assert.equal(messages.at(-1).action,'restore');assert.equal(messages.at(-1).expectedHash,'reviewed','confirmation retains the reviewed version');
receive({data:{...state,task:{kind:'Build',running:false,exitCode:7,logs:['error text']}}});
assert.match(get('task-status').textContent,/failed/);assert.equal(get('logs').textContent,'error text');
receive({data:{...state,project:{...project,changes:[]}}});assert.equal(get('restore').hidden,true);assert.equal(get('clean').hidden,false);
get('checkpoint').onclick();get('checkpoint-name').value='A checkpoint';get('checkpoint-dialog').returnValue='save';get('checkpoint-dialog').events.close();assert.equal(messages.at(-1).name,'A checkpoint');
for(const id of ['play','release','check','stop','refresh','release-folder','release-play']){get(id).onclick();assert.equal(messages.at(-1).action,id);}
receive({data:{type:'error',message:'Conflict: file changed'}});assert.equal(get('notice').hidden,false);
console.log('companion UI smoke: project state, source-as-text, diffs, frozen restore confirmation, checkpoints, task commands and errors pass');

get("create").onclick();get("create-name").value="My Game";get("create-template").value="blank";get("create-dialog").returnValue="create";get("create-dialog").events.close();assert.equal(messages.at(-1).action,"create");get("info-tab").onclick();assert.equal(get("changes-view").hidden,true);

receive({data:{...state,project:{...project,information:{version:'0.1.3',engine:'0.0.7',mode:'Linked working engine',appEngine:'0.0.7',dependenciesInstalled:true,git:{available:true,branch:'test',commit:'abc1234',changes:2,message:'Fixture commit'}}}}});assert.match(get('version-summary').textContent,/0.1.3/);assert.doesNotMatch(get('version-summary').textContent,/abc1234/);assert.equal(get('info-grid').children.length,8);

get('docs-open').onclick();assert.equal(get('docs-dialog').open,true);assert.equal(messages.at(-1).action,'guide');
receive({data:{type:'guide',file:{path:'@emeris',content:'# Emeris guide\n\n## Sharing\nA complete folder.',size:60}}});assert.equal(get('doc-toc').children.length,2);
get('docs-close').onclick();assert.equal(get('docs-dialog').open,false);
receive({data:{...state,project:null}});get('docs-open').onclick();assert.equal(messages.at(-1).action,'guide');get('docs-close').onclick();
assert(!elements.has('about'));assert(!elements.has('readme'));assert(!elements.has('engine-doc'));assert(!elements.has('product-doc'));assert(!elements.has('build'));

receive({data:{...state,task:{kind:'Build',running:true,exitCode:null,logs:[],report:{stage:'Bundling game code',seconds:2.4,outcome:'running',lines:[]}}}});assert.equal(get('task-progress-panel').hidden,false);assert.equal(get('task-stage').textContent,'Bundling game code');
receive({data:{type:'task',task:{kind:'Build',running:false,exitCode:0,logs:[],report:{stage:'Build completed',seconds:4.5,outcome:'success',lines:['Output: Web game','Windows executable: Not created']}}}});assert.equal(get('task-report').hidden,false);assert.equal(get('task-report-lines').children.length,2);assert.equal(get('task-progress-panel').hidden,true);

receive({data:state});get('browser-sort').value='size';get('browser-tab').onclick();assert.equal(messages.at(-1).action,'catalog');assert.equal(get('changes-view').hidden,true);
receive({data:{type:'catalog',root:'C:/test',files:[{path:'README.md',size:30,section:'Docs',role:'Start here'},{path:'src/small.ts',size:10,section:'Code',role:'Application entry'},{path:'src/large.ts',size:1000,section:'Code',role:''}]}});
assert.equal(get('browser-list').children.length,2);const code=get('browser-list').children[0];assert.match(code.children[0].textContent,/Code/);assert.equal(code.children[1].children[0].textContent,'src/large.ts');
code.children[1].onclick();assert.equal(messages.at(-1).action,'file');
receive({data:{type:'file',root:'C:/test',file:{path:'src/large.ts',size:1000,content:'<script>literal</script>',truncated:false,binary:false}}});assert.equal(get('source-text').textContent,'<script>literal</script>');
get('browser-search').value='readme';get('browser-search').oninput();assert.equal(get('browser-list').children.length,1);assert.match(get('browser-list').children[0].children[0].textContent,/Docs/);
receive({data:{type:'task',task:{kind:'Release',running:false,exitCode:0,logs:[],releaseAvailable:true,report:{stage:'Release completed',seconds:12,outcome:'success',lines:['Windows release ready']}}}});assert.equal(get('release-folder').hidden,false);assert.equal(get('release-play').hidden,false);
receive({data:{type:'task',task:{kind:'Release',running:false,exitCode:1,logs:['failed'],releaseAvailable:false,report:{stage:'Release failed',seconds:1,outcome:'failed',lines:[]}}}});assert.equal(get('release-folder').hidden,true);
console.log('Files / Release UI checks OK: grouping, size order, search, literal previews, no Build button, verified result actions');

get('browser-search').value='';get('browser-section').value='Docs';get('browser-section').onchange();assert.equal(get('browser-list').children.length,1);assert.match(get('browser-list').children[0].children[0].textContent,/Docs/);
assert(html.includes('▶ Play'));assert(!html.includes('â€'));

get('docs-open').onclick();receive({data:{type:'catalog',root:'C:/test',files:[{path:'docs/product.md',size:90,section:'Docs',role:'Current behaviour'},{path:'src/code.ts',size:10,section:'Code',role:''}]}});
assert.equal(get('docs-list').children.length,2);get('docs-list').children[1].onclick();assert.equal(messages.at(-1).path,'docs/product.md');
receive({data:{type:'file',root:'C:/test',file:{path:'docs/product.md',size:90,content:'# Product\n\n## Combat\n<script>never execute</script>\n**Damage** and `code`',truncated:false}}});assert.equal(get('doc-toc').children.length,2);
get('doc-find').value='damage';get('doc-find').oninput();assert.equal(get('doc-matches').textContent,'1 matches');get('doc-raw').onclick();assert.equal(get('doc-raw').attributes['aria-pressed'],'true');
get('docs-search').value='missing';get('docs-search').oninput();assert.equal(get('docs-list').children[0].textContent,'No documents match.');
const css=readFileSync(new URL('./ui/app.css',import.meta.url),'utf8');assert(css.includes('height:100dvh'));assert(css.includes('min-height:0'));assert(!css.includes('62vh'));assert(!css.includes('position:sticky;top:0;height:100vh'));
console.log('Document library checks OK: one entry, no-project guide, scoped docs, headings, search, source mode and literal untrusted text. Layout contracts OK; visual acceptance remains manual.');

// The normal state heartbeat should update an already open library, without manual reopening.
get('docs-search').value='';get('doc-find').value='';if(get('doc-raw').attributes['aria-pressed']==='true')get('doc-raw').onclick();
receive({data:{type:'catalog',root:'C:/test',revision:'r1',files:[{path:'docs/product.md',size:90,section:'Docs',role:'Current behaviour',hash:'one'}]}});
get('docs-list').children[1].onclick();receive({data:{type:'file',root:'C:/test',file:{path:'docs/product.md',size:90,content:'# Old',truncated:false}}});
get('doc-body').scrollTop=121;get('docs-list').scrollTop=35;
const watching=revision=>({...state,project:{...project,contentRevision:revision}});
let mark=messages.length;receive({data:watching('r2')});assert(messages.slice(mark).some(m=>m.action==='catalog'),'watch refreshes an open library');
mark=messages.length;receive({data:watching('r2')});assert(!messages.slice(mark).some(m=>m.action==='catalog'),'deduplicate in-flight catalogue requests');
receive({data:{type:'catalog',root:'C:/test',revision:'r2',files:[{path:'docs/product.md',size:90,section:'Docs',role:'Current behaviour',hash:'two'}]}});assert.equal(messages.at(-1).action,'file');
receive({data:{type:'file',root:'C:/test',file:{path:'docs/product.md',size:90,content:'# New',truncated:false}}});assert.equal(get('doc-body').scrollTop,121);assert.equal(get('docs-list').scrollTop,35);assert.equal(get('doc-toc').children[0].textContent,'New');
mark=messages.length;receive({data:watching('r2')});assert(!messages.slice(mark).some(m=>m.action==='catalog'),'unchanged heartbeat does not refetch');
receive({data:watching('r3')});receive({data:{type:'catalog',root:'C:/test',revision:'r3',files:[{path:'README.md',size:42,section:'Docs',role:'Start here',hash:'readme'}]}});
assert.equal(get('docs-list').children.length,2);assert.equal(get('docs-list').children[1].children[0].textContent,'README.md');assert.equal(get('doc-meta').textContent,'Removed from project');assert.match(get('doc-body').textContent,/removed or renamed/);
receive({data:{type:'file',root:'C:/test',file:{path:'docs/product.md',content:'# Stale response'}}});assert.equal(get('doc-meta').textContent,'Removed from project','late deleted-file response cannot resurrect a document');
receive({data:watching('r4')});receive({data:{type:'catalog',root:'C:/test',revision:'r4',files:[{path:'docs/product.md',size:40,section:'Docs',role:'Current behaviour',hash:'three'}]}});
receive({data:{type:'file',root:'C:/test',file:{path:'docs/product.md',size:40,content:'# Recreated',truncated:false}}});assert.equal(get('doc-toc').children[0].textContent,'Recreated');
get('docs-close').onclick();get('changes-tab').onclick();mark=messages.length;receive({data:watching('r5')});assert(!messages.slice(mark).some(m=>m.action==='catalog'),'hidden viewers do not trigger reads');
get('browser-tab').onclick();receive({data:{type:'catalog',root:'C:/test',revision:'r5',files:[]}});receive({data:watching('r6')});assert.equal(messages.at(-1).action,'catalog','file browser also refreshes');
receive({data:{type:'catalog',root:'C:/test',revision:'r6',files:[]}});mark=messages.length;receive({data:{...watching('r7'),project:{...project,contentRevision:'r7',scanError:'Scan failed'}}});assert(!messages.slice(mark).some(m=>m.action==='catalog'),'scan failure leaves last valid viewer intact');
console.log('Live viewer checks OK: content edits, additions/deletions, recreation, scroll retention, unchanged scans, in-flight deduplication, hidden views and scan failures.');
get('docs-open').onclick();
get('doc-new').onclick();
assert.equal(get('editor').open,true);
get('editor-template').value='plan';get('editor-template').onchange();
assert.equal(get('editor-path').value,'plan.md');
assert.equal(get('editor-preview').children[0].children[0].textContent,'Working plan');
get('editor-save').onclick();
assert.equal(messages.at(-1).expected,'');
receive({data:{type:'document-error',message:'Already exists'}});
assert(get('editor').open && get('editor-text').value.includes('Next work'));
get('editor-path').value='Sketch.md';
get('editor').events.keydown({ctrlKey:true,key:'s',preventDefault(){}});
assert.equal(messages.at(-1).path,'Sketch.md');
const saved={path:'Sketch.md',hash:'old',content:'First',size:5,truncated:false,binary:false};
receive({data:{type:'document-saved',root:project.root,file:saved}});
assert.equal(get('editor').open,false);
get('doc-edit').onclick();get('editor-text').value='Mine';get('editor-text').oninput();
receive({data:{type:'file',root:project.root,file:{...saved,hash:'other',content:'Theirs'}}});
assert.equal(get('editor-text').value,'Mine');
assert.equal(get('editor-status').dataset.error,'true');
get('editor-save').onclick();assert.equal(messages.at(-1).expected,'old');
receive({data:{type:'document-error',message:'Changed'}});
get('editor-copy').onclick();get('editor-save').onclick();
assert.equal(messages.at(-1).expected,'');assert.equal(messages.at(-1).path,'Sketch-copy.md');
receive({data:{type:'document-saved',root:project.root,file:{...saved,path:'Sketch-copy.md',content:'Mine'}}});
get('docs-search').value='Mine';get('docs-fulltext').onclick();
assert.equal(messages.at(-1).action,'search-documents');
receive({data:{type:'document-results',root:project.root,query:'Mine',result:{matches:[{path:'Sketch-copy.md',snippet:'Mine'}],skipped:0}}});
assert.equal(get('docs-list').children.length,1);
get('guide-engine').onclick();assert.equal(messages.at(-1).page,'ENGINE');
assert.equal(get('doc-edit').hidden,true);
console.log('Editor UI OK: preview, templates, conflicts, stale revisions, copies, search and engine guides');
