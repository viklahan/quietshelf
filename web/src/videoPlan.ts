// Timing for the assembled video. Pure functions: the timeline view, the
// preview and the export all read the same plan, so they cannot disagree.
//
// The narration is the clock. Scenes cross-fade around the short silence
// between two narrated segments; the voice itself is never cut or overlapped.
import type { TimedWord } from './readAlong';

export const TAIL_SECONDS = 1; // held after the last word, for the closing fade

export interface PlanScene {
  index: number; // shot-list number
  start: number; // narration bounds
  end: number;
  from: number; // on-screen bounds, including the fades
  to: number;
}

export interface VideoPlan {
  scenes: PlanScene[];
  duration: number;
  fade: number;
}

export interface Caption {
  text: string;
  start: number;
  end: number;
  segment: number;
}

export function buildPlan(
  segments: Array<{ index: number; seconds: number }>,
  gap: number,
  fade: number,
): VideoPlan {
  const scenes: PlanScene[] = [];
  let t = 0;
  segments.forEach((s, i) => {
    if (i > 0) t += gap;
    scenes.push({ index: s.index, start: t, end: t + s.seconds, from: t, to: t + s.seconds });
    t += s.seconds;
  });
  const duration = scenes.length ? t + TAIL_SECONDS : 0;
  for (let i = 1; i < scenes.length; i++) {
    const a = scenes[i - 1];
    const b = scenes[i];
    const mid = a.end + gap / 2;
    // A scene shorter than the fade would otherwise meet three pictures at once.
    const f = Math.min(fade, a.end - a.start + gap, b.end - b.start + gap);
    b.from = Math.max(0, mid - f / 2);
    a.to = Math.min(duration, mid + f / 2);
  }
  if (scenes.length) scenes[scenes.length - 1].to = duration;
  return { scenes, duration, fade };
}

/** Scenes on screen at t, bottom first, each with its opacity. */
export function layersAt(plan: VideoPlan, t: number): Array<{ scene: PlanScene; alpha: number }> {
  const out: Array<{ scene: PlanScene; alpha: number }> = [];
  plan.scenes.forEach((scene, i) => {
    if (t < scene.from || t >= scene.to) return;
    const fadeEnd = i > 0 ? plan.scenes[i - 1].to : scene.from;
    const alpha = fadeEnd > scene.from ? Math.min(1, (t - scene.from) / (fadeEnd - scene.from)) : 1;
    out.push({ scene, alpha });
  });
  return out;
}

/** Opacity of the black over everything: opens from black, closes to black. */
export function blackAt(plan: VideoPlan, t: number): number {
  const f = Math.min(plan.fade, TAIL_SECONDS, plan.duration / 2);
  if (f <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - t / f, (t - (plan.duration - f)) / f));
}

/** Where in its clip a scene is at t. A clip shorter than its scene loops. */
export function clipTimeAt(scene: PlanScene, t: number, clipSeconds: number): number {
  return clipSeconds > 0 ? Math.max(0, t - scene.from) % clipSeconds : 0;
}

/** Output frame numbers on which a scene is visible: first (incl.), last (excl.). */
export function frameRange(scene: PlanScene, fps: number): [number, number] {
  return [Math.ceil(scene.from * fps - 1e-6), Math.ceil(scene.to * fps - 1e-6)];
}

/** Subtitle-sized pieces of the narration: broken at sentence ends, or at a length. */
export function buildCaptions(words: TimedWord[], maxChars = 42): Caption[] {
  const out: Caption[] = [];
  let cur: Caption | null = null;
  for (const w of words) {
    if (cur && (cur.segment !== w.segment || cur.text.length + 1 + w.word.length > maxChars)) cur = null;
    if (cur) {
      cur.text += ` ${w.word}`;
      cur.end = w.end;
    } else {
      cur = { text: w.word, start: w.start, end: w.end, segment: w.segment };
      out.push(cur);
    }
    if (/[.!?]["'”’)\]]*$/u.test(w.word)) cur = null;
  }
  return out;
}

export function captionAt(captions: Caption[], t: number): Caption | null {
  return captions.find((c) => t >= c.start && t < c.end) || null;
}

export function clock(s: number): string {
  const whole = Math.max(0, Math.floor(s));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
