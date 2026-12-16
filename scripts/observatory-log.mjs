// The Waymark log's six islands keep their layout. Each project supplies its own labels and code.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { join, posix, resolve } from "node:path";
import { promisify } from "node:util";
import { activityPath, calendar, companionActivity, fileDates } from "./observatory-activity.mjs";

const exec=promisify(execFile);
const git=async(root,...args)=>(await exec("git",args,{cwd:root,windowsHide:true,maxBuffer:32*1024*1024,timeout:20000})).stdout;
const groups=["core","data","rendering","tools","scripts","other"];
const projects={
  waymark:{name:"Waymark",labels:groups,start:"core/TurnManager.gd",include:/\.gd$/,
    group:p=>p.startsWith("autoloads/")?"core":p.split("/")[0]},
  emeris:{name:"Emeris",labels:["engine","audio","labs","desktop","scripts","other"],start:"src/sim/world.ts",
    include:/^(?:(?:src|hub|lab|scripts|companion|shell|scaffolding)\/.*|vite[^/]*)\.(?:ts|m?js|cs)$/,
    group:p=>/^(hub|companion|shell)\//.test(p)?"tools":/^src\/audio\//.test(p)?"data":
      /^(src\/)?lab\//.test(p)?"rendering":p.startsWith("src/")?"core":p.split("/")[0]},
  asterion:{name:"Asterion",labels:["simulation","sound","render","exploration","scripts","other"],start:"src/exploration/main.ts",
    include:/^(?:(?:src|scripts)\/.*|vite[^/]*)\.(?:ts|m?js)$/,
    group:p=>/^src\/(audio|exploration\/(score|drum|music))/.test(p)?"data":p.startsWith("src/exploration/")?"tools":
      /^src\/(render|look|style|view|light|foliage)/.test(p)?"rendering":p.startsWith("src/sim/")?"core":p.split("/")[0]}
};
const hash=text=>createHash("sha256").update(text).digest("hex");
const stamp=ts=>new Date((ts+7*3600)*1000).toISOString();
const metadata=ts=>({ts,date:stamp(ts).slice(0,10),hm:stamp(ts).slice(11,16)});
const allowed=(project,path)=>project.include.test(path)&&!/(^|\/)(?:\.{1,2}|node_modules|dist|bin|obj|bundled|out|embedded|release|vendor)(\/|$)/i.test(path);

// Keep exact, equally spaced checkpoints for playback. File deltas use the first parent.
async function historyData(root,project,head){
  const log=await git(root,"log","--first-parent","--reverse","--numstat","--no-renames","--no-ext-diff","--no-textconv",
    "--decorate=short","--format=@%h|%ct|%D|%s",head,"--");
  const versions=[],sizes=new Map();
  for(const row of log.split(/\r?\n/)){
    if(row.startsWith("@")){
      const [id,seconds,refs,...subject]=row.slice(1).split("|");
      const tags=refs.split(", ").filter(x=>x.startsWith("tag: ")).map(x=>x.slice(5));
      const ts=Math.max(Number(seconds),(versions.at(-1)?.ts||0)+1);
      versions.push({id,...metadata(ts),tags,subject:subject.join("|"),kind:tags.length?"release":"commit",counts:new Map(sizes)});
      continue;
    }
    const [add,del,path]=row.split("\t");
    if(!path||!allowed(project,path)||add==="-")continue;
    const n=(sizes.get(path)||0)+Number(add)-Number(del);
    sizes.set(path,n);
    versions.at(-1).counts.set(path,n);
  }
  return versions;
}

function measure(project,points){
  const paths=new Set(points.flatMap(v=>[...v.counts.keys()]));
  const files=[];
  for(const p of [...paths].sort()){
    const l=points.map(v=>v.counts.get(p)||0),b=l.findIndex(n=>n>0);
    if(b<0) continue;
    const group=project.group(p);
    files.push({p,g:groups.includes(group)?group:"other",b,l});
  }
  const versions=points.map(({counts,...v},i)=>{
    const totals=Object.fromEntries(groups.map(g=>[g,0]));
    const changes=[];
    let lines=0,filesNow=0,addedLines=0,removedLines=0,addedFiles=0,removedFiles=0;
    for(const {l,p,g} of files){
      const n=l[i],before=l[i-1]||0,d=n-before;
      totals[g]+=n;lines+=n;
      if(n)filesNow++;
      if(!d)continue;
      if(d>0)addedLines+=d;else removedLines-=d;
      if(!before)addedFiles++;
      if(!n)removedFiles++;
      changes.push({p,d,new:!before,gone:!n});
    }
    const top=i?changes.sort((a,b)=>Math.abs(b.d)-Math.abs(a.d)).slice(0,6):[];
    return {...v,groups:totals,files:filesNow,lines,addedLines,removedLines,addedFiles,removedFiles,top};
  });
  return {files,versions};
}

function scriptLinks(outlines,config){
  const names=new Map();
  for(const [,name,file] of config.matchAll(/^(\w+)="\*res:\/\/([^"]+\.gd)"/gm))names.set(name,file);
  for(const [p,o] of Object.entries(outlines)){
    const name=o.text.match(/^class_name\s+(\w+)/m)?.[1];
    if(name&&!p.startsWith("visual_pack/"))names.set(name,p);
  }
  for(const [p,o] of Object.entries(outlines)){
    const lines=o.text.split("\n");
    let end=0;
    for(let i=lines.length-1;i>=0;i--){
      const line=lines[i];
      if(!line.trim()||line.trimStart().startsWith("#"))continue;
      end||=i+1;
      if(/^\s/.test(line))continue;
      const symbol=line.match(/^(?:static\s+)?(func|signal)\s+(\w+)/);
      if(symbol)o[symbol[1]==="func"?"methods":"signals"].unshift([symbol[2],i+1,end-i]);
      end=0;
    }
    function link(target,kind,line){
      if(target!==p&&Object.hasOwn(outlines,target))o.links[target]??=[kind,line];
    }
    const clean=o.text.replace(/#[^\n]*|'''[\s\S]*?'''|"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,(literal,index)=>{
      const name=literal.slice(1,-1);
      if(name.startsWith("res://")){
        const kind=o.text.slice(Math.max(0,index-50),index).match(/\b(preload|load|extends)\s*\(?\s*$/);
        if(kind)link(name.slice(6),kind[1],o.text.slice(0,index).split("\n").length);
      }
      return literal.replace(/[^\n]/g," ");
    });
    clean.split("\n").forEach((line,i)=>{
      for(const ref of line.matchAll(/\b(extends|is|as)\s+(\w+)|(?:->|:)\s*(\w+)|\b(\w+)\s*\./g))
        link(names.get(ref[2]||ref[3]||ref[4]),ref[1]||"access",i+1);
    });
  }
}

async function typedLinks(outlines){
  const {default:ts}=await import("typescript");
  for(const [p,o] of Object.entries(outlines)){
    if(p.endsWith(".cs")){
      o.text.split("\n").forEach((line,i)=>{
        const name=line.match(/^\s*(?:public|private|protected|internal|static)\s+[\w<>,.?[\] ]+\s+(\w+)\s*\(/);
        if(name)o.methods.push([name[1],i+1,1]);
      });
      continue;
    }
    const file=ts.createSourceFile(p,o.text,ts.ScriptTarget.Latest,true);
    const line=pos=>file.getLineAndCharacterOfPosition(pos).line+1;
    function visit(n){
      const from=n.moduleSpecifier??(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword?n.arguments[0]:null);
      if(from&&ts.isStringLiteral(from)&&from.text.startsWith(".")){
        const stem=posix.join(posix.dirname(p),from.text).replace(/\.js$/,"");
        const target=[stem,stem+".ts",stem+".js",stem+".mjs",stem+"/index.ts",stem+"/index.js"].find(x=>Object.hasOwn(outlines,x));
        if(target&&target!==p)o.links[target]??=["import",line(from.getStart())];
      }
      const type=ts.isClassDeclaration(n)||ts.isInterfaceDeclaration(n)||ts.isTypeAliasDeclaration(n)||ts.isEnumDeclaration(n);
      const fn=ts.isFunctionDeclaration(n)||ts.isMethodDeclaration(n)||ts.isVariableDeclaration(n)&&n.initializer&&(ts.isArrowFunction(n.initializer)||ts.isFunctionExpression(n.initializer));
      if((type||fn)&&n.name){
        const start=line(n.getStart());
        o[type?"signals":"methods"].push([n.name.getText(),start,line(n.end)-start+1]);
      }
      ts.forEachChild(n,visit);
    }
    visit(file);
  }
}

const dayAt=ms=>stamp(ms/1000).slice(0,10);

// Unversioned copies can still show the current scripts. Avoid generated trees.
async function localSources(root,project,id){
  const paths=[];
  async function scan(dir){
    for(const item of await readdir(join(root,dir),{withFileTypes:true})){
      if(item.isSymbolicLink()||item.name.startsWith("."))continue;
      const path=posix.join(dir,item.name);
      if(item.isDirectory()){
        if(!dir&&!/^(src|hub|lab|scripts|companion|shell|scaffolding|core|data|autoloads|rendering|tools|scenes|docs|lab-data|public|concept art)$/.test(item.name))continue;
        if(!/^(bin|out|obj|dist|release|embedded|bundled|node_modules)$/.test(item.name))await scan(path);
      }else if(item.isFile()&&(allowed(project,path)||activityPath(id,path)))paths.push(path);
    }
  }
  await scan("");
  return paths.sort();
}

export function createLog(storage){
  let cached,building,retain;
  async function read(root,id,history){
    const project=projects[id];
    const repo=await stat(join(root,".git")).catch(()=>null);
    const head=repo?await git(root,"rev-parse","--verify","HEAD").catch(()=>""):"";
    const paths=head?(await git(root,"ls-files","-z","--cached","--others","--exclude-standard")).split("\0")
      .filter(path=>allowed(project,path)||activityPath(id,path)):await localSources(root,project,id);
    if(id==="emeris")paths.push("HISTORY.md");
    const config=id==="waymark"?await readFile(join(root,"project.godot"),"utf8"):"";
    const notes={};
    if(id==="waymark"){
      for(const [key,name] of [["change","CHANGELOG.md"],["releases","docs/releases.md"]])
        notes[key]=(await readFile(join(root,name),"utf8")).replaceAll("\r","");
    }
    const base=await realpath(root);
    const entries=(await Promise.all([...new Set(paths)].sort().map(async p=>{
      const file=resolve(root,p);
      try{
        if(await realpath(file)!==join(base,p))return;
        const info=await stat(file);
        if(info.isFile())return [p,info.size,info.mtimeMs];
      }catch(error){if(error.code!=="ENOENT")throw error;}
    }))).filter(Boolean);
    const observations=await companionActivity(root);
    const today=dayAt(Date.now());
    const revision=hash(JSON.stringify([head,entries,config,notes,history,observations,today]));
    if(cached?.revision===revision)return cached;
    const past=!head?[]:cached?.head===head?cached.past:await historyData(root,project,head.trim());
    const scripts=entries.filter(([p])=>allowed(project,p));
    const codeRevision=hash(JSON.stringify([scripts,config]));
    let code=cached?.code;
    if(codeRevision!==cached?.codeRevision){
      const outlines={},counts=new Map();
      await Promise.all(scripts.map(async ([p])=>{
        const text=await readFile(join(root,p),"utf8");
        counts.set(p,text?text.split("\n").length-Number(text.endsWith("\n")):0);
        outlines[p]={text,source:hash(text),methods:[],signals:[],links:{}};
      }));
      if(id==="waymark")scriptLinks(outlines,config);else await typedLinks(outlines);
      code={outlines,counts};
    }
    const ts=Math.max(Math.floor(Date.now()/1000),(past.at(-1)?.ts||0)+1);
    const now={id:"now",...metadata(ts),tags:[],kind:"now",subject:"Current working files",counts:code.counts};
    const stats=measure(project,[...past,now]);
    let files=entries.filter(([p])=>activityPath(id,p)).map(([p,,ms])=>[p,dayAt(ms)]);
    let cacheWarning=false;
    if(storage){
      retain??=fileDates(storage,id);
      try{files=await retain(files,today);}catch{cacheWarning=true;}
    }
    const days=calendar({id,notes,history,versions:stats.versions,files,observations,today});
    const result={id,name:project.name,start:project.start,groups,labels:Object.fromEntries(groups.map((g,i)=>[g,project.labels[i]])),
      generated:stamp(ts).slice(0,19),outlines:code.outlines,days,recent:history.filter(n=>!n.date).map(n=>n.body),
      activityWarning:observations===null,cacheWarning,...stats};
    cached={head,past,revision,json:JSON.stringify(result),codeRevision,code};
    return cached;
  }
  return (...args)=>building??=read(...args).finally(()=>{building=undefined;});
}
