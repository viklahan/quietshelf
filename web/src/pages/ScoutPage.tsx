import React from 'react';
import { Button, Icon } from '../components/DesignSystem';
import { BusyLantern, ReadyNote, useCopied } from '../components/SharedUi';
import {
  addVersion, countWords, currentVersion, finalizeBlock, forPromote, hasEdits, keepEdits, makeHasWork,
  MAX_VERSIONS, otherAngles, restore, sendToMake, SCOUT_MAX, SCOUT_MIN, wholeLines, type ScoutEvidence,
} from '../scoutDesk';
import * as store from '../scoutStore';
import { readyScripts, type ReadyScript } from '../api';
import type { TabId } from '../types';

const FEELINGS = ['Trust', 'Loss', 'Faith', 'Hope', 'Sadness', 'Joy', 'Anger'];
const QUICK = [
  ['Shorter', 'Make it about 100 words shorter. Cut what repeats.'],
  ['Longer', 'Make it about 100 words longer. Go deeper into the feeling and say something true about it that is not there yet. Add no new scene.'],
  ['Plainer', 'Use plainer words and simpler lines throughout.'],
];
const OLD_PROMPT_KEY = 'qs-scout-prompt';

function oldPrompt(): string {
  try {
    return window.localStorage.getItem(OLD_PROMPT_KEY) || '';
  } catch {
    return '';
  }
}

function EvidenceList({ items, onDrop }: { items: ScoutEvidence[]; onDrop?: (id: number) => void }) {
  return (
    <ul className="qs-scout__list" tabIndex={0}>
      {items.map((e) => (
        <li key={e.id}>
          <div>
            {e.text}
            <span className="qs-scout__meta">
              {e.source}
              {e.date ? ` · ${e.date}` : ''}
              {e.likes ? ` · ${e.likes} likes` : ''}
              {e.url ? (
                <>
                  {' · '}
                  <a href={e.url} target="_blank" rel="noopener noreferrer nofollow">open</a>
                </>
              ) : null}
            </span>
          </div>
          {onDrop ? (
            <button type="button" className="qs-scout__drop" onClick={() => onDrop(e.id)} aria-label={`Leave out: ${e.text.slice(0, 60)}`} title="Leave this out from now on">
              <Icon name="x" size={14} />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function ScoutPage({ onNavigate }: { onNavigate: (tab: TabId) => void }) {
  const { desk, busy, done, since, steps, error, unsaved } = React.useSyncExternalStore(store.subscribe, store.getState);
  const [feeling, setFeeling] = React.useState(desk.feeling);
  const [ask, setAsk] = React.useState('');
  const [picked, setPicked] = React.useState<[number, number]>([0, 0]);
  const [confirmSend, setConfirmSend] = React.useState(false);
  const [sendFailed, setSendFailed] = React.useState(false);
  const [copied, copy] = useCopied();
  const [earlier] = React.useState(oldPrompt);
  const [ready, setReady] = React.useState<ReadyScript[]>([]);
  React.useEffect(() => {
    readyScripts().then(setReady).catch(() => {});
  }, []);

  const version = currentVersion(desk);
  const others = otherAngles(desk);
  // Not offered again once it is among this desk's versions.
  const unread = ready.filter((r) => !desk.versions.some((v) => v.angle?.contradiction === r.contradiction));
  const waiting = ready.find((r) => r.feeling === feeling.trim().toLowerCase());
  const words = countWords(desk.script);
  const blocked = finalizeBlock(desk.script);
  const [from, to] = wholeLines(desk.script, picked[0], picked[1]);
  const passage = desk.script.slice(from, to);
  const stale = hasEdits(desk) || !!version?.stale;
  const posts = desk.research?.evidence.filter((e) => e.date) || [];
  const typed = desk.research?.evidence.filter((e) => !e.date) || [];
  const trend = desk.research?.trend;

  // A changed script has new positions: an old selection would hit the wrong lines.
  React.useEffect(() => {
    setPicked([0, 0]);
    setConfirmSend(false);
  }, [desk.current, desk.script]);

  React.useEffect(store.sawDone, [done]);

  function go() {
    const f = feeling.trim();
    if (f) void store.start(f);
  }

  async function change(instruction: string) {
    const before = store.getState().desk.current;
    await store.revise(instruction, passage.trim() ? from : 0, passage.trim() ? to : 0);
    if (store.getState().desk.current !== before) setAsk('');
  }

  function drop(id: number) {
    store.updateDesk((d) => d.research
      ? { ...d, research: { ...d.research, evidence: d.research.evidence.filter((e) => e.id !== id) } }
      : d);
  }

  function finalize() {
    store.updateDesk((d) => {
      const kept = keepEdits(d);
      return {
        ...addVersion(kept, {
          title: kept.title, script: kept.script, label: 'Final',
          problems: currentVersion(kept)?.problems || [], stale: currentVersion(kept)?.stale, writer: currentVersion(kept)?.writer || '',
        }),
        final: true,
      };
    });
    store.say('Finalized. This is your finished script, ready for the video maker.');
  }

  function send() {
    if (!confirmSend && makeHasWork(window.localStorage)) {
      setConfirmSend(true);
      return;
    }
    if (sendToMake(desk.title, desk.script, window.localStorage)) onNavigate('make');
    else setSendFailed(true);
  }

  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([forPromote(desk.title, desk.script)], { type: 'text/plain' }));
    a.download = `${(desk.title || 'scout-script').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="qs-page qs-page--desk">
      <p className="qs-lead">Start from a feeling. Leave with a script.</p>

      <div className="qs-pills" role="group" aria-label="Feelings">
        {FEELINGS.map((f) => (
          <button key={f} type="button" disabled={!!busy} aria-pressed={feeling === f}
            className={`qs-pill${feeling === f ? ' qs-pill--on' : ''}`} onClick={() => setFeeling(f)}>
            {f}{unread.some((r) => r.feeling === f.toLowerCase()) ? <span className="qs-scout__dot" aria-label=", script ready" /> : null}
          </button>
        ))}
      </div>
      {unread.length && !waiting && !busy ? <p className="qs-quiethint"><span className="qs-scout__dot" aria-hidden="true" /> A finished script is waiting. Pick a marked feeling to open it.</p> : null}
      {waiting && !busy ? (
        <div className="qs-scout__ready">
          <div>
            <span className="qs-scout__meta">{waiting.written_at ? `Written ${new Date(waiting.written_at * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ready to open` : 'Reference script · the original is locked'}</span>
            <b>{waiting.title}</b>
            <span>{waiting.contradiction}</span>
            {waiting.written_at ? null : <span className="qs-scout__meta">Your copy is yours to change: add lines, take lines out. The most is 1,000 words.</span>}
          </div>
          <Button onClick={() => void store.openReady(feeling.trim())}>{waiting.written_at ? 'Open this script' : 'Open a copy'}</Button>
        </div>
      ) : null}
      <div className="qs-scout__start">
        <input className="qs-input" value={feeling} maxLength={60} disabled={!!busy} aria-label="A feeling"
          placeholder="or type your own" onChange={(e) => setFeeling(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !busy) go(); }} />
        <Button variant={desk.script || waiting ? 'secondary' : 'primary'} disabled={!!busy || !feeling.trim()} onClick={go}>
          Research and write
        </Button>
      </div>
      {busy ? (
        <BusyLantern message={busy} since={since} done={steps} note="This can take five minutes or so. Keep this tab open; the rest of the site still works." />
      ) : (
      <p className="qs-quiethint">
        {(desk.script ? `A new run adds a version. Scout keeps your last ${MAX_VERSIONS}.` : 'Scout reads a week of public posts and what people type into search bars, then drafts 800 to 1,000 words. It takes one to three minutes.')}
      </p>
      )}
      {done && !busy ? (
        <div className="qs-scout__finished">
          <ReadyNote>{done}</ReadyNote>
          <button type="button" className="qs-scout__drop" onClick={store.clearDone} aria-label="Dismiss" title="Dismiss"><Icon name="x" size={16} /></button>
        </div>
      ) : null}
      {error ? (
        <p className="qs-note" role="alert"><Icon name="circle-alert" size={16} /><span>{error}</span></p>
      ) : null}
      {unsaved ? (
        <p className="qs-note" role="alert"><Icon name="circle-alert" size={16} /><span>This browser won’t save your work. Copy the script before you close the page.</span></p>
      ) : null}

      {desk.script || desk.research ? (
        <div className="qs-scout__desk">
          <div>
            {desk.versions.length ? (
              <>
                {version?.angle ? <p className="qs-scout__angle">The angle: {version.angle.contradiction}{version.angle.why ? <span className="qs-scout__meta">Why: {version.angle.why}</span> : null}</p> : null}
                {others.length ? (
                  <details className="qs-scout__others">
                    <summary>{others.length === 1 ? 'Another way in' : `${others.length} other ways in`}</summary>
                    {others.map((a) => (
                      <div key={a.contradiction} className="qs-scout__other">
                        <div>
                          <b>{a.title}</b>
                          <span>{a.contradiction}</span>
                        </div>
                        <button type="button" className="qs-pill" disabled={!!busy} onClick={() => void store.writeAngle(a)}>Write this one</button>
                      </div>
                    ))}
                  </details>
                ) : null}
                <input className="qs-input qs-scout__title" value={desk.title} readOnly={!!busy} aria-label="Title" placeholder="Title"
                  onChange={(e) => store.updateDesk((d) => ({ ...d, title: e.target.value, final: false }))} />
                <textarea className={`qs-input qs-scout__script${desk.final ? ' qs-scout__script--final' : ''}`} value={desk.script}
                  readOnly={!!busy} aria-label="Script" spellCheck
                  onChange={(e) => store.updateDesk((d) => ({ ...d, script: e.target.value, final: false }))}
                  onSelect={(e) => setPicked([e.currentTarget.selectionStart, e.currentTarget.selectionEnd])} />
                <div className="qs-scout__bar">
                  <span className={`qs-scout__count${words < SCOUT_MIN || words > SCOUT_MAX ? ' qs-scout__count--off' : ''}`}>
                    {words} words{words && (words < SCOUT_MIN || words > SCOUT_MAX) ? (words > SCOUT_MAX ? ` · ${(words - SCOUT_MAX).toLocaleString()} over the limit` : ' · aim for 800 to 1,000') : ''}
                  </span>
                  {hasEdits(desk) ? <span className="qs-scout__count">edited by you</span> : null}
                </div>
                {version?.problems.length ? (
                  <>
                    {stale ? <p className="qs-quiethint">Found before your edits, so check whether these still apply:</p> : null}
                    <ul className="qs-scout__problems">{version.problems.map((p) => <li key={p}>{p}</li>)}</ul>
                  </>
                ) : null}

                <div className="qs-scout__bar">
                  <input className="qs-input" value={ask} maxLength={900} disabled={!!busy} aria-label="What to change"
                    placeholder={passage.trim() ? 'What should these lines do?' : 'What should change? e.g. colder, less about work'}
                    onChange={(e) => setAsk(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && ask.trim().length > 1 && !busy) void change(ask.trim()); }} />
                  <Button variant="secondary" disabled={!!busy || ask.trim().length < 2 || !desk.script.trim()} onClick={() => void change(ask.trim())}>
                    {passage.trim() ? 'Rewrite these lines' : 'Revise'}
                  </Button>
                </div>
                <div className="qs-scout__bar">
                  {passage.trim() ? (
                    <span className="qs-scout__count">Only the lines you selected will change ({countWords(passage)} words)</span>
                  ) : (
                    <>
                      <button type="button" className="qs-pill" disabled={!!busy || !desk.research?.evidence.length} onClick={() => void store.differentAngle()}>Different angle</button>
                      {QUICK.map(([label, say]) => (
                        <button key={label} type="button" className="qs-pill" disabled={!!busy || !desk.script.trim()} onClick={() => void change(say)}>{label}</button>
                      ))}
                    </>
                  )}
                </div>

                <div className="qs-scout__bar">
                  {desk.final ? (
                    <>
                      <Button variant="primary" disabled={!!busy} onClick={send}>
                        {confirmSend ? 'Yes, replace it' : 'Make the video'}
                      </Button>
                      <Button variant="secondary" disabled={!!busy} onClick={() => copy(forPromote(desk.title, desk.script))}>{copied ? 'Copied' : 'Copy'}</Button>
                      <Button variant="secondary" disabled={!!busy} onClick={download}>Download</Button>
                      <span className="qs-quiethint">
                        {confirmSend ? 'The video maker already holds a script or scenes. This replaces them.' : 'Final. Editing opens it again.'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Button variant="primary" disabled={!!busy || !!blocked} onClick={finalize}>Finalize</Button>
                      <span className="qs-quiethint">{blocked || 'Read it once out loud first. The checks can’t judge whether it’s true.'}</span>
                    </>
                  )}
                </div>
                {sendFailed ? <p className="qs-note" role="alert">This browser wouldn’t hand the script over. Copy it and paste it into the video maker.</p> : null}
              </>
            ) : (
              <p className="qs-quiethint">{busy ? 'Your draft will appear here.' : 'The research is in, but there is no draft yet.'}</p>
            )}
            {!busy && desk.research && !desk.versions.length ? (
              <Button variant="primary" onClick={() => void store.differentAngle()}>Write the draft</Button>
            ) : null}

            <details style={{ marginTop: 'var(--space-8)' }}>
              <summary className="qs-quiethint" style={{ cursor: 'pointer' }}>House style (optional)</summary>
              <textarea className="qs-input" rows={5} maxLength={6000} value={desk.houseStyle} aria-label="House style"
                style={{ marginTop: 'var(--space-3)', fontSize: '1rem' }}
                placeholder="Anything every script should follow. Used from the next draft on."
                onChange={(e) => store.updateDesk((d) => ({ ...d, houseStyle: e.target.value }))} />
              {earlier && !desk.houseStyle ? (
                <button type="button" className="qs-payoff__again" onClick={() => store.updateDesk((d) => ({ ...d, houseStyle: earlier.slice(0, 6000) }))}>
                  Bring in my old Scout prompt
                </button>
              ) : null}
            </details>
          </div>

          <aside className="qs-scout__side" aria-label="Research and versions">
            {desk.versions.length > 1 ? (
              <section>
                <h3>Versions</h3>
                <ul className="qs-scout__list" style={{ maxHeight: '24vh' }}>
                  {[...desk.versions].reverse().map((v) => (
                    <li key={v.id}>
                      <button type="button" className="qs-scout__version" disabled={!!busy} aria-current={v.id === desk.current}
                        onClick={() => { store.updateDesk((d) => restore(d, v.id)); setFeeling(store.getState().desk.feeling); }}>
                        {v.label}
                        <span className="qs-scout__meta">{countWords(v.script)} words · {new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {desk.research ? (
              <>
                {trend ? (
                  <section>
                    <h3>Readers this week</h3>
                    <p className="qs-quiethint">
                      {trend.change_pct === 0 ? 'Level with' : `${Math.abs(trend.change_pct)}% ${trend.change_pct > 0 ? 'more' : 'fewer'} than`} last week for{' '}
                      <a href={trend.url} target="_blank" rel="noopener noreferrer">“{trend.article}” on Wikipedia</a> ({trend.this_week.toLocaleString()} reads).
                    </p>
                  </section>
                ) : null}
                {desk.research.terms.length ? (
                  <section>
                    <h3>Words that keep coming up</h3>
                    <p className="qs-quiethint">{desk.research.terms.map((t) => `${t.term} (${t.count})`).join(' · ')}</p>
                  </section>
                ) : null}
                <section>
                  <h3>Posted since {desk.research.since} ({posts.length})</h3>
                  <EvidenceList items={posts} onDrop={busy ? undefined : drop} />
                </section>
                {typed.length ? <section>
                  <h3>Typed into search bars ({typed.length})</h3>
                  <p className="qs-quiethint">What people type. Search engines don’t say when, or how often.</p>
                  <EvidenceList items={typed} onDrop={busy ? undefined : drop} />
                </section> : null}
                <p className="qs-quiethint">
                  Kept {desk.research.evidence.length} of {desk.research.gathered} found.
                  {desk.research.errors.length ? ` Not available this time: ${desk.research.errors.join(', ')}.` : ''}
                </p>
              </>
            ) : null}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
