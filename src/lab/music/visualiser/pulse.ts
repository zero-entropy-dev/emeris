import type { LabPerformance } from "../model";
import { visible, type Part } from "./score";
import { activity, bands, type Activity } from "./energy";

type Ink = CanvasRenderingContext2D;
const pi = Math.PI, turn = pi * 2;
const { sin, cos } = Math;

const phraseHeight = (w: number, h: number) => w >= 780 && h >= 425 ? Math.min(32, h * .047) : 0;

function glow(c: Ink, x: number, y: number, radius: number, colour: string, intensity: number) {
  const light = c.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, colour);
  light.addColorStop(.32, colour + "77");
  light.addColorStop(1, colour + "00");
  c.globalAlpha = intensity;
  c.fillStyle = light;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function ring(c: Ink, x: number, y: number, radius: number, ink: string, alpha: number, width = 1) {
  c.globalAlpha = alpha; c.strokeStyle = ink; c.lineWidth = width;
  c.beginPath(); c.arc(x, y, radius, 0, turn); c.stroke();
}

function point(c: Ink, x: number, y: number, size: number, ink: string, alpha: number) {
  c.globalAlpha = alpha; c.fillStyle = ink;
  c.beginPath(); c.arc(x, y, size, 0, turn); c.fill();
}

// A note leaves the centre on its family's curves. Pitch spreads chords across the strands.
function stream(c: Ink, cx: number, cy: number, radius: number, side: number, vertical: number,
  colour: string, part: Activity, phase: number, reduced: boolean) {
  const origin = Math.max(radius * .36, radius - cx * .12);
  const length = cx - origin;
  const height = Math.min(cy * .55, length * .32);
  const preview = phraseHeight(cx * 2, cy * 2);
  const limit = preview ? cy * .848 - preview - 54 : cy * .76;
  const x = (u: number) => cx + side * (origin + u * length);
  const y = (u: number, strand: number) => {
    const sweep = sin(u * 5.7 + phase * .41 + strand * 1.3);
    const ripple = cos(10 * u - phase + strand * 2.3);
    const spread = .5 + .37 * sin(u * 6 - phase * .31);
    const change = reduced ? 0 : (strand - .5) * spread * part.level * .38 + part.pitch * .23;
    const offset = height * (.27 + .36 * sweep + .16 * ripple +
      (strand - .5) * spread * .7 + change);
    // Ease the highest crests under the corner readouts on shallow windows.
    const crest = offset - limit * .8;
    return cy + vertical * (crest <= 0 ? offset : .8 * limit + .2 * limit * Math.tanh(5 * crest / limit));
  };
  const line = c.createLinearGradient(x(0), 0, x(1), 0);
  line.addColorStop(0, colour + "00");
  line.addColorStop(.28, colour);
  line.addColorStop(.58, colour + "df");
  line.addColorStop(.84, colour + "92");
  line.addColorStop(1, colour + "00");
  c.strokeStyle = line; c.fillStyle = line;
  const count = radius < 150 ? 18 : 30;
  for (let i = 0; i <= count; i++) {
    const strand = i / count;
    c.globalAlpha = (i % 6 ? .12 : .35) * (.7 + part.level * .55);
    c.lineWidth = i % 6 ? .62 : 1.05;
    c.beginPath();
    for (let j = 0; j <= 88; j++) {
      const u = j / 88;
      const py = y(u, strand);
      c.lineTo(x(u), py);
      // Fine stitches in the flowing lines pick out the local curvature.
      if (i % 3 === 1 && j % 7 === i % 7) {
        c.fillRect(x(u) - .8, py - .8, 1.6, 1.6);
      }
    }
    c.stroke();
  }
  if (reduced) return;
  for (const strike of part.strikes) {
    const u = .13 + .87 * strike.age, fade = (1 - strike.age) ** .68 * strike.strength;
    const strand = .69 * strike.pitch + .31 * strike.lane;
    const px = x(u), py = y(u, strand);
    const tail = Math.min(u - .025, .032 + .24 * strike.length);
    const trail = c.createLinearGradient(x(u - tail), 0, px, 0);
    trail.addColorStop(0, colour + "00");
    trail.addColorStop(.76, colour);
    trail.addColorStop(1, "#fffbee");
    c.lineWidth = .85 + fade; c.globalAlpha = fade; c.strokeStyle = trail;
    c.beginPath();
    for (let j = 0; j <= 12; j++) {
      const t = u - tail * (1 - j / 12);
      c.lineTo(x(t), y(t, strand));
    }
    c.stroke();
    glow(c, px, py, 12 + 16 * fade, colour, fade * .52);
    point(c, px, py, .95 + 1.55 * fade, "#fffaed", fade);
    for (let j = 1; j <= 6; j++) {
      const t = u - tail * j / 7;
      const offset = sin(strand * 73 + j * 15 + phase) * j * 2.6;
      point(c, x(t), y(t, strand) + offset, .65 + j % 3 * .23, colour, fade * (1 - j / 8));
    }
  }
}

// Each family has a quarter of the centre. Long notes open the fan, attacks travel along its edge.
function fan(c: Ink, cx: number, cy: number, r: number, angle: number, colour: string,
  part: Activity, phase: number, reduced: boolean) {
  const energy = part.level;
  const pitch = reduced ? 0 : part.pitch;
  const extent = .53 + .08 * sin(phase) + (reduced ? .08 : .18 * energy);
  const twist = .87 + pitch * .24 + .17 * cos(phase * .74);
  const x = cx + cos(angle) * r * .53, y = cy + sin(angle) * r * .53;
  glow(c, x, y, r * .56, colour, .135 + .135 * energy);
  const gradient = c.createLinearGradient(cx, cy, x + (x - cx) * .55, y + (y - cy) * .55);
  gradient.addColorStop(0, "#eaffff");
  gradient.addColorStop(.27, colour);
  gradient.addColorStop(.66, colour);
  gradient.addColorStop(1, "#fff4df");
  c.strokeStyle = gradient;
  const count = Math.max(22, Math.min(54, Math.round(r * .19)));
  const voices = part.voices.length;
  for (let i = 0; i <= count; i++) {
    const strand = i / count, edge = i === 0 || i === count;
    const lane = Math.min(voices - 1, Math.floor(strand * voices));
    const voice = part.voices[lane];
    const highlight = i === Math.round((lane + .5) * count / voices) ? voice.level : 0;
    c.lineWidth = edge ? 1.25 : .69 + highlight * .55;
    c.globalAlpha = (edge ? .6 : .10 + .13 * strand + highlight * .45) * (.8 + energy * .41);
    c.beginPath();
    for (let j = 0; j <= 96; j++) {
      const t = j * pi / 96, curve = sin(t);
      const reach = extent * (.67 + .33 * strand) + .065 * sin(strand * 5 + t * 3 + phase);
      const distance = r * (.09 + curve * reach);
      const a = angle + (t - pi / 2) * .69 + (1 - curve) * twist +
        (strand - .5) * (.64 + .37 * cos(t * 2 + phase)) + .12 * sin(t * 4 - phase + strand * 3);
      const px = cx + cos(a) * distance, py = cy + sin(a) * distance;
      c.lineTo(px, py);
      if (j === 48 && i % 2 === 0) {
        c.fillStyle = colour;
        c.fillRect(px - 1, py - 1, 2, 2);
      }
    }
    c.stroke();
  }
  // Every layer has a stable position on the ring, including rests and unisons.
  const spacing = Math.min(.154, 1.18 / voices);
  for (const [i, voice] of part.voices.entries()) {
    const a = angle + (i - (voices - 1) / 2) * spacing;
    const mx = cx + r * .855 * cos(a), my = cy + r * .855 * sin(a);
    const hit = reduced ? 0 : voice.attack, light = Math.max(voice.level, hit);
    if (light > .02) {
      glow(c, mx, my, 10 + r * (.09 + .09 * hit), colour, .52 * light);
      glow(c, mx, my, 7 + r * .023, colour, .76 * light);
    }
    ring(c, mx, my, 3.4 + 1.8 * light, colour, .36 + .55 * light);
    point(c, mx, my, 1.25 + light * 1.3, light > .5 ? "#fff8e3" : colour, .48 + .5 * light);
    if (hit > .03) ring(c, mx, my, 5 + (1 - hit) * r * .118, colour, hit * .85);
  }
}

function dial(c: Ink, cx: number, cy: number, r: number, bins: Uint8Array) {
  const count = Math.max(56, Math.min(264, Math.round(r * .94)));
  const levels = bands(bins, count);
  ring(c, cx, cy, r * .855, "#c8f3ef", .34);
  ring(c, cx, cy, r * .835, "#9ac1cd", .16);
  ring(c, cx, cy, r * 1.052, "#a7dbe5", .12);
  const tint = c.createLinearGradient(cx - r, cy + r * .34, cx + r, cy - r * .34);
  tint.addColorStop(0, "#50f2d4"); tint.addColorStop(.43, "#ffe8a0");
  tint.addColorStop(.6, "#ffad89"); tint.addColorStop(1, "#b59dff");
  c.strokeStyle = tint; c.fillStyle = tint;
  for (let i = 0; i < count; i++) {
    const level = levels[i];
    const a = (i + .5) * pi / count;
    const start = r * .894, end = start + r * (.011 + level ** 1.32 * .242);
    const dx = sin(a), dy = cos(a);
    c.lineWidth = Math.max(1, r / count * 1.49);
    c.globalAlpha = .26 + level * .74;
    c.beginPath();
    for (const s of [-1, 1]) {
      c.moveTo(cx + s * start * dx, cy + start * dy);
      c.lineTo(cx + s * end * dx, cy + end * dy);
    }
    c.stroke();
    if (level > .18) {
      const tip = end + 2.5;
      c.globalAlpha = Math.min(.92, level * 1.2);
      for (const s of [-1, 1]) c.fillRect(cx + s * tip * dx - .8, cy + tip * dy - .8, 1.6, 1.6);
    }
  }
}

// One circuit spans four bars. The short subdivisions stay still even during a drum roll.
function clockRing(c: Ink, cx: number, cy: number, r: number, bars: number, beats: number, reduced: boolean) {
  if (r < 130) return;
  const steps = beats * 4 * 4;
  const position = (bars % 4) * steps / 4;
  c.strokeStyle = "#a6cadb";
  for (let i = 0; i < steps; i++) {
    const a = i * turn / steps - pi / 2;
    const bar = i % (beats * 4) === 0, beat = i % 4 === 0;
    const length = bar ? 9 : beat ? 5 : 2.5;
    const radius = r * 1.052;
    const behind = (position - i + steps) % steps;
    c.globalAlpha = (bar ? .5 : beat ? .27 : .15) + (reduced ? 0 : .4 * Math.max(0, 1 - behind / 7));
    c.lineWidth = bar ? 1.5 : 1;
    c.beginPath();
    c.moveTo(cx + radius * cos(a), cy + radius * sin(a));
    c.lineTo(cx + (radius + length) * cos(a), cy + (radius + length) * sin(a));
    c.stroke();
  }
  if (reduced) return;
  const a = position * turn / steps - pi / 2;
  const x = cx + r * 1.052 * cos(a), y = cy + r * 1.052 * sin(a);
  glow(c, x, y, 17, "#ffc779", .49);
  point(c, x, y, 2.15, "#ffe6ac", 1);
}

// Pitched families use the vertical axis for pitch. Each drum instead keeps its own row.
function phrase(c: Ink, part: Part, x: number, y: number, w: number, h: number,
  music: LabPerformance, time: number, reduced: boolean) {
  const span = 2 * music.bar;
  const from = reduced ? Math.floor(time / span) * span : time - span * .36;
  const scale = w / span, head = x + (time - from) * scale;
  c.fillStyle = part.ink;
  c.globalAlpha = .16;
  for (let beat = Math.ceil(from * music.beats / music.bar); beat * music.bar / music.beats < from + span; beat++) {
    const px = x + (beat * music.bar / music.beats - from) * scale;
    const tick = beat % music.beats ? 2 : 5;
    c.fillRect(px, y + h - tick, 1, tick);
  }
  for (const [i, voice] of part.voices.entries()) {
    const lane = (i + .5) / part.voices.length;
    for (const n of visible(voice, from, from + span)) {
      const row = voice.pitched && part.high > part.low ? (part.high - n.pitch) / (part.high - part.low) : lane;
      const py = y + row * (h - 3);
      const left = Math.max(0, (n.time - from) * scale);
      const width = Math.min(w - left, Math.max(1.6, (n.time + n.duration - from) * scale - left - 1));
      const playing = n.time <= time && n.time + n.duration > time;
      c.globalAlpha = (.45 + .55 * Math.sqrt(n.volume / part.peak)) * (playing ? 1 : n.time > time ? .54 : .27);
      c.fillRect(x + left, py, width, 2);
      if (playing) c.fillRect(head - 1.5, py - .5, 3, 3);
    }
  }
  c.globalAlpha = .32;
  c.fillRect(x, y + h + 1, w, 1);
  c.globalAlpha = .75; c.fillStyle = "#ffedcc";
  c.fillRect(head, y - 2, 1, h + 5);
}

function caption(c: Ink, w: number, h: number, side: number, vertical: number,
  source: Part, part: Activity, music: LabPerformance, time: number, reduced: boolean) {
  const inset = Math.min(w * .048, 78), compact = w < 650 || h < 330;
  const x = side < 0 ? inset : w - inset;
  const height = phraseHeight(w, h);
  const margin = height ? h * .076 : Math.max(23, h * .12);
  const y = vertical < 0 ? margin : h - margin - (height ? 35 + height : compact ? 0 : 14);
  const width = Math.min(236, w * .22);
  c.textAlign = side < 0 ? "left" : "right";
  c.textBaseline = "middle";
  c.fillStyle = source.ink; c.globalAlpha = .86 + part.level * .14;
  c.font = '600 ' + (compact ? 12 : 15) + 'px "Segoe UI", system-ui, sans-serif';
  c.fillText(source.title, x, y);
  if (compact) return;
  c.fillStyle = "#c6d1dc"; c.globalAlpha = 1;
  c.font = '12px "Cascadia Mono", Consolas, monospace';
  let label = part.detail;
  if (c.measureText(label).width > width) label = label.split("  ·  ")[0];
  if (c.measureText(label).width > width) label = label.split(" + ")[0] + " …";
  c.fillText(label, x, y + 21, width);
  if (height) {
    const span = Math.min(width, w * .154);
    phrase(c, source, side < 0 ? x : x - span, y + 37, span, height, music, time, reduced);
  }
}

export function pulse(c: Ink, w: number, h: number, music: LabPerformance, parts: Part[],
  time: number, bins: Uint8Array, reduced: boolean) {
  const cx = w / 2, cy = h / 2, r = Math.min(w * .32, h * .41);
  const bars = time / music.bar, phase = reduced ? 0 : bars * pi / 3;
  c.save();
  c.fillStyle = "#080e16"; c.fillRect(0, 0, w, h);
  if (!parts.length) {
    c.textAlign = "center"; c.fillStyle = "#a8b7c0"; c.font = '14px "Segoe UI"';
    c.fillText("No audible notes in this mix", cx, cy);
    c.restore(); return;
  }
  c.globalCompositeOperation = "lighter";
  const active = parts.map(part => {
    const index = part.slot;
    const angle = (index - 1.5) * pi / 2;
    const side = Math.sign(cos(angle)), vertical = Math.sign(sin(angle));
    const ink = part.ink;
    const state = activity(part, time, music.bar);
    const wave = phase * (index % 2 ? -.72 : .85) + index * 1.67;
    glow(c, cx + side * r * .98, cy + vertical * r * .5, r * 1.34, ink, .053 + state.level * .052);
    stream(c, cx, cy, r, side, vertical, ink, state, wave, reduced);
    return { ink, side, vertical, state, angle, wave, source: part };
  });
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = 1;
  const shade = c.createRadialGradient(cx, cy, 0, cx, cy, r * 1.04);
  shade.addColorStop(0, "#0a1420"); shade.addColorStop(.79, "#0b131ef7"); shade.addColorStop(1, "#0b131e00");
  c.fillStyle = shade; c.fillRect(cx - r * 1.04, cy - r * 1.04, r * 2.08, r * 2.08);
  c.globalCompositeOperation = "lighter";
  for (const { ink, state, angle, wave } of active) fan(c, cx, cy, r, angle, ink, state, wave, reduced);
  dial(c, cx, cy, r, bins);
  clockRing(c, cx, cy, r, bars, music.beats, reduced);
  const beat = reduced ? 0 : Math.max(...active.map(p => p.state.attack));
  glow(c, cx, cy, r * (.22 + .17 * beat), "#9bebe5", .25 + beat * .32);
  ring(c, cx, cy, r * .066, "#d0fffc", .53);
  point(c, cx, cy, r * (.013 + beat * .008), "#ffedc6", .97);
  c.globalCompositeOperation = "source-over";
  for (const { side, vertical, state, source } of active)
    caption(c, w, h, side, vertical, source, state, music, time, reduced);
  c.restore();
}
