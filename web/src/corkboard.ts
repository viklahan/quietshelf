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

// Mirrors _short_label in app/services/storymap/engine.py.
const JOINING_WORDS = new Set(['of', 'to', 'the', 'a', 'an', 'and', 'with', 'for', 'in', 'on', 'at', 'by', 'from']);

function trimWords(s: string | undefined): string {
  const words = (s || '').split(/\s+/).filter(Boolean).slice(0, MAX_LABEL_WORDS);
  while (words.length && JOINING_WORDS.has(words[words.length - 1].toLowerCase())) words.pop();
  return words.join(' ');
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

// --- layout ------------------------------------------------------------------

export interface Box {
  w: number;
  h: number;
}

type Pt = { x: number; y: number };

// Room between cards, widest first: enough for a label pill, then tighter only
// when the board is crowded.
const GAPS = [56, 40, 16, 0];
const ITERATIONS = 300;

function overlaps(p: Pt, q: Pt, card: Box, gap: number): boolean {
  return !(
    p.x + card.w + gap <= q.x ||
    q.x + card.w + gap <= p.x ||
    p.y + card.h + gap <= q.y ||
    q.y + card.h + gap <= p.y
  );
}

function clampTo(p: Pt, board: Box, card: Box): Pt {
  return {
    x: Math.max(0, Math.min(board.w - card.w, p.x)),
    y: Math.max(0, Math.min(board.h - card.h, p.y)),
  };
}

/**
 * Nearest spot to `want` that clears every placed card. The spiral starts on
 * the side facing away from `from` (the board centre) and alternates either
 * way round, so crowded cards spread outward instead of all one direction.
 */
function freeSpot(want: Pt, from: Pt, placed: Pt[], board: Box, card: Box): Pt {
  const fits = (p: Pt, gap: number) => placed.every((q) => !overlaps(p, q, card, gap));
  const start = clampTo(want, board, card);
  const out = Math.atan2(want.y - from.y, want.x - from.x);
  const maxR = Math.hypot(board.w, board.h);
  for (const gap of GAPS) {
    if (fits(start, gap)) return start;
    for (let r = 10; r <= maxR; r += 10) {
      const steps = Math.max(8, Math.round(r / 8));
      for (let s = 0; s <= steps / 2; s++) {
        for (const sign of s === 0 ? [1] : [1, -1]) {
          const a = out + sign * (s / steps) * Math.PI * 2;
          const p = clampTo({ x: want.x + Math.cos(a) * r, y: want.y + Math.sin(a) * r }, board, card);
          if (fits(p, gap)) return p;
        }
      }
    }
  }
  return start; // board genuinely full: overlap rather than vanish
}

/**
 * Top-left card positions. Deterministic: the most central character sits at
 * the board centre, the rest settle by a small force-directed pass (cards
 * repel, connected cards attract), then each is moved to the nearest spot
 * that clears the cards already placed. Saved positions are kept as-is.
 */
export function layoutCork(
  cast: Character[],
  threads: Thread[],
  board: Box,
  card: Box,
  saved?: Record<string, CorkPosition>
): Record<string, CorkPosition> {
  const rank = centrality(cast);
  const ids = cast.map((c, i) => charId(c, i)).sort((a, b) => rank[b] - rank[a]);
  if (!ids.length) return {};
  const fixed = (id: string) => !!(saved && saved[id]);
  const centre: Pt = { x: (board.w - card.w) / 2, y: (board.h - card.h) / 2 };
  const pinned = fixed(ids[0]) ? null : ids[0];

  // Work in card-centre coordinates.
  const pos: Record<string, Pt> = {};
  const rx = board.w * 1.0;
  const ry = board.h * 1.0;
  ids.forEach((id, k) => {
    if (fixed(id)) {
      pos[id] = { x: saved![id].x + card.w / 2, y: saved![id].y + card.h / 2 };
    } else if (id === pinned) {
      pos[id] = { x: centre.x + card.w / 2, y: centre.y + card.h / 2 };
    } else {
      const a = ((k - 1) / Math.max(1, ids.length - 1)) * Math.PI * 2 - Math.PI / 2;
      pos[id] = { x: board.w / 2 + Math.cos(a) * rx, y: board.h / 2 + Math.sin(a) * ry };
    }
  });

  // Ideal spacing: a card's width plus room for a label, more when there's space.
  const k = Math.max(card.w + 90, Math.sqrt((board.w * board.h) / ids.length) * 0.9);
  const links: Array<{ a: string; b: string }> = threads.filter((t) => t.a in pos && t.b in pos);
  // A character with no strings is tied loosely to the centre character, so it
  // settles at normal spacing instead of being pushed into a corner.
  const linked = new Set(links.flatMap((t) => [t.a, t.b]));
  ids.slice(1).forEach((id) => {
    if (!linked.has(id)) links.push({ a: ids[0], b: id });
  });
  for (let it = 0; it < ITERATIONS; it++) {
    const temp = (board.w / 10) * (1 - it / ITERATIONS);
    const disp: Record<string, Pt> = {};
    ids.forEach((id) => (disp[id] = { x: 0, y: 0 }));
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const p = pos[ids[i]];
        const q = pos[ids[j]];
        let dx = p.x - q.x;
        let dy = p.y - q.y;
        if (dx === 0 && dy === 0) {
          dx = 1;
          dy = j - i;
        }
        const d = Math.max(1, Math.hypot(dx, dy));
        const f = (k * k) / d;
        disp[ids[i]].x += (dx / d) * f;
        disp[ids[i]].y += (dy / d) * f;
        disp[ids[j]].x -= (dx / d) * f;
        disp[ids[j]].y -= (dy / d) * f;
      }
    }
    links.forEach((t) => {
      const p = pos[t.a];
      const q = pos[t.b];
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const f = (d * d) / k;
      disp[t.a].x -= (dx / d) * f;
      disp[t.a].y -= (dy / d) * f;
      disp[t.b].x += (dx / d) * f;
      disp[t.b].y += (dy / d) * f;
    });
    ids.forEach((id) => {
      if (id === pinned || fixed(id)) return;
      const v = disp[id];
      const len = Math.max(1e-9, Math.hypot(v.x, v.y));
      const step = Math.min(len, temp);
      const p = pos[id];
      p.x = Math.max(card.w / 2, Math.min(board.w - card.w / 2, p.x + (v.x / len) * step));
      p.y = Math.max(card.h / 2, Math.min(board.h - card.h / 2, p.y + (v.y / len) * step));
    });
  }

  // Settle: saved cards first (they never move), then by centrality.
  const out: Record<string, CorkPosition> = {};
  const placed: Pt[] = [];
  const order = [...ids.filter(fixed), ...ids.filter((id) => !fixed(id))];
  order.forEach((id) => {
    let p: Pt;
    if (fixed(id)) p = { x: saved![id].x, y: saved![id].y };
    else if (id === pinned) p = centre;
    else {
      p = freeSpot({ x: pos[id].x - card.w / 2, y: pos[id].y - card.h / 2 }, centre, placed, board, card);
      p = { x: Math.round(p.x), y: Math.round(p.y) };
    }
    placed.push(p);
    out[id] = p;
  });
  return out;
}

/** Where the line between two card centres leaves `from`'s rectangle. */
export function anchor(from: CorkPosition, to: CorkPosition, card: Box): Pt {
  const cx = from.x + card.w / 2;
  const cy = from.y + card.h / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const s = Math.min(dx ? card.w / 2 / Math.abs(dx) : Infinity, dy ? card.h / 2 / Math.abs(dy) : Infinity);
  return { x: cx + dx * s, y: cy + dy * s };
}

/**
 * Same order as given. Labels whose pills would touch are nudged apart
 * vertically. `widths` (pill widths in px) makes side-by-side pills count as
 * touching; without it labels are treated as points `minGap` apart.
 */
export function placeLabels(mids: Pt[], minGap: number, widths?: number[]): Pt[] {
  const out = mids.map((p) => ({ x: p.x, y: p.y }));
  const touching = (i: number, j: number) => {
    const a = out[i];
    const b = out[j];
    if (!widths) return Math.hypot(a.x - b.x, a.y - b.y) < minGap;
    return Math.abs(a.x - b.x) < (widths[i] + widths[j]) / 2 && Math.abs(a.y - b.y) < minGap;
  };
  for (let pass = 0; pass < 50; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (!touching(i, j)) continue;
        const dir = out[j].y >= out[i].y ? 1 : -1;
        out[j].y = out[i].y + dir * minGap;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}
