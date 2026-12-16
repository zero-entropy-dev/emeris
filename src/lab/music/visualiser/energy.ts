import { noteName } from "../theory";
import { visible, type Part } from "./score";

export type Activity = {
  level: number;
  attack: number;
  pitch: number;
  detail: string;
  voices: { level: number; attack: number }[];
  strikes: { age: number; strength: number; pitch: number; lane: number; length: number }[];
};

/** Rebuild envelopes from the audible time, so seeking, pausing and slow frames leave no stale particles. */
export function activity(part: Part, time: number, bar: number): Activity {
  const strikes: Activity["strikes"] = [];
  const voices: Activity["voices"] = [];
  const names = new Set<string>(), pitches = new Set<string>();
  let level = 0, attack = 0, moment = 0, weight = 0;
  const trail = Math.min(3, Math.max(1.4, bar * 1.25));
  for (const [i, voice] of part.voices.entries()) {
    const decay = voice.pitched ? .42 : .18;
    const lane = (i + .5) / part.voices.length;
    const envelope = { level: 0, attack: 0 };
    voices.push(envelope);
    for (const n of visible(voice, time - trail, time)) {
      const age = time - n.time;
      const peak = Math.sqrt(n.volume / part.peak);
      // Give the body of a note a soft attack. Its marker still lights at the exact onset.
      const rise = 1 - Math.exp(-age / (voice.pitched ? .053 : .028));
      const strength = peak * rise * Math.exp(-Math.max(0, age - n.duration) / decay);
      const pitch = voice.pitched && part.high > part.low
        ? (n.pitch - part.low) / (part.high - part.low)
        : lane;
      envelope.level = Math.max(envelope.level, strength);
      envelope.attack = Math.max(envelope.attack, peak * Math.exp(-age / .145));
      moment += (pitch - .5) * strength;
      weight += strength;
      if (age < trail) strikes.push({
        age: age / trail, strength: peak, pitch, lane, length: Math.min(1, n.duration / trail)
      });
      if (age < Math.max(.24, n.duration)) {
        names.add(voice.name);
        if (voice.pitched) pitches.add(noteName(n.pitch));
      }
    }
    level = Math.max(level, envelope.level);
    attack = Math.max(attack, envelope.attack);
  }
  const list = (items: Set<string>, max: number, separator: string) =>
    Array.from(items).slice(0, max).join(separator) + (items.size > max ? " +" + (items.size - max) : "");
  const detail = [list(names, 2, " + "), list(pitches, 3, " ")].filter(Boolean).join("  ·  ");
  return { level, attack, pitch: moment / Math.max(1, weight), detail, strikes, voices };
}

/** Compress high frequencies without repeating the first few analyser bins across the whole dial. */
export function bands(bins: Uint8Array, count: number) {
  const values = new Float32Array(count);
  // Reserve one distinct bin per spoke before widening the bands towards the treble.
  const extra = Math.max(0, bins.length - 1 - count);
  const edge = (i: number) => 1 + i + Math.round(extra * Math.expm1(5.6 * i / count) / Math.expm1(5.6));
  for (let i = 0; i < count; i++) {
    const from = edge(i), to = Math.max(from + 1, edge(i + 1));
    let peak = 0;
    for (let j = from; j < to; j++) peak = Math.max(peak, bins[j] ?? 0);
    values[i] = peak / 255;
  }
  return values;
}
