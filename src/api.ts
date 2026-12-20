import { getSessionId, recordCloudUsageEvent } from './firebase';
import type {
  AnalyticsServiceName,
  BlurbResult,
  CoverSuggestion,
  ManuscriptInspectResult,
  RawSegment,
  ScoutHarvestResult,
  ScoutSynthResult,
  ServerAnalyticsSummary,
  StoryMapData,
  StoryPromptsData,
  ThemeInfo,
} from './types';

const BASE = '';

interface HttpError extends Error {
  status?: number;
}

function inferServiceFromPath(url: string): AnalyticsServiceName {
  if (url.includes('/api/format')) return 'format';
  if (url.includes('/api/blurb')) return 'blurb';
  if (url.includes('/api/promote')) return 'promote';
  if (url.includes('/api/storymap')) return 'storymap';
  if (url.includes('/api/scout')) return 'scout';
  if (url.includes('/api/health')) return 'health';
  if (url.includes('/api/feedback')) return 'feedback';
  return 'page';
}

async function trackedFetch(
  endpoint: string,
  init?: RequestInit,
  explicitService?: AnalyticsServiceName,
): Promise<Response> {
  const started = performance.now();
  const headers = new Headers(init?.headers || {});
  headers.set('X-QS-Session', getSessionId());
  const method = ((init?.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET') as 'GET' | 'POST';
  const serviceName = explicitService || inferServiceFromPath(endpoint);

  try {
    const resp = await fetch(`${BASE}${endpoint}`, { ...init, headers });
    const durationMs = Math.round(performance.now() - started);
    if (!endpoint.startsWith('/api/analytics')) {
      void recordCloudUsageEvent({
        serviceName,
        endpoint,
        method,
        statusCode: resp.status,
        durationMs,
        source: 'web',
      }).catch(() => {
        /* Cloud telemetry is non-blocking */
      });
    }
    return resp;
  } catch (err) {
    const durationMs = Math.round(performance.now() - started);
    if (!endpoint.startsWith('/api/analytics')) {
      void recordCloudUsageEvent({
        serviceName,
        endpoint,
        method,
        statusCode: 503,
        durationMs,
        source: 'web',
      }).catch(() => {});
    }
    throw err;
  }
}

async function friendlyError(resp: Response, fallback: string): Promise<HttpError> {
  let msg = fallback;
  let data: { message?: string; detail?: string; error?: string } | null = null;
  try {
    data = (await resp.json()) as { message?: string; detail?: string; error?: string };
    msg = data.message || data.detail || fallback;
  } catch {
    /* non-JSON body */
  }
  if (resp.status === 429) {
    msg =
      data && data.error === 'rate_limited'
        ? 'The engine needs a brief breather. Try again in a moment.'
        : 'You’ve reached the hourly request cap. Try again in a little while.';
  }
  const err: HttpError = new Error(msg);
  err.status = resp.status;
  return err;
}

export async function getCoverSuggestions(params: {
  title: string;
  passage?: string;
  n?: number;
}): Promise<{ suggestions: CoverSuggestion[] }> {
  const fd = new FormData();
  fd.append('title', params.title);
  fd.append('passage', params.passage || '');
  fd.append('n', String(params.n ?? 3));
  const resp = await trackedFetch('/api/format/cover-suggestions', { method: 'POST', body: fd }, 'format');
  if (!resp.ok) throw await friendlyError(resp, 'Could not fetch cover suggestions.');
  return (await resp.json()) as { suggestions: CoverSuggestion[] };
}

export async function fetchCoverImage(url: string): Promise<Blob> {
  const fd = new FormData();
  fd.append('url', url);
  const resp = await trackedFetch('/api/format/fetch-cover-image', { method: 'POST', body: fd }, 'format');
  if (!resp.ok) throw await friendlyError(resp, 'Could not download that image.');
  return await resp.blob();
}

export async function thumbnailPeople(params: {
  emotion: string;
  n?: number;
}): Promise<{ suggestions: CoverSuggestion[] }> {
  const fd = new FormData();
  fd.append('title', params.emotion);
  fd.append('passage', '');
  fd.append('n', String(params.n ?? 6));
  fd.append('exact', 'true');
  const resp = await trackedFetch('/api/format/cover-suggestions', { method: 'POST', body: fd }, 'promote');
  if (!resp.ok) throw await friendlyError(resp, 'Could not fetch thumbnail photos.');
  return (await resp.json()) as { suggestions: CoverSuggestion[] };
}

export async function fetchThemes(): Promise<ThemeInfo[]> {
  const resp = await trackedFetch('/api/format/themes', undefined, 'format');
  if (!resp.ok) throw await friendlyError(resp, 'Could not load themes just now.');
  const data = (await resp.json()) as { themes?: ThemeInfo[] };
  return data.themes || [];
}

export async function inspectManuscript(file: File): Promise<ManuscriptInspectResult> {
  const fd = new FormData();
  fd.append('file', file);
  const resp = await trackedFetch('/api/format/inspect', { method: 'POST', body: fd }, 'format');
  if (!resp.ok) {
    throw await friendlyError(resp, 'Could not inspect that manuscript.');
  }
  return (await resp.json()) as ManuscriptInspectResult;
}

export async function formatBook(params: {
  file: File;
  title: string;
  subtitle?: string;
  author: string;
  theme: string;
  autoTypography?: boolean;
  cover?: File | null;
  coverStyle?: string;
  coverAccent?: string;
}): Promise<{ blob: Blob; filename: string }> {
  const fd = new FormData();
  fd.append('file', params.file);
  fd.append('title', params.title);
  if (params.subtitle) fd.append('subtitle', params.subtitle);
  fd.append('author', params.author);
  fd.append('theme', params.theme);
  if (params.autoTypography) fd.append('auto_typography', 'true');
  if (params.cover) fd.append('cover_image', params.cover);
  if (!params.cover && params.coverStyle) fd.append('cover_style', params.coverStyle);
  if (!params.cover && params.coverAccent) fd.append('cover_accent', params.coverAccent);

  const resp = await trackedFetch('/api/format', { method: 'POST', body: fd }, 'format');
  if (!resp.ok) {
    throw await friendlyError(resp, 'Something went wrong converting that file. Try a DOCX export.');
  }
  const blob = await resp.blob();
  let filename = ((params.title || 'book').trim() || 'book') + '.epub';
  const cd = resp.headers.get('Content-Disposition');
  if (cd) {
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
    if (m && m[1]) filename = decodeURIComponent(m[1]);
  }
  return { blob, filename };
}

export async function generateBlurb(params: {
  text?: string;
  file?: File | null;
  tone: string;
  length: string;
  mapJson?: string;
}): Promise<BlurbResult> {
  const fd = new FormData();
  if (params.file) fd.append('file', params.file);
  else fd.append('text', params.text || '');
  fd.append('tone', params.tone);
  fd.append('length', params.length);
  if (params.mapJson) fd.append('map_json', params.mapJson);

  const resp = await trackedFetch('/api/blurb', { method: 'POST', body: fd }, 'blurb');
  if (!resp.ok) {
    throw await friendlyError(resp, 'Something went wrong reaching the copywriter. Try again in a moment.');
  }
  return (await resp.json()) as BlurbResult;
}

export async function promoteExtract(file: File): Promise<{ text: string; word_count: number }> {
  const fd = new FormData();
  fd.append('file', file);
  const resp = await trackedFetch('/api/promote/extract', { method: 'POST', body: fd }, 'promote');
  if (!resp.ok) throw await friendlyError(resp, 'Could not read that file.');
  return (await resp.json()) as { text: string; word_count: number };
}

export async function promote(script: string, storyMap?: StoryMapData | null): Promise<{
  title: string;
  estimated_runtime_seconds: number;
  segments: RawSegment[];
}> {
  const body: { script: string; story_map?: StoryMapData } = { script };
  if (storyMap) body.story_map = storyMap;
  const resp = await trackedFetch(
    '/api/promote',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'promote',
  );
  if (!resp.ok) {
    throw await friendlyError(resp, 'Something went wrong reaching the mapping engine. Try again in a moment.');
  }
  return (await resp.json()) as {
    title: string;
    estimated_runtime_seconds: number;
    segments: RawSegment[];
  };
}

export interface PromoteStreamHandlers {
  onMeta?: (evt: { total_chunks: number; mappable_words: number; title: string }) => void;
  onChunk: (segments: RawSegment[], chunksDone: number, totalChunks: number, chunkIndex: number) => void;
  onDone: (title: string, runtimeSeconds: number) => void;
  onError: (message: string) => void;
}

export function promoteStream(
  script: string,
  storyMap: StoryMapData | null,
  handlers: PromoteStreamHandlers,
): () => void {
  let aborted = false;
  let completed = false;
  const ctrl = new AbortController();

  trackedFetch(
    '/api/promote/stream',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script, story_map: storyMap || null }),
      signal: ctrl.signal,
    },
    'promote',
  )
    .then(async (resp) => {
      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { detail?: string; message?: string };
        handlers.onError(data.detail || data.message || 'The mapping engine is unavailable right now.');
        return;
      }
      if (!resp.body) {
        handlers.onError('Stream unavailable.');
        return;
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (!aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const evt = JSON.parse(line.slice(6)) as Record<string, unknown>;
            if (evt.type === 'meta') {
              handlers.onMeta?.({
                total_chunks: Number(evt.total_chunks || 0),
                mappable_words: Number(evt.mappable_words || 0),
                title: String(evt.title || ''),
              });
            } else if (evt.type === 'chunk') {
              handlers.onChunk(
                (evt.segments as RawSegment[]) || [],
                Number(evt.chunks_done || 0),
                Number(evt.total_chunks || 0),
                Number(evt.chunk_index || 0),
              );
            } else if (evt.type === 'done') {
              completed = true;
              handlers.onDone(String(evt.title || ''), Number(evt.estimated_runtime_seconds || 0));
            } else if (evt.type === 'error') {
              handlers.onError(String(evt.message || 'Mapping failed.'));
            }
          } catch {
            /* skip malformed line */
          }
        }
      }
    })
    .catch((err: unknown) => {
      if (!aborted && !completed) {
        handlers.onError(err instanceof Error ? err.message : 'Stream interrupted.');
      }
    });

  return () => {
    aborted = true;
    ctrl.abort();
  };
}

function storyForm(params: { text?: string; file?: File | null }): FormData {
  const fd = new FormData();
  if (params.file) fd.append('file', params.file);
  else fd.append('text', params.text || '');
  return fd;
}

export async function storymapScan(params: {
  text?: string;
  file?: File | null;
}): Promise<{ characters: string[]; places: string[] }> {
  const resp = await trackedFetch(
    '/api/storymap/scan',
    {
      method: 'POST',
      body: storyForm(params),
    },
    'storymap',
  );
  if (!resp.ok) return { characters: [], places: [] };
  return (await resp.json()) as { characters: string[]; places: string[] };
}

export async function storymapMap(params: {
  text?: string;
  file?: File | null;
}): Promise<StoryMapData> {
  const resp = await trackedFetch(
    '/api/storymap/map',
    {
      method: 'POST',
      body: storyForm(params),
    },
    'storymap',
  );
  if (!resp.ok) {
    throw await friendlyError(resp, 'Couldn’t read the story map. Try again in a moment.');
  }
  return (await resp.json()) as StoryMapData;
}

export async function storymapImagine(params: {
  text?: string;
  file?: File | null;
  mode?: string;
  nudge?: string;
  existing?: string[];
  reroll?: boolean;
}): Promise<StoryMapData | StoryPromptsData> {
  const fd = storyForm(params);
  fd.append('mode', params.mode || 'seed');
  if (params.nudge) fd.append('nudge', params.nudge);
  if (params.existing && params.existing.length) fd.append('existing', params.existing.join(','));
  if (params.reroll) fd.append('reroll', 'true');
  const resp = await trackedFetch('/api/storymap/imagine', { method: 'POST', body: fd }, 'storymap');
  if (!resp.ok) {
    throw await friendlyError(resp, 'Couldn’t imagine a story this time. Try again in a moment.');
  }
  return (await resp.json()) as StoryMapData | StoryPromptsData;
}

export async function scoutHarvest(params: {
  sources: string[];
  seeds: string[];
}): Promise<ScoutHarvestResult> {
  const resp = await trackedFetch(
    '/api/scout/harvest',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    'scout',
  );
  if (!resp.ok) throw await friendlyError(resp, 'Harvest failed.');
  return (await resp.json()) as ScoutHarvestResult;
}

export async function scoutSynthesize(params: {
  material: string;
  prompt: string;
}): Promise<ScoutSynthResult> {
  const resp = await trackedFetch(
    '/api/scout/synthesize',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    'scout',
  );
  if (!resp.ok) throw await friendlyError(resp, 'Synthesis failed.');
  return (await resp.json()) as ScoutSynthResult;
}

export async function health(): Promise<{ status: string; provider: string; services: string[] }> {
  const resp = await trackedFetch('/api/health', undefined, 'health');
  if (!resp.ok) throw await friendlyError(resp, 'The service is unavailable.');
  return (await resp.json()) as { status: string; provider: string; services: string[] };
}

export async function sendFeedback(message: string): Promise<{ ok: boolean }> {
  const resp = await trackedFetch(
    '/api/feedback',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    },
    'feedback',
  );
  if (!resp.ok) throw await friendlyError(resp, 'Could not send that just now.');
  return (await resp.json()) as { ok: boolean };
}

export async function fetchServerAnalytics(): Promise<ServerAnalyticsSummary> {
  const resp = await fetch(`${BASE}/api/analytics/summary`);
  if (!resp.ok) throw await friendlyError(resp, 'Could not load server usage summary.');
  return (await resp.json()) as ServerAnalyticsSummary;
}

export function calmDelay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
