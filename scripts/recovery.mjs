import { createHash, randomUUID } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import { pin, verify } from "./playtest.mjs";

const engine = dirname(dirname(fileURLToPath(import.meta.url)));
const shelf = join(engine,"exports","recovery");
const editions = join(engine,"exports","playtests");
const hash = data => createHash("sha256").update(data).digest("hex");
const ignored = new Set(["node_modules","dist","exports","tmp","temp","bin","obj","out","release","bundled","embedded","retired","forks"]);
const safe = /^[a-z0-9][a-z0-9_-]{0,63}$/;
function roots(base,game) {
  if(!safe.test(game)) throw Error("Expected a game folder key");
  return [join(base,"emeris"),join(base,"games",game)];
}
export function scan(folder, prefix="", files={}, dependencies=false) {
  for(const item of readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,"en"))) {
    const name=item.name, path=prefix+name;
    // A Set restore spans files. A stable but half-written catalogue cannot be archived safely.
    if(!dependencies && prefix.includes("/lab-data/")){
      if(name===".pending-restore.json" && JSON.parse(readFileSync(join(folder,name),"utf8"))!==null)
        throw Error("Unfinished Music Lab save. Reopen Music Lab to complete recovery before capturing.");
      if(/\.json\.[a-f0-9-]{36}\.tmp$/i.test(name))continue;
    }
    if(!dependencies && (name.startsWith(".") && ![".gitignore",".emeris"].includes(name) ||
      prefix.endsWith("/.emeris/") && name!=="project.json" || ignored.has(name) ||
      path==="emeris/app" ||
      /(?:\.(?:pem|key|pfx|local|zip|patch)|^(?:credentials|auth|secrets)\.json)$/i.test(name))) continue;
    if(dependencies && [".vite",".vite-temp",".cache"].includes(name)) continue;
    if(item.isSymbolicLink()) throw Error("Linked source requires explicit handling: "+path);
    if(item.isDirectory()) scan(join(folder,name),path+"/",files,dependencies);
    else if(item.isFile()) {
      const data=readFileSync(join(folder,name));
      files[path]=dependencies?hash(data):data.toString("base64");
    }
  }
  return files;
}
function npm(cwd,...args){
  const cli=process.env.npm_execpath;
  if(!cli) throw Error("Run via npm run recovery");
  const result=spawnSync(process.execPath,[cli,...args],{cwd,windowsHide:true,encoding:"utf8",stdio:args[0]==="--version"?"pipe":"inherit"});
  if(result.status!==0) throw Error("npm "+args.join(" ")+" failed in "+cwd);
  return result.stdout?.trim();
}
function toolchain(){
  return {node:process.version,npm:npm(engine,"--version"),platform:process.platform,arch:process.arch,command:"npm run build"};
}
function snapshot(game){
  const [core,project]=roots(dirname(engine),game);
  const files={...scan(core,"emeris/"),...scan(project,"games/"+game+"/")};
  const shared=join(dirname(project),"EMERIS_GAMES.md");
  if(existsSync(shared))files["games/EMERIS_GAMES.md"]=readFileSync(shared).toString("base64");
  return files;
}
function dependencyId(folder){
  return hash(JSON.stringify(scan(folder,"",{},true)));
}
function freezeDependencies(root){
  const installed=join(root,"node_modules");
  const packages=path=>JSON.parse(readFileSync(path,"utf8")).packages;
  const expected=packages(join(root,"package-lock.json")), actual=packages(join(installed,".package-lock.json"));
  for(const [name,pkg] of Object.entries(expected)){
    if(!name || pkg.optional && !actual[name])continue;
    if(!name.startsWith("node_modules/")||name.includes("..")||actual[name]?.version!==pkg.version ||
      JSON.parse(readFileSync(join(root,name,"package.json"),"utf8")).version!==pkg.version)
      throw Error("Installed dependency differs from lock: "+name);
  }
  for(const name of Object.keys(actual)) if(!expected[name]) throw Error("Unexpected dependency "+name);
  const id=dependencyId(installed), dest=join(shelf,"dependencies",id);
  if(!existsSync(dest)){
    const stage=dest+"."+randomUUID();
    cpSync(installed,stage,{recursive:true,filter:path=>!/[\\/](\.vite(-temp)?|\.cache)$/.test(path)});
    if(dependencyId(stage)!==id) throw Error("Dependencies changed during capture");
    renameSync(stage,dest);
  }
  if(dependencyId(dest)!==id) throw Error("Damaged dependency copy");
  return id;
}
export function capture(game,freeze=false) {
  const dependencies=freeze?roots(dirname(engine),game).map(freezeDependencies):undefined;
  const files=snapshot(game);
  for(const folder of ["emeris","games/"+game]) for(const name of ["package.json","package-lock.json"])
    if(!files[folder+"/"+name]) throw Error("Missing "+folder+"/"+name);
  const data=JSON.stringify({format:1,game,tools:toolchain(),dependencies,files});
  if(JSON.stringify(files)!==JSON.stringify(snapshot(game))) throw Error("Source changed during capture");
  const id=hash(data);
  mkdirSync(shelf,{recursive:true});
  const file=join(shelf,id+".json.gz");
  if(!existsSync(file)){
    const stage=file+"."+randomUUID();
    writeFileSync(stage,gzipSync(data),{flag:"wx"});
    renameSync(stage,file);
  }
  load(id);
  console.log("Verified source pair",id,Object.keys(files).length,"files");
  return id;
}
function load(id) {
  if(!/^[a-f0-9]{64}$/.test(id)) throw Error("Expected a full source ID");
  const data=gunzipSync(readFileSync(join(shelf,id+".json.gz")));
  if(hash(data)!==id) throw Error("Damaged pair archive");
  return JSON.parse(data.toString());
}
export function restore(id,destination){
  const {files,game,format}=load(id);
  const base=resolve(destination);
  roots(base,game);
  if(format!==1) throw Error("Unsupported pair format");
  mkdirSync(base); // Refuse even an empty existing directory.
  for(const [path,value] of Object.entries(files)){
    if(!(path.startsWith("emeris/")||path.startsWith("games/"+game+"/")||path==="games/EMERIS_GAMES.md") ||
      path.split("/").some(part=>!part||part==="."||part===".."||/[\\:]/.test(part))) throw Error("Invalid archive path");
    const file=join(base,path);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,Buffer.from(value,"base64"),{flag:"wx"});
    if(readFileSync(file).toString("base64")!==value) throw Error("Verification failed: "+path);
  }
  console.log("Restored and verified",base);
}
async function build(id,offline){
  const {game,tools,dependencies}=load(id);
  if(JSON.stringify(tools)!==JSON.stringify(toolchain())) throw Error("Use the recorded toolchain "+JSON.stringify(tools));
  const base=join(engine,".cache","pair-"+randomUUID());
  mkdirSync(dirname(base),{recursive:true});
  restore(id,base);
  const [core,project]=roots(base,game);
  for(const [i,cwd] of [core,project].entries()){
    if(!dependencies) npm(cwd,"ci","--no-audit","--no-fund",...(offline?["--offline"]:[]));
    else {
      const dest=join(cwd,"node_modules"), key=dependencies[i];
      if(!/^[a-f0-9]{64}$/.test(key)) throw Error("Invalid dependency ID");
      cpSync(join(shelf,"dependencies",key),dest,{recursive:true});
      if(dependencyId(dest)!==key) throw Error("Restored dependency hash mismatch");
    }
  }
  npm(project,"run","build");
  return {game,dist:join(project,"dist")};
}
async function prove(id,offline){
  const proof=join(shelf,id+".edition.json");
  const {game,dist}=await build(id,offline);
  const edition=await pin(editions,dist,game,"Recovery proof "+id.slice(0,10));
  if(!existsSync(proof)) writeFileSync(proof,JSON.stringify({source:id,edition:edition.id}),{flag:"wx"});
  const expected=JSON.parse(readFileSync(proof,"utf8"));
  if(expected.source!==id||expected.edition!==edition.id) throw Error("Rebuild differs from recorded edition");
  await verify(editions,edition.id);
  console.log("Verified edition",edition.id,"from",id);
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  const [action,key,target]=process.argv.slice(2);
  if(action==="capture")capture(key,target==="--freeze");
  else if(action==="restore")restore(key,target);
  else if(action==="prove")await prove(key,target==="--offline");
  else throw Error("Expected capture GAME, restore SOURCE NEW_FOLDER or prove SOURCE [--offline]");
}
