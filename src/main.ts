import { Audio } from "./audio";
import { draw } from "./draw";
import { createFpsMeter, paintFps, sampleFps, toggleFps } from "./fps";
import {
  createWorld,
  deserialize,
  serialize,
  step,
  type Intent,
} from "./sim";
import { styles } from "./style";
import type { mountDevelopment } from "./development";

const canvasEl = document.querySelector<HTMLCanvasElement>("#view");
if (!canvasEl) throw new Error("missing #view canvas");
const canvas: HTMLCanvasElement = canvasEl;

const context = canvas.getContext("2d");
if (!context) throw new Error("2d context unavailable");
const ctx: CanvasRenderingContext2D = context;

const hint = document.querySelector<HTMLParagraphElement>("#hint");

const STEP = 1 / 60;
/** The meadow asks nothing of its observer — the crossing stays empty. */
const EMPTY_INTENT: Intent = {};
const audio = new Audio();

let activeStyles = styles;
let styleIndex = 0;
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let world = createWorld(viewW, viewH);
let snapshot: string | null = null;
let accumulator = 0;
let seedCounter = world.seed;
let paused = false;
let snapshotInfo: { seed: number; tick: number } | null = null;
let development: ReturnType<typeof mountDevelopment> | undefined;

function activeStyle() {
  return activeStyles[styleIndex % activeStyles.length]!;
}

function updateHint(): void {
  if (!hint) return;
  const snap = snapshot ? " · R restore" : "";
  hint.textContent = `meadow · Observing · Space style: ${activeStyle().name} · P snapshot${snap} · N new`;
}

function resizeCanvas(): void {
  const dpr = window.devicePixelRatio || 1;
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** New seeds use the current window; restart passes the original extent. */
function newWorld(seed: number, width = viewW, height = viewH): void {
  world = createWorld(width, height, seed);
  accumulator = 0;
  audio.reset();
  updateHint();
}

function setPaused(value: boolean): void {
  paused = value;
  accumulator = 0;
  last = performance.now();
  if (paused || document.hidden) audio.suspend();
  else audio.unlock();
  development?.announce(paused ? "Paused. Step advances exactly one tick." : "Running.");
}

function captureSnapshot(): void {
  snapshot = serialize(world);
  snapshotInfo = { seed: world.seed, tick: world.tick };
  updateHint();
  development?.announce(`Snapshot captured at tick ${world.tick}. Replaces the previous snapshot; kept until page reload.`);
}

function restoreSnapshot(): void {
  if (!snapshot) return;
  world = deserialize(snapshot);
  accumulator = 0;
  last = performance.now();
  audio.reset();
  updateHint();
  development?.announce(`Restored seed ${world.seed} at tick ${world.tick}. ${paused ? "Still paused." : "Running."}`);
}

function selectStyle(index: number): void {
  styleIndex = index;
  updateHint();
  development?.announce(`Style: ${activeStyle().name}. World state preserved.`);
}

function restart(): void {
  newWorld(world.seed, world.width, world.height);
  development?.announce(`Restarted seed ${world.seed} at its original size. ${paused ? "Still paused." : "Running."}`);
}

function nextSeed(): void {
  seedCounter += 1;
  newWorld(seedCounter);
  development?.announce(`New seed ${world.seed}. ${paused ? "Still paused." : "Running."}`);
}

function singleStep(): void {
  if (!paused) return;
  step(world, STEP, EMPTY_INTENT);
  development?.announce(`Advanced one tick to ${world.tick}. Still paused.`);
}

resizeCanvas();

// The world outlives the window. Resizing only re-fits the observer.
window.addEventListener("resize", resizeCanvas);
updateHint();

window.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof Element) {
    if (e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (e.target.closest("button") && (e.code === "Space" || e.code === "Enter")) return;
  }
  if (!paused) audio.unlock();
  if (e.code === "Space") {
    e.preventDefault();
    selectStyle((styleIndex + 1) % activeStyles.length);
  } else if (e.code === "KeyP") {
    e.preventDefault();
    captureSnapshot();
  } else if (e.code === "KeyR") {
    e.preventDefault();
    restoreSnapshot();
  } else if (e.code === "KeyN") {
    e.preventDefault();
    if (import.meta.env.DEV && e.shiftKey) restart();
    else nextSeed();
  } else if (import.meta.env.DEV && e.code === "KeyK") {
    e.preventDefault();
    setPaused(!paused);
  } else if (import.meta.env.DEV && e.code === "Period") {
    e.preventDefault();
    singleStep();
  } else if (e.code === "F3") {
    e.preventDefault();
    toggleFps(fps);
  }
});

let last = performance.now();
const fps = createFpsMeter();

function frame(now: number): void {
  const frameDt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (!paused) {
    accumulator += frameDt;
    while (accumulator >= STEP) {
      step(world, STEP, EMPTY_INTENT);
      accumulator -= STEP;
    }
  }

  draw(ctx, world, activeStyle(), { width: viewW, height: viewH });
  development?.paint(ctx, { width: viewW, height: viewH });
  if (!paused) audio.hear(world, activeStyle(), frameDt);
  sampleFps(fps, now);
  paintFps(ctx, fps, viewW);
  development?.update(now);
  requestAnimationFrame(frame);
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden || paused) audio.suspend();
  else audio.resume();
});

canvas.addEventListener("pointerdown", () => {
  if (!paused) audio.unlock();
});

if (import.meta.env.DEV) {
  void import("./development").then(({ mountDevelopment }) => {
    development = mountDevelopment(canvas, () => ({
      world, paused, styles: activeStyles.map((style) => style.name), styleIndex,
      snapshot: snapshotInfo,
    }), {
      pause: () => setPaused(!paused), step: singleStep, restart, newSeed: nextSeed,
      capture: captureSnapshot, restore: restoreSnapshot, style: selectStyle,
    });
  });
}

requestAnimationFrame(frame);

if (import.meta.hot) {
  import.meta.hot.accept("./style", (mod) => {
    if (!mod) return;
    activeStyles = mod.styles;
    if (styleIndex >= activeStyles.length) styleIndex = 0;
    updateHint();
    development?.announce("Appearance reloaded. World state preserved.");
  });
}
