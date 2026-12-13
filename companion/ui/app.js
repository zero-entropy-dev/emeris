const $=id=>document.getElementById(id);
const send=(action,data={})=>window.chrome.webview.postMessage({action,...data});
let state, selected, review, checkpointId, pendingRestore, signature='', recentKey='', baselineKey='', failureShown=false;
const date=value=>new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
function notice(text){$('notice').hidden=false;$('notice').querySelector('span').textContent=text;}
$('notice').querySelector('button').onclick=()=>$('notice').hidden=true;
function tab(view){view=view===true?'info':view===false?'changes':view;for(const [key,id] of [['overview','overview-view'],['info','project-info'],['changes','changes-view'],['browser','browser-view']]){$(id).hidden=view!==key;$(key+'-tab').setAttribute('aria-pressed',String(view===key));}activeView=view;if(view==='browser')requestCatalog();if(view==='overview')window.Overview?.refresh();}
$('overview-tab').onclick=()=>tab('overview');
$('changes-tab').onclick=()=>tab(false);$('info-tab').onclick=()=>tab(true);
$('create').onclick=()=>{$('create-name').value='';$('create-dialog').showModal();};
$('create-dialog').addEventListener('close',()=>{if($('create-dialog').returnValue==='create')send('create',{name:$('create-name').value,template:$('create-template').value});});


$('open').onclick=$('welcome-open').onclick=()=>send('open');
$('folder').onclick=()=>send('folder');
for(const action of ['play','stop','release','check','refresh','release-folder','release-play'])$(action).onclick=()=>send(action);

$('scope').onclick=()=>$('scope-dialog').showModal();
$('baseline').onchange=()=>{selected=undefined;review=undefined;signature='';send('baseline',{id:$('baseline').value});};
$('checkpoint').onclick=()=>{$('checkpoint-name').value='';$('checkpoint-dialog').showModal();$('checkpoint-name').focus();};
$('checkpoint-dialog').addEventListener('close',()=>{if($('checkpoint-dialog').returnValue==='save')send('checkpoint',{name:$('checkpoint-name').value});});
$('restore').onclick=()=>{if(!review)return;pendingRestore={path:review.path,expectedHash:review.expectedHash,checkpointId};$('restore-title').textContent=review.path.split('/').pop();$('restore-copy').textContent=review.beforeExists?'Replace this file with its checkpoint contents.':'This file was added after the checkpoint. Restoring will remove it from the working folder.';$('restore-dialog').showModal();};
$('restore-dialog').addEventListener('close',()=>{if($('restore-dialog').returnValue==='restore'&&pendingRestore)send('restore',pendingRestore);pendingRestore=undefined;});
$('toggle-log').onclick=()=>{const open=$('logs').hidden;$('logs').hidden=!open;$('toggle-log').setAttribute('aria-expanded',String(open));$('log-arrow').textContent=open?'⌃':'⌄';};
function emptyDiff(){review=undefined;$('review-path').textContent='Choose a changed file';$('review-meta').textContent='Review what changed since your checkpoint.';$('restore').hidden=true;$('diff').replaceChildren();const p=document.createElement('p');p.className='diff-empty';p.textContent='Select a file to see its changes.';$('diff').append(p);}
function paintTask(task,p){
 if(task.running)failureShown=false;else if(task.exitCode>0&&!failureShown){failureShown=true;$('logs').hidden=false;$('toggle-log').setAttribute('aria-expanded','true');$('log-arrow').textContent='⌃';}for(const id of ['play','release','check'])$(id).disabled=!p||task.running;
 $('stop').hidden=!task.running;$('play').hidden=task.running;$('checkpoint').disabled=!p||!!p.scanError;
 $('task-status').textContent=task.running?`${task.kind} running`:task.report?.outcome==='stopped'?`${task.kind} stopped`:task.kind==='Idle'?'Ready to play':task.exitCode==null?`${task.kind} stopped`:`${task.kind} ${task.exitCode===0?'finished':`failed · exit ${task.exitCode}`}`;
 document.querySelector('.task').classList.toggle('running',task.running);document.querySelector('.task').classList.toggle('failed',!task.running&&task.exitCode>0);
 const logText=task.logs.join('\n');if($('logs').textContent!==logText){const nearEnd=$('logs').scrollHeight-$('logs').scrollTop-$('logs').clientHeight<30;$('logs').textContent=logText;if(nearEnd)$('logs').scrollTop=$('logs').scrollHeight;}

 for(const id of ['release-folder','release-play'])$(id).hidden=!task.releaseAvailable;
 const report=task.report;
 $('task-progress-panel').hidden=!task.running||task.kind==='Play'&&!report?.stage.startsWith('Preparing');
 if(report){$('task-stage').textContent=report.stage;$('task-elapsed').textContent=report.seconds.toFixed(1)+' s';}
 $('task-report').hidden=!report||task.running;
 if(report&&!task.running){$('task-report-title').textContent=report.stage;const key=JSON.stringify(report);if($('task-report-lines').dataset.key!==key){$('task-report-lines').dataset.key=key;$('task-report-lines').replaceChildren(...report.lines.map(text=>{const line=document.createElement('p');line.textContent=text;return line;}));}}
 window.Overview?.onTask(task,p);
}
function paint(next){
 if(next.app)$('docs-context').textContent='Emeris '+next.app.version+' · '+(next.project?.name??'App guide');
 const previousRoot=state?.project?.root;state=next;const p=next.project;
 if(previousRoot!==p?.root){results=undefined;openedFile=undefined;$('doc-edit').hidden=true;selected=undefined;signature='';baselineKey='';catalog=[];catalogRevision=undefined;catalogPending=false;docSelected='@emeris';docContent='';if($('docs-dialog').open){renderDocList();send('guide');}sourceSelected=undefined;sourceSignature='';$('source-path').textContent='Choose a file';$('source-text').textContent='';renderCatalog();emptyDiff();}
 $('welcome').hidden=!!p;$('workspace').hidden=!p;$('folder').hidden=!p;
 $('project-name').textContent=p?.name??'A place to follow your work.';$('folder').textContent=p?.root??'';$('folder').title='Open project folder';
 const rk=JSON.stringify([next.recent,p?.root,next.task.running]);
 if(rk!==recentKey){
  recentKey=rk;
  const focused=document.activeElement?.dataset?.move;
  const list=$('recent');
  list.replaceChildren(...next.recent.map((root,i)=>{
   const row=document.createElement('div'),open=document.createElement('button');
   const name=root.split(/[\\/]/).pop();
   open.textContent=name;open.title=root;open.disabled=!!next.task.running;
   if(root.toLowerCase()===p?.root.toLowerCase()){row.className='selected';open.setAttribute('aria-current','true');}
   open.onclick=()=>send('recent',{root});row.append(open);
   for(const step of [-1,1]){
    const move=document.createElement('button');
    move.className='move';move.textContent=step<0?'↑':'↓';
    move.dataset.move=root+':'+step;
    move.title='Move '+name+(step<0?' up':' down');move.setAttribute('aria-label',move.title);
    move.disabled=!next.recent[i+step];
    move.onclick=()=>send('move-project',{root,step});row.append(move);
   }
   return row;
  }));
  if(focused)for(const row of list.children)for(const b of row.children)
   if(b.dataset.move===focused)(b.disabled?row.children[0]:b).focus();
 }
 const task=next.task;paintTask(task,p);
 if(p&&!p.scanError&&p.contentRevision!==undefined&&p.contentRevision!==catalogRevision&&(activeView==='browser'||$('docs-dialog').open))requestCatalog();
 window.Overview?.onState(next);
 $('source-copy-path').disabled=!sourceSelected;
 if(!p)return;
 const info=p.information;
 if(info){$('version-summary').textContent='Project '+info.version+' · Engine '+info.engine;
 const rows=[['Project version',info.version],['Engine version',info.engine],['Engine relationship',info.mode],['App engine baseline',info.appEngine],['Git revision',info.git.available?info.git.branch+' @ '+info.git.commit:'Not available'],['Working tree',info.git.available?(info.git.changes?info.git.changes+' changed/untracked entries':'Clean'):info.git.message],['Last commit',info.git.available?info.git.message:'No commit information'],['Dependencies',info.dependenciesInstalled?'Installed folder present':'Not installed']];
 const ik=JSON.stringify(rows);if($('info-grid').dataset.key!==ik){$('info-grid').dataset.key=ik;$('info-grid').replaceChildren(...rows.map(([label,value])=>{const a=document.createElement('article'),l=document.createElement('small'),v=document.createElement('strong');l.textContent=label;v.textContent=value;a.append(l,v);return a;}));}
 $('create').disabled=task.running;}
 $('watch-status').textContent=p.scanError?'Watching paused · scan failed':'Watching folder';$('file-count').textContent=`${p.files} files · checked ${date(p.lastScan)}`;
 if(p.scanError)notice(p.scanError);
 const bk=JSON.stringify(p.checkpoints);if(bk!==baselineKey){baselineKey=bk;$('baseline').replaceChildren(...p.checkpoints.map(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.name;return o;}));}
 $('baseline').value=p.baseline.id;$('checkpoint-date').textContent=date(p.baseline.created);
 const query=$('changes-search').value.trim().toLowerCase(),kind=$('changes-kind').value;
 const visible=p.changes.filter(c=>c.path.toLowerCase().includes(query)&&(!kind||kind==='all'||c.kind===kind));
 $('changes-filter-count').textContent=visible.length+' of '+p.changes.length;
 $('changes-badge').textContent=p.changes.length||'';
 const key=JSON.stringify([p.root,p.baseline.id,p.changes,query,kind]);
 if(signature!==key){signature=key;$('change-count').textContent=p.changes.length;$('clean').hidden=!!p.changes.length;
  if(!visible.some(c=>c.path===selected)){selected=visible[0]?.path;emptyDiff();}
  $('files').replaceChildren(...visible.map(c=>{const b=document.createElement('button');b.className='file';b.setAttribute('aria-pressed',String(c.path===selected));b.title=c.path;const copy=document.createElement('span'),name=document.createElement('span'),dir=document.createElement('span'),kind=document.createElement('span');name.className='filename';name.textContent=c.path.split('/').pop();dir.className='directory';dir.textContent=c.path.includes('/')?c.path.slice(0,c.path.lastIndexOf('/')):'Project root';kind.className=`kind ${c.kind}`;kind.textContent=c.kind;copy.append(name,dir);b.append(copy,kind);b.onclick=()=>{selected=c.path;emptyDiff();for(const button of $('files').children)button.setAttribute('aria-pressed',String(button===b));send('review',{path:c.path});};return b;}));
  if(!visible.length&&p.changes.length){const empty=document.createElement('p');empty.className='list-empty';empty.textContent='No changes match these filters.';$('files').append(empty);}
  if(selected&&p.changes.some(c=>c.path===selected)&&!$('restore-dialog').open)send('review',{path:selected});
  else if(!p.changes.some(c=>c.path===selected)){selected=undefined;emptyDiff();}
 }
 $('restore').disabled=task.running||!!p.scanError;
}
window.chrome.webview.addEventListener('message',({data})=>{
 if(data.type?.startsWith('document-'))documentMessage(data);
 else if(data.type==='state')paint(data);
 else if(data.type==='task'&&state){state.task=data.task;paintTask(data.task,state.project);}
 else if(data.type==='catalog'&&data.root===state?.project?.root){
  catalogPending=false;
  if(data.revision!==undefined&&state.project.contentRevision!==undefined&&data.revision!==state.project.contentRevision){requestCatalog();return;}
  const old=catalog;catalog=data.files;catalogRevision=data.revision;renderCatalog();window.Overview?.onCatalog();
  if($('docs-dialog').open){renderDocList();
   if(results)searchDocuments();
   if(!isGuide(docSelected)){
   const current=catalog.find(f=>f.path===docSelected&&f.section==='Docs'),previous=old.find(f=>f.path===docSelected);
   if(!current)deletedDoc();else if(docMissing||!previous||current.hash!==previous.hash){docMissing=false;send('file',{path:docSelected});}
  }}
  const current=catalog.find(f=>f.path===sourceSelected),previous=old.find(f=>f.path===sourceSelected);
  if(current&&(!previous||current.hash!==previous.hash))send('file',{path:sourceSelected});
  else if(sourceSelected&&!current){sourceSelected=undefined;sourceSignature='';$('source-path').textContent='File no longer present';$('source-meta').textContent='Removed from project';$('source-text').textContent='';}
 }
 else if(data.type==='file-missing'&&data.root===state?.project?.root){if(data.path===docSelected)deletedDoc();if(data.path===sourceSelected){sourceSelected=undefined;$('source-path').textContent='File no longer present';$('source-text').textContent='';}requestCatalog();}
 else if(data.type==='file'&&data.root===state?.project?.root&&$('docs-dialog').open&&data.file.path===docSelected&&!docMissing){showDoc(data.file);}
 else if(data.type==='file'&&data.root===state?.project?.root&&data.file.path===sourceSelected){const f=data.file;const key=JSON.stringify(f);if(key!==sourceSignature){sourceSignature=key;$('source-path').textContent=f.path;$('source-meta').textContent=bytes(f.size)+' · Read-only'+(f.truncated?' · First 512 KiB shown':'')+(f.binary?' · Binary':'');const top=$('source-text').scrollTop,left=$('source-text').scrollLeft;$('source-text').textContent=f.content;$('source-text').scrollTop=top;$('source-text').scrollLeft=left;}}
 else if(data.type==='guide'){if(docSelected===data.file.path)showDoc(data.file);}
 else if(data.type==='created'){notice(data.message);tab(true);}
 else if(['overview','overview-error','copied'].includes(data.type)){window.Overview?.onMessage(data);}
 else if(data.type==='error'){catalogPending=false;notice(data.message);}
 else if(data.type==='restored'){notice('File restored. A recovery checkpoint preserves the previous files.');emptyDiff();}
 else if(data.type==='review'){
  if(data.review.path!==selected||$('restore-dialog').open)return;review=data.review;checkpointId=data.checkpointId;
  $('review-path').textContent=review.path;$('review-meta').textContent=`${review.beforeSize.toLocaleString()} → ${review.afterSize.toLocaleString()} bytes`;$('restore').hidden=false;
  const lines=review.binary?[{kind:'context',text:'Binary or large file. Text comparison is unavailable; restoring uses the exact checkpoint bytes.'}]:review.lines;
  const top=$('diff').scrollTop,left=$('diff').scrollLeft;
  $('diff').replaceChildren(...lines.map(line=>{const row=document.createElement('div');row.className=`diff-line ${line.kind}`;row.textContent=(line.kind==='added'?'+ ':line.kind==='removed'?'− ':'  ')+line.text;return row;}));
  $('diff').scrollTop=top;$('diff').scrollLeft=left;
 }
});

let catalog=[],sourceSelected,sourceSignature='',catalogRevision,catalogPending=false,activeView='overview';
$('changes-search').oninput=$('changes-kind').onchange=()=>{if(state?.project)paint(state);};
function requestCatalog(){if(catalogPending||!state?.project)return;catalogPending=true;send('catalog');}
const bytes=n=>n>=1048576?(n/1048576).toFixed(1)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' B';
$('browser-tab').onclick=()=>tab('browser');
$('browser-refresh').onclick=requestCatalog;
$('browser-search').oninput=renderCatalog;$('browser-sort').onchange=renderCatalog;$('browser-section').onchange=renderCatalog;
function renderCatalog(){
 const q=$('browser-search').value.toLowerCase(),order=$('browser-sort').value;
 const section=$('browser-section').value;
 const filtered=catalog.filter(f=>(f.path+' '+f.role).toLowerCase().includes(q)&&(!section||section==='all'||f.section===section));
 $('browser-summary').textContent=catalog.length+' files · '+bytes(catalog.reduce((sum,f)=>sum+f.size,0))+' · Generated folders and credentials excluded';
 $('browser-list').replaceChildren();
 for(const section of ['Code','Docs','Assets & other']){
  const files=filtered.filter(f=>f.section===section).sort((a,b)=>order==='size'?b.size-a.size||a.path.localeCompare(b.path):order==='name'?a.path.localeCompare(b.path):Number(!!b.role)-Number(!!a.role)||b.size-a.size||a.path.localeCompare(b.path));
  if(!files.length)continue;
  const group=document.createElement('section'),head=document.createElement('h3');head.textContent=section+' · '+files.length;group.append(head);
  for(const f of files){const b=document.createElement('button'),name=document.createElement('strong'),meta=document.createElement('small');b.className='browser-file';name.textContent=f.path;meta.textContent=bytes(f.size)+(f.role?' · '+f.role:'');b.append(name,meta);b.setAttribute('aria-pressed',String(sourceSelected===f.path));b.onclick=()=>{sourceSelected=f.path;$('source-copy-path').disabled=false;renderCatalog();send('file',{path:f.path});};group.append(b);}
  $('browser-list').append(group);
 }
 if(!filtered.length){const p=document.createElement('p');p.textContent='No files match this search.';$('browser-list').append(p);}
}
let docSelected='@emeris',docContent='',docRaw=false,docRecent=[],docMissing=false,docKey='';
$('docs-open').onclick=()=>{$('docs-dialog').showModal();renderDocList();if(state?.project)requestCatalog();openDoc(docSelected);};
$('docs-close').onclick=()=>$('docs-dialog').close();
$('docs-search').oninput=()=>{results=undefined;renderDocList();};
$('doc-find').oninput=()=>renderDoc();
$('doc-raw').onclick=()=>{docRaw=!docRaw;$('doc-raw').setAttribute('aria-pressed',String(docRaw));renderDoc();};
function openDoc(path){openedFile=undefined;$('doc-edit').hidden=true;if(window.Overview)window.Overview.documentHeading=undefined;docSelected=path;docMissing=false;docKey='';docContent='';$('doc-body').scrollTop=0;$('doc-body').textContent='Loading…';$('doc-title').textContent=path==='@emeris'?'Emeris guide':(isGuide(path)?refs[path.slice(1)]:path);docRecent=[path,...docRecent.filter(p=>p!==path)].slice(0,6);renderDocList();if(isGuide(path)&&path!=='@emeris')send('engine-guide',{page:path.slice(1)});else send(path==='@emeris'?'guide':'file',path==='@emeris'?{}:{path});}
function renderDocList(){
 $('doc-new').hidden=$('docs-fulltext').hidden=!state?.project;
 for(const key of Object.keys(refs))$('guide-'+key.toLowerCase()).setAttribute('aria-pressed',String(docSelected==='@'+key));
 $('docs-count').textContent=results?results.matches.length+' documents'+(results.skipped?' · '+results.skipped+' unreadable or large':''):'';
 const top=$('docs-list').scrollTop;
 const q=$('docs-search').value.toLowerCase();
 const docs=[{path:'@emeris',role:'App guide',size:0},...catalog.filter(f=>f.section==='Docs').sort((a,b)=>Number(!!b.role)-Number(!!a.role)||a.path.localeCompare(b.path))];
 $('docs-list').replaceChildren();
 for(const f of results?results.matches:docs.filter(f=>(f.path+' '+f.role).toLowerCase().includes(q))){const b=document.createElement('button'),title=document.createElement('strong'),meta=document.createElement('small');title.textContent=f.path==='@emeris'?'Emeris guide':f.path;meta.textContent=f.snippet??(f.role||'Project document')+(docRecent.includes(f.path)?' · Recent':'');b.append(title,meta);b.setAttribute('aria-pressed',String(docSelected===f.path));b.onclick=()=>{if(results)$('doc-find').value=$('docs-search').value.trim();openDoc(f.path);};$('docs-list').append(b);}
 if(!$('docs-list').children.length){const p=document.createElement('p');p.textContent='No documents match.';$('docs-list').append(p);}
 $('docs-list').scrollTop=top;
}
function deletedDoc(){observeDisk(null);openedFile=undefined;$('doc-edit').hidden=true;docMissing=true;docKey='';docContent='';docHeadings=[];$('doc-toc').replaceChildren();$('doc-meta').textContent='Removed from project';$('doc-body').textContent='This document was removed or renamed. Choose a current document from the list.';$('doc-matches').textContent='';}
function showDoc(f){observeDisk(f);openedFile=f;$('doc-edit').hidden=!f.hash||f.truncated||f.binary||isGuide(f.path)||f.path.split('/').some(part=>part.startsWith('.'));const key=JSON.stringify(f);if(key===docKey)return;docKey=key;docMissing=false;const top=$('doc-body').scrollTop,left=$('doc-body').scrollLeft;docContent=f.content;$('doc-meta').textContent=(isGuide(f.path)?'Included reference':bytes(f.size)+($('doc-edit').hidden?' · Read-only':' · Markdown'))+(f.truncated?' · First 512 KiB shown':'');renderDoc();$('doc-body').scrollTop=top;$('doc-body').scrollLeft=left;const jump=window.Overview?.documentHeading;if(jump?.path===f.path){const slug=jump.heading.toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu,'').replace(/ /g,'-');docHeadings.find(h=>h.slug===slug)?.node.scrollIntoView({block:'start'});window.Overview.documentHeading=undefined;}}
function docLink(path){
 if(path.startsWith('#')){const heading=docHeadings.find(h=>h.slug===path.slice(1));heading?.node.scrollIntoView({block:'start'});return;}
 if(/^[a-z]+:|^\/|^\\/i.test(path))return;
 if(isGuide(docSelected)){
   const name=path.split('#')[0].replace(/\.md$/i,'').toUpperCase();
   if(Object.hasOwn(refs,name))openDoc('@'+name);
   return;
 }
 let decoded;try{decoded=decodeURIComponent(path.split('#')[0]);}catch{return;}
 const parts=docSelected.split('/').slice(0,-1);for(const part of decoded.split('/')){if(part==='..'){if(!parts.length)return;parts.pop();}else if(part&&part!=='.')parts.push(part);}
 const found=catalog.find(f=>f.section==='Docs'&&f.path.toLowerCase()===parts.join('/').toLowerCase());if(found){openDoc(found.path);const anchor=path.split('#')[1];if(anchor&&window.Overview)window.Overview.documentHeading={path:found.path,heading:anchor};}
}
let docHeadings=[];
function renderDoc(preview=false){
 if(!preview&&docMissing){deletedDoc();return;}
 const body=preview?$('editor-preview'):$('doc-body'),toc=preview?document.createElement('div'):$('doc-toc');
 body.replaceChildren();toc.replaceChildren();if(!preview)docHeadings=[];
 const query=preview?'':$('doc-find').value.toLowerCase();let matches=0;
 const text=(parent,value)=>{
  if(!query){const span=document.createElement('span');span.textContent=value;parent.append(span);return;}
  let offset=0,index;while((index=value.toLowerCase().indexOf(query,offset))>=0){const before=document.createElement('span'),hit=document.createElement('mark');before.textContent=value.slice(offset,index);hit.textContent=value.slice(index,index+query.length);parent.append(before,hit);offset=index+query.length;matches++;}const tail=document.createElement('span');tail.textContent=value.slice(offset);parent.append(tail);
 };
 const inline=(parent,value)=>{
  const tokens=/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;let at=0;
  for(const m of value.matchAll(tokens)){text(parent,value.slice(at,m.index));const token=m[0];if(token.startsWith('`')){const code=document.createElement('code');text(code,token.slice(1,-1));parent.append(code);}else if(token.startsWith('**')){const strong=document.createElement('strong');text(strong,token.slice(2,-2));parent.append(strong);}else{const [,label,target]=token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);const local=!preview&&!/^[a-z]+:|^\/|^\\/i.test(target);const link=document.createElement(local?'button':'span');text(link,label);link.title=target;if(local){link.className='doc-link';link.onclick=()=>docLink(target);}parent.append(link);}at=m.index+token.length;}text(parent,value.slice(at));
 };
 if(docRaw&&!preview){const pre=document.createElement('pre');text(pre,docContent);body.append(pre);}
 else{
  let fence=false,code=[],list;
  for(const line of (preview?input.value:docContent).split(/\r?\n/)){
   if(/^\s*```/.test(line)){if(fence){const pre=document.createElement('pre');text(pre,code.join('\n'));body.append(pre);code=[];}fence=!fence;list=undefined;continue;}
   if(fence){code.push(line);continue;}
   const heading=line.match(/^(#{1,6})\s+(.+)$/);
   if(heading){list=undefined;const node=document.createElement('h'+heading[1].length);inline(node,heading[2]);const slug=heading[2].toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu,'').replace(/ /g,'-');if(!preview)docHeadings.push({node,slug});body.append(node);const jump=document.createElement('button');jump.textContent=heading[2];jump.onclick=()=>node.scrollIntoView({block:'start'});toc.append(jump);continue;}
   if(!line.trim()){list=undefined;continue;}
   const item=line.match(/^\s*(?:[-*+] |\d+\. )(.+)$/);if(item){if(!list){list=document.createElement(/^\s*\d/.test(line)?'ol':'ul');body.append(list);}const li=document.createElement('li');inline(li,item[1]);list.append(li);continue;}
   list=undefined;
   if(/^\s*\|/.test(line)){if(/^\s*\|[\s:|\-]+\|\s*$/.test(line))continue;const row=document.createElement('div');row.className='doc-table-row';for(const cell of line.trim().replace(/^\||\|$/g,'').split('|')){const el=document.createElement('span');inline(el,cell.trim());row.append(el);}body.append(row);continue;}
   const p=document.createElement('p');inline(p,line);body.append(p);
  }
  if(code.length){const pre=document.createElement('pre');text(pre,code.join('\n'));body.append(pre);}
 }
 if(!preview)$('doc-matches').textContent=query?matches+' matches':'';
}

let openedFile,draft,results;
const refs={ENGINE:'Framework',HOST:'Launch & recovery',MUSIC:'Music Lab'};
const isGuide=path=>path==='@emeris'||Object.hasOwn(refs,path.slice(1))&&path.startsWith('@');
for(const key of Object.keys(refs))$('guide-'+key.toLowerCase()).onclick=()=>openDoc('@'+key);
function searchDocuments(){
 const query=$('docs-search').value.trim();
 if(!state?.project)return;
 if(!query){results=undefined;renderDocList();return;}
 $('docs-count').textContent='Searching…';
 send('search-documents',{query,root:state.project.root});
}
$('docs-fulltext').onclick=searchDocuments;
$('docs-search').onkeydown=e=>{if(e.key==='Enter')searchDocuments();};
const templates={
 design:'# Design note\n\n## Player experience\n\n## Decisions\n\n## Open questions\n',
 plan:'# Working plan\n\n## Next work\n\n## How to verify\n\n## Later\n',
 log:'# Development log\n\n## '+new Date().toLocaleDateString()+'\n\n### Changes\n\n### Observations\n',
 workflow:'# Workflow\n\n## Where to start\n\n## Editing conventions\n\n## Checks\n\n## Handoff\n'
};
const input=$('editor-text'),pathBox=$('editor-path'),editor=$('editor');
function editorNote(message,error=false){
 $('editor-status').dataset.error=String(error);$('editor-status').textContent=message;
}
function observeDisk(file){
 if(!draft||draft.saving||draft.path!==docSelected||!draft.hash)return;
 const status=resourceStatus({id:draft.path,revision:draft.hash},file&&{id:file.path,revision:file.hash});
 if(status!=='current'){
  const reason={missing:'Document removed or renamed.',changed:'Changed on disk.',unavailable:'Cannot verify this document.'};
  editorNote(reason[status]+' Keep your draft as a copy, or reload.',true);
 }
}
function previewDraft(){
 renderDoc(true);
 if($('editor-status').dataset.error!=='true')editorNote((input.value.match(/\S+/g)?.length??0).toLocaleString()+' words · '+(input.value===draft.initial?'Unchanged':'Unsaved'));
}
function startDocument(file){
 if(!state.project||editor.open)return;
 const path=file?.path??'';
 draft={root:state.project.root,path,hash:file?.hash??'',initial:(file?.content??'').replace(/\r\n?/g,'\n'),saving:false};
 $('editor-title').textContent=file?'Edit Markdown':'New Markdown document';
 pathBox.value=path;pathBox.readOnly=!!file;
 $('editor-copy').hidden=$('editor-reload').hidden=!file;
 $('editor-template').hidden=!!file;$('editor-template').value='';
 input.value=draft.initial;editorNote('');previewDraft();editor.showModal();
 send('editing-document',{active:true});
 (file?input:pathBox).focus();
}
function finishDocument(){
 draft=undefined;editor.close();send('editing-document',{active:false});
}
function discard(){
 if(!draft||draft.saving)return false;
 if(input.value!==draft.initial&&!window.confirm('Discard the unsaved changes in this draft?'))return false;
 finishDocument();return true;
}
function saving(value){
 draft.saving=value;input.readOnly=value;
 for(const id of ['editor-save','editor-copy','editor-reload','editor-template','editor-cancel','editor-path'])$(id).disabled=value;
}
function saveDocument(){
 if(!draft||draft.saving)return;
 if(!pathBox.value.trim()){pathBox.focus();editorNote('Choose a filename ending in .md or .mdx.',true);return;}
 saving(true);editorNote('Saving…');
 send('save-document',{root:draft.root,path:pathBox.value.trim().replaceAll('\\','/'),expected:draft.hash,content:input.value});
}
function documentMessage(data){
 if(data.type==='document-results'){
   if(data.root!==state?.project?.root||data.query!==$('docs-search').value.trim())return;
   results=data.result;renderDocList();return;
 }
 if(!draft)return;
 saving(false);
 if(data.type==='document-error'){editorNote(data.message,true);return;}
 if(data.root!==state?.project?.root)return;
 finishDocument();results=undefined;$('docs-search').value='';$('doc-find').value='';
 docSelected=data.file.path;docMissing=false;docKey='';$('doc-title').textContent=docSelected;
 showDoc(data.file);renderDocList();requestCatalog();
}
$('doc-new').onclick=()=>startDocument();
$('doc-edit').onclick=()=>{if(openedFile?.hash&&openedFile.path===docSelected)startDocument(openedFile);};
$('editor-cancel').onclick=discard;
$('editor-save').onclick=saveDocument;
$('editor-copy').onclick=()=>{
 draft.hash='';pathBox.readOnly=false;
 pathBox.value=draft.path.replace(/\.mdx?$/i,ext=>'-copy'+ext);
 $('editor-copy').hidden=true;editorNote('Choose a new name and save. The original stays untouched.');pathBox.focus();
};
$('editor-reload').onclick=()=>{if(discard())openDoc(docSelected);};
editor.addEventListener('cancel',event=>{event.preventDefault();discard();});
editor.addEventListener('keydown',event=>{
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();saveDocument();}
});
input.oninput=previewDraft;
$('editor-template').onchange=()=>{
 const template=$('editor-template').value;
 if(input.value&&!window.confirm('Replace this draft with the selected template?'))return;
 input.value=templates[template]??'';
 if(!pathBox.value&&template)pathBox.value=template+'.md';
 previewDraft();input.focus();
};
let resourceStatus;
function startCompanion(compare){
 resourceStatus=compare;
 send('ready');
}
