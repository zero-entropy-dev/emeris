/** Local development only. All reads and writes share a queue per catalogue. */
import { mkdir, readdir, readFile, writeFile, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

const safe = id => typeof id==="string" && /^[\w-]{1,80}$/.test(id) && !(id in Object.prototype);
const pending=".pending-restore";
const record=x=>!!x && typeof x==="object" && !Array.isArray(x);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const queues=new Map();
function serial(folder,fn){
  const job=(queues.get(folder)??Promise.resolve()).then(fn,fn);
  queues.set(folder,job);
  return job;
}
async function read(folder,id){
  try {return JSON.parse(await readFile(join(folder,id+".json"),"utf8"));}
  catch(e){if(e.code==="ENOENT")return null;throw e;}
}
async function atomic(folder,id,value){
  const file=join(folder,id+".json"),stage=file+"."+randomUUID()+".tmp";
  await writeFile(stage,JSON.stringify(value,null,1),{flag:"wx",flush:true});
  await rename(stage,file);
}
function validate(id,value){
  if(!safe(id))throw Error("Invalid track identifier");
  if(value===null)return;
  if(/^(set|recovery)-/.test(id)){
    if(value.kind!=="set"||!record(value.tracks))throw Error("Invalid Set");
    for(const [key,state] of Object.entries(value.tracks)){
      if(!state||/^(set|recovery)-/.test(key))throw Error("Invalid Set entry");
      validate(key,state);
    }
  }else if(value.version!==1||value.track!==id||!record(value.edits?.layers)||!Array.isArray(value.markers))
    throw Error("Invalid track: "+id);
}
async function recover(folder){
  const journal=await read(folder,pending);
  if(!journal)return;
  for(const [id,next] of Object.entries(journal.writes)){
    validate(id,next);
    // Do not undo an independent edit made after the interruption.
    if(equal(await read(folder,id),next))await atomic(folder,id,journal.before[id]);
  }
  await atomic(folder,pending,null);
}
function conflict(id){throw Object.assign(Error(id+" changed on disk. Reload before retrying."),{status:409});}
async function check(folder,before){
  for(const [id,value] of Object.entries(before)){
    if(!safe(id))throw Error("Invalid key");
    if(!equal(await read(folder,id),value))conflict(id);
  }
}
export async function commit(folder,{before,writes},write=atomic){
  if(!record(before)||!record(writes))throw Error("Expected a batch");
  for(const [id,value] of Object.entries(writes)){
    validate(id,value);
    if(!Object.hasOwn(before,id))throw Error("Missing revision");
  }
  await mkdir(folder,{recursive:true});
  await check(folder,before);
  await atomic(folder,pending,{before,writes});
  try{
    for(const [id,value] of Object.entries(writes)){
      if(equal(before[id],value))continue;
      await check(folder,{[id]:before[id]});
      await write(folder,id,value);
    }
    await check(folder,{...before,...writes});
    await atomic(folder,pending,null);
  }catch(error){await recover(folder);throw error;}
}

export function labStore({dir="lab-data",roots}={}){
  return {name:"emeris-lab-store",apply:"serve",configureServer(server){
    server.middlewares.use("/__lab",async(req,res)=>{
      const send=(status,value)=>{
        res.statusCode=status;
        res.setHeader("content-type","application/json");
        res.setHeader("cache-control","no-store");
        res.end(JSON.stringify(value));
      };
      try{
        const parts=decodeURIComponent((req.url??"").split("?")[0]).split("/").filter(Boolean);
        const [game,id]=parts;
        if(parts.length>2||!safe(game)||(id&&!safe(id)))return send(400,{error:"Invalid path"});
        if(roots&&!Object.hasOwn(roots,game))return send(404,{error:"Unknown game"});
        const folder=resolve(server.config.root,roots?roots[game]:join(dir,game));
        let body;
        if(req.method==="POST"&&!id){
          const chunks=[];let size=0;
          for await(const chunk of req){
            size+=chunk.length;
            if(size>256_000_000)return send(413,{error:"Batch too large"});
            chunks.push(chunk);
          }
          body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
        }else if(req.method!=="GET")return send(405,{error:"Reload Music Lab before saving."});
        await serial(folder,async()=>{
          await recover(folder);
          if(req.method==="POST"){await commit(folder,body);return send(200,{ok:true});}
          if(id)return send(200,await read(folder,id));
          const names=await readdir(folder).catch(e=>{if(e.code==="ENOENT")return [];throw e;});
          return send(200,names.filter(n=>n.endsWith(".json")&&safe(n.slice(0,-5))).map(n=>n.slice(0,-5)));
        });
      }catch(error){send(error.status??500,{error:error.message});}
    });
  }};
}
