import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function legacy(source){
  // Only accept complete literal fields. Never evaluate a launcher during discovery.
  const port=source.match(/\bport:\s*(\d+)\s*(?=[,}])/);
  const key=source.match(/\bkey:\s*(["'])([^"']+)\1\s*(?=[,}])/);
  const title=source.match(/\btitle:\s*(["'])([^"']+)\1\s*(?=[,}])/);
  if(!port||!key||!title) throw Error("Add key, title and port to .emeris/project.json. Launcher fields are not literal.");
  return {key:key[2],title:title[2],port:Number(port[1])};
}
export function project(root){
  const path=join(root,".emeris","project.json"), run=join(root,"scripts","run.mjs");
  if(!existsSync(run))throw Error("Missing scripts/run.mjs");
  const meta=existsSync(path)?JSON.parse(readFileSync(path,"utf8").replace(/^\uFEFF/,"")):{};
  if(!meta||Array.isArray(meta)||typeof meta!=="object"||meta.schema!==undefined&&meta.schema!==1)
    throw Error("Unsupported .emeris/project.json format");
  const explicit="key" in meta||"title" in meta;
  const {key,title,port}=explicit?meta:legacy(readFileSync(run,"utf8"));
  if(typeof key!=="string"||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(key))throw Error("Invalid project key");
  if(typeof title!=="string"||!title.trim()||title.length>100)throw Error("Missing or invalid project title");
  if(!Number.isInteger(port)||port<1||port>65535||port===5170)throw Error("Invalid game port or reserved hub port");
  return {root,key,title:title.trim(),port,legacy:!explicit};
}
export function catalogue(engine,games){
  const entries=[],issues=[];
  function add(root,label){
    try{entries.push(project(root));}
    catch(e){issues.push(label+": "+e.message);}
  }
  add(engine,"Meadow");
  if(existsSync(games))for(const dir of readdirSync(games,{withFileTypes:true})){
    if(!dir.isDirectory()||dir.name==="menu"||dir.name.startsWith("."))continue;
    const root=join(games,dir.name);
    if(existsSync(join(root,"scripts","run.mjs"))||existsSync(join(root,".emeris","project.json")))add(root,dir.name);
  }
  const duplicates=new Set();
  for(const item of entries){
    const matches=entries.filter(other=>other.key===item.key);
    if(matches.length>1&&!duplicates.has(item.key)){
      duplicates.add(item.key);
      issues.push("Duplicate key "+item.key+" in "+matches.map(m=>m.root.split(/[\\/]/).pop()).join(", ")+". Give each a distinct key.");
    }
  }
  const gamesList=entries.filter(item=>!duplicates.has(item.key));
  gamesList.sort((a,b)=>a.root===engine?-1:b.root===engine?1:a.title.localeCompare(b.title));
  return {games:gamesList,issues};
}
