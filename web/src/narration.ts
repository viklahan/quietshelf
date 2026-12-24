import { buildTimeline, type SpokenSentence, type TimedWord } from './readAlong';
import type { ShotListCard } from './types';

// Silence the full track puts between segments; the read-along timeline
// uses the same value, so the two cannot drift apart.
export const QS_SEGMENT_GAP_S = 0.35;

// Narration runs Kokoro-82M ENTIRELY in the browser via kokoro-js: no server,
// no API key, no quota. The model (~86MB quantized) downloads once from the
// CDN / HF hub and the browser caches it. Ported from the classic UI.
export const QS_NARRATE_MAX = 1120; // "about 1,000", with room for the title; words — narration is for final copies
const QS_KOKORO_CDN = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm';
const QS_KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export const QS_NARRATE_VOICES = [
  { id: 'am_michael', label: 'Michael — calm male' },
  { id: 'af_heart', label: 'Heart — warm female' },
  { id: 'bf_emma', label: 'Emma — British female' },
];

// The TTS engine runs in a WEB WORKER: ONNX inference on the main thread
// freezes or OOM-crashes the tab. Built from a string so the bundler leaves
// the CDN import alone.
const QS_NARRATE_WORKER_SRC = [
  'let tts = null, mod = null;',
  'self.onmessage = async (e) => {',
  '  const msg = e.data;',
  '  try {',
  "    if (msg.type === 'load') {",
  "      mod = await import('" + QS_KOKORO_CDN + "');",
  '      const opts = { progress_callback: (p) => {',
  // Only the big file: the small ones finish first and would show 100%, then 1%.
  "        if (p && p.status === 'progress' && p.total > 5e6) {",
  "          self.postMessage({ type: 'progress', pct: Math.round((p.loaded / p.total) * 100) });",
  '        }',
  '      } };',
  "      const attempts = [{ device: 'webgpu', dtype: 'fp32' }, { dtype: 'q8' }];",
  '      let ready = null, lastErr = null;',
  '      for (const a of attempts) {',
  "        try { tts = await mod.KokoroTTS.from_pretrained('" + QS_KOKORO_MODEL + "', Object.assign({}, a, opts)); ready = a; break; }",
  '        catch (err) { lastErr = err; }',
  '      }',
  '      if (!ready) throw lastErr;',
  "      self.postMessage({ type: 'ready', device: ready.device || 'wasm', dtype: ready.dtype });",
  "    } else if (msg.type === 'generate') {",
  // Sentence by sentence, so each sentence's audio length is measured: the
  // read-along's anchors. close() matters: an open splitter waits forever.
  '      const splitter = new mod.TextSplitterStream();',
  '      splitter.push(msg.text);',
  '      splitter.close();',
  '      const parts = [], sentences = [];',
  '      let sampleRate = 24000, n = 0;',
  '      for await (const c of tts.stream(splitter, { voice: msg.voice })) {',
  '        const d = c.audio.audio;',
  '        sampleRate = c.audio.sampling_rate || sampleRate;',
  '        parts.push(d); n += d.length;',
  '        sentences.push({ text: c.text, seconds: d.length / sampleRate });',
  '      }',
  '      const data = new Float32Array(n);',
  '      let at = 0;',
  '      for (const d of parts) { data.set(d, at); at += d.length; }',
  '      let peak = 0;',
  '      for (let i = 0; i < data.length; i += 50) { const v = Math.abs(data[i]); if (v > peak) peak = v; }',
  '      if (!data.length || !isFinite(peak) || peak < 1e-5) {',
  "        throw new Error('The engine produced silent audio (peak=' + peak + '). Reload the page to retry; if it persists, your GPU driver may not support this model.');",
  '      }',
  "      self.postMessage({ type: 'audio', id: msg.id, sampleRate: sampleRate, audio: data, peak: peak, sentences: sentences }, [data.buffer]);",
  '    }',
  '  } catch (err) {',
  "    self.postMessage({ type: 'error', id: msg.id, message: (err && err.message) || String(err) });",
  '  }',
  '};',
].join('\n');

export interface WorkerReply {
  type: 'progress' | 'ready' | 'audio' | 'error';
  id?: number;
  pct?: number;
  device?: string;
  dtype?: string;
  sampleRate?: number;
  audio?: Float32Array;
  sentences?: SpokenSentence[];
  message?: string;
}

export type NarrateWorker = Worker & { __loaded?: boolean; __loadPromise?: Promise<WorkerReply> | null };

// Session-wide singleton: the loaded model survives closing and reopening
// Narrate, so only the first use in a session pays the load cost.
let qsNarrateWorker: NarrateWorker | null = null;
export function getWorker(): NarrateWorker {
  if (qsNarrateWorker) return qsNarrateWorker;
  const blob = new Blob([QS_NARRATE_WORKER_SRC], { type: 'text/javascript' });
  qsNarrateWorker = new Worker(URL.createObjectURL(blob), { type: 'module' }) as NarrateWorker;
  return qsNarrateWorker;
}

function workerCall(
  w: NarrateWorker,
  msg: { type: 'load' } | { type: 'generate'; id: number; text: string; voice: string },
  onProgress?: (pct: number) => void,
): Promise<WorkerReply> {
  return new Promise((resolve, reject) => {
    function handler(e: MessageEvent<WorkerReply>) {
      const d = e.data;
      if (d.type === 'progress') {
        onProgress?.(d.pct || 0);
        return;
      }
      const id = 'id' in msg ? msg.id : undefined;
      if (id !== undefined && d.id !== undefined && d.id !== id) return;
      if (d.type === 'error') {
        w.removeEventListener('message', handler);
        reject(new Error(d.message || 'Narration failed.'));
      } else if (d.type === (msg.type === 'load' ? 'ready' : 'audio')) {
        // A call resolves ONLY on its own reply type: a late 'ready' must
        // never answer a pending 'generate' (the 2de1f59 warm-up race).
        w.removeEventListener('message', handler);
        resolve(d);
      }
    }
    w.addEventListener('message', handler);
    w.postMessage(msg);
  });
}

export function floatToWavBlob(float32: Float32Array, sampleRate: number): Blob {
  const len = float32.length;
  const buf = new ArrayBuffer(44 + len * 2);
  const dv = new DataView(buf);
  const wstr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
  };
  wstr(0, 'RIFF');
  dv.setUint32(4, 36 + len * 2, true);
  wstr(8, 'WAVE');
  wstr(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  wstr(36, 'data');
  dv.setUint32(40, len * 2, true);
  let off = 44;
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    dv.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export function countWords(t: string): number {
  return (t || '').trim().split(/\s+/).filter(Boolean).length;
}

export function engineLabel(ready: WorkerReply): string {
  return `${ready.device || 'wasm'} · ${ready.dtype || ''}`;
}

// Whoever asked last hears the download progress.
let onLoadProgress: (message: string) => void = () => {};

// ONE model load per worker, shared by the warm-up and by Generate:
// pressing Generate mid-warm-up joins the load already running.
export function ensureLoaded(w: NarrateWorker, onProgress: (message: string) => void): Promise<WorkerReply> {
  onLoadProgress = onProgress;
  if (!w.__loadPromise) {
    w.__loadPromise = workerCall(w, { type: 'load' }, (pct) =>
      onLoadProgress(`Downloading voice model… ${pct}%`),
    ).then(
      (ready) => {
        w.__loaded = true;
        return ready;
      },
      (err) => {
        w.__loadPromise = null;
        throw err;
      },
    );
  }
  return w.__loadPromise;
}

export interface NarratedSegment {
  index: number;
  seconds: number;
  audio: Float32Array;
  sentences: SpokenSentence[];
  sampleRate?: number; // what the engine reported for this segment
}

export interface Narration {
  key: string;
  voice: string;
  sampleRate: number;
  segments: NarratedSegment[];
}

export type Speakable = Pick<ShotListCard, 'index' | 'excerpt'>;

function narrationKey(segments: Speakable[]): string {
  return JSON.stringify(segments.map((s) => [s.index, (s.excerpt || '').trim()]));
}

// The last narration made in this session, so Narrate and the video studio
// share one recording instead of each spending minutes on its own.
let lastNarration: Narration | null = null;
export function narrationFor(segments: Speakable[]): Narration | null {
  return lastNarration && lastNarration.key === narrationKey(segments) ? lastNarration : null;
}

let qsGenerateId = 0;

/** Speaks one segment (loading the model first if needed). The text must not be empty. */
export async function narrateOne(
  segment: Speakable,
  voice: string,
  onProgress: (message: string) => void = () => {},
): Promise<NarratedSegment> {
  const w = getWorker();
  if (!w.__loaded) onProgress('Loading the voice model (first time only)…');
  await ensureLoaded(w, onProgress);
  const text = (segment.excerpt || '').trim();
  const res = await workerCall(w, { type: 'generate', id: ++qsGenerateId, text, voice });
  const audio = res.audio as Float32Array; // transferred from the worker
  const sampleRate = res.sampleRate || 24000;
  return {
    index: segment.index,
    seconds: audio.length / sampleRate,
    audio,
    sentences: res.sentences || [{ text, seconds: audio.length / sampleRate }],
    sampleRate,
  };
}

/** Speaks every segment. Resolves null if cancelled. */
export async function narrate(
  segments: Speakable[],
  voice: string,
  onProgress: (message: string) => void,
  cancelled: () => boolean,
  stepLabel: (n: number, of: number) => string = (n, of) => `Narrating segment ${n} of ${of}…`,
): Promise<Narration | null> {
  const w = getWorker();
  if (!w.__loaded) onProgress('Loading the voice model (first time only)…');
  await ensureLoaded(w, onProgress);
  const out: Narration = { key: narrationKey(segments), voice, sampleRate: 24000, segments: [] };
  for (let i = 0; i < segments.length; i++) {
    if (cancelled()) return null;
    if (!(segments[i].excerpt || '').trim()) continue;
    onProgress(stepLabel(i + 1, segments.length));
    const seg = await narrateOne(segments[i], voice);
    out.sampleRate = seg.sampleRate || out.sampleRate;
    out.segments.push(seg);
  }
  if (cancelled()) return null;
  lastNarration = out;
  return out;
}

/** The full track, with the read-along timing that matches it sample for sample. */
export function stitch(n: Narration, tailSeconds = 0): { audio: Float32Array; words: TimedWord[]; gap: number } {
  const gapLen = Math.round(n.sampleRate * QS_SEGMENT_GAP_S);
  const speech = n.segments.reduce((sum, s) => sum + s.audio.length, 0);
  const gaps = Math.max(0, n.segments.length - 1) * gapLen;
  const audio = new Float32Array(speech + gaps + Math.round(tailSeconds * n.sampleRate));
  let at = 0;
  n.segments.forEach((s) => {
    audio.set(s.audio, at);
    at += s.audio.length + gapLen;
  });
  const gap = gapLen / n.sampleRate;
  return { audio, words: buildTimeline(n.segments, gap), gap };
}
