import React from 'react';
import { Icon } from '../components/DesignSystem';
import type { ShotListCard } from '../types';
import { buildTimeline, wordAt, type SpokenSegment, type SpokenSentence, type TimedWord } from '../readAlong';

// Silence the full track puts between segments; the read-along timeline
// uses the same value, so the two cannot drift apart.
const QS_SEGMENT_GAP_S = 0.35;

// Narration runs Kokoro-82M ENTIRELY in the browser via kokoro-js: no server,
// no API key, no quota. The model (~86MB quantized) downloads once from the
// CDN / HF hub and the browser caches it. Ported from the classic UI.
const QS_NARRATE_MAX = 1000; // words — narration is for final copies
const QS_KOKORO_CDN = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm';
const QS_KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

const QS_NARRATE_VOICES = [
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
  "        if (p && p.status === 'progress' && p.total) {",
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

interface WorkerReply {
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

type NarrateWorker = Worker & { __loaded?: boolean; __loadPromise?: Promise<WorkerReply> | null };

// Session-wide singleton: the loaded model survives closing and reopening
// Narrate, so only the first use in a session pays the load cost.
let qsNarrateWorker: NarrateWorker | null = null;
function getWorker(): NarrateWorker {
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

function floatToWavBlob(float32: Float32Array, sampleRate: number): Blob {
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

function countWords(t: string): number {
  return (t || '').trim().split(/\s+/).filter(Boolean).length;
}

interface NarrateClip {
  url: string;
  seconds: number;
  index: number;
  offset: number; // where this clip starts inside the full track
}

export function NarrateStudio({
  segments,
  onClose,
  onDurations,
}: {
  segments: ShotListCard[];
  onClose: () => void;
  onDurations?: (durs: Array<{ index: number; seconds: number }>) => void;
}) {
  const totalWords = React.useMemo(
    () => segments.reduce((n, s) => n + countWords(s.excerpt), 0),
    [segments]
  );

  const [voice, setVoice] = React.useState(QS_NARRATE_VOICES[0].id);
  const [phase, setPhase] = React.useState<'idle' | 'loading' | 'generating' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState('');
  const [error, setError] = React.useState('');
  const [clips, setClips] = React.useState<NarrateClip[]>([]);
  const [fullUrl, setFullUrl] = React.useState('');
  const [engine, setEngine] = React.useState('');
  const cancelRef = React.useRef(false);
  const audioElsRef = React.useRef<Array<HTMLAudioElement | null>>([]);
  const urlsRef = React.useRef<string[]>([]);
  const [timeline, setTimeline] = React.useState<TimedWord[]>([]);
  const [active, setActive] = React.useState(-1);
  const rafRef = React.useRef(0);
  const wordElsRef = React.useRef<Array<HTMLSpanElement | null>>([]);

  // Follow whichever player is playing, every frame: 'timeupdate' fires only
  // ~4x a second, too coarse to land on a word.
  function follow(el: HTMLAudioElement, offset: number) {
    cancelAnimationFrame(rafRef.current);
    const tick = () => {
      setActive(wordAt(timeline, el.currentTime + offset));
      if (!el.paused && !el.ended) rafRef.current = requestAnimationFrame(tick);
    };
    tick();
  }

  React.useEffect(() => {
    if (active < 0) return;
    wordElsRef.current[active]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);

  function soloPlay(e: React.SyntheticEvent<HTMLAudioElement>) {
    audioElsRef.current.forEach((el) => {
      if (el && el !== e.currentTarget) el.pause();
    });
  }

  function regAudio(i: number) {
    return (el: HTMLAudioElement | null) => {
      audioElsRef.current[i] = el;
    };
  }

  React.useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current = [];
      // The worker singleton intentionally survives unmount.
    };
  }, []);

  // ONE model load per worker, shared by the warm-up and by Generate:
  // pressing Generate mid-warm-up joins the load already running.
  function ensureLoaded(w: NarrateWorker): Promise<WorkerReply> {
    if (!w.__loadPromise) {
      w.__loadPromise = workerCall(w, { type: 'load' }, (pct) =>
        setProgress(`Downloading voice model… ${pct}%`),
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

  // Warm the model the moment the studio opens.
  React.useEffect(() => {
    const w = getWorker();
    if (w.__loaded) return;
    setProgress('Preparing the voice…');
    ensureLoaded(w)
      .then((ready) => {
        setEngine(`${ready.device || 'wasm'} · ${ready.dtype || ''}`);
        setProgress('');
      })
      .catch(() => setProgress(''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function generate(voiceArg?: string) {
    const useVoice = typeof voiceArg === 'string' ? voiceArg : voice;
    setError('');
    cancelRef.current = false;

    // Clean up prior object URLs
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];

    try {
      const w = getWorker();
      if (!w.__loaded) {
        setPhase('loading');
        setProgress('Loading the voice model (first time only)…');
        const ready = await ensureLoaded(w);
        setEngine(`${ready.device || 'wasm'} · ${ready.dtype || ''}`);
      }
      setPhase('generating');
      const outClips: NarrateClip[] = [];
      const buffers: Float32Array[] = [];
      const spoken: SpokenSegment[] = [];
      setTimeline([]);
      setActive(-1);
      let sampleRate = 24000;

      for (let i = 0; i < segments.length; i++) {
        if (cancelRef.current) {
          setPhase('idle');
          return;
        }
        setProgress(`Narrating segment ${i + 1} of ${segments.length}…`);
        const text = (segments[i].excerpt || '').trim();
        if (!text) continue;

        const res = await workerCall(w, { type: 'generate', id: i, text, voice: useVoice });
        const data = res.audio as Float32Array; // transferred from the worker
        sampleRate = res.sampleRate || sampleRate;
        const seconds = data.length / sampleRate;
        const clipUrl = URL.createObjectURL(floatToWavBlob(data, sampleRate));
        urlsRef.current.push(clipUrl);
        buffers.push(data);
        spoken.push({ index: segments[i].index, sentences: res.sentences || [{ text, seconds }] });
        outClips.push({ url: clipUrl, seconds, index: segments[i].index, offset: 0 });
      }

      const gap = new Float32Array(Math.round(sampleRate * QS_SEGMENT_GAP_S));
      const tl = buildTimeline(spoken, gap.length / sampleRate);
      outClips.forEach((c) => {
        c.offset = tl.find((w) => w.segment === c.index)?.start ?? 0;
      });
      let total = 0;
      buffers.forEach((b, i) => {
        total += b.length + (i < buffers.length - 1 ? gap.length : 0);
      });
      const full = new Float32Array(total);
      let off = 0;
      buffers.forEach((b, i) => {
        full.set(b, off);
        off += b.length;
        if (i < buffers.length - 1) {
          full.set(gap, off);
          off += gap.length;
        }
      });

      const stitchedUrl = URL.createObjectURL(floatToWavBlob(full, sampleRate));
      urlsRef.current.push(stitchedUrl);
      setClips(outClips);
      setTimeline(tl);
      setFullUrl(stitchedUrl);
      setPhase('done');
      setProgress('');
      onDurations?.(outClips.map((c) => ({ index: c.index, seconds: c.seconds })));
    } catch (e) {
      setPhase('error');
      setError(e instanceof Error ? e.message : 'Narration failed — try again.');
    }
  }

  function downloadFull() {
    if (!fullUrl) return;
    const a = document.createElement('a');
    a.href = fullUrl;
    a.download = 'narration-full.wav';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function downloadClip(c: NarrateClip) {
    const a = document.createElement('a');
    a.href = c.url;
    a.download = `narration-seg-${String(c.index).padStart(2, '0')}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  const overCap = totalWords > QS_NARRATE_MAX;
  const busy = phase === 'loading' || phase === 'generating';

  return (
    <div className="qs-page">
      <div className="qs-thumbhead">
        <button type="button" className="qs-payoff__again" onClick={onClose}>
          <Icon name="arrow-left" size={13} />
          Back to shot list
        </button>
        <p className="qs-lead" style={{ margin: 0 }}>
          Narrate your piece. The voice runs in your browser — nothing is uploaded, nothing is paid.
        </p>
      </div>

      <div className="qs-thumbrow">
        <label className="qs-thumblabel">Voice</label>
        <div className="qs-groundrow" role="radiogroup" aria-label="Narration voice">
          {QS_NARRATE_VOICES.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={voice === v.id}
              className={`qs-pill${voice === v.id ? ' qs-pill--on' : ''}`}
              disabled={busy}
              onClick={() => {
                setVoice(v.id);
                if (phase === 'done') generate(v.id);
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <p className="qs-quiethint" style={{ margin: '0 0 var(--space-4)' }}>
        {totalWords} words{' '}
        {overCap
          ? `— over the ${QS_NARRATE_MAX}-word narration limit. Narration is for final copies; trim the piece or narrate a shorter cut.`
          : `· roughly ${Math.round(totalWords / 2.6)}s of speech`}
      </p>

      {engine ? (
        <p className="qs-quiethint" style={{ margin: '0 0 var(--space-3)' }}>
          Engine: {engine}
          {engine.includes('q8') ? ' — reduced quality; a WebGPU-capable browser sounds much better' : ''}
        </p>
      ) : null}
      {error ? (
        <p className="qs-note">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}

      <div className="qs-readalong" aria-label="Your story">
        {timeline.length
          ? segments.map((seg) => {
              const words = timeline
                .map((w, i) => ({ w, i }))
                .filter(({ w }) => w.segment === seg.index);
              if (!words.length) return null;
              return (
                <p key={seg.index} className="qs-readalong__seg">
                  <span className="qs-readalong__num">{String(seg.index).padStart(2, '0')}</span>
                  {words.map(({ w, i }) => (
                    <React.Fragment key={i}>
                      <span
                        ref={(el) => {
                          wordElsRef.current[i] = el;
                        }}
                        className={`qs-readalong__w${i === active ? ' qs-readalong__w--on' : ''}`}
                      >
                        {w.word}
                      </span>{' '}
                    </React.Fragment>
                  ))}
                </p>
              );
            })
          : segments
              .filter((seg) => (seg.excerpt || '').trim())
              .map((seg) => (
                <p key={seg.index} className="qs-readalong__seg">
                  <span className="qs-readalong__num">{String(seg.index).padStart(2, '0')}</span>
                  {seg.excerpt}
                </p>
              ))}
      </div>

      {phase !== 'done' ? (
        <div
          className="qs-actionrow"
          style={{ justifyContent: 'flex-start', gap: 'var(--space-3)' }}
        >
          <button
            type="button"
            className="qs-payoff__again"
            onClick={() => generate()}
            disabled={busy || overCap || !segments.length}
          >
            <Icon name="mic" size={13} />
            {busy ? progress || 'Working…' : 'Generate narration'}
          </button>
          {busy ? (
            <span className="qs-wave" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
            </span>
          ) : null}
          {busy ? (
            <button
              type="button"
              className="qs-payoff__again"
              onClick={() => {
                cancelRef.current = true;
              }}
            >
              Cancel
            </button>
          ) : null}
        </div>
      ) : (
        <div>
          <div className="qs-narrate__full">
            <audio
              controls
              src={fullUrl}
              style={{ width: '100%' }}
              ref={regAudio(0)}
              onPlay={(e) => {
                soloPlay(e);
                follow(e.currentTarget, 0);
              }}
              onSeeked={(e) => follow(e.currentTarget, 0)}
            />
            <div
              className="qs-actionrow"
              style={{
                justifyContent: 'flex-start',
                gap: 'var(--space-3)',
                marginTop: 'var(--space-3)',
              }}
            >
              <button type="button" className="qs-payoff__again" onClick={downloadFull}>
                <Icon name="download" size={13} />
                Full track (.wav)
              </button>
              <button
                type="button"
                className="qs-payoff__again"
                onClick={() => setPhase('idle')}
              >
                <Icon name="rotate-ccw" size={13} />
                Re-generate
              </button>
            </div>
          </div>
          <div className="qs-narrate__clips">
            {clips.map((c) => (
              <div key={c.index} className="qs-narrate__clip">
                <span className="qs-thumbcard__name">
                  {String(c.index).padStart(2, '0')} · {c.seconds.toFixed(1)}s
                </span>
                <audio
                  controls
                  src={c.url}
                  ref={regAudio(c.index)}
                  onPlay={(e) => {
                    soloPlay(e);
                    follow(e.currentTarget, c.offset);
                  }}
                  onSeeked={(e) => follow(e.currentTarget, c.offset)}
                />
                <button
                  type="button"
                  className="qs-payoff__again"
                  onClick={() => downloadClip(c)}
                >
                  <Icon name="download" size={13} />
                  WAV
                </button>
              </div>
            ))}
          </div>
          <p className="qs-quiethint">
            Segment timings on your shot list now reflect the real narration.
          </p>
        </div>
      )}
    </div>
  );
}
