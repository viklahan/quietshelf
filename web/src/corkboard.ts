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
function freeSpot(want: Pt, from: Pt, placed: Pt[], board: Box, card: Box): Pt | null {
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
  // The spiral can miss gaps on a crowded board: scan every free slot on a
  // fine grid and take the one nearest to where the card wanted to be.
  let best: Pt | null = null;
  let bestD = Infinity;
  for (let y = 0; y <= board.h - card.h; y += 5) {
    for (let x = 0; x <= board.w - card.w; x += 5) {
      const p = { x, y };
      if (!fits(p, 0)) continue;
      const d = Math.hypot(x - want.x, y - want.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  return best; // null: no free spot left for this card
}

/**
 * Two to five people, most central first, as fractions of the free board. The
 * force pass throws so few cards against the edges and leaves the rest empty.
 */
const SMALL_CASTS: Record<number, Array<[number, number]>> = {
  2: [[0.24, 0.5], [0.76, 0.5]],
  3: [[0.5, 0.2], [0.2, 0.78], [0.8, 0.78]],
  4: [[0.5, 0.5], [0.5, 0.08], [0.16, 0.84], [0.84, 0.84]],
  5: [[0.5, 0.5], [0.14, 0.12], [0.86, 0.12], [0.14, 0.88], [0.86, 0.88]],
};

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
  const small = SMALL_CASTS[ids.length];
  if (small && !ids.some(fixed)) {
    const spots: Record<string, CorkPosition> = {};
    ids.forEach((id, i) => {
      spots[id] = { x: Math.round(small[i][0] * (board.w - card.w)), y: Math.round(small[i][1] * (board.h - card.h)) };
    });
    return spots;
  }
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
  let crowded = false;
  for (const id of order) {
    let p: Pt | null;
    if (fixed(id)) p = { x: saved![id].x, y: saved![id].y };
    else if (id === pinned) p = centre;
    else {
      p = freeSpot({ x: pos[id].x - card.w / 2, y: pos[id].y - card.h / 2 }, centre, placed, board, card);
      if (!p) {
        crowded = true;
        break;
      }
      p = { x: Math.round(p.x), y: Math.round(p.y) };
    }
    placed.push(p);
    out[id] = p;
  }
  return crowded ? gridLayout(ids, board, card, saved) : out;
}

/**
 * Crowded boards: a tidy grid, most central characters in the slots nearest
 * the middle, slots under saved cards skipped. Overlaps only when there are
 * more cards than slots.
 */
function gridLayout(ids: string[], board: Box, card: Box, saved?: Record<string, CorkPosition>): Record<string, CorkPosition> {
  const cols = Math.max(1, Math.floor(board.w / card.w));
  const rows = Math.max(1, Math.floor(board.h / card.h));
  const gx = (board.w - cols * card.w) / (cols + 1);
  const gy = (board.h - rows * card.h) / (rows + 1);
  const out: Record<string, CorkPosition> = {};
  const savedPts: Pt[] = [];
  ids.forEach((id) => {
    if (saved && saved[id]) {
      out[id] = { x: saved[id].x, y: saved[id].y };
      savedPts.push(out[id]);
    }
  });
  const slots: Pt[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = { x: Math.round(gx + c * (card.w + gx)), y: Math.round(gy + r * (card.h + gy)) };
      if (savedPts.every((q) => !overlaps(p, q, card, 0))) slots.push(p);
    }
  }
  const mid = { x: (board.w - card.w) / 2, y: (board.h - card.h) / 2 };
  slots.sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y) || a.y - b.y || a.x - b.x);
  let k = 0;
  ids.forEach((id) => {
    if (out[id]) return;
    out[id] = slots.length ? slots[Math.min(k, slots.length - 1)] : mid;
    k++;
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

/**
 * Top-left of a thread's note box: centred under its label, flipped above
 * when it would run off the bottom, and kept inside the board's sides.
 */
export function notePosition(label: Pt, note: Box, board: Box): Pt {
  const below = label.y + 14;
  const y = below + note.h <= board.h ? below : Math.max(0, label.y - 14 - note.h);
  const x = Math.max(0, Math.min(board.w - note.w, label.x - note.w / 2));
  return { x, y };
}

/**
 * Where a label sits on a quadratic string (s1, ctrl, s2): the midpoint when
 * it is clear of every card, else the nearest point along the string (sliding
 * out from the middle) where a `pill`-sized label touches no card.
 */
export function labelOnString(s1: Pt, ctrl: Pt, s2: Pt, cards: Pt[], card: Box, pill: Box): Pt {
  const at = (t: number): Pt => ({
    x: (1 - t) * (1 - t) * s1.x + 2 * (1 - t) * t * ctrl.x + t * t * s2.x,
    y: (1 - t) * (1 - t) * s1.y + 2 * (1 - t) * t * ctrl.y + t * t * s2.y,
  });
  const clear = (p: Pt) =>
    cards.every(
      (c) =>
        p.x + pill.w / 2 <= c.x ||
        p.x - pill.w / 2 >= c.x + card.w ||
        p.y + pill.h / 2 <= c.y ||
        p.y - pill.h / 2 >= c.y + card.h
    );
  for (let k = 0; k <= 9; k++) {
    for (const t of k === 0 ? [0.5] : [0.5 - k * 0.05, 0.5 + k * 0.05]) {
      const p = at(t);
      if (clear(p)) return p;
    }
  }
  return at(0.5);
}
