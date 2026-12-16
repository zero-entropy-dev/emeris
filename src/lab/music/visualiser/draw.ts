import type { LabPerformance } from "../model";
import { noteName } from "../theory";
import { layout, row } from "./layout";
import { visible, type Part } from "./score";

type Ink = CanvasRenderingContext2D;
const mono = '12px "Cascadia Mono", Consolas, monospace';

/** Full mix from the existing player's analyser. Group neighbouring FFT bins on a log scale. */
export function spectrum(c: Ink, bins: Uint8Array, width: number, height: number, left: number) {
  const count = Math.min(160, Math.floor((width - left) / 5));
  const step = (width - left) / count;
  const gradient = c.createLinearGradient(left, 0, width, 0);
  gradient.addColorStop(0, "#79b8b4");
  gradient.addColorStop(.6, "#a3d7bd");
  gradient.addColorStop(1, "#edc077");
  c.fillStyle = gradient;
  const bin = (i: number) => Math.floor(Math.pow(bins.length, i / count));
  for (let i = 0; i < count; i++) {
    let peak = 0;
    const first = bin(i), end = Math.max(first + 1, bin(i + 1));
    for (let k = first; k < end; k++) peak = Math.max(peak, bins[k] ?? 0);
    const h = Math.max(1, peak / 255 * (height - 14));
    c.fillRect(left + step * i, height - h - 7, step - 1.5, h);
  }
}

export function draw(c: Ink, w: number, h: number, music: LabPerformance, parts: Part[],
  time: number, bins: Uint8Array, reduced: boolean) {
  const { left, from, to, x, head, px } = layout(music, time, w, reduced);
  const scope = Math.min(114, Math.round(h * .19)), top = scope + 28;
  const band = (h - top) / Math.max(parts.length, 1);
  c.fillStyle = "#0e1417"; c.fillRect(0, 0, w, h);
  c.fillStyle = "#141c20"; c.fillRect(0, 0, left, h);
  c.fillStyle = "#192226"; c.fillRect(0, scope, w, 28);
  c.textBaseline = "middle";
  c.font = mono;
  c.fillStyle = "#9fb5b7";
  c.fillText("Output", 13, scope / 2);
  c.fillText("Bar " + (Math.floor(time / music.bar) + 1), 13, scope + 14);
  spectrum(c, bins, w - 8, scope, left + 8);
  c.save(); c.beginPath(); c.rect(left, scope, w - left, h - scope); c.clip();
  const beat = music.bar / music.beats;
  for (let i = Math.floor(from / beat); i * beat < to; i++) {
    const start = Math.round(x(i * beat));
    const down = i % music.beats === 0;
    c.fillStyle = down ? "#c6dfed1e" : "#c6dfed09";
    c.fillRect(start, top, 1, h - top);
    if (down) {
      c.fillStyle = "#99a9ab";
      c.fillText(String(1 + i / music.beats), start + 6, scope + 14);
    }
  }
  c.restore();
  if (!parts.length) {
    c.fillStyle = "#adbcbd";
    c.fillText("No audible notes in this mix", left + 14, top + 32);
    return;
  }
  for (const [index, part] of parts.entries()) {
    const base = top + index * band;
    c.fillStyle = "#273337"; c.fillRect(0, base, w, 1);
    const active = new Set<string>();
    const pitches = new Set<string>();
    let intensity = 0;
    c.save(); c.beginPath(); c.rect(left, base, w - left, band); c.clip();
    for (const [i, voice] of part.voices.entries()) {
      for (const n of visible(voice, from, to)) {
        const end = n.time + n.duration;
        const y = base + 9 + row(part, voice, i, n.pitch) * (band - 18);
        const weight = Math.sqrt(n.volume / part.peak);
        const on = n.time <= time && end > time;
        const thickness = Math.max(3, Math.min(voice.pitched ? 8 : 6, band / 13));
        const start = x(n.time), length = Math.max(3, n.duration * px - 1);
        c.fillStyle = part.ink;
        c.globalAlpha = on ? .72 + weight * .28 : (end <= time ? .23 : .52) * (.5 + weight * .5);
        c.beginPath(); c.roundRect(start, y - thickness / 2, length, thickness, 2); c.fill();
        if (!on) continue;
        intensity = Math.max(intensity, weight);
        active.add(voice.name);
        if (voice.pitched) pitches.add(noteName(n.pitch));
        c.globalAlpha = 1;
        c.fillStyle = "#fff5da";
        c.fillRect(head - 2, y - thickness / 2 - 1, 4, thickness + 2);
      }
    }
    c.restore();
    c.save(); c.beginPath(); c.rect(0, base, left - 6, band); c.clip();
    const middle = base + band / 2;
    c.fillStyle = part.ink;
    c.fillRect(0, base + 1, 2, band - 1);
    c.font = '600 13px "Segoe UI", system-ui, sans-serif';
    c.fillText(part.title, 13, middle - 11);
    c.font = mono;
    c.fillStyle = "#b5c5c7";
    const detail = [...pitches].join("  ") || [...active].join("  ");
    c.fillText(detail || "—", 13, middle + 9);
    if (band >= 86 && pitches.size && active.size) {
      c.fillStyle = "#91a4a7"; c.fillText([...active].join("  "), 13, middle + 26);
    }
    c.fillStyle = part.ink; c.fillRect(13, base + band - 6, intensity * (left - 26), 2);
    c.restore();
  }
  c.fillStyle = "#f7dfab"; c.fillRect(Math.min(w - 1, head), scope, 1.3, h - scope);
  c.beginPath(); c.moveTo(head - 4, scope); c.lineTo(head + 4, scope); c.lineTo(head, scope + 6); c.fill();
}
