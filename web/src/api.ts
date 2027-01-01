import type {
  BlurbResult,
  CoverSuggestion,
  FootageClip,
  RawSegment,
  StoryMapData,
  StoryOpening,
  StoryPromptsData,
  ThemeInfo,
} from './types';
import type { LibraryTopic, TopicStart, WeeklyTopic } from './scoutDesk';

const BASE = '';

interface HttpError extends Error {
  status?: number;
}

function apiFetch(endpoint: string, init?: RequestInit): Promise<Response> {
  return fetch(`${BASE}${endpoint}`, init);
}

async function friendlyError(resp: Response, fallback: string): Promise<HttpError> {
  let msg = fallback;
  let data: { message?: string; detail?: string; error?: string } | null = null;
  try {
    data = (await resp.json()) as { message?: string; detail?: string; error?: string };
    if (Array.isArray(data.detail)) data.detail = (data.detail as { msg?: string }[])[0]?.msg?.replace(/^Value error, /, '');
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
  file?: File | null; // Word or RTF, when the page can't read the passage itself
  page?: number;
  n?: number;
}): Promise<{ suggestions: CoverSuggestion[] }> {
  const fd = new FormData();
  fd.append('title', params.title);
  fd.append('passage', params.passage || '');
  if (params.file) fd.append('file', params.file);
  fd.append('page', String(params.page ?? 1));
  fd.append('n', String(params.n ?? 3));
  const resp = await apiFetch('/api/format/cover-suggestions', { method: 'POST', body: fd });
  if (!resp.ok) throw await friendlyError(resp, 'Could not fetch cover suggestions.');
  return (await resp.json()) as { suggestions: CoverSuggestion[] };
}

export async function fetchCoverImage(url: string): Promise<Blob> {
  const fd = new FormData();
  fd.append('url', url);
  const resp = await apiFetch('/api/format/fetch-cover-image', { method: 'POST', body: fd });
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
  const resp = await apiFetch('/api/format/cover-suggestions', { method: 'POST', body: fd });
  if (!resp.ok) throw await friendlyError(resp, 'Could not fetch thumbnail photos.');
  return (await resp.json()) as { suggestions: CoverSuggestion[] };
}

export async function fetchThemes(): Promise<ThemeInfo[]> {
  const resp = await apiFetch('/api/format/themes', undefined);
  if (!resp.ok) throw await friendlyError(resp, 'Could not load themes just now.');
  const data = (await resp.json()) as { themes?: ThemeInfo[] };
  return data.themes || [];
}

export async function formatBook(params: {
  file: File;
  title: string;
  subtitle?: string;
  author: string;
  theme: string;
  autoTypography?: boolean;
  cover?: File | null;
  coverTitle?: boolean;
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
  if (params.cover && params.coverTitle) fd.append('cover_title', 'true');
  if (!params.cover && params.coverStyle) fd.append('cover_style', params.coverStyle);
  if (!params.cover && params.coverAccent) fd.append('cover_accent', params.coverAccent);

  const resp = await apiFetch('/api/format', { method: 'POST', body: fd });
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

  const resp = await apiFetch('/api/blurb', { method: 'POST', body: fd });
  if (!resp.ok) {
    throw await friendlyError(resp, 'Something went wrong reaching the copywriter. Try again in a moment.');
  }
  return (await resp.json()) as BlurbResult;
}

export async function promoteExtract(file: File): Promise<{ text: string; word_count: number }> {
  const fd = new FormData();
  fd.append('file', file);
  const resp = await apiFetch('/api/promote/extract', { method: 'POST', body: fd });
  if (!resp.ok) throw await friendlyError(resp, 'Could not read that file.');
  return (await resp.json()) as { text: string; word_count: number };
}

export async function promoteFootage(params: {
  term: string;
  orientation: string;
  page: number;
  max_seconds: number;
}): Promise<{ clips: FootageClip[]; has_more: boolean }> {
  const resp = await apiFetch('/api/promote/footage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, term: params.term.slice(0, 100) }),
  });
  if (!resp.ok) throw await friendlyError(resp, 'Couldn’t load clips just now.');
  return (await resp.json()) as { clips: FootageClip[]; has_more: boolean };
}

export interface PromoteStreamHandlers {
  onMeta?: (evt: { total_chunks: number; mappable_words: number; title: string }) => void;
  onChunk: (segments: RawSegment[], chunksDone: number, totalChunks: number, chunkIndex: number) => void;
  onDone: (title: string, runtimeSeconds: number) => void;
  onError: (message: string) => void;
  /** A scene's first Pexels clips, searched by the server right behind its chunk. */
  onClips?: (evt: { segment_id: number; term: string; clips: FootageClip[]; has_more: boolean }) => void;
}

export function promoteStream(
  script: string,
  storyMap: StoryMapData | null,
  handlers: PromoteStreamHandlers,
  orientation: '' | 'landscape' | 'portrait' | 'square' = '',
  /** prefetchClips: ask the server to search each scene's first clips (the Promote
   * flow only; it spends the visitor's footage allowance). Off by default. */
  opts: { prefetchClips?: boolean; maxSeconds?: number } = {},
): () => void {
  let aborted = false;
  let completed = false;
  let reported = false;
  const ctrl = new AbortController();

  apiFetch(
    '/api/promote/stream',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script, story_map: storyMap || null, orientation, prefetch_clips: !!opts.prefetchClips, max_seconds: opts.maxSeconds || 0 }),
      signal: ctrl.signal,
    },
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
            } else if (evt.type === 'clips') {
              handlers.onClips?.({
                segment_id: Number(evt.segment_id || 0),
                term: String(evt.term || ''),
                clips: Array.isArray(evt.clips) ? (evt.clips as FootageClip[]) : [],
                has_more: evt.has_more === true,
              });
            } else if (evt.type === 'done') {
              completed = true;
              handlers.onDone(String(evt.title || ''), Number(evt.estimated_runtime_seconds || 0));
            } else if (evt.type === 'error') {
              reported = true;
              handlers.onError(String(evt.message || 'Mapping failed.'));
            }
          } catch {
            /* skip malformed line */
          }
        }
      }
      // Closed cleanly but never said `done` (proxy cut, server restart):
      // say so, or the run sits on pending cards forever.
      if (!aborted && !completed && !reported) {
        reported = true;
        handlers.onError('The connection ended before mapping finished.');
      }
    })
    .catch((err: unknown) => {
      if (!aborted && !completed && !reported) {
        reported = true;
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
  const resp = await apiFetch(
    '/api/storymap/scan',
    {
      method: 'POST',
      body: storyForm(params),
    },
  );
  if (!resp.ok) return { characters: [], places: [] };
  return (await resp.json()) as { characters: string[]; places: string[] };
}

export async function storymapMap(params: {
  text?: string;
  file?: File | null;
}): Promise<StoryMapData> {
  const resp = await apiFetch(
    '/api/storymap/map',
    {
      method: 'POST',
      body: storyForm(params),
    },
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
  if (params.existing && params.existing.length) fd.append('existing', params.existing.map((n) => `${n}\n`).join(''));
  if (params.reroll) fd.append('reroll', 'true');
  const resp = await apiFetch('/api/storymap/imagine', { method: 'POST', body: fd });
  if (!resp.ok) {
    throw await friendlyError(resp, 'Couldn’t imagine a story this time. Try again in a moment.');
  }
  return (await resp.json()) as StoryMapData | StoryPromptsData;
}

/** A first scene for an imagined cast. Send it withoutPictures: they stay in the browser. */
export async function storymapOpening(params: {
  story_map: StoryMapData;
  nudge: string;
  reroll: boolean;
}): Promise<StoryOpening> {
  const resp = await apiFetch('/api/storymap/opening', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params }),
  });
  if (!resp.ok) throw await friendlyError(resp, 'Couldn’t write an opening this time. Try again in a moment.');
  const { title, text } = (await resp.json()) as StoryOpening;
  return { title, text };
}

/** Run one Scout step. Resolves with its result, reporting progress on the way. */
export async function scoutStream<T>(
  step: 'research' | 'script' | 'revise',
  body: unknown,
  onProgress: (message: string) => void,
): Promise<T> {
  const resp = await apiFetch(`/api/scout/${step}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw await friendlyError(resp, 'Scout is unavailable right now.');
  if (!resp.body) throw new Error('Stream unavailable.');
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const evt = JSON.parse(line.slice(6)) as { type: string; message?: string; result?: T };
      if (evt.type === 'progress') onProgress(evt.message || '');
      else if (evt.type === 'done') return evt.result as T;
      else throw new Error(evt.message || 'Scout stopped early.');
    }
  }
  throw new Error('The connection ended before Scout finished. Your work is safe; try again.');
}

export interface HealthInfo {
  status: string;
  provider: string;
  services: string[];
  version: string;
  commit: string;
  build: string; // e.g. "1.2.0+abc1234" or "1.2.0+abc1234-dirty"
  commit_date: string | null;
  counts_visits?: boolean;
  text_goes_to?: string[]; // AI services that Blurb, Promote and Story Map may send text to
}

export async function health(): Promise<HealthInfo> {
  const resp = await apiFetch('/api/health');
  if (!resp.ok) throw await friendlyError(resp, 'The service is unavailable.');
  return (await resp.json()) as HealthInfo;
}

export interface AllowanceService {
  id: string;
  name: string;
  used_for: string;
  period: 'day' | 'month';
  limit: number | null; // null = the service hasn't told us
  left: number | null;
  as_of: number | null; // seconds; when it told us
  calls: number | null; // our own count since `since`, where that's all there is
  resets_at: number | null;
}

export interface Allowance {
  since: number;
  services: AllowanceService[];
  yours: Array<{ id: 'tools' | 'clips' | 'drafts' | 'revisions'; left: number; limit: number; period: 'hour' | 'day' }>;
}

export async function allowance(): Promise<Allowance> {
  const resp = await apiFetch('/api/allowance');
  if (!resp.ok) throw await friendlyError(resp, 'Could not check what is left just now.');
  return (await resp.json()) as Allowance;
}

export async function sendFeedback(message: string): Promise<{ ok: boolean }> {
  const resp = await apiFetch(
    '/api/feedback',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    },
  );
  if (!resp.ok) throw await friendlyError(resp, 'Could not send that just now.');
  return (await resp.json()) as { ok: boolean };
}

export function calmDelay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface Count { name: string; count: number }
export interface Visitor {
  first: number;
  last: number;
  country: string;
  region: string;
  city: string;
  device: string;
  source: string;
  tabs: string[];
}
export interface Visits {
  now: number;
  days: { day: string; count: number }[];
  countries: Count[];
  tabs: Count[];
  sources: Count[];
  recent: Visitor[];
  knows_places: boolean;
  keep_days: number;
  picks: { since: number | null; week: Count[]; library: Count[]; ready: number };
}

const OWNER_KEY = 'qs.owner';

export function ownerCode(): string {
  try {
    return localStorage.getItem(OWNER_KEY) || '';
  } catch {
    return '';
  }
}

export function setOwnerCode(code: string): void {
  try {
    if (code) localStorage.setItem(OWNER_KEY, code);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    /* it stays open until the page closes */
  }
}

const ownerHeader = (code: string): Record<string, string> =>
  code ? { 'X-Owner-Code': encodeURIComponent(code) } : {};

/** Best effort: a visit that can't be counted is nobody's problem. */
export function countVisit(tab: string, stillHere = false): void {
  let source = '';
  try {
    const host = document.referrer ? new URL(document.referrer).hostname : '';
    if (host !== window.location.hostname) source = host;
  } catch {
    /* unreadable referrer */
  }
  apiFetch('/api/visit', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', ...ownerHeader(ownerCode()) },
    body: JSON.stringify({ tab, source, still_here: stillHere }),
  }).catch(() => {});
}

export async function visits(code: string): Promise<Visits> {
  const resp = await apiFetch('/api/visits', { headers: ownerHeader(code) });
  if (!resp.ok) throw await friendlyError(resp, 'Could not load the visits just now.');
  return (await resp.json()) as Visits;
}

export interface Feedback { ts: string; message: string }

export async function feedbackReceived(code: string): Promise<Feedback[]> {
  const resp = await apiFetch('/api/feedback', { headers: ownerHeader(code) });
  if (!resp.ok) throw await friendlyError(resp, 'Could not load the feedback just now.');
  return ((await resp.json()) as { feedback: Feedback[] }).feedback;
}

export interface PracticeScene { title: string; text: string }
export interface Practice {
  faults: Count[];
  nights: {
    day: string;
    people: string[];
    nudge: string;
    ours: PracticeScene;
    google: PracticeScene | null;
    marks: { kind: string; quote: string; why: string }[];
  }[];
}

export async function practice(code: string): Promise<Practice> {
  const resp = await apiFetch('/api/practice', { headers: ownerHeader(code) });
  if (!resp.ok) throw await friendlyError(resp, 'Could not load the practice just now.');
  return (await resp.json()) as Practice;
}

export interface Mood {
  made_at: number;
  occasion: string; // "New Year’s Eve", or '' on an ordinary day
  title: string;
  line: string;
  name: string;
  feelings: Count[];
  read: number;
  days: number;
  posts: WeeklyTopic['posts'];
  questions: string[];
  start: TopicStart;
  before?: { title: string; made_at: number };
}
export interface MoodState {
  on: boolean;
  mood: Mood | null;
  running: boolean;
  steps: { text: string; done: boolean }[];
  note: string;
  again_at: number | null;
}

export async function moodNow(): Promise<MoodState> {
  const resp = await apiFetch('/api/scout/topics/mood');
  if (!resp.ok) throw await friendlyError(resp, 'Could not load the mood just now.');
  return (await resp.json()) as MoodState;
}

export async function moodUpdate(): Promise<MoodState> {
  const resp = await apiFetch('/api/scout/topics/mood', { method: 'POST' });
  if (!resp.ok) throw await friendlyError(resp, 'Could not start just now. Try again in a minute.');
  return (await resp.json()) as MoodState;
}

export async function scoutTopics(): Promise<{ made_at: number | null; looked_at: number; topics: WeeklyTopic[] }> {
  const resp = await apiFetch('/api/scout/topics');
  if (!resp.ok) throw await friendlyError(resp, 'Could not load the topics just now.');
  return (await resp.json()) as { made_at: number | null; looked_at: number; topics: WeeklyTopic[] };
}

export async function scoutLibrary(): Promise<{ name: string; phrases: string[] }[]> {
  const resp = await apiFetch('/api/scout/library');
  if (!resp.ok) throw await friendlyError(resp, 'Could not load the topics just now.');
  return ((await resp.json()) as { topics: { name: string; phrases: string[] }[] }).topics;
}

export async function scoutLibraryTopic(name: string): Promise<LibraryTopic> {
  const resp = await apiFetch(`/api/scout/library/${encodeURIComponent(name)}`);
  if (!resp.ok) throw await friendlyError(resp, 'Could not open that topic just now.');
  return (await resp.json()) as LibraryTopic;
}

/** Count a press of Write about this. Never in the writer's way, so a failure is silent. */
export function countPick(name: string, where: 'week' | 'library'): void {
  void apiFetch('/api/scout/library/picked', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...ownerHeader(ownerCode()) },
    body: JSON.stringify({ name, where }),
  }).catch(() => undefined);
}

export async function readyScript<T>(feeling: string): Promise<T> {
  const resp = await apiFetch(`/api/scout/ready/${encodeURIComponent(feeling)}`);
  if (!resp.ok) throw await friendlyError(resp, 'Could not open that script just now.');
  return (await resp.json()) as T;
}
