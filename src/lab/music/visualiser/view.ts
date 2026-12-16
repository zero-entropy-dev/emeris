import type { LabAdapter, LabNote, LabPerformance } from "../model";
import { analyse } from "./score";
import { draw } from "./draw";
import { pulse } from "./pulse";
import "./visualiser.css";

/** Listen owns transport, volume, selection and animation. This view only reads the current performance. */
export function visualiser<N extends LabNote>(root: HTMLElement, adapter: LabAdapter<N>, refresh: () => void) {
  const canvas = root.querySelector<HTMLCanvasElement>(".ls-visualiser")!;
  const button = root.querySelector<HTMLButtonElement>(".ls-view")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const modes = root.querySelectorAll<HTMLButtonElement>(".ls-modes button");
  let mode = pulse;
  for (const option of modes) option.onclick = () => {
    mode = option.dataset.mode === "score" ? draw : pulse;
    for (const item of modes) item.setAttribute("aria-pressed", String(item === option));
    refresh();
  };
  let enabled = false;
  let last: LabPerformance<N> | undefined;
  let parts: ReturnType<typeof analyse> = [];
  let bins = new Uint8Array(512);
  function show(on: boolean) {
    enabled = on;
    root.classList.toggle("ls-expanded", enabled);
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "Track list" : "Visualise";
    if (on) refresh();
  }
  button.onclick = () => show(!enabled);
  new ResizeObserver(() => { if (enabled) refresh(); }).observe(canvas);
  return {
    show,
    clear() {
      last = undefined;
      parts = [];
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    },
    paint(music: LabPerformance<N>, time: number, analyser?: AnalyserNode) {
      if (!enabled) return;
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      if (last !== music) {
        parts = analyse(adapter, music);
        last = music;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 2300 / width);
      const pw = Math.round(width * dpr), ph = Math.round(height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (analyser) {
        // Listen has its own player. Resolve neighbouring bass frequencies on its large dial.
        if (analyser.fftSize < 4096) analyser.fftSize = 4096;
        if (bins.length !== analyser.frequencyBinCount) bins = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(bins);
      } else bins.fill(0);
      mode(ctx, width, height, music, parts, time, bins, reduced.matches);
    }
  };
}
