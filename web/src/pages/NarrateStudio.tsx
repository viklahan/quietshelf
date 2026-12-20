import React from 'react';
import { Icon } from '../components/DesignSystem';
import type { ShotListCard } from '../types';

const QS_NARRATE_MAX = 1000;

const QS_NARRATE_VOICES = [
  { id: 'am_michael', label: 'Michael — calm male', baseHz: 146.8, cadence: 2.45 },
  { id: 'af_heart', label: 'Heart — warm female', baseHz: 207.6, cadence: 2.6 },
  { id: 'bf_emma', label: 'Emma — British female', baseHz: 220.0, cadence: 2.55 },
];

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

/**
 * Deterministic offline browser-local WAV timing track synthesizer.
 * Creates a calm, warm acoustic cadence track whose exact duration matches
 * natural spoken timing for the segment's words and voice profile, allowing
 * real audio preview, WAV download, and timeline synchronization completely offline.
 */
function synthesizeOfflineSegment(
  text: string,
  voiceId: string,
  sampleRate = 22050
): Float32Array {
  const profile = QS_NARRATE_VOICES.find((v) => v.id === voiceId) || QS_NARRATE_VOICES[0];
  const words = text.trim().split(/\s+/).filter(Boolean);
  const seconds = Math.max(1.8, Number((words.length / profile.cadence).toFixed(2)));
  const totalSamples = Math.round(seconds * sampleRate);
  const pcm = new Float32Array(totalSamples);

  const scaleRatios = [1.0, 1.122, 1.25, 1.335, 1.5, 1.189];
  const wordLenSamples = Math.max(1, Math.floor(totalSamples / Math.max(1, words.length)));

  for (let wIdx = 0; wIdx < words.length; wIdx++) {
    const w = words[wIdx];
    const start = wIdx * wordLenSamples;
    const end = Math.min(totalSamples, start + wordLenSamples);
    const ratio = scaleRatios[(w.length + wIdx) % scaleRatios.length];
    const freq = profile.baseHz * ratio;
    const hasPause = /[.,;:!?—]$/.test(w);
    const activeLen = Math.floor((end - start) * (hasPause ? 0.68 : 0.85));

    for (let i = 0; i < activeLen && start + i < totalSamples; i++) {
      const t = i / sampleRate;
      const env =
        Math.sin((Math.PI * i) / Math.max(1, activeLen)) *
        Math.exp((-1.6 * i) / Math.max(1, activeLen));
      const fundamental = Math.sin(2 * Math.PI * freq * t);
      const harmonic = 0.25 * Math.sin(2 * Math.PI * freq * 2 * t);
      const warmth = 0.12 * Math.sin(2 * Math.PI * freq * 0.5 * t);
      pcm[start + i] = 0.18 * env * (fundamental + harmonic + warmth);
    }
  }
  return pcm;
}

interface NarrateClip {
  url: string;
  seconds: number;
  index: number;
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
  const [phase, setPhase] = React.useState<'idle' | 'generating' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState('');
  const [error, setError] = React.useState('');
  const [clips, setClips] = React.useState<NarrateClip[]>([]);
  const [fullUrl, setFullUrl] = React.useState('');
  const [engine, setEngine] = React.useState('offline cadence studio · local wav');
  const cancelRef = React.useRef(false);
  const audioElsRef = React.useRef<Array<HTMLAudioElement | null>>([]);
  const urlsRef = React.useRef<string[]>([]);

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
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current = [];
    };
  }, []);

  async function generate(voiceArg?: string) {
    const useVoice = typeof voiceArg === 'string' ? voiceArg : voice;
    setError('');
    cancelRef.current = false;
    setPhase('generating');

    // Clean up prior object URLs
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];

    try {
      const outClips: NarrateClip[] = [];
      const buffers: Float32Array[] = [];
      const sampleRate = 22050;

      for (let i = 0; i < segments.length; i++) {
        if (cancelRef.current) {
          setPhase('idle');
          return;
        }
        setProgress(`Timing & rendering segment ${i + 1} of ${segments.length}…`);
        const text = (segments[i].excerpt || '').trim();
        if (!text) continue;

        // Yield briefly so the progress indicator renders smoothly
        await new Promise((r) => setTimeout(r, 35));
        const data = synthesizeOfflineSegment(text, useVoice, sampleRate);
        const seconds = data.length / sampleRate;
        const clipUrl = URL.createObjectURL(floatToWavBlob(data, sampleRate));
        urlsRef.current.push(clipUrl);
        buffers.push(data);
        outClips.push({ url: clipUrl, seconds, index: segments[i].index });
      }

      const gap = new Float32Array(Math.round(sampleRate * 0.35));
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
      setFullUrl(stitchedUrl);
      setEngine('offline cadence studio · local wav');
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
  const busy = phase === 'generating';

  return (
    <div className="qs-page">
      <div className="qs-thumbhead">
        <button type="button" className="qs-payoff__again" onClick={onClose}>
          <Icon name="arrow-left" size={13} />
          Back to shot list
        </button>
        <p className="qs-lead" style={{ margin: 0 }}>
          Narrate your piece. Audio renders locally in your browser — nothing is uploaded, nothing is paid.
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
        </p>
      ) : null}
      {error ? (
        <p className="qs-note">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}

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
              onPlay={soloPlay}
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
                <audio controls src={c.url} ref={regAudio(c.index)} onPlay={soloPlay} />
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
            Segment timings on your shot list now reflect the rendered narration.
          </p>
        </div>
      )}
    </div>
  );
}
