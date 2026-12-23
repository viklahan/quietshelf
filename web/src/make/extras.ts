// Pure helpers for #make's Video step and its "Other ways to use this" drawer.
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
