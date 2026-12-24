import React from 'react';
import { Icon } from '../components/DesignSystem';
import type { ShotListCard } from '../types';
import type { TimedWord } from '../readAlong';
import { busyTitle } from '../busyTitle';
import { BusyLantern, ReadyNote } from '../components/SharedUi';
import { clock } from '../videoPlan';
import { ReadAlongSegment, useReadAlong } from '../components/ReadAlong';
import {
  QS_NARRATE_MAX,
  QS_NARRATE_VOICES,
  countWords,
  engineLabel,
  ensureLoaded,
  floatToWavBlob,
  getWorker,
  narrate,
  narrationFor,
  stitch,
  type Narration,
} from '../narration';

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
  const [since, setSince] = React.useState(0);
  const cancelRef = React.useRef(false);
  const audioElsRef = React.useRef<Array<HTMLAudioElement | null>>([]);
  const urlsRef = React.useRef<string[]>([]);
  const [timeline, setTimeline] = React.useState<TimedWord[]>([]);
  // Follow whichever player is playing.
  const { active, setActive, follow } = useReadAlong(timeline);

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
      // The worker singleton intentionally survives unmount.
    };
  }, []);

  // Warm the model the moment the studio opens.
  React.useEffect(() => {
    const w = getWorker();
    const kept = narrationFor(segments);
    if (kept) {
      setVoice(kept.voice);
      present(kept);
    }
    if (w.__loaded) return;
    setProgress('Preparing the voice…');
    ensureLoaded(w, setProgress)
      .then((ready) => {
        setEngine(engineLabel(ready));
        setProgress('');
      })
      .catch(() => setProgress(''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function present(n: Narration) {
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    const { audio, words } = stitch(n);
    const outClips = n.segments.map((seg) => ({
      url: URL.createObjectURL(floatToWavBlob(seg.audio, n.sampleRate)),
      seconds: seg.seconds,
      index: seg.index,
      offset: words.find((w) => w.segment === seg.index)?.start ?? 0,
    }));
    const stitchedUrl = URL.createObjectURL(floatToWavBlob(audio, n.sampleRate));
    urlsRef.current = [...outClips.map((c) => c.url), stitchedUrl];
    setClips(outClips);
    setTimeline(words);
    setFullUrl(stitchedUrl);
    setPhase('done');
    setProgress('');
  }

  async function generate(voiceArg?: string) {
    const useVoice = typeof voiceArg === 'string' ? voiceArg : voice;
    setError('');
    cancelRef.current = false;
    setSince(Date.now());
    const title = busyTitle('Recording…');
    let result = '';
    try {
      const w = getWorker();
      setPhase(w.__loaded ? 'generating' : 'loading');
      setTimeline([]);
      setActive(-1);
      const n = await narrate(segments, useVoice, setProgress, () => cancelRef.current);
      if (!n) {
        setPhase('idle');
        return;
      }
      setEngine(engineLabel(await ensureLoaded(w, setProgress)));
      present(n);
      result = 'Narration ready';
      onDurations?.(n.segments.map((seg) => ({ index: seg.index, seconds: seg.seconds })));
    } catch (e) {
      result = 'Narration stopped';
      setPhase('error');
      setError(e instanceof Error ? e.message : 'Narration failed — try again.');
    } finally {
      title(result);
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

      {busy ? (
        <BusyLantern
          message={progress || 'Recording your narration…'}
          since={since}
          note="The voice is made in your browser, so keep this open."
        >
          <button
            type="button"
            className="qs-payoff__again"
            onClick={() => {
              cancelRef.current = true;
              setProgress('Stopping after this scene…');
            }}
          >
            Cancel
          </button>
        </BusyLantern>
      ) : phase === 'done' ? (
        <ReadyNote>
          Your narration is ready · {clock(clips.reduce((t, c) => Math.max(t, c.offset + c.seconds), 0))} long. Play or
          download it below.
        </ReadyNote>
      ) : null}

      <div className="qs-readalong" aria-label="Your story">
        {timeline.length
          ? segments.map((seg) => (
              <ReadAlongSegment key={seg.index} index={seg.index} timeline={timeline} active={active} />
            ))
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
            {busy ? 'Recording…' : 'Generate narration'}
          </button>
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
