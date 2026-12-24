/* Stock video clip search for Promote & Video Maker (#make) via Pexels API. */

export interface FootageClip {
  id: number;
  url: string;
  thumb_url: string;
  video_url: string;
  preview_url: string;
  title: string;
  duration: number;
  photographer: string;
}

export class FootageUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FootageUnavailableError';
  }
}

const SEARCH_URL = 'https://api.pexels.com/v1/videos/search';
const PAGE_SIZE = 15;
const MAX_TERM_CHARS = 100;
const THUMB_QUERY = 'auto=compress&cs=tinysrgb&fit=crop&w=400&h=225';
const CACHE_TTL_MS = 6 * 3600 * 1000;
const CACHE_MAX = 512;
const SITE_HOURLY_LIMIT = 180;

const cache = new Map<string, { ts: number; data: { clips: FootageClip[]; has_more: boolean } }>();
const requestTimestamps: number[] = [];

function allowSiteRequest(): boolean {
  const cutoff = Date.now() - 3600 * 1000;
  while (requestTimestamps.length > 0 && requestTimestamps[0] < cutoff) {
    requestTimestamps.shift();
  }
  if (requestTimestamps.length >= SITE_HOURLY_LIMIT) return false;
  requestTimestamps.push(Date.now());
  return true;
}

function pexelsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol === 'https:' && (host === 'pexels.com' || host.endsWith('.pexels.com'))) {
      return value;
    }
  } catch {
    return null;
  }
  return null;
}

function slugTitle(rawUrl: string): string {
  try {
    const parts = new URL(rawUrl).pathname.replace(/\/+$/, '').split('/');
    const slug = parts[parts.length - 1] || '';
    return slug
      .split('-')
      .filter((w) => w && !/^\d+$/.test(w))
      .join(' ');
  } catch {
    return 'Stock clip';
  }
}

interface RawVideoFile {
  link?: unknown;
  width?: number;
  height?: number;
  size?: number;
  file_type?: string;
}

function pickRendition(files: unknown, shortSide: number): string | null {
  if (!Array.isArray(files)) return null;
  const usable: Array<{ side: number; size: number; link: string }> = [];
  for (const f of files as RawVideoFile[]) {
    const link = pexelsUrl(f?.link);
    const side = Math.min(Number(f?.width || 0), Number(f?.height || 0));
    if (link && side > 0 && f?.file_type === 'video/mp4') {
      usable.push({ side, size: Number(f?.size || 0), link });
    }
  }
  if (usable.length === 0) return null;
  const bigEnough = usable.filter((u) => u.side >= shortSide);
  if (bigEnough.length > 0) {
    bigEnough.sort((a, b) => a.side - b.side || a.size - b.size);
    return bigEnough[0].link;
  }
  usable.sort((a, b) => b.side - a.side || b.size - a.size);
  return usable[0].link;
}

function normalizeClip(raw: Record<string, unknown>): FootageClip | null {
  const url = pexelsUrl(raw.url);
  const image = pexelsUrl(raw.image);
  const video = pickRendition(raw.video_files, 720);
  const id = typeof raw.id === 'number' ? raw.id : null;
  if (!url || !image || !video || id === null) return null;
  const preview = pickRendition(raw.video_files, 360) || video;
  const user = (raw.user && typeof raw.user === 'object' ? raw.user : {}) as { name?: string };
  return {
    id,
    url,
    thumb_url: `${image.split('?')[0]}?${THUMB_QUERY}`,
    video_url: video,
    preview_url: preview,
    title: slugTitle(url) || 'Stock clip',
    duration: Number(raw.duration || 0),
    photographer: user.name || 'Unknown',
  };
}

export function hasPexelsKey(): boolean {
  return Boolean((process.env.PEXELS_API_KEY || '').trim());
}

export async function searchClips(
  rawTerm: string,
  orientation = '',
  page = 1,
): Promise<{ clips: FootageClip[]; has_more: boolean }> {
  const term = rawTerm.replace(/\s+/g, ' ').trim().slice(0, MAX_TERM_CHARS);
  if (!term) {
    throw new FootageUnavailableError('Give a search phrase to find clips.');
  }

  const normOrient = ['landscape', 'portrait', 'square'].includes(orientation) ? orientation : '';
  const safePage = Math.max(1, Math.min(100, Math.floor(page) || 1));
  const key = `${term.toLowerCase()}|${normOrient}|${safePage}`;

  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
    cache.delete(key);
    cache.set(key, hit);
    return hit.data;
  }

  const apiKey = (process.env.PEXELS_API_KEY || '').trim();
  if (!apiKey) {
    throw new FootageUnavailableError(
      "Clip previews aren't set up on this server. Add PEXELS_API_KEY in your environment to browse stock footage.",
    );
  }
  if (!allowSiteRequest()) {
    throw new FootageUnavailableError('Clip search is busy right now. Try again in a little while.');
  }

  const params = new URLSearchParams({
    query: term,
    per_page: String(PAGE_SIZE),
    page: String(safePage),
  });
  if (normOrient) params.set('orientation', normOrient);

  let data: { videos?: Array<Record<string, unknown>>; next_page?: unknown };
  try {
    const resp = await fetch(`${SEARCH_URL}?${params.toString()}`, {
      headers: { Authorization: apiKey },
      signal: AbortSignal.timeout(8000),
    });
    if (resp.status === 429) {
      throw new FootageUnavailableError('Pexels needs a breather. Try again in a little while.');
    }
    if (!resp.ok) {
      throw new FootageUnavailableError("Couldn't reach Pexels just now.");
    }
    data = (await resp.json()) as { videos?: Array<Record<string, unknown>>; next_page?: unknown };
  } catch (err) {
    if (err instanceof FootageUnavailableError) throw err;
    throw new FootageUnavailableError("Couldn't reach Pexels just now.");
  }

  const clips = (data.videos || [])
    .map((v) => normalizeClip(v))
    .filter((c): c is FootageClip => c !== null);

  const result = { clips, has_more: Boolean(data.next_page) };
  cache.set(key, { ts: Date.now(), data: result });
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
    else break;
  }
  return result;
}
