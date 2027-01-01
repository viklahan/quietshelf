import React from 'react';
import { Button, Icon } from '../components/DesignSystem';
import { ScriptDrop } from '../components/ScriptDrop';
import { Backdrop } from '../components/Backdrop';
import { MoodNow } from '../components/MoodNow';
import { TopicsOfTheWeek, WayIn } from '../components/TopicsOfTheWeek';
import { BusyLantern, ReadyNote, Tooltip, useCopied } from '../components/SharedUi';
import {
  countWords, currentVersion, feelingOf, withTitle, hasEdits, makeHasWork,
  importScript, markFinal, MAX_VERSIONS, otherAngles, restore, startOwn, sendBlock, sendToMake, SCOUT_MAX, SCOUT_MIN, SHOW_RESEARCH, type ScoutEvidence,
} from '../scoutDesk';
import * as store from '../scoutStore';
import type { TopicNote } from '../scoutDesk';
import type { TabId } from '../types';

const FEELINGS = ['Trust', 'Loss', 'Faith', 'Hope', 'Sadness', 'Joy', 'Anger'];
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
  // A pick shows at once, and settles on whatever the desk really holds.
  React.useEffect(() => setFeeling(desk.feeling), [desk.feeling, desk.current, error]);
  const scriptRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [confirmSend, setConfirmSend] = React.useState(false);
  const [sendFailed, setSendFailed] = React.useState(false);
  const [copied, copy, copyFailed] = useCopied();
  const version = currentVersion(desk);
  const others = otherAngles(desk);
  const words = countWords(desk.script);
  const blocked = sendBlock(desk.script);
  const stale = hasEdits(desk) || !!version?.stale;
  const posts = desk.research?.evidence.filter((e) => e.date) || [];
  const typed = desk.research?.evidence.filter((e) => !e.date) || [];
  const trend = desk.research?.trend;
  const beside = !!desk.topic || desk.versions.length > (desk.current ? 1 : 0) || (SHOW_RESEARCH && !!desk.research);

  React.useEffect(() => {
    setConfirmSend(false);
  }, [desk.current, desk.script]);

  React.useEffect(store.sawDone, [done]);

  function pick(f: string) {
    setFeeling(f);
    void store.openFeeling(f);
  }

  function writeAbout(t: TopicNote) {
    store.updateDesk((d) => startOwn(d, t));
    window.requestAnimationFrame(() => {
      scriptRef.current?.scrollIntoView({ block: 'center' });
      scriptRef.current?.focus({ preventScroll: true });
    });
  }

  function go() {
    const f = feeling.trim();
    if (f) void store.start(f);
  }

  function drop(id: number) {
    store.updateDesk((d) => d.research
      ? { ...d, research: { ...d.research, evidence: d.research.evidence.filter((e) => e.id !== id) } }
      : d);
  }

  function send() {
    if (!confirmSend && makeHasWork(window.localStorage)) {
      setConfirmSend(true);
      return;
    }
    if (!sendToMake(desk.title, desk.script, window.localStorage)) {
      setSendFailed(true);
      return;
    }
    store.updateDesk(markFinal);
    onNavigate('promote');
  }

  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([withTitle(desk.title, desk.script)], { type: 'text/plain' }));
    a.download = `${(desk.title || 'scout-script').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="qs-page qs-page--desk">
      <p className="qs-lead">Find what matters this week. Leave with a script.</p>

      <MoodNow disabled={!!busy} onWrite={writeAbout} />
      <TopicsOfTheWeek disabled={!!busy} onWrite={writeAbout} />

      <h2 className="qs-topics__title">Or start from a feeling</h2>
      <div className="qs-pills" role="group" aria-label="Feelings">
        {FEELINGS.map((f) => (
          <button key={f} type="button" disabled={!!busy} aria-pressed={feeling === f && !desk.topic}
            className={`qs-pill${feeling === f && !desk.topic ? ' qs-pill--on' : ''}`} onClick={() => pick(f)}>{f}</button>
        ))}
      </div>
      <p className="qs-quiethint">Each one opens a finished script. The original stays locked; change your copy any way you like.</p>
      {SHOW_RESEARCH ? (
      <div className="qs-scout__start">
        <input className="qs-input" value={feeling} maxLength={60} disabled={!!busy} aria-label="A feeling"
          placeholder="or type your own" onChange={(e) => setFeeling(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !busy) go(); }} />
        <Button variant={desk.script ? 'secondary' : 'primary'} disabled={!!busy || !feeling.trim()} onClick={go}>
          Research and write
        </Button>
      </div>
      ) : null}
      {busy ? (
        <BusyLantern message={busy} since={since} done={steps} note="This can take five minutes or so. Keep this tab open; the rest of the site still works." />
      ) : SHOW_RESEARCH ? (
      <p className="qs-quiethint">
        {(desk.script ? `A new run adds a version. Scout keeps your last ${MAX_VERSIONS}.` : 'Scout reads a week of public posts and what people type into search bars, then drafts 800 to 1,000 words. It takes one to three minutes.')}
      </p>
      ) : null}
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

        <div className={`qs-scout__desk${beside ? '' : ' qs-scout__desk--solo'}`}>
          <div className="qs-backed">
            <Backdrop feeling={desk.topic?.name || feeling} />
              <>
                {version?.angle ? <p className="qs-scout__angle">The angle: {version.angle.contradiction}{version.angle.why ? <span className="qs-scout__meta">Why: {version.angle.why}</span> : null}</p> : null}
                {SHOW_RESEARCH && others.length ? (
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
                <textarea ref={scriptRef} className={`qs-input qs-scout__script${desk.final ? ' qs-scout__script--final' : ''}`} value={desk.script}
                  readOnly={!!busy} aria-label="Script" placeholder="Write or paste your script here, up to 1,000 words." spellCheck
                  onChange={(e) => store.updateDesk((d) => ({ ...d, script: e.target.value, final: false }))} />
                <div className="qs-scout__bar">
                  <span className={`qs-scout__count${words < SCOUT_MIN || words > SCOUT_MAX ? ' qs-scout__count--off' : ''}`}>
                    {words} words{words && (words < SCOUT_MIN || words > SCOUT_MAX) ? (words > SCOUT_MAX ? ` · ${(words - SCOUT_MAX).toLocaleString()} over the limit` : ' · aim for 800 to 1,000') : ''}
                  </span>
                  <Tooltip text="Create video takes 100 to 1,000 words. Copy and Download (a text file) work at any length and include the title, which isn’t counted." />
                  {version && hasEdits(desk) ? <span className="qs-scout__count">edited by you</span> : null}
                </div>
                {version?.problems.length ? (
                  <>
                    {stale ? <p className="qs-quiethint">Found before your edits, so check whether these still apply:</p> : null}
                    <ul className="qs-scout__problems">{version.problems.map((p) => <li key={p}>{p}</li>)}</ul>
                  </>
                ) : null}

                <div className="qs-scout__bar">
                  <Button variant="primary" disabled={!!busy || !!blocked} onClick={send}>
                    {confirmSend ? 'Yes, replace it' : 'Create video'}
                  </Button>
                  <Button variant="secondary" disabled={!!busy || !desk.script.trim()} onClick={() => copy(withTitle(desk.title, desk.script))}>{copied ? 'Copied' : copyFailed ? 'Couldn’t copy' : 'Copy'}</Button>
                  <Button variant="secondary" disabled={!!busy || !desk.script.trim()} onClick={download}>Download</Button>
                  {desk.script.trim() || desk.title.trim() || desk.topic ? <Button variant="secondary" disabled={!!busy} onClick={() => { setFeeling(''); store.updateDesk((d) => startOwn(d)); }}>New script</Button> : null}
                  <span className="qs-quiethint" role="status">
                    {(desk.script.trim() && blocked) || (confirmSend ? 'Promote already holds a script or scenes. This replaces them.' : desk.script.trim() ? 'Read it once out loud first.' : '')}
                  </span>
                </div>
                {sendFailed ? <p className="qs-note" role="alert">This browser wouldn’t hand the script over. Copy it and paste it into Promote.</p> : null}
                <ScriptDrop disabled={!!busy} onText={(text, _count, name) => {
                  if (!text.trim()) return 'There were no words in that file.';
                  store.updateDesk((d) => importScript(d, text.trim(), name));
                }} />
              </>
            {SHOW_RESEARCH && !busy && desk.research && !desk.versions.length ? (
              <Button variant="primary" onClick={() => void store.differentAngle()}>Write the draft</Button>
            ) : null}

          </div>

          {beside ? <aside className="qs-scout__side" aria-label="Topic and versions">
            {desk.topic ? (
              <section>
                <h3>You are writing about</h3>
                <p className="qs-topics__name">{desk.topic.name}</p>
                {desk.topic.start ? <WayIn start={desk.topic.start} /> : null}
                <ul className="qs-topics__asks">{desk.topic.questions.map((q) => <li key={q}>{q}</li>)}</ul>
              </section>
            ) : null}
            {desk.versions.length > (desk.current ? 1 : 0) ? (
              <section>
                <h3>Versions <Tooltip text={`Every script you open and every change you make before switching. Click one to go back to it. The last ${MAX_VERSIONS} are kept, in this browser only.`} /></h3>
                <ul className="qs-scout__list" style={{ maxHeight: '24vh' }}>
                  {[...desk.versions].reverse().map((v) => (
                    <li key={v.id}>
                      <button type="button" className="qs-scout__version" disabled={!!busy} aria-current={v.id === desk.current}
                        onClick={() => store.updateDesk((d) => restore(d, v.id))}>
                        {v.label}
                        <span className="qs-scout__meta">{feelingOf(v) && !v.label.startsWith(`${feelingOf(v)}:`) ? `${feelingOf(v)} · ` : ''}{countWords(v.script)} words · {new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {SHOW_RESEARCH && desk.research ? (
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
          </aside> : null}
        </div>
    </div>
  );
}
