import type { LabPerformance } from "../model";
import type { Part, Voice } from "./score";

/** Keep the current bar visible at the start and end, with some recent history during playback. */
export function layout(music: LabPerformance, seconds: number, width: number, reduced: boolean) {
  const left = Math.min(178, Math.max(90, width * .146));
  const bars = width >= 1050 ? 8 : width >= 640 ? 6 : 4;
  const span = Math.min(music.seconds, bars * music.bar);
  const from = Math.max(0, Math.min(music.seconds - span,
    reduced ? Math.floor(seconds / span) * span : seconds - span * .32));
  const px = (width - left) / span;
  const x = (t: number) => left + (t - from) * px;
  return { left, from, to: from + span, px, x, head: x(seconds) };
}

export function row(part: Part, voice: Voice, index: number, pitch: number) {
  if (!voice.pitched || part.low === part.high)
    return (index + .5) / part.voices.length;
  return (part.high - pitch + 1) / (part.high - part.low + 2);
}
