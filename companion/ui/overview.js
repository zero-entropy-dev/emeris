/* A read-only view of the project. Every excerpt retains its document and heading. */
(() => {
  let root, overview, pending = false, failedRevision, rendered = '', statusKey = '';
  let requestedDay;
  let commands = [], commandIndex = 0;
  const node = (tag, text, className) => {
    const result = document.createElement(tag);
    if (text !== undefined) result.textContent = text;
    if (className) result.className = className;
    return result;
  };
  const plain = text => String(text ?? '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|`/g, '').replace(/^#{1,6}\s+/gm, '');
  function button(text, action, className) {
    const result = node('button', text, className); result.type = 'button'; result.onclick = action; return result;
  }
  function openDocument(path, heading) {
    $('docs-dialog').showModal(); renderDocList(); requestCatalog(); openDoc(path);
    if (heading && heading !== 'Introduction') window.Overview.documentHeading = { path, heading };
  }
  function openFile(path) {
    tab('browser'); sourceSelected = path; $('source-copy-path').disabled = false;
    renderCatalog(); send('file', { path });
  }
  function sourceLink(id, excerpt) {
    const link = $(id); link.disabled = !excerpt;
    link.textContent = excerpt ? excerpt.path + ' ↗' : 'No document found';
    link.title = excerpt ? excerpt.heading : '';
    link.onclick = () => { if (excerpt) openDocument(excerpt.path, excerpt.heading); };
  }
  function renderExcerpt(id, excerpt, fallback, tableFirst = false) {
    const target = $(id); target.replaceChildren();
    if (!excerpt || (!excerpt.text && !excerpt.table?.rows.length)) { target.append(node('p', fallback, 'empty-state')); return; }
    const copy = node('div', undefined, 'excerpt-copy');
    for (const paragraph of excerpt.text.split(/\n\s*\n/).filter(Boolean)) copy.append(node('p', plain(paragraph)));
    let wrapper;
    if (excerpt.table?.rows.length) {
      wrapper = node('div', undefined, 'table-scroll');
      const table = node('table'); const head = node('thead'); const headRow = node('tr');
      for (const column of excerpt.table.columns) { const th = node('th', plain(column)); th.setAttribute('scope', 'col'); headRow.append(th); }
      head.append(headRow); table.append(head);
      const body = node('tbody');
      for (const row of excerpt.table.rows) { const tr = node('tr'); for (const cell of row) tr.append(node('td', plain(cell))); body.append(tr); }
      table.append(body); wrapper.append(table);
    }
    if (tableFirst && wrapper) target.append(wrapper);
    target.append(copy);
    if (!tableFirst && wrapper) target.append(wrapper);
    if (excerpt.truncated) target.append(node('p', 'Excerpt shortened. Open the source for the full section.', 'fine-print'));
  }
  function refresh(force = false) {
    if (!state?.project || pending || state.project.scanError) return;
    const today = new Date().toDateString();
    if (!force && today === requestedDay && (overview?.revision === state.project.contentRevision || failedRevision === state.project.contentRevision)) return;
    requestedDay = today;
    pending = true; $('overview-status').textContent = overview ? 'Refreshing project files…' : 'Reading project files…';
    send('overview');
  }
  let selected='latest', changedOnly=false;
  function review(path){
    $('changes-search').value=path;$('changes-kind').value='all';
    tab('changes');signature='';paint(state);
  }
  function renderLog(){
    const p=state?.project;
    if(!p||!overview)return;
    const history=overview.history?.entries??[];
    const active=history.filter(d=>d.files.length);
    const max=Math.max(1,...active.map(d=>d.files.length));
    const bars=$('log-bars');
    const format=day=>new Date(day+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'});
    const groups=['Code','Docs','Other'];
    const group=f=>groups.includes(f.section)?f.section:'Other';
    const current=()=>selected==='latest'?active.at(-1):active.find(d=>d.day===selected);
    const summary=d=>{
      const inferred=d.files.filter(f=>f.inferred).length;
      return d.files.length+(d.files.length===1?' file':' files')+(inferred?' · '+inferred+' from timestamps':' · observed locally');
    };
    function detail(day){
      $('log-title').textContent=day?(day===history.at(-1)?'Today':format(day.day)):'Working changes';
      $('log-summary').textContent=day?summary(day):p.changes.length+' changes since '+p.baseline.name;
      const rows=(day?day.files:p.changes).map(f=>{
        const item=day&&!f.present?node('div',undefined,'delta'):button('',()=>day?openFile(f.path):review(f.path),'delta');
        item.title=f.path+(day?(f.present?' · Open current source':' · No longer present'):' · Review change');
        item.append(node('span',f.path),node('b',day?(f.present?group(f):'Removed'):f.kind));
        return item;
      });
      $('log-files').replaceChildren(...(rows.length?rows:[node('p','No changes since checkpoint.','empty-state')]));
      $('log-files').scrollTop=0;
    }
    $('log-range').textContent=overview.history?.notice||active.length+' of '+history.length+' days active';
    $('log-first').textContent=history.length?format(history[0].day):'';
    $('log-last').textContent=history.length?format(history.at(-1).day):'';
    $('log-scale').textContent=active.length?'Peak '+max+(max===1?' file':' files'):'No file activity in this period';
    function choose(day){
      selected=day?.day??'';
      for(const bar of bars.children){
        bar.setAttribute('aria-pressed',String(bar.dataset.id===selected));
        bar.tabIndex=bar.dataset.id===(day??active.at(-1))?.day?0:-1;
      }
      detail(day);
    }
    $('log-now').onclick=()=>choose();
    bars.replaceChildren(...history.map((day,i)=>{
      const bar=button('',()=>choose(day),'log-bar');
      bar.disabled=!day.files.length;
      bar.tabIndex=day===(current()??active.at(-1))?0:-1;
      const counts=groups.map(k=>day.files.filter(f=>group(f)===k).length);
      bar.title=day.day+' · '+groups.map((k,j)=>counts[j]+' '+k).join(' · ');
      bar.setAttribute('aria-label',bar.title);bar.dataset.id=day.day;
      bar.setAttribute('aria-pressed',String(day===current()));
      bar.dataset.week=String(i%7===0);
      for(const [index,value] of counts.entries()){
        const part=node('i');part.dataset.group=groups[index];part.style.height=100*value/max+'%';bar.append(part);
      }
      if(day.files.length){
        bar.onmouseenter=bar.onfocus=()=>{if(day!==current())detail(day);};
        bar.onmouseleave=bar.onblur=()=>{if(day!==current())detail(current());};
      }
      return bar;
    }));
    detail(current());renderAtlas();
  }
  function renderAtlas(){
    if(!overview)return;
    const changes=new Set(state.project.changes.map(f=>f.path));
    const query=$('atlas-query').value.toLowerCase().trim();
    const matched=(overview.atlas??[]).filter(f=>(!changedOnly||changes.has(f.path))&&f.path.toLowerCase().includes(query));
    const files=matched.slice(0,48),map=$('atlas-map');
    $('architecture-open').hidden=!(overview.atlas??[]).some(f=>f.path.startsWith('src/sim/')&&f.path.endsWith('.ts'));
    $('atlas-total').textContent=(matched.length>48?'Largest 48 of ':'')+matched.length+' files · '+bytes(matched.reduce((n,f)=>n+f.size,0));
    $('atlas-all').setAttribute('aria-pressed',String(!changedOnly));
    $('atlas-edits').setAttribute('aria-pressed',String(changedOnly));
    const hint='Area by file size · gold edge marks a change · select to read';
    $('atlas-caption').textContent=files.length?hint:'No matching source files';
    map.replaceChildren();map.hidden=!files.length;
    const weight=f=>Math.max(1,f.size);
    function layout(items,x,y,w,h){
      if(items.length===1){
        const f=items[0],name=f.path.split('/').at(-1);
        const tile=button('',()=>openFile(f.path),'atlas-tile');
        tile.tabIndex=f===files[0]?0:-1;
        tile.dataset.kind=/\.(css|html)$/.test(name)?'ui':/\.(cs|cpp|h)$/.test(name)?'native':/\.(mjs|ps1|py|cmd)$/.test(name)?'tool':/\.(gd|gdshader)$/.test(name)?'game':'source';
        tile.dataset.edited=String(changes.has(f.path));
        Object.assign(tile.style,{left:x+'%',top:y+'%',width:w+'%',height:h+'%'});
        tile.title=f.path+' · '+bytes(f.size)+(changes.has(f.path)?' · changed':'');
        tile.setAttribute('aria-label',tile.title);
        tile.append(node('span',name));
        tile.onmouseenter=tile.onfocus=()=>$('atlas-caption').textContent=tile.title;
        tile.onmouseleave=tile.onblur=()=>$('atlas-caption').textContent=hint;
        map.append(tile);return;
      }
      const sum=items.reduce((n,f)=>n+weight(f),0);
      let split=1,left=weight(items[0]);
      while(split<items.length-1&&left+weight(items[split])/2<sum/2)left+=weight(items[split++]);
      const a=items.slice(0,split),b=items.slice(split),fraction=left/sum;
      if(w*4>h){layout(a,x,y,w*fraction,h);layout(b,x+w*fraction,y,w*(1-fraction),h);}
      else{layout(a,x,y,w,h*fraction);layout(b,x,y+h*fraction,w,h*(1-fraction));}
    }
    if(files.length)layout(files,0,0,100,100);
  }
  $('atlas-query').oninput=renderAtlas;
  $('atlas-all').onclick=()=>{changedOnly=false;renderAtlas();};
  $('atlas-edits').onclick=()=>{changedOnly=true;renderAtlas();};
  function clear() {
    selected='latest';changedOnly=false;$('atlas-query').value='';
    for(const id of ['log-bars','log-files','atlas-map'])$(id).replaceChildren();
    for(const id of ['log-title','log-summary','log-range','log-first','log-last','log-scale','atlas-total','atlas-caption'])$(id).textContent='';
    for (const id of ['overview-current','overview-direction','overview-priorities','overview-areas','overview-documents','overview-commands','overview-key-files','overview-changed-files','overview-checks']) $(id).replaceChildren();
    for (const id of ['current-source','direction-source','priorities-source']) sourceLink(id, null);
    $('overview-description').textContent = 'Reading the project…';
  }
  function onState(next) {
    const p = next.project;
    if (root !== p?.root) {
      root = p?.root; overview = undefined; pending = false; failedRevision = undefined; rendered = ''; statusKey = '';
      clear(); if (root) tab('overview');
    }
    $('open').disabled = $('create').disabled = !!next.task.running;
    if (!p) return;
    const added = p.changes.filter(file => file.kind === 'Added').length;
    const removed = p.changes.filter(file => file.kind === 'Deleted').length;
    $('overview-file-count').textContent = p.files.toLocaleString();
    $('overview-change-count').textContent = p.changes.length.toLocaleString();
    $('overview-change-detail').textContent = added + ' added · ' + (p.changes.length - added - removed) + ' modified · ' + removed + ' deleted';
    $('overview-baseline').textContent = p.baseline.name;
    $('overview-baseline-date').textContent = date(p.baseline.created);
    $('overview-checkpoint').disabled = !!p.scanError;
    if (p.scanError) $('overview-status').textContent = 'Source scan failed. Showing last known data: ' + p.scanError;
    else if (overview && !pending) $('overview-status').textContent = 'From project files · scanned ' + date(p.lastScan) + (overview.warnings.length ? ' · ' + overview.warnings.join(' · ') : '');
    renderLive(p, next.task);
    if (activeView === 'overview') refresh();
  }
  function renderLive(p, task) {
    $('overview-run-check').disabled = task.running;
    const check = p.checks?.[0];
    const running = task.running && task.kind === 'Checks';
    $('overview-check-result').textContent = running ? 'Running…' : check ? check.outcome === 'success' ? 'Passed' : check.outcome === 'stopped' ? 'Stopped' : 'Failed' : 'Not run here';
    $('overview-check-freshness').textContent = p.scanError ? 'Current source unverified' : check ? check.revision === p.contentRevision ? 'Source matches check start' : 'Source changed since check start' : 'No recorded app check';
    const key = JSON.stringify([p.root,p.baseline,p.checkpoints,p.changes,p.checks,p.scanError,p.checkError]);
    if (statusKey === key) return;
    statusKey = key;
    renderLog();
    const changes = p.changes.slice(0, 8).map(file => {
      const row = button('', () => {
        $('changes-search').value = file.path; $('changes-kind').value = 'all';
        tab('changes'); signature = ''; paint(state);
      }, 'overview-file');
      row.append(node('span', file.path), node('small', file.kind, file.kind)); return row;
    });
    if (!changes.length) changes.push(node('p', 'No changes since ' + p.baseline.name + '.', 'empty-state'));
    $('overview-changed-files').replaceChildren(...changes);
    const results = (p.checks ?? []).slice(0, 4).map(result => {
      const row = node('article', undefined, 'check-result ' + result.outcome);
      row.append(node('strong', result.outcome === 'success' ? '✓ Passed' : result.outcome === 'stopped' ? '■ Stopped' : '× Failed'));
      row.append(node('small', date(result.finished) + ' · ' + (p.scanError ? 'Source unverified' : result.revision === p.contentRevision ? 'Matches check start' : 'Earlier source')));
      row.append(node('p', result.summary)); return row;
    });
    if (!results.length) results.push(node('p', 'No checks recorded by this app for this project.', 'empty-state'));
    if (p.checkError) results.push(node('p', 'Check history: ' + p.checkError, 'overview-warning'));
    $('overview-checks').replaceChildren(...results);
  }
  function renderOverview() {
    if (!overview || rendered === JSON.stringify(overview)) return;
    rendered = JSON.stringify(overview);
    renderLog();
    $('overview-description').textContent = plain(overview.description) || 'No project description found in README or package.json.';
    $('overview-size').textContent = bytes(overview.areas.reduce((sum, area) => sum + area.bytes, 0)) + ' · generated output excluded';
    sourceLink('current-source', overview.current); sourceLink('direction-source', overview.direction); sourceLink('priorities-source', overview.priorities);
    renderExcerpt('overview-current', overview.current, 'No current-build section found. Open the project documents to inspect its state.');
    renderExcerpt('overview-direction', overview.direction, 'No design document found in the recognised project locations.');
    renderExcerpt('overview-priorities', overview.priorities, 'No roadmap or next-work section found in the recognised project documents.', true);
    const total = Math.max(1, ...overview.areas.map(area => area.files));
    $('overview-areas').replaceChildren(...overview.areas.slice(0, 10).map(area => {
      const row = button('', () => {
        tab('browser'); $('browser-search').value = area.path === '.' ? '' : area.path + '/';
        $('browser-section').value = 'all'; renderCatalog();
      }, 'source-area');
      const head = node('span', undefined, 'area-heading'); head.append(node('strong', area.path === '.' ? 'Project root' : area.path), node('small', area.files + ' files · ' + bytes(area.bytes)));
      const track = node('progress'); track.max = total; track.value = area.files; track.setAttribute('aria-label', area.path + ': ' + area.files + ' files');
      row.append(head, track, node('small', area.changed ? area.changed + ' changed since checkpoint' : 'Unchanged since checkpoint', 'area-change')); return row;
    }));
    const documents = [...overview.documents].sort((a,b) => Number(!!b.role)-Number(!!a.role) || a.path.localeCompare(b.path));
    $('overview-documents').replaceChildren(...documents.slice(0, 9).map(file => {
      const row = button('', () => openDocument(file.path), 'overview-file');
      const copy = node('span'); copy.append(node('strong', file.path), node('small', file.role || 'Project document'));
      row.append(copy, node('small', bytes(file.size))); return row;
    }));
    if (!documents.length) $('overview-documents').append(node('p', 'No Markdown documents in the scoped project files.', 'empty-state'));
    $('overview-key-files').replaceChildren(...overview.keyFiles.map(file => {
      const row = button('', () => openFile(file.path), 'overview-file');
      const copy = node('span'); copy.append(node('strong', file.path), node('small', file.role));
      row.append(copy, node('small', bytes(file.size))); return row;
    }));
    if (!overview.keyFiles.length) $('overview-key-files').append(node('p', 'No conventional entry points found. Browse all files to inspect this project.', 'empty-state'));
    $('overview-commands').replaceChildren(...overview.commands.map(command => {
      const row = node('div', undefined, 'project-command'); row.append(node('strong', 'npm run ' + command.name), node('code', command.command)); return row;
    }));
    if (!overview.commands.length) $('overview-commands').append(node('p', 'No scripts declared in package.json.', 'empty-state'));
  }
  function onMessage(message) {
    if (message.type === 'copied') { notice('Path copied.'); return; }
    if (message.root !== root) return;
    if (message.type === 'overview-error') { pending = false; failedRevision = state.project.contentRevision; $('overview-status').textContent = 'Could not read the project overview: ' + message.message; return; }
    if (message.type !== 'overview') return;
    pending = false;
    if (message.overview.revision !== state.project.contentRevision) { refresh(true); return; }
    overview = message.overview; failedRevision = undefined; renderOverview(); onState(state);
    if ($('command-dialog').open) renderCommands();
  }
  function onTask(task, project) {
    if (!project || project.root !== root) return;
    renderLive(project, task);
    // The host records task completion. Its next normal state carries the persisted result.
  }
  function commandEntries() {
    const idle = !state?.task?.running;
    const actions = [
      ['Open project', () => send('open'), idle], ['Create project', () => $('create').onclick(), idle],
      ['Dev log', () => tab('overview'), !!root], ['Play', () => send('play'), !!root && idle],
      ['Check', () => send('check'), !!root && idle], ['Stop current task', () => send('stop'), !idle],
      ['Save checkpoint', () => $('checkpoint').onclick(), !!root && !state?.project?.scanError],
      ['Review changes', () => tab('changes'), !!root], ['Browse files', () => tab('browser'), !!root],
      ['Project information', () => tab('info'), !!root], ['Documents & guide', () => $('docs-open').onclick(), true]
    ].filter(action => action[2]).map(([title,execute]) => ({title,execute,detail:'Action'}));
    if (idle) actions.push(...(state?.recent ?? []).filter(path => path !== root).map(path => ({title:'Open '+path.split(/[\\/]/).pop(),detail:path,execute:()=>send('recent',{root:path})})));
    actions.push(...catalog.map(file => ({title:file.path,detail:file.role||file.section,execute:()=>file.section==='Docs'?openDocument(file.path):openFile(file.path)})));
    return actions;
  }
  function renderCommands() {
    const q = $('command-query').value.toLowerCase().trim();
    commands = commandEntries().filter(entry => (entry.title+' '+entry.detail).toLowerCase().includes(q)).slice(0,35);
    commandIndex = Math.max(0,Math.min(commandIndex,commands.length-1));
    const rows = commands.map((entry,index) => {
      const row = button('',()=>executeCommand(index),'command-result'); row.setAttribute('aria-current',String(index===commandIndex));
      row.append(node('strong',entry.title),node('small',entry.detail)); return row;
    });
    if (!rows.length) rows.push(node('p','No matching actions or files.','empty-state'));
    $('command-results').replaceChildren(...rows);
  }
  function executeCommand(index) { const command=commands[index]; if(command){$('command-dialog').close();command.execute();} }
  function showCommands() {
    if(document.querySelector('dialog[open]'))return;
    commandIndex=0;$('command-query').value='';renderCommands();$('command-dialog').showModal();$('command-query').focus();requestCatalog();
  }
  $('overview-refresh').onclick=()=>{failedRevision=undefined;send('refresh');refresh(true);};
  $('overview-files').onclick=$('overview-browse').onclick=$('overview-all-files').onclick=()=>tab('browser');
  $('overview-changes').onclick=$('overview-all-changes').onclick=()=>tab('changes');
  $('overview-checkpoint').onclick=()=>$('checkpoint').onclick();
  $('overview-check-status').onclick=()=>$('overview-checks').scrollIntoView({block:'center'});
  $('overview-run-check').onclick=()=>{if(root&&!state.task.running)send('check');};
  $('overview-docs').onclick=()=>$('docs-open').onclick();
  $('commands-source').onclick=()=>openFile('package.json');
  $('source-copy-path').onclick=()=>{if(root&&sourceSelected)send('clipboard',{text:root.replaceAll('\\','/')+'/'+sourceSelected});};
  $('command-open').onclick=showCommands;$('command-close').onclick=()=>$('command-dialog').close();
  $('command-query').oninput=()=>{commandIndex=0;renderCommands();};
  $('command-query').onkeydown=event=>{
    if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();commandIndex=Math.max(0,Math.min(commands.length-1,commandIndex+(event.key==='ArrowDown'?1:-1)));renderCommands();$('command-results').children[commandIndex]?.scrollIntoView({block:'nearest'});}
    else if(event.key==='Enter'){event.preventDefault();executeCommand(commandIndex);}
  };
  document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();showCommands();}});
  window.Overview={onState,onMessage,onTask,refresh,onCatalog:()=>{if($('command-dialog').open)renderCommands();}};
  if(state)onState(state);
})();
