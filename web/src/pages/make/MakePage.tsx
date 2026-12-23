import React from 'react';
import { Button, Icon } from '../../components/DesignSystem';
import { loadLastMap, mapFitsText } from '../../components/SharedUi';
import * as api from '../../api';
import { pexelsOrientation, toCard } from '../../make/cards';
import { cacheKey, putClips } from '../../make/footageCache';
import {
  countWords,
  FLOW_KEY,
  flowReducer,
  loadFlow,
  MAKE_MAX_WORDS,
  mainButton,
  saveFlow,
  type Step,
} from '../../make/flowState';
import { orderChunks } from '../../make/scenes';
import { cleanCastings, safeHttpUrl, type Castings } from '../../safeUrl';
import type { ShotListCard } from '../../types';
import { ScriptStep } from './ScriptStep';
import { ScenesStep } from './ScenesStep';

const CASTINGS_KEY = 'qs.promote.castings'; // shared with Story Map and the old Promote page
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
function writeStore(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* full or blocked: the flow still works for this visit */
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

function download(name: string, mime: string, content: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

interface Run {
  started: number;
  done: number;
  total: number;
  pending: number;
}

/** #make: the four-step video maker (Script, Scenes, then Voice and Video in later builds). */
export function MakePage() {
  const [s, dispatch] = React.useReducer(flowReducer, null, () => loadFlow(readStore(FLOW_KEY)));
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
  const scenesRef = React.useRef(s.scenes);
  scenesRef.current = s.scenes;
  const orientation = pexelsOrientation(s.shape) as '' | 'landscape' | 'portrait' | 'square';

  React.useEffect(() => writeStore(FLOW_KEY, saveFlow(s)), [s]);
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
    dispatch({ type: 'mapStart' });
    setRun({ started: Date.now(), done: 0, total: 0, pending: 0 });
    const shape = orientation;
    streamRef.current = api.promoteStream(
      s.script,
      grounding,
      {
        onMeta(evt) {
          setRun((r) => (r ? { ...r, total: evt.total_chunks, pending: evt.total_chunks } : r));
        },
        onClips(evt) {
          putClips(cacheKey(evt.term, shape, 1), { clips: evt.clips, has_more: evt.has_more });
        },
        onChunk(segs, done, total, chunkIndex) {
          const first = Object.keys(bufferRef.current).length === 0;
          bufferRef.current[chunkIndex] = segs.map(toCard);
          const o = orderChunks(bufferRef.current, total, scenesRef.current.concat(keepRef.current));
          keepRef.current = keepRef.current.filter((k) => !o.cards.some((c) => c.excerpt === k.excerpt));
          scenesRef.current = o.cards;
          dispatch({ type: 'scenes', cards: o.cards });
          if (first) dispatch({ type: 'step', step: 'scenes' });
          setRun((r) => (r ? { ...r, done, total, pending: o.pending } : r));
        },
        onDone(title) {
          streamRef.current = null;
          setRun(null);
          dispatch({ type: 'mapDone', title });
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
      shape
    );
  }

  const main = mainButton(s);
  function onMain() {
    if (main.disabled || !main.to) return;
    if (main.to === 'map') findScenes();
    else dispatch({ type: 'step', step: main.to });
  }

  const stepAt = STEPS.findIndex((x) => x.id === s.step);
  const have = s.scenes.length > 0;
  const showList = have;
  const chosen = s.scenes[s.selected];

  function exportBase(): string {
    return (s.title || 'shot-list').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'shot-list';
  }
  function exportMd() {
    const body = s.scenes
      .map((c) => `## ${String(c.index).padStart(2, '0')} · ${c.startTime}–${c.endTime} · ${c.mood}\n${c.excerpt}\nSearch: ${c.terms.join(' / ')}\n${c.clip ? `Clip: ${c.clip.url}\n` : ''}`)
      .join('\n');
    download(`${exportBase()}.md`, 'text/markdown', (s.title ? `# ${s.title}\n\n` : '') + body);
  }
  function exportCsv() {
    const rows = [['#', 'Start', 'End', 'Excerpt', 'Mood', 'Search terms', 'Clip']].concat(
      s.scenes.map((c) => [String(c.index), c.startTime, c.endTime, c.excerpt, c.mood, c.terms.join(' / '), c.clip?.url || ''])
    );
    download(`${exportBase()}.csv`, 'text/csv', rows.map((r) => r.map(csvCell).join(',')).join('\n'));
  }

  return (
    <div className="qs-page qs-make">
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
                    disabled={st.id !== 'script' && !have}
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
          <Button size="lg" disabled={main.disabled || !main.to} onClick={onMain}>
            {main.label}
          </Button>
          {main.why ? <p className="qs-make__why">{main.why}</p> : null}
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
                Find the rest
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
          <span className="qs-deal--pending__lamp" aria-hidden="true" />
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
                <span className="qs-deal--pending__lamp" aria-hidden="true" />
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
            grounded={s.grounded}
            onGrounded={(on) => dispatch({ type: 'grounded', on })}
            storyMap={storyMap}
            onNewPiece={newPiece}
          />
        ) : s.step === 'scenes' ? (
          <ScenesStep
            scenes={s.scenes}
            selected={s.selected}
            mapping={s.mapping}
            orientation={orientation}
            dispatch={dispatch}
            castings={castings}
            onCastings={saveCastings}
          />
        ) : (
          <section className="qs-make__work qs-make__soon" aria-label={s.step === 'voice' ? 'Voice' : 'Video'}>
            <Icon name={s.step === 'voice' ? 'mic' : 'film'} size={28} />
            <p className="qs-make__soontitle">Coming next</p>
            <p className="qs-quiethint">
              {s.step === 'voice'
                ? 'Recording the voice scene by scene lands in the next build.'
                : 'The video preview and download land in a later build.'}
            </p>
          </section>
        )}
      </div>

      <details className="qs-make__drawer">
        <summary>Other ways to use this</summary>
        <div className="qs-make__drawerbody">
          <button type="button" className="qs-payoff__again" disabled={!have} onClick={exportMd}>
            <Icon name="file-text" size={13} />
            Shot list for Notion (.md)
          </button>
          <button type="button" className="qs-payoff__again" disabled={!have} onClick={exportCsv}>
            <Icon name="table" size={13} />
            Shot list spreadsheet (.csv)
          </button>
          {chosen?.clip && safeHttpUrl(chosen.clip.url) ? (
            <a className="qs-casting__link" href={safeHttpUrl(chosen.clip.url) || undefined} target="_blank" rel="noreferrer">
              Scene {chosen.index}&apos;s clip on Pexels ↗
            </a>
          ) : null}
        </div>
      </details>
    </div>
  );
}
