// Pure helpers for the Video step and its "Other ways to use this" drawer.
// No React, no storage: tests run them under Node.
import type { ShotListCard } from '../types';
import { safeHttpUrl } from '../safeUrl.ts';

/** A file name stem from the title: lowercase words joined by dashes, at most 40 characters. */
export function fileBase(title: string, fallback: string): string {
  return (title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || fallback;
}

/** The shot list as plain text, for pasting anywhere. */
export function shotListText(scenes: ShotListCard[], title: string): string {
  const body = scenes
    .map((c) => {
      const head = [String(c.index).padStart(2, '0'), `${c.startTime}–${c.endTime}`, c.mood].filter(Boolean).join(' · ');
      const clip = safeHttpUrl(c.clip?.url);
      return `${head}\n${c.excerpt}\nSearch: ${c.terms.join(' / ')}\n${clip ? `Clip: ${clip}\n` : ''}`;
    })
    .join('\n');
  return (title ? `${title}\n\n` : '') + body;
}

/** Each picked clip's Pexels page, in scene order. Unsafe links are left out. */
export function clipLinks(scenes: ShotListCard[]): Array<{ index: number; url: string }> {
  const out: Array<{ index: number; url: string }> = [];
  for (const c of scenes) {
    const url = safeHttpUrl(c.clip?.url);
    if (url) out.push({ index: c.index, url });
  }
  return out;
}

/** Scene number -> the clip's video file, for the export. Scenes without one render dark. */
export function clipUrlsFor(scenes: ShotListCard[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const c of scenes) {
    const url = safeHttpUrl(c.clip?.video_url);
    if (url) out.set(c.index, url);
  }
  return out;
}

const STOPWORDS: Record<string, number> = {
  a: 1, an: 1, the: 1, of: 1, in: 1, on: 1, at: 1, by: 1, to: 1, with: 1, and: 1,
  or: 1, for: 1, from: 1, into: 1, over: 1, under: 1, near: 1, through: 1,
  against: 1, beside: 1, behind: 1, alone: 1, down: 1, up: 1, out: 1,
  two: 1, three: 1, four: 1, several: 1, many: 1, some: 1, one: 1,
  empty: 1, old: 1, new: 1, small: 1, large: 1, big: 1, dark: 1, bright: 1,
  quiet: 1, still: 1, grey: 1, gray: 1, abandoned: 1, weathered: 1, faded: 1,
  worn: 1, distant: 1, tiny: 1, huge: 1, warm: 1, cold: 1, soft: 1,
};

function coreTerm(term: string): string {
  const words = String(term || '')
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9-]/g, ''))
    .filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (STOPWORDS[w]) continue;
    if (w.length > 4 && (w.endsWith('ing') || w.endsWith('ly'))) continue;
    return w;
  }
  return words[0] || String(term || '');
}

/** The same search on the other free video sites. Coverr only copes with one plain word. */
export function otherSites(term: string): Array<{ label: string; url: string }> {
  const q = encodeURIComponent(term.trim());
  return [
    { label: 'Pixabay', url: `https://pixabay.com/videos/search/${q}/` },
    { label: 'Coverr', url: `https://coverr.co/s?q=${encodeURIComponent(coreTerm(term))}` },
    { label: 'Mixkit', url: `https://mixkit.co/free-stock-video/?q=${q}` },
  ];
}
