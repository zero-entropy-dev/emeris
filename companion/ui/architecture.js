import { analyse, compare } from './simulation-graph.js';

let compiler;
function loadCompiler(){
  return compiler??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='vendor/typescript.js';
    script.onload=()=>resolve(window.ts);
    script.onerror=()=>{compiler=undefined;reject(Error('Could not load the bundled TypeScript parser.'));};
    document.head.append(script);
  });
}

export function installArchitecture(project,send){
  const get=id=>document.getElementById(id);
  const dialog=get('architecture'),from=get('arch-from'),to=get('arch-to');
  const files=get('arch-files'),details=get('arch-details'),code=get('arch-code'),summary=get('arch-summary');
  const short=path=>path.slice('src/sim/'.length);
  const map=get('arch-map');
  let request=0,root,graphs=[],rows=[],selected,side=1;
  const element=(tag,text)=>{
    const item=document.createElement(tag);item.textContent=text;return item;
  };
  function button(label,action){
    const item=element('button',label);item.onclick=action;return item;
  }
  function clear(){
    graphs=[];rows=[];map.replaceChildren();files.replaceChildren();details.replaceChildren();code.replaceChildren();get('arch-path').textContent='';
  }
  function refresh(){
    clear();summary.textContent='Reading simulation sources…';
    send('architecture',{root,requestId:String(++request),from:from.value,to:to.value});
  }
  get('architecture-open').onclick=()=>{
    const p=project();if(!p)return;
    root=p.root;selected='src/sim/world.ts';side=1;
    const choices=p.checkpoints.map(c=>[c.name+' · '+new Date(c.created).toLocaleString(),c.id]);
    for(const select of [from,to])select.replaceChildren(new Option('Working files',''),...choices.map(([name,id])=>new Option(name,id)));
    from.value=p.baseline.id;to.value='';
    dialog.showModal();refresh();
  };
  from.onchange=to.onchange=get('arch-refresh').onclick=refresh;
  get('arch-close').onclick=()=>dialog.close();
  dialog.onclose=()=>{request++;clear();};

  function draw(file){
    map.replaceChildren();
    if(rows.length<2||rows.length>10)return;
    // Positions depend on the union of both snapshots, never the selected file.
    function svg(tag,attributes){
      const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [key,value] of Object.entries(attributes))item.setAttribute(key,String(value));
      return item;
    }
    const chart=svg('svg',{viewBox:'0 0 960 122',width:'100%',height:'100%'});
    const points=rows.map((row,i)=>({path:row.path,x:65+830*i/(rows.length-1),y:i%2?94:28}));
    const start=points.find(p=>p.path===file.path);
    for(const {path,x,y} of points){
      const incoming=file.users.has(path),outgoing=file.imports.has(path);
      if(!incoming&&!outgoing)continue;
      const bend=start.y===y?(y===28?78:44):61;
      chart.append(svg('path',{d:'M '+start.x+' '+start.y+' Q '+((x+start.x)/2)+' '+bend+' '+x+' '+y,
        fill:'none',stroke:outgoing?'#72d1d2':'#edbc73','stroke-width':1.6,'stroke-opacity':.75}));
    }
    for(const {path,x,y} of points){
      const active=path===file.path,exists=graphs[side].has(path);
      const color=active?'#d9efc6':file.imports.has(path)?'#72d1d2':file.users.has(path)?'#edbc73':'#93a6b2';
      const node=svg('g',{transform:'translate('+x+' '+y+')',opacity:exists?1:.45});
      const title=svg('title',{});title.textContent=path+(file.imports.has(path)?' · Imported by '+short(file.path):'')+
        (file.users.has(path)?' · Uses '+short(file.path):'');
      const label=svg('text',{y:y===28?-12:21,fill:color,'text-anchor':'middle'});
      const name=short(path);label.textContent=name.length>12?name.slice(0,11)+'…':name;
      node.append(title,svg('circle',{r:active?14:10,fill:color,'fill-opacity':.13}),
        svg('circle',{r:active?7:4,fill:color}),label);
      node.onclick=()=>show(path,side);chart.append(node);
    }
    map.append(chart);
  }
  function show(path,index){
    selected=path;side=graphs[index].has(path)?index:1-index;
    const file=graphs[side].get(path);
    draw(file);
    for(const item of files.children)item.setAttribute('aria-pressed',String(item.dataset.path===path));
    details.replaceChildren();
    const tabs=element('div','');tabs.className='arch-tabs';
    for(const [i,label] of ['From','To'].entries()){
      const tab=button(label,()=>show(path,i));
      tab.disabled=!graphs[i].has(path);
      tab.setAttribute('aria-pressed',String(i===side));tabs.append(tab);
    }
    details.append(tabs);
    const section=(title,items)=>{
      if(!items.length)return;
      const heading=element('h3',title);
      if(title==='Used by')heading.className='dependants';
      details.append(heading,...items);
    };
    const jump=(target,i)=>button(short(target),()=>show(target,i));
    section('Parse warnings',file.warnings.map(w=>element('p',w)));
    section('Unresolved in scope',[...file.unresolved].map(spec=>element('p',spec)));
    section('Import changes',rows.find(r=>r.path===path).links.map(({target,added})=>{
      const item=jump(target,added?1:0);
      item.textContent=(added?'+ ':'− ')+item.textContent;item.className=added?'added':'removed';return item;
    }));
    section('Imports',[...file.imports].sort().map(p=>jump(p,side)));
    section('Used by',[...file.users].sort().map(p=>jump(p,side)));
    section('Functions',file.functions.map(({name,line})=>button(name+'  ·  '+line,()=>read(line))));
    if(details.children.length===1)details.append(element('p','No imports, dependants or named functions in scope.'));
    details.scrollTop=0;
    const lines=file.text.split(/\r\n?|\n/);
    function read(line){
      get('arch-path').textContent=(side?'To':'From')+'  /  '+path+(line?'  ·  Line '+line:'');
      code.replaceChildren();
      if(!line){code.textContent=file.text;code.scrollTop=code.scrollLeft=0;return;}
      const mark=element('mark',lines[line-1]);
      code.append(lines.slice(0,line-1).join('\n')+(line>1?'\n':''),mark,'\n'+lines.slice(line).join('\n'));
      code.scrollLeft=0;mark.scrollIntoView({block:'center',inline:'nearest'});
    }
    read();
  }
  window.chrome.webview.addEventListener('message',async({data})=>{
    if(!dialog.open)return;
    if(project()?.root!==root){dialog.close();return;}
    if(data.type!=='architecture'||data.requestId!==String(request)||data.root!==root)return;
    if(data.error){summary.textContent=data.error;return;}
    try{
      const ts=await loadCompiler();
      if(!dialog.open||data.requestId!==String(request))return;
      graphs=[analyse(ts,data.pair.before),analyse(ts,data.pair.after)];
      rows=compare(...graphs);
      if(!rows.length){summary.textContent='No TypeScript files in src/sim at either date.';return;}
      const unresolved=[...graphs[1].values()].reduce((n,f)=>n+f.unresolved.size,0);
      summary.textContent=graphs[1].size+' files at destination  ·  '+rows.filter(r=>r.status).length+
        ' changed  ·  '+rows.reduce((n,r)=>n+r.links.length,0)+' import changes  ·  '+unresolved+' unresolved at destination';
      for(const row of rows){
        const item=button(short(row.path),()=>show(row.path,side));item.dataset.path=row.path;
        if(row.status)item.append(element('small',row.status));
        files.append(item);
      }
      show(rows.some(r=>r.path===selected)?selected:rows[0].path,side);
    }catch(error){if(data.requestId===String(request)){clear();summary.textContent=String(error);}}
  });
}
