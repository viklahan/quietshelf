// Story Map corkboard geometry: which strings to draw, what they say, and
// where the cards sit. Pure functions, no DOM — tested under Node from
// tests/test_web_corkboard.py. The page only renders what this returns.
import type { Character, CorkPosition } from './types';

export interface ThreadSide {
  from: string;
  label: string;
  note: string;
  type: string;
}

/** One string per pair of characters. `key` is "a|b" with a < b. */
export interface Thread {
  key: string;
  a: string;
  b: string;
  label: string;
  type: string;
  sides: ThreadSide[];
}

const MAX_LABEL_WORDS = 3;

export function charId(c: Character, i: number): string {
  return c.id || `c${i}`;
}

function trimWords(s: string | undefined): string {
  return (s || '').split(/\s+/).filter(Boolean).slice(0, MAX_LABEL_WORDS).join(' ');
}

function isProtagonist(c: Character): boolean {
  return /(protagonist|lead|main|hero|heroine|narrator)/i.test(c.role || '');
}

/** Higher = more central: importance, then protagonist, then earlier in the cast. */
function centrality(cast: Character[]): Record<string, number> {
  const out: Record<string, number> = {};
  cast.forEach((c, i) => {
    out[charId(c, i)] = (c.importance || 3) * 1000 + (isProtagonist(c) ? 500 : 0) - i;
  });
  return out;
}

export function buildThreads(cast: Character[]): Thread[] {
  const rank = centrality(cast);
  const byKey = new Map<string, Thread>();
  cast.forEach((c, i) => {
    const from = charId(c, i);
    (c.relationships || []).forEach((r) => {
      const to = r.with;
      if (!to || to === from || !(to in rank)) return;
      const [a, b] = from < to ? [from, to] : [to, from];
      const key = `${a}|${b}`;
      let t = byKey.get(key);
      if (!t) {
        t = { key, a, b, label: '', type: 'other', sides: [] };
        byKey.set(key, t);
      }
      t.sides.push({ from, label: trimWords(r.label), note: r.note || '', type: r.type || 'other' });
    });
  });
  const out = Array.from(byKey.values());
  out.forEach((t) => {
    const sides = [...t.sides].sort((x, y) => rank[y.from] - rank[x.from]);
    const main = sides[0];
    const labelled = sides.find((s) => s.label);
    t.type = main.type;
    t.label = labelled ? labelled.label : main.type !== 'other' ? main.type : '';
  });
  return out;
}
