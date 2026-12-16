import "./meadow.css";
import fork from "../../../lab/Fork.meadow.json?raw";
import { draw } from "../../draw";
import { styles } from "../../style";
import { brushMark, extendTrail, inside, kinds, type Kind, type Point } from "./meadow";
import { maxFileBytes } from "./meadow-file";
import { MeadowDraft } from "./meadow-draft";
import { scenePicker } from "./meadow-scenes";
import { saveFile } from "./creation/save";

const tools = ["select", ...kinds, "erase"] as const;
const symbols = ["↖","〃","♠","✿","◉","◇"];

export function mountMeadow(root: HTMLElement, openBrief: () => void, menu:()=>void) {
  const draft = new MeadowDraft(), edit = draft.edit;
  const nextScene = scenePicker();
  root.hidden = true;
  root.className = "meadow";
  root.innerHTML = `
    <div class="mw-strip">
      <button data-menu>← Menu</button>
      <strong>Meadow</strong>
      <select aria-label="Visual style">${styles.map(s=>`<option>${s.name}</option>`).join("")}</select>
      <button data-example title="Try an editable example with one hungry creature">Example · Fork</button>
      <button data-open-file title="Load an editable Meadow file">Load file…</button>
      <input type="file" accept=".json,application/json" hidden>
      <button data-save title="Save this moment as an editable .meadow.json file">Save as…</button>
      <button data-random title="Try a new Meadow experiment. Undo restores the previous scene.">Next experiment</button>
      <button data-empty>Clear</button>
      <button data-brief>Brief &amp; layout →</button>
    </div>
    <div class="mw-field"><canvas tabindex="0" aria-label="Meadow. Choose a brush to place, or Select to drag."></canvas></div>
    <div class="mw-tray">
      <div class="mw-strip">
        ${tools.map((tool,i)=>`<button data-tool="${tool}"><i aria-hidden="true">${symbols[i]}</i>${tool}</button>`).join("")}
        <button data-pause></button>
        <button data-undo title="Rewind the whole Meadow to before the last edit and pause (Ctrl+Z)">↶ Undo</button>
      </div>
      <div class="mw-caption"><button data-restart hidden title="Return to the start of this experiment and pause"></button><output></output></div>
      <small role="status" hidden></small>
    </div>`;
  const canvas = root.querySelector("canvas")!, ctx = canvas.getContext("2d")!;
  const style = root.querySelector("select")!, hint = root.querySelector("output")!;
  const button = (name:string) => root.querySelector<HTMLButtonElement>("[data-"+name+"]")!;
  const brushes = root.querySelectorAll<HTMLButtonElement>("[data-tool]");
  let tool: Kind | "select" | "erase" = "select", selected: number | undefined;
  let drag: { pointer:number; id:number; start:Point; dest?:Point } |
    { pointer:number; kind:"grass"|"flower"; cursor:Point; points:[Point,...Point[]] } | undefined;
  let hover: Point | undefined;
  let last = 0, elapsed = 0, frame = 0;

  const warning = root.querySelector("small")!;
  function keep() {
    if (root.hidden) return;
    draft.keep();
    warning.hidden = !draft.warning;
    warning.textContent = draft.warning;
  }
  function enter(message?:string) {
    root.hidden = false;
    draft.available = true;
    sync(message);
    canvas.focus();
    wake();
  }
  button("menu").onclick = () => {
    keep();
    drag = hover = undefined;
    root.hidden = true;
    menu();
  };

  function sync(message?: string) {
    keep();
    const e = edit.find(selected);
    style.value = edit.style;
    button("pause").textContent = edit.paused ? "Resume" : "Pause";
    button("undo").disabled = !edit.canUndo;
    button("restart").hidden = !edit.experiment;
    if (edit.experiment) button("restart").textContent = "↺ Restart " + edit.experiment.name;
    button("empty").disabled = edit.world.entities.length <= 1;
    brushes.forEach(b => b.setAttribute("aria-pressed",String(b.dataset.tool === tool)));
    canvas.style.cursor = tool === "select" ? "default" : "crosshair";
    hint.textContent = message ?? (tool === "erase" ? "Click to erase. Esc returns to Select." :
      tool === "grass" || tool === "flower" ? "Click to plant or drag to paint · Esc cancels a stroke · Undo removes the whole stroke" :
      tool !== "select" ? `Click to place ${tool}. Esc returns to Select.` :
      e ? `Selected ${e.identity} · Drag to move · Delete to erase` :
      edit.experiment?.question ?? "Drag to move, or choose something to plant.");
    paint();
  }
  function paint() {
    const world = edit.world, look = styles[style.selectedIndex];
    const move = drag && "id" in drag ? drag : undefined;
    const preview = move?.dest ? {...world, entities: world.entities.map(e => e.id === move.id ? {...e,...move.dest} : e)} : world;
    draw(ctx, preview, look, {width:world.width,height:world.height,chrome:false});
    if (tool !== "select" && tool !== "erase") {
      const points = drag && "points" in drag ? drag.points : hover ? [hover] : [];
      const kind = tool, mark = look.marks[kind] ?? look.unknown;
      points.forEach((point,i) => {
        ctx.save();
        if (!drag) ctx.globalAlpha = .6;
        mark(ctx,{...brushMark(kind,point),id:world.nextId+i},world);
        ctx.restore();
      });
    }
    const p = move?.dest ?? edit.find(selected);
    if (p) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(p.x,p.y,15,6,0,0,Math.PI*2);
      ctx.lineWidth = 4; ctx.strokeStyle = "#102124"; ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = "#ffe0a0"; ctx.stroke();
      ctx.restore();
    }
  }
  function animate(now:number) {
    frame = 0;
    if (root.hidden || !canvas.clientWidth || document.hidden || edit.paused || drag) return;
    elapsed += last ? Math.min(100,now-last) : 0;
    last = now;
    while (elapsed >= 1000/60) { edit.tick(); elapsed -= 1000/60; }
    if (selected !== undefined && !edit.find(selected)) { selected = undefined; sync(); }
    else paint();
    frame = requestAnimationFrame(animate);
  }
  function wake() {
    last = 0;
    if (!frame && !root.hidden && !edit.paused) frame = requestAnimationFrame(animate);
  }
  new ResizeObserver(([entry]) => {
    const {width,height} = entry.contentRect, world = edit.world;
    if (!width || !height) { drag = hover = undefined; keep(); return; }
    const scale = Math.min(width/world.width,height/world.height);
    canvas.style.width = world.width*scale+"px";
    canvas.style.height = world.height*scale+"px";
    canvas.width = Math.round(world.width*scale*devicePixelRatio);
    canvas.height = Math.round(world.height*scale*devicePixelRatio);
    ctx.setTransform(canvas.width/world.width,0,0,canvas.height/world.height,0,0);
    paint(); wake();
  }).observe(canvas.parentElement!);
  document.addEventListener("visibilitychange",() => document.hidden ? keep() : wake());
  window.addEventListener("pagehide",keep);
  function choose(next: typeof tools[number]) {
    tool = next; selected = undefined; drag = hover = undefined;
    sync(); wake();
  }
  brushes.forEach((b,i) => b.onclick = () => choose(tools[i]));
  style.onchange = () => { edit.style = style.value; keep(); paint(); };
  button("brief").onclick = () => { keep(); openBrief(); };
  button("pause").onclick = () => { edit.paused = !edit.paused; sync(); wake(); };
  button("random").onclick = () => {
    if (drag) return;
    edit.randomise(nextScene());
    tool = "select";
    selected = hover = undefined;
    sync(edit.experiment?.question);
  };
  button("empty").onclick = () => { edit.clear(); choose("select"); };
  function restored(message?:string) {
    drag = hover = undefined; selected = undefined; elapsed = 0;
    sync(message);
  }
  button("undo").onclick = () => {
    edit.undo();
    restored("Rewound to before the edit · Paused");
  };
  const file = root.querySelector("input")!;
  button("restart").onclick = () => {
    if (drag) return;
    edit.restart();
    tool = "select";
    restored();
  };
  button("example").onclick = () => {
    if (drag) return;
    edit.openFork(fork);
    tool = "select";
    restored("Fork · " + edit.experiment!.question);
  };
  function open(text?:string) {
    if(text===undefined)draft.start();else draft.open(text);
    tool = "select"; drag = hover = undefined; selected = undefined; elapsed = 0;
    enter(text===undefined ? "Choose a brush or try an experiment · Resume when ready" : "Loaded Meadow · Paused");
  }
  button("open-file").onclick = () => { if (!drag) file.click(); };
  file.onchange = async () => {
    const chosen = file.files?.[0];
    file.value = "";
    if (!chosen) return;
    root.inert = true;
    try {
      if (chosen.size > maxFileBytes) throw Error("Meadow files support up to 8 MB.");
      open(await chosen.text());
    } catch (error) {
      hint.textContent = "Could not open. " + (error instanceof Error ? error.message : "Check the file.");
    } finally {
      root.inert = false;
    }
  };
  button("save").onclick = async () => {
    if (drag) return;
    button("save").disabled = true;
    try {
      const text = edit.save();
      const suggestedName = "Meadow-" + edit.world.tick + ".meadow.json";
      hint.textContent = await saveFile(text,suggestedName);
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        hint.textContent = "Could not save. " + (error instanceof Error ? error.message : "Try again.");
      }
    } finally {
      button("save").disabled = false;
    }
  };
  function point(e:PointerEvent) {
    const box = canvas.getBoundingClientRect();
    return {x:(e.clientX-box.left)*edit.world.width/box.width, y:(e.clientY-box.top)*edit.world.height/box.height};
  }
  canvas.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    canvas.focus();
    const p = point(e);
    selected = hover = undefined;
    if (tool === "grass" || tool === "flower") {
      drag = {pointer:e.pointerId,kind:tool,cursor:p,points:[p]};
      canvas.setPointerCapture(e.pointerId);
    } else if (tool === "select" || tool === "erase") {
      const hit = edit.pick(p,style.value === "glyphs");
      if (hit && tool === "erase") edit.erase(hit.id);
      else if (hit) {
        selected = hit.id;
        drag = {pointer:e.pointerId,id:hit.id,start:p};
        canvas.setPointerCapture(e.pointerId);
      }
    } else selected = edit.place(tool,p).id;
    sync();
  };
  function updateDrag(e: PointerEvent) {
    if (!drag) return;
    const p = point(e);
    if ("points" in drag) {
      drag.cursor = extendTrail(drag.points,drag.kind,drag.cursor,inside(edit.world,p));
    } else {
      const hit = edit.find(drag.id)!;
      const dx = p.x-drag.start.x, dy = p.y-drag.start.y;
      drag.dest = Math.hypot(dx,dy) > 2 ? inside(edit.world,{x:hit.x+dx,y:hit.y+dy}) : undefined;
    }
  }
  canvas.onpointermove = e => {
    if (!e.isPrimary) return;
    if (drag?.pointer === e.pointerId) updateDrag(e);
    else if (!drag && !e.buttons && tool !== "select" && tool !== "erase") hover = point(e);
    else return;
    paint();
  };
  canvas.onpointerleave = () => { if (hover) { hover = undefined; paint(); } };
  canvas.onpointerup = e => {
    if (drag?.pointer !== e.pointerId) return;
    updateDrag(e);
    if ("points" in drag) {
      const first = edit.place(drag.kind,...drag.points);
      if (drag.points.length === 1) selected = first.id;
    } else if (drag.dest) edit.move(drag.id,drag.dest);
    drag = undefined; sync(); wake();
  };
  canvas.onlostpointercapture = () => { if (drag) { drag = undefined; paint(); wake(); } };
  root.onkeydown = e => {
    if (e.target === style) return;
    if (e.key === "Escape" && drag) { drag = undefined; sync(); wake(); }
    else if (e.key === "Escape") choose("select");
    else if (drag) return;
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) button("undo").click();
    else if (e.target === canvas && e.key === " ") button("pause").click();
    else if (e.target === canvas && selected !== undefined && e.key === "Delete") {
      edit.erase(selected); selected = undefined; sync();
    } else return;
    e.preventDefault();
  };
  return {enter,open,draft};
}
