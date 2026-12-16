import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Target, ceiling. Private notes are optional in a fresh checkout.
const budgets = {
  "README.md":[500,700], "ENGINE.md":[700,950], "HOST.md":[700,950],
  "PLAN.md":[450,650], "MUSIC.md":[750,1000], "WORLD.md":[850,1100], "ROADMAP.md":[3000,3500],
  "REVIEW.md":[1100,1400], "PUBLISHING.md":[1200,1500],
  "companion/README.md":[850,1100], "companion/guide.md":[450,650],
  "scaffolding/README.md":[300,450], "AGENTS.md":[450,650], "HISTORY.md":[850,1100],
  "templates/blank/README.md":[300,500], "templates/blank/ENGINE.md":[400,600],
  "templates/meadow/README.md":[300,500], "templates/meadow/ENGINE.md":[400,600],
};
const optional = new Set(["AGENTS.md","HISTORY.md"]);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = path => readFileSync(resolve(root,path),"utf8");
const count = s => s.match(/\S+/g)?.length ?? 0;
const slug = s => s.replace(/^#+ /,"").toLowerCase().trim().replace(/[^\p{L}\p{N}_ -]/gu,"").replaceAll(" ","-");

function visible(source) {
  let fence = "";
  return source.split(/\r?\n/).map(line => {
    const marker = line.trim().match(/^(`{3,}|~{3,})/)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && marker === line.trim()) fence = "";
      return "";
    }
    if (marker) { fence = marker; return ""; }
    return line;
  });
}

export function audit(files, scripts, limits = budgets, exists = path => existsSync(resolve(root,path))) {
  const errors = [], warnings = [], sizes = [], seen = new Map();
  const lines = new Map([...files].map(([path,source]) => [path,visible(source)]));
  for (const [path,[target,ceiling]] of Object.entries(limits)) {
    if (!files.has(path)) {
      if (!optional.has(path)) errors.push(path + " missing");
      continue;
    }
    const words = count(files.get(path));
    sizes.push(path+" "+words+"/"+target+"/"+ceiling);
    if (words > ceiling) errors.push(path+" exceeds "+ceiling+" words");
    else if (words > target) warnings.push(path+" exceeds target "+target);
    const doc = lines.get(path);
    if (!doc.some(line => /^# \S/.test(line))) errors.push(path+" missing title");
    if (path === "PLAN.md" && !doc.some(line => /^## Next work\s*$/.test(line))) errors.push(path+" missing Next work for Dev tools");
    const starter = path.startsWith("templates/");
    doc.forEach((line,i) => {
      const at = path+":"+(i+1);
      for (const [,raw] of line.matchAll(/\]\(([^)]+)\)/g)) {
        if (/^(?:[a-z]+:|\/\/)/i.test(raw)) continue;
        let file, anchor;
        try { [file,anchor] = raw.split("#").map(decodeURIComponent); }
        catch { errors.push(at+" invalid link "+raw); continue; }
        const dest = file ? relative(root,resolve(root,dirname(path),file)).split(sep).join("/") : path;
        if (dest.startsWith("../") || dest === ".." || (!files.has(dest) && !exists(dest))) {
          errors.push(at+" broken link "+raw);
        } else if (anchor && lines.has(dest) && !lines.get(dest).some(l => /^#+ /.test(l) && slug(l) === anchor)) {
          errors.push(at+" missing heading "+raw);
        }
      }
      if (starter) return;
      for (const [,name] of line.matchAll(/\bnpm run ([\w:-]+)/g))
        if (!Object.hasOwn(scripts,name)) errors.push(at+" unknown npm script "+name);
      if (/^[#|>]/.test(line) || count(line)<24) return;
      const prose = line.trim().replace(/\s+/g," ");
      if (seen.has(prose)) warnings.push(at+" repeats "+seen.get(prose));
      else seen.set(prose,at);
    });
  }
  return {errors,warnings,sizes};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = new Map(Object.keys(budgets).filter(p=>existsSync(resolve(root,p))).map(p=>[p,read(p)]));
  const {errors,warnings,sizes} = audit(files,JSON.parse(read("package.json")).scripts);
  for (const file of readdirSync(root))
    if (/\.md$/i.test(file) && file !== "castle-first-slice.md" && !files.has(file)) warnings.push(file+" has no assigned budget");
  if (process.argv.includes("--sizes")) console.log("words / target / ceiling\n"+sizes.join("\n"));
  for (const w of warnings) console.warn("warning",w);
  for (const e of errors) console.error("error",e);
  console.log(files.size+" documents, "+warnings.length+" warnings, "+errors.length+" errors");
  if (errors.length) process.exitCode = 1;
}
