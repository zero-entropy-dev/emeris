import { clock, type LabPerformance } from "../model";

/** Note energy, not sampled audio. Short strikes and held chords both remain visible. */
export function envelope(music: LabPerformance, count: number) {
  const values = new Float32Array(count);
  const scale = count / music.seconds;
  let peak = 0;
  for (const n of music.notes) {
    if (n.volume <= 0 || n.duration <= 0) continue;
    const start = n.time * scale, end = Math.min(count, (n.time + n.duration) * scale);
    for (let i = Math.max(0, Math.floor(start)); i < end; i++) {
      const overlap = Math.min(end, i + 1) - Math.max(start, i);
      const attack = i <= start ? .72 : 0;
      values[i] += n.volume ** 2 * (attack + .28 * overlap);
      peak = Math.max(peak, values[i]);
    }
  }
  return peak ? values.map(value => (value / peak) ** .4) : values;
}

export function locationLabel(music: LabPerformance, time: number) {
  const section = music.sections.find(s => s.from <= time && time < s.until);
  const bar = Math.floor(time / music.bar) + 1;
  if (time >= music.seconds) return clock(music.seconds) + "  ·  End";
  return [clock(time), section?.name, "Bar " + bar].filter(Boolean).join("  ·  ");
}

export function overview(root: HTMLElement, refresh: () => void) {
  const canvas = root.querySelector<HTMLCanvasElement>(".ls-seek canvas")!;
  const slider = root.querySelector<HTMLInputElement>(".ls-seek input")!;
  const hint = root.querySelector<HTMLElement>(".ls-preview")!;
  let last: LabPerformance | undefined;
  let levels = new Float32Array(0);
  let played = -1;
  new ResizeObserver(refresh).observe(canvas);
  slider.onpointermove = e => {
    if (!last || slider.disabled) return;
    const bounds = slider.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
    hint.textContent = locationLabel(last, last.seconds * fraction);
    hint.style.left = fraction * 100 + "%";
    hint.style.transform = "translateX(-" + fraction * 100 + "%)";
    hint.hidden = false;
  };
  slider.onpointerleave = slider.onpointercancel = () => { hint.hidden = true; };

  return (music: LabPerformance, time: number) => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    const x = Math.round(time / music.seconds * w);
    if (last !== music || canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      levels = envelope(music, Math.max(1, Math.round(width / 3)));
      hint.hidden = true;
      last = music;
    } else if (played === x) return;
    played = x;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    const step = w / levels.length;
    const gap = Math.max(1, Math.round(dpr * .85));
    const tint = (top: string, mid: string, bottom: string) => {
      const colour = ctx.createLinearGradient(0, 0, 0, h);
      colour.addColorStop(0, top);
      colour.addColorStop(.5, mid);
      colour.addColorStop(1, bottom);
      return colour;
    };
    const past = tint("#e69d63", "#ffe4a1", "#d68d5c");
    const future = tint("#31445a", "#7ca6a9", "#344959");
    for (let i = 0; i < levels.length; i++) {
      const left = Math.round(i * step);
      const size = Math.max(1, Math.round(dpr + levels[i] * h * .84));
      ctx.fillStyle = left < x ? past : future;
      ctx.fillRect(left, Math.round((h - size) / 2), Math.round((i + 1) * step) - left - gap, size);
    }
    for (const section of music.sections) {
      if (section.from <= 0 || section.from >= music.seconds) continue;
      const tick = Math.round(section.from * w / music.seconds);
      ctx.fillStyle = "#091218";
      ctx.fillRect(tick - gap, 0, gap * 3, h);
      ctx.fillStyle = tick < x ? "#f3cf8a" : "#94b3bf";
      ctx.fillRect(tick, 0, gap, h * .2);
      ctx.fillRect(tick, h * .8, gap, h * .2);
    }
    ctx.fillStyle = "#ffda8b22";
    ctx.fillRect(x - 4 * dpr, 0, 8 * dpr, h);
    ctx.fillStyle = "#fff2cb";
    ctx.fillRect(Math.max(0, Math.min(w - 2 * gap, x - gap)), 0, 2 * gap, h);
  };
}
