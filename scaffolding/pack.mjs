/**
 * Authoritative launcher pack — living tree + blank overlay → embedded zips.
 * Fails (non-zero) if inputs or archive manifests are incomplete.
 *
 * Usage: node scaffolding/pack.mjs
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const blankOverlay = join(root, "templates", "blank");
const meadowOverlay = join(root, "templates", "meadow");
const outDir = join(__dirname, "embedded");


/** Paths that must exist in the living tree before packing. */
const LIVING_REQUIRED = [
  "src/sim/index.ts",
  "src/sim/world.ts",
  "src/sim/identity.ts",
  "src/sim/registry.ts",
  "src/sim/step.ts",
  "src/sim/rng.ts",
  "src/sim/spine.ts",
  "src/main.ts",
  "src/style.ts",
  "src/draw.ts",
  "scripts/run.mjs",
  "scripts/dev.mjs",
  "scripts/export-game.mjs",
  "scripts/runtime-smoke.mjs",
  "scripts/shell.mjs",
  "scripts/lifeline.mjs",
  "scripts/sim-smoke.ts",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "index.html",
  "ENGINE.md",
  "README.md",
  ".vscode/launch.json",
  ".gitignore",
];

/** Blank overlay paths that must exist. */
const BLANK_REQUIRED = [
  "ENGINE.md",
  "README.md",
  "package.json",
  "index.html",
  ".vscode/launch.json",
  "src/sim/identity.ts",
  "src/sim/world.ts",
  "src/sim/registry.ts",
  "src/sim/index.ts",
  "src/style.ts",
  "src/main.ts",
  "scripts/sim-smoke.ts",
];

/** Meadow overlay (starter-facing docs only). */
const MEADOW_OVERLAY_REQUIRED = ["README.md", "ENGINE.md"];

/** Every packed archive must contain these (zip entry paths, forward slashes). */
const ARCHIVE_MANIFEST = [
  "scripts/projects.mjs", ".emeris/project.json",
  "package.json",
  "package-lock.json",
  "ENGINE.md",
  "README.md",
  "index.html",
  "tsconfig.json",
  "vite.config.ts",
  "src/main.ts",
  "src/style.ts",
  "src/draw.ts",
  "src/sim/index.ts",
  "src/sim/world.ts",
  "src/sim/identity.ts",
  "src/sim/registry.ts",
  "src/sim/step.ts",
  "src/sim/rng.ts",
  "src/sim/spine.ts",
  "scripts/run.mjs",
  "scripts/dev.mjs",
  "scripts/shell.mjs",
  "scripts/lifeline.mjs",
  "scripts/sim-smoke.ts",
  ".vscode/launch.json",
  ".gitignore",
];

/** Must not ship to generated projects (engine-dev only). */
const PACK_STRIP = ["AGENTS.md", "HISTORY.md", "PLAN.md", "HOST.md", "castle-first-slice.md", "Open Emeris.cmd",
  "MUSIC.md", "REVIEW.md", "ROADMAP.md", "PUBLISHING.md", "Playtest Builds.cmd", "vite.hub.config.ts",
  "scripts/docs-check.mjs", "scripts/docs-check.test.mjs", "scripts/hub-api.mjs", "scripts/hub.mjs",
  "scripts/hub.vbs", "scripts/lab-store.mjs", "scripts/lab-launch.mjs", "scripts/build-companion.mjs"];

const EXCLUDE_DIR_NAMES = new Set([
  "node_modules",
  ".cache",
  "dist",
  ".git",
  ".cursor",
  "forks",
  "launcher",
  "scaffolding",
  "app",
  "retired",
  "templates",
  "companion",
  "exports",
  "hub",
  "lab",
]);

function fail(msg) {
  console.error(`pack FAIL: ${msg}`);
  process.exit(1);
}

function assertExists(abs, label) {
  if (!existsSync(abs)) fail(`missing required ${label}: ${abs}`);
}

function validateInputs() {
  for (const rel of LIVING_REQUIRED) {
    assertExists(join(root, rel), `living ${rel}`);
  }
  assertExists(blankOverlay, "templates/blank");
  for (const rel of BLANK_REQUIRED) {
    assertExists(join(blankOverlay, rel), `blank overlay ${rel}`);
  }
  assertExists(meadowOverlay, "templates/meadow");
  for (const rel of MEADOW_OVERLAY_REQUIRED) {
    assertExists(join(meadowOverlay, rel), `meadow overlay ${rel}`);
  }
}

function shouldSkip(relPosix) {
  const parts = relPosix.split("/");
  if (parts.some((p) => EXCLUDE_DIR_NAMES.has(p))) return true;
  if (PACK_STRIP.includes(relPosix)) return true;
  if (relPosix.endsWith(".zip")) return true;
  if (relPosix.endsWith(".local")) return true;
  if (parts.includes(".pack-staging")) return true;
  return false;
}

/** Collect relative posix paths under `dir` (files only). */
function walkFiles(dir, base = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    const rel = relative(base, abs).split(sep).join("/");
    const st = statSync(abs);
    if (st.isDirectory()) {
      if (EXCLUDE_DIR_NAMES.has(name) || ["shell/out", "shell/release", "shell/bundled", "shell/bin", "shell/obj"].includes(rel)) continue;
      walkFiles(abs, base, out);
    } else if (st.isFile()) {
      if (!shouldSkip(rel)) out.push(rel);
    }
  }
  return out;
}

// Assemble in memory. Only approved project inputs enter a starter archive.
function starter(kind) {
  const entries = new Map();
  const add = (dir,name) => entries.set(name,readFileSync(join(dir,name)));
  const set = (name,value) => entries.set(name,Buffer.from(JSON.stringify(value,null,2)+"\n"));
  for(const rel of walkFiles(root)){
    if(ARCHIVE_MANIFEST.includes(rel)||/^(?:src|public)\//.test(rel)||rel==="scripts/export-game.mjs")add(root,rel);
  }
  const overlay=kind==="blank"?blankOverlay:meadowOverlay;
  for(const name of walkFiles(overlay))add(overlay,name);
  if(kind==="blank"){
    for(const name of ["src/light.ts","src/audio/hear.ts","src/audio/host.ts","src/audio/index.ts","src/audio/meadow.ts"])entries.delete(name);
  }else{
    const pkg=JSON.parse(entries.get("package.json"));
    pkg.name="{{PACKAGE_NAME}}";
    pkg.description="{{PROJECT_TITLE}} - Emeris demo meadow";
    pkg.scripts={dev:pkg.scripts.dev,build:pkg.scripts.build,preview:pkg.scripts.preview,smoke:"tsx scripts/sim-smoke.ts"};
    set("package.json",pkg);
    const launch=JSON.parse(entries.get(".vscode/launch.json"));
    launch.configurations=launch.configurations.filter(c=>c.name==="Run meadow");
    set(".vscode/launch.json",launch);
    entries.set("index.html",Buffer.from(entries.get("index.html").toString().replace(/<title>[^<]*<\/title>/,"<title>{{PROJECT_TITLE}}</title>")));
  }
  set(".emeris/project.json",{schema:1,key:"{{PACKAGE_NAME}}",title:"{{PROJECT_TITLE}}",port:5180,engineMode:"copied"});
  return entries;
}

async function writeZip(entries, zipPath) {
  const { deflateRawSync } = await import("node:zlib");
  const files = [];
  for (const [rel,data] of entries) {
    const name = rel.split(sep).join("/");
    const compressed = deflateRawSync(data);
    const useStore = compressed.length >= data.length;
    files.push({
      name,
      data,
      compressed: useStore ? data : compressed,
      method: useStore ? 0 : 8,
    });
  }

  const parts = [];
  const central = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, "utf8");
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(f.method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(f.compressed.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, nameBuf, f.compressed);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0, 8);
    cen.writeUInt16LE(f.method, 10);
    cen.writeUInt16LE(0, 12);
    cen.writeUInt16LE(0, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(f.compressed.length, 20);
    cen.writeUInt32LE(f.data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt16LE(0, 30);
    cen.writeUInt16LE(0, 32);
    cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE(0, 38);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);

    offset += local.length + nameBuf.length + f.compressed.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  writeFileSync(zipPath, Buffer.concat([...parts, centralBuf, end]));
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
  }
  return ~c >>> 0;
}

function listZipNames(zipPath) {
  const buf = readFileSync(zipPath);
  const names = new Set();
  let i = 0;
  while (i + 30 <= buf.length) {
    const sig = buf.readUInt32LE(i);
    if (sig !== 0x04034b50) break;
    const method = buf.readUInt16LE(i + 8);
    const comp = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extraLen = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString("utf8");
    names.add(name);
    i += 30 + nameLen + extraLen + comp;
    void method;
  }
  return names;
}

function validateArchive(zipPath, label) {
  assertExists(zipPath, label);
  const st = statSync(zipPath);
  if (st.size < 64) fail(`${label} is empty or too small (${st.size} bytes)`);
  const names = listZipNames(zipPath);
  if (names.size === 0) fail(`${label} has no local file headers`);
  const missing = ARCHIVE_MANIFEST.filter((m) => !names.has(m));
  if (missing.length) {
    fail(`${label} incomplete — missing: ${missing.join(", ")}`);
  }
  const leaked = PACK_STRIP.filter((m) => names.has(m));
  if (leaked.length) {
    fail(`${label} must not include engine-dev docs: ${leaked.join(", ")}`);
  }
  console.log(`pack OK — ${label}: ${names.size} entries, ${st.size} bytes`);
}

async function main(){
  validateInputs();
  mkdirSync(outDir,{recursive:true});
  const staged=[];
  for(const kind of ["meadow","blank"]){
    const file=join(outDir,kind+".zip");
    const temp=file+"."+process.pid+".tmp";
    await writeZip(starter(kind),temp);
    validateArchive(temp,kind);
    staged.push([temp,file]);
  }
  for(const [temp,file] of staged)renameSync(temp,file);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
