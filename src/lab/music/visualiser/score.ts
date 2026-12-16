import type { LabAdapter, LabNote, LabPerformance } from "../model";
import { lowerBound } from "../theory";

export type Voice = {
  name: string;
  pitched: boolean;
  events: LabNote[];
  starts: number[];
  span: number;
};
export type Part = {
  title: string;
  slot: number;
  ink: string;
  voices: Voice[];
  low: number;
  high: number;
  peak: number;
};
const families = [
  ["Melody", "#ffc266"],
  ["Pads & air", "#ab99ff"],
  ["Bass", "#ff846b"],
  ["Drums", "#50ebcf"]
] as const;

/** Read the exact performed notes supplied to Listen, including edits and instrument blends. */
export function analyse<N extends LabNote>(adapter: LabAdapter<N>, music: LabPerformance<N>) {
  const groups: Part[] = families.map(([title, ink], slot) => ({ title, slot, ink, voices: [], low: Infinity, high: -Infinity, peak: 0 }));
  const layers = new Map<string, { part: Part; voice: Voice }>();
  for (const note of music.notes) {
    if (!(note.volume > 0 && note.duration > 0) || note.time >= music.seconds) continue;
    const key = note.layer ?? "";
    let layer = layers.get(key);
    if (!layer) {
      const { family, pitched } = adapter.describe(note, key);
      const part = groups.find(g => g.title === family) ?? groups[pitched ? 0 : 3];
      const voice: Voice = { name: adapter.label?.(key) || key || family, pitched, events: [], starts: [], span: 0 };
      part.voices.push(voice);
      layer = { part, voice };
      layers.set(key, layer);
    }
    const { voice, part } = layer;
    voice.events.push(note);
    voice.starts.push(note.time);
    voice.span = Math.max(voice.span, note.duration);
    part.peak = Math.max(part.peak, note.volume);
    if (voice.pitched) {
      part.low = Math.min(part.low, note.pitch);
      part.high = Math.max(part.high, note.pitch);
    }
  }
  return groups.filter(g => g.voices.length);
}

/** A long note can start well before the visible interval. Baked tracks are sorted by onset. */
export function visible(voice: Voice, from: number, to: number) {
  const notes: LabNote[] = [];
  for (let i = lowerBound(voice.starts, from - voice.span); i < voice.events.length; i++) {
    const note = voice.events[i];
    if (note.time > to) break;
    if (note.time + note.duration >= from) notes.push(note);
  }
  return notes;
}
