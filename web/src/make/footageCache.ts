import type { FootageClip } from '../types';

export type FootageResult = { clips: FootageClip[]; has_more: boolean };
export type FootageFetcher = (args: { term: string; orientation: string; page: number; max_seconds: number }) => Promise<FootageResult>;

const MAX_ENTRIES = 200;
const cache = new Map<string, FootageResult>();
const inFlight = new Map<string, Promise<void>>();

/** maxSeconds 0 means any length. Same normalisation as the server's search_clips: collapse whitespace, cap at 100 chars, strip, lowercase. */
export function cacheKey(term: string, orientation: string, page: number, maxSeconds = 0): string {
  const t = term.split(/\s+/).filter(Boolean).join(' ').slice(0, 100).trim().toLowerCase();
  return JSON.stringify([t, orientation, page, maxSeconds]);
}

export function putClips(key: string, res: FootageResult): void {
  cache.delete(key); // re-inserting moves it to the newest slot
  cache.set(key, res);
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function getClips(key: string): FootageResult | undefined {
  return cache.get(key);
}

/** The prefetch still on its way for this key, if any: wait on it before searching again. */
export function whenReady(key: string): Promise<void> | undefined {
  return inFlight.get(key);
}

/** Warm page 1 for a term. No-op when cached or already on its way; a failure is swallowed (the picker retries itself). */
export function prefetch(term: string, orientation: string, fetcher: FootageFetcher, maxSeconds = 0): Promise<void> {
  const query = term.trim();
  if (!query) return Promise.resolve();
  const key = cacheKey(query, orientation, 1, maxSeconds);
  if (cache.has(key)) return Promise.resolve();
  const pending = inFlight.get(key);
  if (pending) return pending;
  const p = fetcher({ term: query, orientation, page: 1, max_seconds: maxSeconds })
    .then((res) => {
      putClips(key, res);
    })
    .catch(() => undefined)
    .finally(() => {
      inFlight.delete(key);
    });
  inFlight.set(key, p);
  return p;
}
