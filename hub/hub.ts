/**
 * Games appear first. Labs load on demand and Dev tools starts only on request.
 */
import "../companion/ui/system.css";
import "../companion/ui/controls.js";
import type { EditorControls, TrackPosition } from "../src/lab/music";
import { saltRoad } from "../lab/clients";
import type { ListeningPage } from "../src/lab/music/listen";
type Game = { key: string; title: string; port: number; running: boolean; cover: boolean; blurb: string; base: string; accent: string };

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const bar = $("#bar");
const barFill = bar.querySelector("i") as HTMLElement;

// ---------- loading line ----------
let barTimer = 0;
/** `eased`: a bar that creeps towards 90% (for work whose length is unknown); otherwise an indeterminate sweep. */
function startBar(eased: boolean) {
  window.clearInterval(barTimer);
  bar.hidden = false; bar.dataset.wait = String(!eased);
  barFill.style.width = eased ? "6%" : "";
  if (eased) {
    let width = 6;
    barTimer = window.setInterval(() => { width += (90 - width) * 0.07; barFill.style.width = width.toFixed(1) + "%"; }, 250);
  }
}
function endBar() {
  window.clearInterval(barTimer);
  bar.dataset.wait = "false"; barFill.style.width = "100%";
  window.setTimeout(() => { bar.hidden = true; barFill.style.width = "0"; }, 350);
}
function note(text: string, ms = 3500) {
  const el = Object.assign(document.createElement("div"), { className: "note", textContent: text });
  el.setAttribute("role","status");
  document.body.append(el); window.setTimeout(() => el.remove(), ms);
}

// ---------- tabs ----------
type Tab = "games" | "lab" | "listen" | "world" | "observatory";
let observatory:Promise<void>|undefined;
let worldPage:Promise<void>|undefined;
let showMeadow:(()=>void)|undefined;
function openWorld(){
  const host=$("#world");
  worldPage??=import("../src/lab/world/studio").then(({mountWorld})=>{
    showMeadow=mountWorld(host,visualiseSaltRoad);
  }).catch(error=>{
    worldPage=undefined;
    host.textContent="Could not open World Lab. "+String(error);
  });
}
function visualiseSaltRoad(){
  show("listen",{id:saltRoad.track,bars:0,playing:false,visualise:true});
}
let labMounted = false, labLoading = false, studioHash = "";
let editor:EditorControls|undefined, listener:ListeningPage|undefined, route=0;
function show(tab: Tab, at?:TrackPosition) {
  const ticket=++route;
  if(tab==="listen"){
    if(document.body.dataset.tab==="lab")studioHash=location.hash;
    editor?.pause();
  }
  if(tab!=="listen")listener?.pause();
  for (const button of document.querySelectorAll<HTMLElement>(".tabs button")) button.setAttribute("aria-selected", String(button.dataset.tab === tab));
  document.body.dataset.tab = tab;
  $("#games").hidden = tab !== "games";
  $("#observatory").hidden = tab !== "observatory";
  $("#world").hidden = tab !== "world";
  $("#lab").hidden = tab !== "lab";
  $("#listen").hidden = tab !== "listen";
  // The tab lives in the query string; the Music Lab keeps the hash for the track it has open.
  const url = new URL(location.href); url.searchParams.set("tab", tab);
  if(tab==="lab"&&!at&&studioHash)url.hash=studioHash;
  history.replaceState(null, "", url);
  if(tab==="observatory"){
    document.title="Observatory · Emeris";
    const host=$("#observatory");
    observatory??=import("./observatory").then(({mount})=>mount(host)).catch(error=>{
      observatory=undefined;
      host.textContent="Could not open Observatory. "+String(error);
    });
  }
  else if(tab==="world"){document.title="World Lab · Emeris";openWorld();}
  else if(tab==="listen")void openListener(ticket,at);
  else if(tab==="lab"){
    document.title="Music Lab · Emeris";
    void openLab().then(()=>{if(ticket===route&&at)return editor?.open(at);});
  }else { document.title = "Emeris"; void refreshGames(); }
}
for (const button of document.querySelectorAll<HTMLElement>(".tabs button")) button.addEventListener("click", () => show(button.dataset.tab as Tab));
for (const link of document.querySelectorAll(".brand, .home")) link.addEventListener("click", event => { event.preventDefault(); show("games"); });

// ---------- games ----------
const cards = $("#cards");
function card(game: Game) {
  const item = document.createElement("li");
  item.className = "card"; item.tabIndex = 0; item.dataset.key = game.key; item.dataset.running = String(game.running);
  item.style.setProperty("--accent", game.accent); item.style.setProperty("--base", game.base);
  const cover = document.createElement("div"); cover.className = "cover";
  if (game.cover) { cover.style.backgroundImage = `url(/api/cover/${encodeURIComponent(game.key)})`; item.classList.add("has-cover"); }
  const logo = Object.assign(document.createElement("img"), { className: "logo", alt: "", src: `/api/logo/${encodeURIComponent(game.key)}`, width: 56, height: 56 });
  const title = Object.assign(document.createElement("h2"), { textContent: game.title });
  const blurb = Object.assign(document.createElement("p"), { className: "blurb", textContent: game.blurb });
  const state = document.createElement("span"); state.className = "state";
  state.append(document.createElement("i"), Object.assign(document.createElement("span"), { textContent: game.running ? "Running" : "Ready" }));
  const play = Object.assign(document.createElement("button"), { type: "button", className: "play", textContent: game.running ? "Open" : "Play" });
  const meta = document.createElement("div"); meta.className = "meta"; meta.append(state, play);
  const body = document.createElement("div"); body.className = "body"; body.append(title, blurb);
  item.append(cover, logo, body, meta);
  if(game.key==="meadow")play.textContent="World Lab";
  const run = async () => {
    if(game.key==="meadow"){
      show("world");
      const ticket=route;
      await worldPage;
      if(ticket===route)showMeadow?.();
      return;
    }
    if(play.disabled)return;
    play.disabled = true; item.querySelector(".err")?.remove();
    play.textContent="Starting…";
    try {
      const response = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: game.key }) });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error || "Could not start");
    } catch (error) {
      const message = error instanceof TypeError ? "Lost contact with the Emeris app. Close this window and open Emeris again." : String((error as Error).message);
      item.append(Object.assign(document.createElement("p"), { className: "err", role:"alert",textContent: message }));
      play.disabled=false;play.textContent="Retry";return;
    }
    window.setTimeout(() => { play.disabled = false; void refreshGames(); }, 1500);
  };
  item.addEventListener("click", () => void run());
  item.addEventListener("keydown", event => { if (event.target===item && !play.disabled && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); void run(); } });
  return item;
}
async function refreshGames() {
  try {
    const result = await (await fetch("/api/games?details", { cache: "no-store" })).json() as {cards:Game[];issues:string[]};
    const games=result.cards,issues=$("#projectIssues");
    issues.hidden=!result.issues.length;
    issues.replaceChildren(...result.issues.map(text=>Object.assign(document.createElement("p"),{textContent:text})));
    const focused=document.activeElement?.closest<HTMLElement>(".card")?.dataset.key;
    const onButton=document.activeElement?.matches("button");
    const items=games.map(card);
    cards.replaceChildren(...items);
    const restore=items.find(item=>item.dataset.key===focused);
    if(restore)(onButton?restore.querySelector("button"):restore)?.focus({preventScroll:true});
    $("#empty").hidden = games.length > 0;
  } catch { /* the server is going away */ }
}

// ---------- music lab ----------
async function openListener(ticket:number,at?:TrackPosition){
  document.title="Listen · Emeris";
  const host=$("#listen");
  try{
    if(!listener){
      host.textContent="Loading music…";
      const [{mountListener},{clients}]=await Promise.all([import("../src/lab/music/listen"),import("../lab/clients")]);
      const client=clients.find(c=>c.id===localStorage.getItem("emeris-lab-game"))??clients[0]!;
      const adapter=await client.load();
      if(ticket!==route)return;
      host.replaceChildren();
      listener=mountListener(host,adapter,position=>show("lab",position));
    }
    await listener.enter(at);
  }catch(error){if(ticket===route){
    listener=undefined;
    show("lab");
    note("Could not open Listen. "+String(error));
  }}
}
async function openLab() {
  if (labMounted || labLoading) return;
  labLoading = true; startBar(true);
  try {
    const [{ mountMusicLab }, { clients }] = await Promise.all([import("../src/lab/music"), import("../lab/clients")]);
    const wanted = localStorage.getItem("emeris-lab-game");
    const client = clients.find(c => c.id === wanted) ?? clients[0]!;
    const adapter = await client.load();
    // Links in the Lab's header point at the game's own dev server.
    const links = (adapter.links ?? []).map(link => ({ label: link.label, href: new URL(link.href, client.dev).href }));
    mountMusicLab($("#lab"), { ...adapter, links: links.filter(link => !/\/index\.html$/.test(link.href)) }, {
      onListen:()=>show("listen"), onReady:controls=>{editor=controls;},
      games: clients.map(c => ({ id: c.id, name: c.name })),
      onGame: id => { localStorage.setItem("emeris-lab-game", id); location.hash = ""; location.reload(); },
    });
    labMounted = true;
  } catch (error) {
    const text = String((error as Error)?.message ?? error);
    $("#lab").textContent = /Failed to fetch|Importing a module script failed/i.test(text)
      ? "Lost contact with the Emeris app. Close this window and open Emeris again."
      : `Could not open the Music Lab: ${text}`;
    $("#lab").style.cssText = "padding:2rem;color:#e5806a";
  } finally { labLoading = false; endBar(); }
}

// ---------- dev tools (optional, started on click) ----------
const dev = $<HTMLButtonElement>("#dev"), devLabel = $("#dev-label");
async function pollDev(): Promise<void> {
  for (let i = 0; i < 80; i++) {
    await new Promise(resolve => window.setTimeout(resolve, 500));
    const { state } = await (await fetch("/api/dev/status", { cache: "no-store" })).json() as { state: string };
    if (state === "ready") return;
  }
  throw new Error("Dev tools is taking longer than usual to open.");
}
dev.addEventListener("click", async () => {
  dev.disabled = true; devLabel.textContent = "Starting…"; startBar(true);
  try {
    const response = await fetch("/api/dev/start", { method: "POST" });
    const body = await response.json() as { state?: string; error?: string };
    if (!response.ok) throw new Error(body.error || "Could not start Dev tools");
    if (body.state !== "ready") await pollDev();
    if (body.state === "ready") note("Dev tools is already running — brought to the front.");
    else await fetch("/api/dev/focus", { method: "POST" }).catch(() => {});
    endBar(); dev.dataset.state = "ready"; devLabel.textContent = "Opened";
    window.setTimeout(() => { delete dev.dataset.state; devLabel.textContent = "Dev tools"; }, 2500);
  } catch (error) {
    endBar(); devLabel.textContent = "Dev tools"; note(String((error as Error).message), 5000);
  } finally { dev.disabled = false; }
});

const initial=new URLSearchParams(location.search).get("tab");
if(initial==="road")visualiseSaltRoad();
else show(initial==="listen"||initial==="lab"||initial==="world"||initial==="observatory"?initial:"games");
