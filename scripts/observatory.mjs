// Read only named records and the three projects' script indexes.
import { createLog } from "./observatory-log.mjs";
import { readFile, realpath, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

const records = {
  emeris: { plan:"PLAN.md", history:"HISTORY.md", road:"ROADMAP.md", paper:"research/Emeris-World-Lab.md", exhibit:"research/Emeris-World-Lab.html" },
  waymark: { history:"CHANGELOG.md", context:"Game_context.md", exhibit:"tools/devlog/devlog.html" },
  asterion: { history:"docs/history.md", road:"docs/roadmap.md", design:"docs/design.md" }
};

async function local(root, name) {
  const file = resolve(root, name);
  if (await realpath(file) !== join(await realpath(root),name)) throw Error("Linked file");
  if (!(await stat(file)).isFile()) throw Error("Not a file");
  return file;
}

function section(doc="", title) {
  const rows = doc.split("\n");
  const start = rows.findIndex(line=>line.startsWith(title));
  if(start<0) return "";
  const depth = title.split(" ")[0].length;
  let end=start+1;
  const boundary=new RegExp("^#{1,"+depth+"} ");
  while(end<rows.length && !boundary.test(rows[end])) end++;
  return rows.slice(start+1,end).join("\n").trim();
}

function events(id, source="") {
  const list=[];
  function add(date,label,body) { list.push({date,label,body:body.trim()}); }
  for (const line of source.split("\n")) {
    const plain=line.replace(/[*\x60]/g,"");
    const row=plain.match(/^\|\s*(?:(\d+\.\d+\.\d+) — )?(\d{4}-\d\d-\d\d(?:–\d\d)?)\s*\|\s*(.*?)\s*\|$/);
    if(row) add(row[2],row[1]?"v"+row[1]:"Milestone",row[3]);
    if(id==="emeris" && plain.startsWith("- ")) {
      const dated=plain.match(/^- (\d{4}-\d\d-\d\d(?:–\d\d)?):? (.*)/);
      if(dated) add(dated[1],"Milestone",dated[2]);
      else add("","Recent",plain.slice(2));
    }
    if(id==="waymark") {
      const day=plain.match(/^### (\d{4}-\d\d-\d\d)$/);
      if(day) add(day[1],"Day log",section(source,line).split("\n## ")[0]);
      const version=plain.match(/^- ([\d.]+) \((\d{4}-\d\d-\d\d)\) [—–-] (.+)/);
      if(version) add(version[2],"v"+version[1],version[3]);
    }
  }
  // Preserve the author's ordering within a day and within undated recent changes.
  return list.sort((a,b)=>a.date && b.date ? b.date.localeCompare(a.date) : Number(!b.date)-Number(!a.date));
}

async function project(root,id) {
  const files=records[id], docs={}, missing=[];
  await Promise.all(Object.entries(files).map(async ([key,name])=>{
    try {
      const file=await local(root,name);
      if(key!=="exhibit") docs[key]=(await readFile(file,"utf8")).replace(/\r/g,"").replace(/<!--[\s\S]*?-->/g,"").trim();
    } catch { missing.push(name); }
  }));
  const history=events(id,docs.history);
  const result={id,history,source:files.history,missing,exhibit:!missing.includes(files.exhibit)};
  if(id==="emeris"){
    const next=section(docs.plan,"## Next work");
    return {...result,focus:next.split("\n### ")[0],
      focusSource:files.plan,road:docs.road,roadSource:files.road,extra:docs.paper,extraSource:files.paper};
  }
  if(id==="waymark"){
    const priorities=section(docs.context,"## Development priorities");
    const proposals=section(docs.context,"## Open proposals");
    return {...result,focus:priorities.split("\n### ")[0],focusSource:files.context,
      road:[priorities && "## Development priorities\n"+priorities,proposals && "## Open proposals and questions\n"+proposals].filter(Boolean).join("\n\n"),roadSource:files.context};
  }
  return {...result,focus:section(docs.road,"## Phase 1").split("\n### ")[0]+"\n\n"+section(docs.road,"### Director review"),
    focusSource:files.road,road:docs.road,roadSource:files.road,extra:docs.design,extraSource:files.design};
}

export function observatory(emeris) {
  const root=id=>id==="emeris"?emeris:resolve(emeris,"../games",id);
  const logs=new Map(Object.keys(records).map(id=>[id,createLog(join(emeris,".cache","observatory"))]));
  return async (req,res)=>{
    const reply=(status,body,type="text/plain")=>{
      res.writeHead(status,{"Content-Type":type+"; charset=utf-8","Cache-Control":"no-store",
        "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
        "Cross-Origin-Resource-Policy":"same-origin"});
      res.end(body);
    };
    if(req.method!=="GET") return reply(405,"Read only");
    if(req.headers["sec-fetch-site"] && !["same-origin","none"].includes(req.headers["sec-fetch-site"])) return reply(403,"Local only");
    const path=req.url.split("?")[0];
    if(path==="/") {
      const projects=await Promise.all(Object.keys(records).map(id=>project(root(id),id)));
      return reply(200,JSON.stringify(projects),"application/json");
    }
    const logId=path.match(/^\/log\/(emeris|waymark|asterion)$/)?.[1];
    if(logId){
      try {
        const {history}=await project(root(logId),logId);
        const result=await logs.get(logId)(root(logId),logId,history);
        res.setHeader("ETag",'"'+result.revision+'"');
        if(req.headers["if-none-match"]==='"'+result.revision+'"')return reply(304,"");
        return reply(200,result.json,"application/json");
      } catch(error) {
        console.warn("Observatory could not index",logId,error.message);
        return reply(503,"Could not index project scripts.");
      }
    }
    const id=path==="/waymark"?"waymark":path==="/emeris"?"emeris":null;
    if(id) {
      try {
        const html=await readFile(await local(root(id),records[id].exhibit));
        res.setHeader("Content-Security-Policy","sandbox allow-scripts; default-src 'none'; frame-ancestors 'self'; base-uri 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:");
        return reply(200,html,"text/html");
      } catch { return reply(404,"Local document unavailable. Refresh Observatory."); }
    }
    reply(404,"Unknown record");
  };
}
