// Read-along timing for Narrate.
//
// Kokoro narrates sentence by sentence and each sentence's audio length is
// measured, so sentence boundaries are exact. It gives no per-word
// timestamps, so inside a sentence each word's share of the time is
// ESTIMATED from its length plus the pause its punctuation implies.

export interface SpokenSentence {
  text: string;
  seconds: number; // measured length of this sentence's audio
}

export interface SpokenSegment {
  index: number; // shot-list segment number
  sentences: SpokenSentence[];
}

export interface TimedWord {
  word: string;
  start: number; // seconds into the full track
  end: number;
  segment: number;
}

function weight(word: string): number {
  const letters = word.replace(/[^\p{L}\p{N}]/gu, '').length;
  let w = letters + 1;
  if (/[.!?]["'”’)\]]*$/u.test(word)) w += 4; // sentence-end breath
  else if (/[,;:—–-]["'”’)\]]*$/u.test(word)) w += 2; // clause pause
  return w;
}

// gapSeconds must match the silence the full track puts between segments.
export function buildTimeline(segments: SpokenSegment[], gapSeconds: number): TimedWord[] {
  const out: TimedWord[] = [];
  let t = 0;
  segments.forEach((seg, si) => {
    if (si > 0) t += gapSeconds;
    for (const s of seg.sentences) {
      const words = s.text.split(/\s+/).filter(Boolean);
      const total = words.reduce((n, w) => n + weight(w), 0);
      let at = t;
      words.forEach((w, wi) => {
        // The last word ends exactly on the measured boundary (no drift).
        const end = wi === words.length - 1 ? t + s.seconds : at + (s.seconds * weight(w)) / total;
        out.push({ word: w, start: at, end, segment: seg.index });
        at = end;
      });
      t += s.seconds;
    }
  });
  return out;
}

// Index of the word being spoken at time t: the last word that has started.
// Between segments the previous word stays lit. -1 before the first word.
export function wordAt(timeline: TimedWord[], t: number): number {
  let lo = 0;
  let hi = timeline.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (timeline[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}
