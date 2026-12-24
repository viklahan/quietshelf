// Pure scene-list logic for the #make flow: stream ordering, remap spans and
// castings. No React, no storage: tests run it under Node.
import type { FootageClip, ShotListCard } from '../types';
import { safeHttpUrl, type Castings } from '../safeUrl.ts';

function words(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Read-aloud time at 150 words a minute, as the old Promote meter shows it. */
export function readTime(n: number): string {
  const secs = Math.round((n / 150) * 60);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

function renumber(cards: ShotListCard[]): ShotListCard[] {
  return cards.map((c, i) => (c.index === i + 1 ? c : { ...c, index: i + 1 }));
}

/** Clips already picked, and searches the writer changed, travel with their scene text when the list is rebuilt. */
function carryPicks(cards: ShotListCard[], prev: ShotListCard[]): ShotListCard[] {
  const left = prev.filter((p) => p.clip || p.edited);
  return cards.map((c) => {
    const at = left.findIndex((p) => p.excerpt === c.excerpt);
    if (at === -1) return c;
    const [hit] = left.splice(at, 1);
    const kept = { ...c };
    if (hit.clip) kept.clip = hit.clip;
    if (hit.edited) Object.assign(kept, { terms: hit.terms, edited: true });
    return kept;
  });
}

/** Chunks arrive out of order: lay out what has landed, numbered 1..n, and count the gaps. */
export function orderChunks(
  buffer: Record<number, ShotListCard[]>,
  total: number,
  prev: ShotListCard[]
): { cards: ShotListCard[]; pending: number } {
  const limit = total || Object.keys(buffer).length;
  const out: ShotListCard[] = [];
  let pending = 0;
  for (let k = 0; k < limit; k++) {
    if (buffer[k]) out.push(...buffer[k]);
    else pending += 1;
  }
  return { cards: renumber(carryPicks(out, prev)), pending };
}

/** One steady name per scene. Numbers shift while scenes are still arriving, and a
 *  scene whose key changed would lose its open clips and the box being typed in. */
export function sceneKeys(scenes: ShotListCard[]): string[] {
  const seen = new Map<string, number>();
  return scenes.map((c) => {
    const n = (seen.get(c.excerpt) || 0) + 1;
    seen.set(c.excerpt, n);
    return `${n}:${c.excerpt}`;
  });
}

/** Ticks are stored by scene number; move them along when the numbers shift. */
export function followFound(
  before: ShotListCard[],
  found: Record<number, boolean>,
  after: ShotListCard[]
): Record<number, boolean> {
  const keys = sceneKeys(before);
  const ticked = new Map(before.map((c, i) => [keys[i], !!found[c.index]]));
  const out: Record<number, boolean> = {};
  sceneKeys(after).forEach((k, i) => {
    if (ticked.get(k)) out[after[i].index] = true;
  });
  return out;
}

/** Which stretches to send back for mapping: each run of placeholder scenes, grown
 *  with its neighbours until it holds `minWords` (same growth as the old page). */
export function remapSpans(
  scenes: ShotListCard[],
  minWords: number
): { needed: boolean; spans: Array<{ a: number; b: number }> } {
  const runs: Array<{ a: number; n: number }> = [];
  scenes.forEach((s, i) => {
    if (!s.needsRemap) return;
    const last = runs[runs.length - 1];
    if (last && last.a + last.n === i) last.n += 1;
    else runs.push({ a: i, n: 1 });
  });
  if (!runs.length) return { needed: false, spans: [] };
  const wordsIn = (a: number, b: number) => words(scenes.slice(a, b).map((c) => c.excerpt).join(' '));
  const grown = runs.map((r) => {
    let a = r.a;
    let b = r.a + r.n;
    while (wordsIn(a, b) < minWords && (a > 0 || b < scenes.length)) {
      if (b < scenes.length) b += 1;
      else if (a > 0) a -= 1;
      if (wordsIn(a, b) >= minWords) break;
      if (a > 0) a -= 1;
    }
    return { a, b };
  });
  const merged: Array<{ a: number; b: number }> = [];
  grown
    .sort((x, y) => x.a - y.a)
    .forEach((s) => {
      const last = merged[merged.length - 1];
      if (last && s.a <= last.b) last.b = Math.max(last.b, s.b);
      else merged.push({ ...s });
    });
  return { needed: true, spans: merged.filter((s) => wordsIn(s.a, s.b) >= minWords) };
}

/** Put freshly mapped scenes where the old stretch was (found by its first scene's text). */
export function spliceRemapped(
  scenes: ShotListCard[],
  firstExcerpt: string,
  count: number,
  fresh: ShotListCard[]
): ShotListCard[] {
  const at = scenes.findIndex((s) => s.excerpt === firstExcerpt);
  if (at === -1 || !fresh.length) return scenes;
  const old = scenes.slice(at, at + count);
  return renumber(scenes.slice(0, at).concat(carryPicks(fresh, old), scenes.slice(at + count)));
}

/** A pick on a scene that names characters remembers the clip for each name not cast yet. */
export function recordCasting(castings: Castings, cast: string[], clip: FootageClip | null): Castings {
  const url = clip ? safeHttpUrl(clip.url) : null;
  if (!url) return castings;
  const fresh = cast.filter((n) => n && !castings[n]);
  if (!fresh.length) return castings;
  const next = { ...castings };
  fresh.forEach((n) => {
    next[n] = { url };
  });
  return next;
}

/** "You used this clip for X" for this scene's characters. `clip` is the remembered
 *  clip when a scene in this piece still holds it (so one click can reuse it). */
export function castingOffers(
  scene: ShotListCard,
  scenes: ShotListCard[],
  castings: Castings
): Array<{ name: string; url: string; clip: FootageClip | null }> {
  const seen = new Set<string>();
  const out: Array<{ name: string; url: string; clip: FootageClip | null }> = [];
  scene.cast.forEach((name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const url = castings[name] ? safeHttpUrl(castings[name].url) : null;
    if (!url || (scene.clip && scene.clip.url === url)) return;
    const holder = scenes.find((s) => s.clip && s.clip.url === url);
    out.push({ name, url, clip: holder ? holder.clip! : null });
  });
  return out;
}
