import React from 'react';
import { Icon } from '../../components/DesignSystem';
import { ReadAlongSegment, useReadAlong } from '../../components/ReadAlong';
import { busyTitle } from '../../busyTitle';
import { BusyLantern, ReadyNote } from '../../components/SharedUi';
import {
  loadVoice,
  narrationDurations,
  recordScenes,
  replaceSegment,
  saveVoice,
  sceneToFollow,
  scenesNeedingVoice,
  voiceComplete,
} from '../../make/audioStore';
import { sceneVoiceKey, type FlowAction } from '../../make/flowState';
import { floatToWavBlob, narrateOne, QS_NARRATE_VOICES, stitch, type Narration } from '../../narration';
import type { TimedWord } from '../../readAlong';
import type { ShotListCard } from '../../types';
import { PartialNote } from './PartialNote';

// A recording outlives the step: leaving for Scenes mid-take doesn't throw
// minutes of synthesis away. The step re-attaches when it comes back.
interface Job {
  key: string;
  scene: number | null; // null = every scene
  since: number;
  progress: string;
  listen: ((m: string) => void) | null;
  cancelled: boolean;
  done: Promise<Narration | null>;
}
let job: Job | null = null;

interface Media {
  full: string;
  clips: Record<number, { url: string; offset: number }>;
  words: TimedWord[];
}

function makeMedia(n: Narration): Media {
  const { audio, words } = stitch(n);
  const clips: Media['clips'] = {};
  for (const seg of n.segments) {
    clips[seg.index] = {
      url: URL.createObjectURL(floatToWavBlob(seg.audio, n.sampleRate)),
      offset: words.find((w) => w.segment === seg.index)?.start ?? 0,
    };
  }
  return { full: URL.createObjectURL(floatToWavBlob(audio, n.sampleRate)), clips, words };
}

/** Step 3: one voice for every scene, kept across reloads; any scene can be re-recorded alone. */
export function VoiceStep({
  scenes,
  selected,
  voice,
  voiceKey,
  partial,
  dispatch,
}: {
  scenes: ShotListCard[];
  selected: number;
  voice: string;
  voiceKey: string;
  partial: boolean;
  dispatch: React.Dispatch<FlowAction>;
}) {
  const scene = scenes[selected];
  const key = sceneVoiceKey(scenes, voice);
  const [narration, setNarration] = React.useState<Narration | null>(null);
  const [media, setMedia] = React.useState<Media | null>(null);
  const [busy, setBusy] = React.useState<{ scene: number | null; since: number } | null>(null);
  const [progress, setProgress] = React.useState('');
  const [error, setError] = React.useState('');
  const [notKept, setNotKept] = React.useState(false);
  const [askVoice, setAskVoice] = React.useState<string | null>(null);
  const [checked, setChecked] = React.useState(false); // the stored recording has been looked for
  const { active, setActive, follow } = useReadAlong(media?.words || []);
  const mounted = React.useRef(true);
  const keyRef = React.useRef(key);
  keyRef.current = key;
  const narrationRef = React.useRef(narration);
  narrationRef.current = narration;
  const scenesRef = React.useRef(scenes);
  scenesRef.current = scenes;
  const recordNext = React.useRef<string | null>(null); // a confirmed voice change waiting to record
  const wholeRef = React.useRef(false); // the whole track (not one scene) is playing
  const audios = React.useRef<Array<HTMLAudioElement | null>>([]);

  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (job) job.listen = null;
    };
  }, []);

  React.useEffect(() => {
    if (!QS_NARRATE_VOICES.some((v) => v.id === voice)) dispatch({ type: 'voice', id: QS_NARRATE_VOICES[0].id });
  }, [voice, dispatch]);

  React.useEffect(() => {
    const m = narration ? makeMedia(narration) : null;
    setMedia(m);
    setActive(-1);
    return () => {
      if (!m) return;
      URL.revokeObjectURL(m.full);
      Object.values(m.clips).forEach((c) => URL.revokeObjectURL(c.url));
    };
  }, [narration, setActive]);

  /**
   * A recording (whole, or what finished before a Stop): show it and keep it. Only a
   * complete one puts its real lengths on the scenes and counts as the voice.
   */
  function keep(k: string, n: Narration) {
    saveVoice(k, n).then(
      () => mounted.current && setNotKept(false),
      () => mounted.current && setNotKept(true)
    );
    if (!mounted.current || keyRef.current !== k) return;
    setNarration(n);
    if (!voiceComplete(scenesRef.current, n)) return;
    dispatch({ type: 'durations', durs: narrationDurations(n) });
    dispatch({ type: 'voiced', key: k });
  }

  function attach(j: Job) {
    setBusy({ scene: j.scene, since: j.since });
    setProgress(j.progress);
    j.listen = (m) => setProgress(m);
    j.done
      .then(
        (n) => {
          if (n) keep(j.key, n);
        },
        (e) => mounted.current && setError(e instanceof Error ? e.message : 'Recording failed — try again.')
      )
      .finally(() => {
        if (job === j) job = null;
        if (mounted.current) {
          setBusy(null);
          setProgress('');
        }
      });
  }

  function start(k: string, scene: number | null, run: (say: (m: string) => void, stop: () => boolean) => Promise<Narration | null>) {
    setError('');
    const j: Job = { key: k, scene, since: Date.now(), progress: '', listen: null, cancelled: false, done: Promise.resolve(null) };
    const say = (m: string) => {
      j.progress = m;
      j.listen?.(m);
    };
    const title = busyTitle('Recording…');
    j.done = run(say, () => j.cancelled);
    j.done.then(
      (n) => title(n && !j.cancelled ? 'Voice ready' : ''),
      () => title('Recording stopped')
    );
    job = j;
    attach(j);
  }

  /** Every scene still without audio, one at a time onto `from` (null = a fresh take). */
  function recordAll(v: string, from: Narration | null = null) {
    if (job) return;
    const k = sceneVoiceKey(scenes, v);
    const base: Narration = from || { key: k, voice: v, sampleRate: 24000, segments: [] };
    const todo = scenesNeedingVoice(scenes, from);
    start(k, null, (say, stop) => recordScenes(base, todo, (c) => narrateOne(c, v, say), stop, say, scenes.length));
  }

  function redo(card: ShotListCard) {
    const base = narrationRef.current;
    if (job || !base) return;
    start(key, card.index, async (say, stop) => {
      say(`Recording scene ${card.index}…`);
      const seg = await narrateOne(card, voice, say);
      return stop() ? null : replaceSegment(base, seg);
    });
  }

  // Look for this text + voice's recording: on mount, after a voice change, after a reload.
  React.useEffect(() => {
    let live = true;
    setChecked(false);
    setNarration(null); // the shown take belongs to the old key until the check says otherwise
    if (job && job.key === key) {
      attach(job);
      setChecked(true);
      return () => {
        live = false;
      };
    }
    loadVoice(key).then((n) => {
      if (!live) return;
      setChecked(true);
      if (n) {
        recordNext.current = null;
        setNarration(n);
        if (!voiceComplete(scenes, n)) {
          if (voiceKey === key) dispatch({ type: 'voiced', key: '' }); // a stopped take: not the voice yet
          return;
        }
        dispatch({ type: 'durations', durs: narrationDurations(n) });
        if (voiceKey !== key) dispatch({ type: 'voiced', key });
        return;
      }
      setNarration(null);
      if (voiceKey === key) dispatch({ type: 'voiced', key: '' }); // nothing to play: say so
      if (recordNext.current === voice) {
        recordNext.current = null;
        recordAll(voice);
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // The whole track PLAYING moves the open scene along with it. Driven by the lit word
  // only: clicking another scene while paused must not be pulled back.
  const followRef = React.useRef({ media, scenes, selected });
  followRef.current = { media, scenes, selected };
  React.useEffect(() => {
    const f = followRef.current;
    const seg = active >= 0 ? f.media?.words[active]?.segment : undefined;
    const at = sceneToFollow(wholeRef.current, seg, f.scenes.map((c) => c.index), f.selected);
    if (at >= 0) dispatch({ type: 'select', index: at });
  }, [active, dispatch]);

  function chooseVoice(id: string) {
    if (id === voice) return;
    if (narration) setAskVoice(id);
    else dispatch({ type: 'voice', id });
  }

  function confirmVoice() {
    if (!askVoice) return;
    recordNext.current = askVoice;
    dispatch({ type: 'voice', id: askVoice });
    setAskVoice(null);
  }

  function solo(e: React.SyntheticEvent<HTMLAudioElement>, whole: boolean, offset: number) {
    audios.current.forEach((el) => {
      if (el && el !== e.currentTarget) el.pause();
    });
    wholeRef.current = whole && !e.currentTarget.paused;
    follow(e.currentTarget, offset);
  }

  if (!scene) {
    return (
      <section className="qs-make__work" aria-label="Voice">
        <p className="qs-quiethint">No scenes yet.</p>
      </section>
    );
  }

  const clip = media?.clips[scene.index];
  const recorded = narration ? narration.segments.length : 0;
  const speakable = scenes.filter((c) => (c.excerpt || '').trim()).length;
  const rest = narration ? scenesNeedingVoice(scenes, narration).length : 0;
  const voiceLabel = (id: string) => QS_NARRATE_VOICES.find((v) => v.id === id)?.label || id;

  return (
    <section className="qs-make__work" aria-label={`Voice for scene ${scene.index}`}>
      <div className="qs-make__workhead">
        <div className="qs-groundrow" role="radiogroup" aria-label="Voice">
          {QS_NARRATE_VOICES.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={voice === v.id}
              className={`qs-pill${voice === v.id ? ' qs-pill--on' : ''}`}
              disabled={!!busy}
              onClick={() => chooseVoice(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
        {narration ? (
          <span className="qs-make__count">
            {recorded} of {speakable} scenes recorded
          </span>
        ) : null}
      </div>

      {askVoice ? (
        <p className="qs-make__ask" role="alert">
          <span>This re-records every scene in {voiceLabel(askVoice)}.</span>
          <button type="button" className="qs-payoff__again" onClick={confirmVoice}>
            Yes
          </button>
          <button type="button" className="qs-payoff__again" onClick={() => setAskVoice(null)}>
            Keep
          </button>
        </p>
      ) : null}

      {busy ? (
        <BusyLantern
          message={progress || 'Recording the voice…'}
          since={busy.since}
          note="It’s made in your browser, so keep this tab open. You can go back to Scenes meanwhile."
        >
          <button
            type="button"
            className="qs-payoff__again"
            onClick={() => {
              if (job) job.cancelled = true;
              setProgress(busy.scene === null ? 'Stopping after this scene — the scenes already recorded are kept.' : 'Stopping…');
            }}
          >
            <Icon name="x" size={13} />
            Stop
          </button>
        </BusyLantern>
      ) : narration && rest === 0 ? (
        <ReadyNote>The voice is ready: every scene is recorded.</ReadyNote>
      ) : null}
      {error ? (
        <p className="qs-note">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}
      {notKept ? <p className="qs-quiethint">{"Couldn't keep this recording for next time."}</p> : null}
      <PartialNote partial={partial} dispatch={dispatch} />
      {narration && rest > 0 ? (
        <div className="qs-actionrow" style={{ justifyContent: 'flex-start' }}>
          <button type="button" className="qs-payoff__again" disabled={!!busy || !checked} onClick={() => recordAll(voice, narration)}>
            <Icon name="mic" size={13} />
            Record the rest
          </button>
          <span className="qs-quiethint">
            {rest} {rest === 1 ? 'scene' : 'scenes'} still without a voice — the video needs every one.
          </span>
        </div>
      ) : null}

      <div className="qs-make__scenehead">
        <span className="qs-make__num">{String(scene.index).padStart(2, '0')}</span>
        <span className="qs-make__time">
          {scene.startTime}–{scene.endTime}
        </span>
      </div>
      <div className="qs-readalong" aria-label="This scene's words">
        {clip ? (
          <ReadAlongSegment index={scene.index} timeline={media?.words || []} active={active} />
        ) : (
          <p className="qs-readalong__seg">{scene.excerpt}</p>
        )}
      </div>

      {!narration ? (
        checked ? (
          <div className="qs-actionrow" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="qs-payoff__again" disabled={!!busy} onClick={() => recordAll(voice)}>
              <Icon name="mic" size={13} />
              Record the voice for all {scenes.length} scenes
            </button>
            <span className="qs-quiethint">It runs in your browser — nothing is uploaded, nothing is paid.</span>
          </div>
        ) : null
      ) : (
        <>
          <div className="qs-narrate__clip">
            <span className="qs-thumbcard__name">Scene {scene.index}</span>
            {clip ? (
              <audio
                key={clip.url}
                controls
                src={clip.url}
                ref={(el) => {
                  audios.current[0] = el;
                }}
                onPlay={(e) => solo(e, false, clip.offset)}
                onSeeked={(e) => solo(e, false, clip.offset)}
              />
            ) : (
              <span className="qs-quiethint">Not recorded yet</span>
            )}
            <button type="button" className="qs-payoff__again" disabled={!!busy || !checked || !scene.excerpt.trim()} onClick={() => redo(scene)}>
              <Icon name="rotate-ccw" size={13} />
              {busy && busy.scene === scene.index ? 'Recording…' : clip ? 'Redo this scene' : 'Record this scene'}
            </button>
          </div>
          {media ? (
            <div className="qs-narrate__clip">
              <span className="qs-thumbcard__name">Whole voice</span>
              <audio
                controls
                src={media.full}
                ref={(el) => {
                  audios.current[1] = el;
                }}
                onPlay={(e) => solo(e, true, 0)}
                onSeeked={(e) => solo(e, true, 0)}
                onPause={() => {
                  wholeRef.current = false;
                }}
                onEnded={() => {
                  wholeRef.current = false;
                }}
              />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
