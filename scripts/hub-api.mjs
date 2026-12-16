/**
 * Dev-only API for the Emeris app (hub): which games exist, which are running, how to start one, covers, and the
 * optional Dev tools window (the project overview app), which is only started when asked. Never applies to builds.
 */
import { execFile, spawn } from "node:child_process";
import { ownsServer } from "./dev.mjs";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const emeris = join(dirname(fileURLToPath(import.meta.url)), "..");
const workspace = join(emeris, "..");
const gamesDir = join(workspace, "games");
const appDir = join(emeris, "app", JSON.parse(readFileSync(join(emeris,"package.json"),"utf8")).version);

import { catalogue } from "./projects.mjs";
import { observatory } from "./observatory.mjs";

/** A game's logo file: its own favicon.svg (Meadow, which has none, uses the Emeris mark). */
function logoOf(game) {
  const svg = join(game.root, "public", "favicon.svg");
  if (existsSync(svg)) return { file: svg, type: "image/svg+xml" };
  const png = join(emeris, "logo", "Emeris.png");
  return existsSync(png) ? { file: png, type: "image/png" } : null;
}

/** Card colours read from the logo: its backdrop and its most vivid colour. */
function paletteOf(game) {
  const logo = logoOf(game);
  const fallback = { base: "#141a1d", accent: "#5fc4c8" };
  if (!logo || logo.type !== "image/svg+xml") return fallback;
  const colours = [...new Set((readFileSync(logo.file, "utf8").match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((c) => c.toLowerCase()))];
  if (!colours.length) return fallback;
  const hsl = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    return { s: max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1)), l };
  };
  // The first colour is the tile's own backdrop; the accent is the most saturated mid-light colour after it.
  const score = (hex) => { const { s, l } = hsl(hex); return s * (1 - Math.abs(l - 0.55)); };
  // A pale tile (e.g. Flowveil) would make a pale card; the app is dark, so keep the card dark and take its ink colour.
  const light = hsl(colours[0]).l > 0.5;
  const pool = light ? colours.filter((c) => hsl(c).l < 0.62 && hsl(c).s > 0.1) : colours.slice(1);
  const accent = [...pool].sort((a, b) => score(b) - score(a))[0] ?? fallback.accent;
  return { base: light ? "#161c1f" : colours[0], accent };
}

/** A line describing the game, from its package.json when it has one. */
function blurbOf(game) {
  if (game.key === "meadow") return "The living meadow Emeris grows from.";
  try {
    let text = String(JSON.parse(readFileSync(join(game.root, "package.json"), "utf8")).description ?? "");
    text = text.replace(/^[^—]*—\s*/, "").replace(/\s*\([^)]*\)/g, "").replace(/\s+on Emeris-shaped world law/, "").trim();
    return text ? text[0].toUpperCase() + text.slice(1) : "";
  } catch { return ""; }
}

const discover = () => catalogue(emeris,gamesDir).games;

const starting = new Map();
function launch(game) {
  if(!starting.has(game.key))starting.set(game.key,start(game).finally(()=>starting.delete(game.key)));
  return starting.get(game.key);
}
export function start(game,spawnProcess=spawn,owns=ownsServer) {
  return new Promise((resolve) => {
    let stderr = "", settled = false;
    const child = spawnProcess(process.execPath, ["scripts/run.mjs"], {
      cwd: game.root, env: { ...process.env, MEADOW_OPEN_EXTERNAL: "1" }, detached: true, windowsHide: true, stdio: ["ignore", "ignore", "pipe"],
    });
    const done = (result) => {
      if (settled) return;
      settled = true; clearTimeout(timer);child.stderr?.resume();child.stderr?.unref?.();
      child.unref();
      resolve(result);
    };
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-600); });
    const timer = setTimeout(() => done({ ok:false,error:"Could not confirm the game server after 15 seconds. Check the project port before retrying." }), 15000);
    const ready=()=>owns(`http://127.0.0.1:${game.port}/`,game.key,game.root);
    async function poll(){
      if(settled)return;
      if(await ready())done({ok:true});
      else if(!settled)setTimeout(poll,200);
    }
    void poll();
    child.on("error", (err) => done({ ok: false, error: err.message }));
    child.on("exit", (code) => {
      if (code === 0) return void ready().then(ok=>done(ok?{ok}:{ok,error:"Launcher exited without a matching server. Check the project key and port."}));
      done({ ok: false, error: stderr.trim().split(/\r?\n/).map((row) => row.trim()).find(Boolean) || `stopped (${code})` });
    });
  });
}

/** The newest packaged project-overview app, if one has been built. */
function devExe() {
  if (!existsSync(appDir)) return null;
  const builds = readdirSync(appDir).filter((name) => name.startsWith("build-") && existsSync(join(appDir, name, "Emeris.exe")))
    .map((name) => ({ name, time: statSync(join(appDir, name)).mtimeMs })).sort((a, b) => b.time - a.time);
  return builds[0] ? join(appDir, builds[0].name, "Emeris.exe") : null;
}

/** Bring the running Dev tools window to the front (restoring it if minimised). Best effort. */
const ACTIVATE = `
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class W { [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int c); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,int f,int e); }
"@
$p = Get-Process Emeris -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($p) { $h = $p.MainWindowHandle; if ([W]::IsIconic($h)) { [W]::ShowWindow($h, 9) | Out-Null }; [W]::keybd_event(0x12,0,0,0); [W]::keybd_event(0x12,0,2,0); [W]::SetForegroundWindow($h) | Out-Null }
`;
const activateDev = () => new Promise((resolve) => {
  execFile("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ACTIVATE], { windowsHide: true, timeout: 8000 }, () => resolve());
});

/** Is the Dev tools app running, and has its window appeared yet? (tasklist's window title is "N/A" until it has one.) */
function devState() {
  return new Promise((resolve) => {
    execFile("tasklist", ["/v", "/fo", "csv", "/nh", "/fi", "imagename eq Emeris.exe"], { windowsHide: true }, (error, out) => {
      const rows = String(out ?? "").split(/\r?\n/).filter((row) => row.toLowerCase().startsWith('"emeris.exe"'));
      if (!rows.length) return resolve("stopped");
      const windowed = rows.some((row) => { const cells = row.split('","'); const title = (cells[cells.length - 1] ?? "").replace(/"$/, ""); return title && title !== "N/A"; });
      resolve(windowed ? "ready" : "starting");
    });
  });
}

export function localHub(req,res,next) {
  const host=req.headers.host;
  if((host==="127.0.0.1:5170"||host==="localhost:5170") &&
    (req.method!=="POST"||req.headers.origin==="http://"+host))return next();
  res.statusCode=403;
  res.end("Open Emeris from the local launcher.");
}

export function hubApi() {
  return {
    name: "emeris-hub-api",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(localHub);
      server.middlewares.use("/api/observatory", observatory(emeris));
      const json = (res, status, body) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(body)); };
      server.middlewares.use("/api", async (req, res) => {
        const url = new URL(req.url ?? "/", "http://hub");
        try {
          if (req.method === "GET" && url.pathname === "/games") {
            const {games,issues} = catalogue(emeris,gamesDir);
            const running = await Promise.all(games.map(({ port, key, root }) =>
              ownsServer(`http://127.0.0.1:${port}/`, key, root)));
            const cards = games.map((game, i) => ({
              key: game.key, title: game.title, port: game.port, running: running[i],
              cover: existsSync(join(game.root, "public", "launch-cover.jpg")),
              blurb: blurbOf(game), ...paletteOf(game),
            }));
            return json(res,200,url.searchParams.has("details")?{cards,issues}:cards);
          }
          if (req.method === "GET" && url.pathname.startsWith("/logo/")) {
            const game = discover().find((item) => item.key === decodeURIComponent(url.pathname.slice(6)));
            const logo = game && logoOf(game);
            if (!logo) { res.statusCode = 404; return res.end(); }
            res.setHeader("content-type", logo.type); res.setHeader("cache-control", "max-age=3600");
            return res.end(readFileSync(logo.file));
          }
          if (req.method === "GET" && url.pathname.startsWith("/cover/")) {
            const game = discover().find((item) => item.key === decodeURIComponent(url.pathname.slice(7)));
            const file = game && join(game.root, "public", "launch-cover.jpg");
            if (!file || !existsSync(file)) { res.statusCode = 404; return res.end(); }
            res.setHeader("content-type", "image/jpeg"); res.setHeader("cache-control", "max-age=3600");
            return res.end(readFileSync(file));
          }
          if (req.method === "POST" && url.pathname === "/run") {
            const chunks = []; for await (const chunk of req) chunks.push(chunk);
            const key = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}").key;
            const game = discover().find((item) => item.key === key);
            if (!game) return json(res, 404, { ok: false });
            const result = await launch(game);
            return json(res, result.ok ? 200 : 500, result);
          }
          if (url.pathname === "/dev/status") return json(res, 200, { state: await devState(), available: !!devExe() });
          if (req.method === "POST" && url.pathname === "/dev/focus") { await activateDev(); return json(res, 200, { ok: true }); }
          if (req.method === "POST" && url.pathname === "/dev/start") {
            const state = await devState();
            if (state !== "stopped") { if (state === "ready") await activateDev(); return json(res, 200, { state }); }
            const exe = devExe();
            if (!exe) return json(res, 404, { ok: false, error: "The Dev tools app has not been built. Run npm run companion:build in the Emeris folder." });
            // Started only now, when asked; detached so it outlives this server.
            const child = spawn("cmd.exe", ["/c", "start", "", exe], { detached: true, stdio: "ignore", windowsHide: true });
            child.on("error", () => {}); child.unref();
            return json(res, 202, { state: "starting" });
          }
          json(res, 404, { error: "not found" });
        } catch (error) {
          json(res, 500, { error: String(error?.message ?? error) });
        }
      });
    },
  };
}
