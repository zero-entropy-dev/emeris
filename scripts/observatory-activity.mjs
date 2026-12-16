import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

// Same project key and inferred flag as Dev tools' ProjectStore and ActivityTracker.
// These names are display data only. Never open a path supplied by an activity record.
export async function companionActivity(root){
  const key=createHash("sha256").update(resolve(root).toUpperCase()).digest("hex").slice(0,24).toUpperCase();
  for(const dir of new Set([process.env.LOCALAPPDATA,join(homedir(),"AppData","Local")])){
    if(!dir)continue;
    try {
      const file=join(dir,"Emeris","companion","checkpoints",key,"daily-files.json");
      return JSON.parse(await readFile(file,"utf8")).Days??{};
    }catch(error){
      if(error.code!=="ENOENT")return null;
    }
  }
  return {};
}

export function activityPath(id,path){
  if(!path||/(^|\/)(\.|node_modules\/|dist\/|artifacts\/|app\/|exports\/|forks\/|retired\/|vendor\/|obj\/|bin\/|embedded\/|bundled\/|out\/|tmp\/|release\/)/i.test(path))return false;
  if(path.includes("\\")||path.includes(":")||path.startsWith("/")||path.startsWith("research/"))return false;
  if(!path.includes("/"))return /^(?:README|PLAN|ROADMAP|ENGINE|MUSIC|HISTORY|Game_context|CHANGELOG|classes|HOST|REVIEW|PUBLISHING)\.md$|^(?:package(?:-lock)?\.json|project\.godot|index\.html|vite[\w.]*\.ts)$/.test(path);
  const roots={
    emeris:/^(src|scripts|hub|lab|companion|shell|scaffolding|templates)\//,
    waymark:/^(core|autoloads|rendering|data|tools|scripts|scenes|docs)\//,
    asterion:/^(src|scripts|public|docs|concept art|lab-data)\//
  };
  return roots[id].test(path)&&(/\.(?:[cm]?js|ts|css|gd|gdshader|tscn|cs|ps1|py|md|svg|png|jpe?g|html)$/i.test(path)||
    /^lab-data\/asterion\/[\w-]+\.json$/i.test(path))&&path!=="tools/devlog/devlog.html";
}

function validDate(d,today){
  if(!/^\d{4}-\d\d-\d\d$/.test(d)||d<"1970-01-01"||d>today)return false;
  const time=Date.parse(d);
  return Number.isFinite(time)&&new Date(time).toISOString().startsWith(d);
}

// A later save overwrites the only timestamp on disk. Remember each previously
// seen date once, as an estimate. No source, hashes or absolute paths are stored.
export function fileDates(folder,id){
  const file=join(folder,id+".jsonl"),known=new Map();
  let loaded=false;
  return async function retain(current,today){
    if(!loaded){
      try{
        const text=await readFile(file,"utf8");
        for(const line of text.split("\n")){
          if(!line)continue;
          try{
            const [path,date]=JSON.parse(line);
            if(typeof path==="string"&&activityPath(id,path)&&validDate(date,today))known.set(line,[path,date]);
          }catch{ /* Ignore an interrupted final record. */ }
        }
      }catch(error){if(error.code!=="ENOENT")throw error;}
      loaded=true;
    }
    const fresh=current.filter(([,d])=>validDate(d,today)).map(entry=>[JSON.stringify(entry),entry])
      .filter(([key])=>!known.has(key));
    if(fresh.length){
      await mkdir(folder,{recursive:true});
      await appendFile(file,"\n"+fresh.map(([line])=>line).join("\n")+"\n","utf8");
      for(const [key,entry] of fresh)known.set(key,entry);
    }
    return [...known.values()];
  };
}

export function calendar({id,notes,history,versions,files,observations,today}){
  const days=new Map();
  function day(d){
    if(!validDate(d,today))return;
    if(!days.has(d))days.set(d,{d,e:[],commits:[],seen:new Set(),estimated:new Set()});
    return days.get(d);
  }
  function note(d,text){
    const [,t="",x]=text.match(/^(?:\x60(\d\d:\d\d)\x60\s*)?([\s\S]*)$/);
    const entries=day(d)?.e;
    if(entries&&!entries.some(e=>e.x===x&&e.t===t))entries.push({t,x});
  }
  if(id==="waymark"){
    for(const [source,title] of [[notes.change,"Pace"],[notes.releases,"Daily log"]]){
      let date="";
      for(const row of source.split("## "+title+"\n")[1]?.split(/\n## /)[0].split("\n")||[]){
        if(row.startsWith("#"))date=row.match(/^### (\d{4}-\d\d-\d\d)/)?.[1]||"";
        if(date&&row.trim().startsWith("- "))note(date,row.trim().slice(2));
      }
    }
  }
  for(const item of history){
    if(!item.date||item.label==="Day log")continue;
    const prefix=item.date.length>10?item.date+" · ":item.label?.startsWith("v")?item.label+" · ":"";
    note(item.date.slice(0,10),prefix+item.body);
  }
  for(const [index,v] of versions.entries()){
    if(v.kind!=="now")day(v.date)?.commits.push(index);
  }
  for(const [date,changes] of Object.entries(observations??{})){
    for(const [name,inferred] of Object.entries(changes??{})){
      const path=name.replaceAll("\\","/");
      if(typeof inferred!=="boolean"||!activityPath(id,path))continue;
      day(date)?.[inferred?"estimated":"seen"].add(path);
    }
  }
  for(const [path,date] of files)day(date)?.estimated.add(path);
  return [...days.values()].sort((a,b)=>a.d.localeCompare(b.d)).map(entry=>{
    const {seen,estimated}=entry;
    for(const path of seen)estimated.delete(path);
    return {...entry,seen:[...seen].sort(),estimated:[...estimated].sort()};
  });
}
