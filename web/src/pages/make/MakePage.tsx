import React from 'react';
import { Button, Icon } from '../../components/DesignSystem';
import { Flame, loadLastMap, mapFitsText } from '../../components/SharedUi';
import * as api from '../../api';
import { pexelsOrientation, toCard } from '../../make/cards';
import { cacheKey, putClips } from '../../make/footageCache';
import {
  adoptOldPromote,
  countWords,
  FLOW_KEY,
  flowReducer,
  loadFlow,
  MAKE_MAX_WORDS,
  mainButton,
  OLD_DRAFT_KEY,
  OLD_RESULT_KEY,
  saveFlow,
  type Step,
} from '../../make/flowState';
import { orderChunks } from '../../make/scenes';
import { cleanCastings, safeHttpUrl, type Castings } from '../../safeUrl';
import type { ShotListCard } from '../../types';
import { ThumbnailStudio } from '../ThumbnailStudio';
import { ExtrasDrawer } from './ExtrasDrawer';
import { ScriptStep } from './ScriptStep';
import { ScenesStep } from './ScenesStep';
import { VideoStep } from './VideoStep';
import { VoiceStep } from './VoiceStep';

const CASTINGS_KEY = 'qs.promote.castings'; // shared with Story Map
const STEPS: Array<{ id: Step; label: string }> = [
  { id: 'script', label: 'Script' },
  { id: 'scenes', label: 'Scenes' },
  { id: 'voice', label: 'Voice' },
  { id: 'video', label: 'Video' },
];

function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
/** False when the browser is full or blocks storage: the flow still works for this visit. */
function writeStore(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function loadCastings(): Castings {
  try {
    return cleanCastings(JSON.parse(readStore(CASTINGS_KEY) || '{}'));
  } catch {
    return {};
  }
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function firstWords(text: string, n = 8): string {
  const w = text.trim().split(/\s+/);
  return w.slice(0, n).join(' ') + (w.length > n ? '…' : '');
}

interface Run {
  started: number;
  done: number;
  total: number;
  pending: number;
}

/** Promote: a script to a finished video in four steps: Script, Scenes, Voice, Video. */
export function MakePage() {
  const [opened] = React.useState(() => adoptOldPromote(loadFlow(readStore(FLOW_KEY)), readStore(OLD_RESULT_KEY), readStore(OLD_DRAFT_KEY)));
  const [s, dispatch] = React.useReducer(flowReducer, opened.flow);
  const [castings, setCastings] = React.useState<Castings>(loadCastings);
  const [storyMap] = React.useState(loadLastMap);
  const [error, setError] = React.useState('');
  const [run, setRun] = React.useState<Run | null>(null);
  const [heldText, setHeldText] = React.useState<string | null>(null); // a script edit waiting on "start over?"
  const [, tick] = React.useState(0);
  const streamRef = React.useRef<(() => void) | null>(null);
  const bufferRef = React.useRef<Record<number, ShotListCard[]>>({});
  const beforeRef = React.useRef<ShotListCard[]>([]); // the set a re-run replaces, kept until its first chunk lands
  const keepRef = React.useRef<ShotListCard[]>([]); // its picks, waiting for their scene text to come back
  const [askNew, setAskNew] = React.useState(false);
  const [exportAsk, setExportAsk] = React.useState(0); // the main button on Video asks VideoStep for the MP4
  const [videoReady, setVideoReady] = React.useState(false);
  const [thumbnail, setThumbnail] = React.useState(false);
  const [exporting, setExporting] = React.useState(false); // an MP4 is being made: nothing may leave the Video step
  const scenesRef = React.useRef(s.scenes);
  scenesRef.current = s.scenes;
  const orientation = pexelsOrientation(s.shape) as '' | 'landscape' | 'portrait' | 'square';

  const [notSaved, setNotSaved] = React.useState(false);
  const [lifted, setLifted] = React.useState(''); // a first line taken as the title, so never spoken
  React.useEffect(() => setNotSaved(!writeStore(FLOW_KEY, saveFlow(s))), [s]);
  React.useEffect(() => {
    // Let go of the old page's copy only once ours is really saved.
    if (opened.used.length && readStore(FLOW_KEY) === saveFlow(opened.flow)) opened.used.forEach((k) => localStorage.removeItem(k));
  }, [opened]);
  React.useEffect(() => () => streamRef.current?.(), []);
  React.useEffect(() => {
    if (!run) return undefined;
    const id = setInterval(() => tick((t) => t + 1), 500);
    return () => clearInterval(id);
  }, [run]);

  function stopStream() {
    streamRef.current?.();
    streamRef.current = null;
    setRun(null);
  }

  function saveCastings(next: Castings) {
    setCastings(next);
    writeStore(CASTINGS_KEY, JSON.stringify(next));
  }

  function editScript(text: string) {
    if (s.scenes.length > 0 || s.mapping) setHeldText(text);
    else dispatch({ type: 'script', text });
  }

  function startOver() {
    if (heldText === null) return;
    stopStream();
    if (s.mapping) dispatch({ type: 'mapFail' });
    dispatch({ type: 'script', text: heldText });
    setHeldText(null);
    setError('');
  }

  function newPiece() {
    if (exporting) return;
    stopStream();
    setHeldText(null);
    setAskNew(false);
    setError('');
    dispatch({ type: 'reset' });
  }

  /** The stream ended short (error or Stop): keep what arrived, or put back the set it was replacing. */
  function stoppedShort() {
    if (Object.keys(bufferRef.current).length === 0 && beforeRef.current.length) {
      dispatch({ type: 'scenes', cards: beforeRef.current });
    }
    dispatch({ type: 'mapFail' });
  }

  function findScenes() {
    const grounding = s.grounded && storyMap && mapFitsText(storyMap, s.script) ? storyMap : null;
    stopStream();
    beforeRef.current = s.scenes;
    keepRef.current = s.scenes.filter((c) => c.clip);
    setAskNew(false);
    bufferRef.current = {};
    setError('');
    setLifted('');
    dispatch({ type: 'mapStart' });
    setRun({ started: Date.now(), done: 0, total: 0, pending: 0 });
    const shape = orientation;
    const maxClip = s.maxClip;
    let mappable = 0;
    streamRef.current = api.promoteStream(
      s.script,
      grounding,
      {
        onMeta(evt) {
          mappable = evt.mappable_words;
          setLifted(evt.title || '');
          setRun((r) => (r ? { ...r, total: evt.total_chunks, pending: evt.total_chunks } : r));
        },
        onClips(evt) {
          putClips(cacheKey(evt.term, shape, 1, maxClip), { clips: evt.clips, has_more: evt.has_more });
        },
        onChunk(segs, done, total, chunkIndex) {
          const first = Object.keys(bufferRef.current).length === 0;
          bufferRef.current[chunkIndex] = segs.map(toCard);
          const o = orderChunks(bufferRef.current, total, scenesRef.current.concat(keepRef.current));
          keepRef.current = keepRef.current.filter((k) => !o.cards.some((c) => c.excerpt === k.excerpt));
          scenesRef.current = o.cards;
          dispatch({ type: 'scenes', cards: o.cards });
          if (first) {
            dispatch({ type: 'cast', cast: grounding ? { n: grounding.characters.length, fabricated: !!grounding.fabricated } : null });
            dispatch({ type: 'step', step: 'scenes' });
          }
          setRun((r) => (r ? { ...r, done, total, pending: o.pending } : r));
        },
        onDone(title) {
          streamRef.current = null;
          setRun(null);
          const mapped = scenesRef.current.reduce((n, c) => n + countWords(c.excerpt), 0);
          dispatch({ type: 'mapDone', title, missed: Math.max(0, mappable - mapped) });
        },
        onError(msg) {
          streamRef.current = null;
          setRun(null);
          const got = Object.keys(bufferRef.current).length > 0;
          stoppedShort();
          setError(
            got
              ? `${msg || 'Finding scenes stopped early.'} The scenes here are what arrived; the rest of the script wasn't read.`
              : msg || 'The scene finder is unavailable right now. Try again in a moment.'
          );
        },
      },
      shape,
      { prefetchClips: true, maxSeconds: maxClip }
    );
  }

  const main = mainButton(s);
  const canGo = !main.disabled && (s.step === 'video' ? videoReady : !!main.to);
  function onMain() {
    if (!canGo) return;
    if (s.step === 'video') setExportAsk((n) => n + 1);
    else if (main.to === 'map') findScenes();
    else if (main.to) dispatch({ type: 'step', step: main.to });
  }

  const stepAt = STEPS.findIndex((x) => x.id === s.step);
  const have = s.scenes.length > 0;
  const showList = have;

  if (thumbnail) return <ThumbnailStudio segments={s.scenes} title={s.title} onClose={() => setThumbnail(false)} />;

  return (
    <div className="qs-page qs-make">
      {s.step === 'script' ? (
        <p className="qs-lead">Turn your script into a finished video. I’ll split it into scenes; you pick the clips and a voice.</p>
      ) : null}
      <div className="qs-make__top">
        <nav className="qs-make__steps" aria-label="Video steps">
          <ol>
            {STEPS.map((st, i) => {
              const state = i < stepAt ? 'done' : i === stepAt ? 'now' : 'next';
              return (
                <li key={st.id}>
                  <button
                    type="button"
                    className={`qs-make__step qs-make__step--${state}`}
                    aria-current={state === 'now' ? 'step' : undefined}
                    disabled={exporting || (st.id !== 'script' && !have)}
                    onClick={() => dispatch({ type: 'step', step: st.id })}
                  >
                    <span className="qs-make__stepnum" aria-hidden="true">
                      {state === 'done' ? <Icon name="check" size={12} strokeWidth={3} /> : i + 1}
                    </span>
                    {st.label}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        <div className="qs-make__go">
          <Button size="lg" disabled={!canGo} onClick={onMain}>
            {main.label}
          </Button>
          {exporting ? (
            <p className="qs-make__why">Making your video — Cancel to change anything</p>
          ) : main.why ? (
            <p className="qs-make__why">{main.why}</p>
          ) : null}
        </div>
      </div>

      {heldText !== null ? (
        <p className="qs-make__ask qs-make__ask--bar" role="alert">
          <span>Changing the script clears your scenes, picks and voice. Clear scenes and start over?</span>
          <button type="button" className="qs-payoff__again" onClick={startOver}>
            Yes
          </button>
          <button type="button" className="qs-payoff__again" onClick={() => setHeldText(null)}>
            Keep
          </button>
        </p>
      ) : null}
      {notSaved ? (
        <p className="qs-note" role="status">
          <Icon name="circle-alert" size={16} />
          <span>This browser won’t save your work. Keep this tab open until your video is done.</span>
        </p>
      ) : null}
      {lifted && s.step === 'scenes' ? (
        <p className="qs-quiethint" role="status">
          “{lifted}” was read as the title, so the voice won’t say it. To have it said, end that line with a full stop and find scenes again.
        </p>
      ) : null}
      {error ? (
        <p className="qs-note">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}
      {s.partial && !s.mapping && (s.step === 'script' || s.step === 'scenes') ? (
        <p className="qs-make__ask qs-make__ask--bar" role="status">
          <span>These scenes cover part of your script.</span>
          {askNew ? (
            <>
              <span>Clear everything?</span>
              <button type="button" className="qs-payoff__again" onClick={newPiece}>
                Yes
              </button>
              <button type="button" className="qs-payoff__again" onClick={() => setAskNew(false)}>
                Keep
              </button>
            </>
          ) : (
            <>
              <button type="button" className="qs-payoff__again" disabled={countWords(s.script) > MAKE_MAX_WORDS} onClick={findScenes}>
                Read the whole script again
              </button>
              <button type="button" className="qs-payoff__again" onClick={() => setAskNew(true)}>
                Start over
              </button>
            </>
          )}
        </p>
      ) : null}
      {run ? (
        <p className="qs-make__progress" role="status">
          <Flame />
          {run.total ? `Finding scenes — part ${Math.min(run.done + 1, run.total)} of ${run.total}` : 'Reading your piece…'}
          {' · '}
          {clock(Date.now() - run.started)}
          <button
            type="button"
            className="qs-payoff__again"
            onClick={() => {
              stopStream();
              stoppedShort();
            }}
          >
            Stop
          </button>
        </p>
      ) : null}

      <div className={`qs-make__body${showList ? ' qs-make__body--list' : ''}`}>
        {showList ? (
          <ol className="qs-make__list" aria-label="Scenes">
            {s.scenes.map((c, i) => (
              <li key={`${c.index}-${c.excerpt.slice(0, 12)}`}>
                <button
                  type="button"
                  className={`qs-make__item${i === s.selected ? ' qs-make__item--on' : ''}`}
                  aria-current={i === s.selected ? 'true' : undefined}
                  onClick={() => {
                    dispatch({ type: 'select', index: i });
                    if (s.step === 'script') dispatch({ type: 'step', step: 'scenes' });
                  }}
                >
                  {c.clip && safeHttpUrl(c.clip.thumb_url) ? (
                    <img className="qs-make__thumb" src={safeHttpUrl(c.clip.thumb_url) || undefined} alt="" />
                  ) : (
                    <span className="qs-make__thumb qs-make__thumb--empty" aria-label="No clip yet" />
                  )}
                  <span className="qs-make__itemtext">
                    <span className="qs-make__itemmeta">
                      {String(c.index).padStart(2, '0')} · {c.startTime}–{c.endTime}
                    </span>
                    <span className="qs-make__itemwords">{firstWords(c.excerpt)}</span>
                  </span>
                </button>
              </li>
            ))}
            {run && run.pending > 0 ? (
              <li className="qs-make__item qs-make__item--wait" aria-busy="true">
                <Flame />
                <span className="qs-quiethint">
                  {run.pending} {run.pending === 1 ? 'part' : 'parts'} still being read…
                </span>
              </li>
            ) : null}
          </ol>
        ) : null}

        {s.step === 'script' ? (
          <ScriptStep
            script={s.script}
            onScript={editScript}
            shape={s.shape}
            onShape={(shape) => dispatch({ type: 'shape', shape })}
            maxClip={s.maxClip}
            onMaxClip={(seconds) => dispatch({ type: 'maxClip', seconds })}
            grounded={s.grounded}
            onGrounded={(on) => dispatch({ type: 'grounded', on })}
            storyMap={have && !s.partial ? null : storyMap /* it guides finding scenes, and they're found */}
            onNewPiece={newPiece}
          />
        ) : s.step === 'scenes' ? (
          <ScenesStep
            scenes={s.scenes}
            selected={s.selected}
            mapping={s.mapping}
            cast={s.cast}
            storyMap={s.cast && storyMap && mapFitsText(storyMap, s.script) ? storyMap : null}
            missed={s.missed}
            orientation={orientation}
            maxClip={s.maxClip}
            dispatch={dispatch}
            castings={castings}
            onCastings={saveCastings}
          />
        ) : s.step === 'voice' ? (
          <VoiceStep scenes={s.scenes} selected={s.selected} voice={s.voice} voiceKey={s.voiceKey} partial={s.partial} dispatch={dispatch} />
        ) : (
          <VideoStep
            scenes={s.scenes}
            selected={s.selected}
            shape={s.shape}
            title={s.title}
            voice={s.voice}
            fade={s.fade}
            captions={s.captions}
            partial={s.partial}
            dispatch={dispatch}
            exportAsk={exportAsk}
            onReady={setVideoReady}
            onExporting={setExporting}
          />
        )}
      </div>

      <ExtrasDrawer scenes={s.scenes} title={s.title} voice={s.voice} locked={exporting} onThumbnail={() => setThumbnail(true)} />
    </div>
  );
}
