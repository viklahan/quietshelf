import React from 'react';
import * as api from '../api';
import { safeHttpUrl } from '../safeUrl';
import { Backdrop } from './Backdrop';
import { Button, Icon } from './DesignSystem';
import { Tooltip } from './SharedUi';
import { findTopics, type LibraryTopic, type TopicNote, type TopicStart, type WeeklyTopic } from '../scoutDesk';
import type { FootageClip } from '../types';

export const PLACES: Record<string, string> = { bluesky: 'Bluesky', blog: 'Personal blog', lemmy: 'Lemmy', mastodon: 'Mastodon' };

function updated(madeAt: number): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const made = new Date(madeAt * 1000);
  const days = Math.round((day(new Date()) - day(made)) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : made.toLocaleDateString([], { month: 'long', day: 'numeric' });
}

/** Plays here when pressed: nothing is fetched from Pexels but the picture until then. */
function Clip({ clip }: { clip: FootageClip }) {
  const [playing, setPlaying] = React.useState(false);
  const name = clip.title || 'clip';
  return (
    <span className="qs-footage__card">
      <button type="button" className="qs-footage__frame" aria-label={`${playing ? 'Stop' : 'Play'}: ${name}`} onClick={() => setPlaying(!playing)}>
        {playing
          ? <video src={safeHttpUrl(clip.preview_url || clip.video_url) || undefined} poster={safeHttpUrl(clip.thumb_url) || undefined} autoPlay muted loop playsInline />
          : <img src={safeHttpUrl(clip.thumb_url) || undefined} alt={name} loading="lazy" />}
        <span className="qs-footage__len">0:{String(Math.round(clip.duration)).padStart(2, '0')}</span>
      </button>
      <a className="qs-footage__by" href={safeHttpUrl(clip.url) || undefined} target="_blank" rel="noreferrer">{clip.photographer} ↗</a>
    </span>
  );
}

/** Beside the topic and, once writing, beside the script. Children go between the idea and its clips. */
export function WayIn({ start, children }: { start: TopicStart; children?: React.ReactNode }) {
  return (
    <div className="qs-wayin">
      <h3>A way in <Tooltip text="An idea AI writes from the questions and posts here. Use it, change it or ignore it." /></h3>
      <p className="qs-topics__name">{start.title}</p>
      <p>{start.contradiction}</p>
      <p><b>A moment to open on</b> {start.moment}</p>
      <p><b>The question underneath</b> {start.question}</p>
      {children}
      {start.clips?.length ? (
        <>
          <h3 className="qs-wayin__clips">Clips to go with it <Tooltip text="Free videos from Pexels that suit this idea. Press one to play it. The name opens it on Pexels. When you make the video, Promote finds clips for every scene." /></h3>
          <div className="qs-footage__grid">{start.clips.map((c) => <Clip key={c.id} clip={c} />)}</div>
        </>
      ) : null}
    </div>
  );
}

/** What people ask and say: open where there is room, folded on a phone. */
function Heard({ questions, posts }: Pick<WeeklyTopic, 'questions' | 'posts'>) {
  const [roomy] = React.useState(() => window.matchMedia('(min-width: 700px)').matches);
  return (
    <div className="qs-topics__cols">
      {questions.length ? (
        <details open={roomy}>
          <summary><h3>What they ask</h3></summary>
          <ul>{questions.map((q) => <li key={q}>{q}</li>)}</ul>
        </details>
      ) : null}
      {posts.length ? (
        <details open={roomy}>
          <summary>
            <h3>What they say</h3>{' '}
            {/* Without this, asking what it means would also fold it. */}
            <span onClick={(e) => e.preventDefault()}><Tooltip text="Up to two public posts, in the writer’s own words. Open goes to the original." /></span>
          </summary>
          <ul>
            {posts.map((p) => (
              <li key={p.url}>
                {p.text}
                <span className="qs-scout__meta">{PLACES[p.source || 'bluesky'] || p.source} · {p.date} · <a href={p.url} target="_blank" rel="noopener noreferrer nofollow">open</a></span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function FromLibrary({ name, disabled, onWrite }: { name: string; disabled: boolean; onWrite: (t: TopicNote) => void }) {
  const [topic, setTopic] = React.useState<LibraryTopic | null>(null);
  const [error, setError] = React.useState('');
  const [at, setAt] = React.useState(0);

  React.useEffect(() => {
    let here = true;
    setTopic(null);
    setError('');
    setAt(0);
    api.scoutLibraryTopic(name).then((t) => here && setTopic(t))
      .catch((e) => here && setError(e instanceof Error ? e.message : 'Could not open that topic just now.'));
    return () => {
      here = false;
    };
  }, [name]);

  if (!topic) return <p className="qs-quiethint" role="status">{error || 'Opening…'}</p>;
  const start = topic.ways[at];
  return (
    <div className="qs-topics__open qs-backed">
      <Backdrop clip={start.clips?.[0]} feeling={name} />
      <WayIn key={start.title} start={start}>
        <div className="qs-scout__bar">
          <Button variant="secondary" disabled={disabled} onClick={() => onWrite({ name, questions: topic.questions, start })}>Write about this</Button>
          {topic.ways.length > 1 ? (
            <button type="button" className="qs-payoff__again" onClick={() => setAt((at + 1) % topic.ways.length)}>
              <Icon name="rotate-ccw" size={13} /> Another way in ({at + 1} of {topic.ways.length})
            </button>
          ) : null}
        </div>
      </WayIn>
      <Heard questions={topic.questions} posts={topic.posts} />
    </div>
  );
}

/** Five topics worked out once a day, then a search over every topic with an idea ready. Nothing to show means nothing shown. */
export function TopicsOfTheWeek({ onWrite, disabled }: { onWrite: (t: TopicNote) => void; disabled: boolean }) {
  const [found, setFound] = React.useState<{ made_at: number | null; looked_at: number; topics: WeeklyTopic[] } | null>(null);
  const [library, setLibrary] = React.useState<{ name: string; phrases: string[] }[]>([]);
  const [typed, setTyped] = React.useState('');
  const [open, setOpen] = React.useState('');

  React.useEffect(() => {
    let here = true;
    api.scoutTopics().then((r) => here && setFound(r)).catch(() => undefined); // the page works without them
    api.scoutLibrary().then((r) => here && setLibrary(r)).catch(() => undefined);
    return () => {
      here = false;
    };
  }, []);

  const week = found?.made_at ? found.topics : [];
  const topic = week.find((t) => t.name === open);
  const more = library.filter((t) => !week.some((w) => w.name === t.name));
  const shown = findTopics(more, typed);
  const above = typed.trim() ? findTopics(week.map((w) => ({ name: w.name, phrases: library.find((t) => t.name === w.name)?.phrases || [] })), typed) : [];
  const write = (t: TopicNote, where: 'week' | 'library') => {
    api.countPick(t.name, where);
    onWrite(t);
  };
  const pill = (name: string, panel: string, extra?: React.ReactNode) => (
    <button key={name} type="button" aria-expanded={open === name} aria-controls={panel}
      className={`qs-pill${open === name ? ' qs-pill--on' : ''}`} onClick={() => setOpen(open === name ? '' : name)}>
      {name}{extra}
    </button>
  );

  return (
    <>
      {found?.made_at && week.length ? (
        <section className="qs-topics" aria-label="Topics of the week">
          <h2 className="qs-topics__title">
            This week, people are thinking about
            <Tooltip text={`We compare Wikipedia page views for ${found.looked_at} human topics, this week against last. A percentage means a real rise. “Much read” means many views, but no clear rise.`} />
            <span className="qs-scout__count">Once a day · updated {updated(found.made_at)}</span>
          </h2>
          <div className="qs-pills" role="group" aria-label="Topics">
            {week.map((t) => pill(t.name, 'qs-topic', <> <span className="qs-topics__rise">{t.rising ? `+${t.change_pct}%` : 'Much read'}</span></>))}
          </div>
          <div id="qs-topic">
            {topic ? (
              <div className="qs-topics__open qs-backed">
                <Backdrop clip={topic.start?.clips?.[0]} feeling={topic.name} />
                {topic.start ? (
                  <WayIn start={topic.start}>
                    <WriteBar topic={topic} disabled={disabled} onWrite={() => write(topic, 'week')} />
                  </WayIn>
                ) : <WriteBar topic={topic} disabled={disabled} onWrite={() => write(topic, 'week')} />}
                <Heard questions={topic.questions} posts={topic.posts} />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      {more.length ? (
        <section className="qs-topics" aria-label="More topics">
          <h2 className="qs-topics__title">
            Or find what you want to write about
            <Tooltip text="More topics, each with an idea ready to use. More are added over time. Search by name, or by how people say it." />
            <span className="qs-scout__count">{more.length} more {more.length === 1 ? 'topic' : 'topics'}</span>
          </h2>
          {more.length > 8 ? (
            <input type="search" className="qs-input qs-topics__find" aria-label="Find a topic" placeholder="Jealousy, growing up, no one to call…"
              value={typed} onChange={(e) => setTyped(e.target.value)} />
          ) : null}
          <div className="qs-pills" role="group" aria-label="More topics">{shown.map((t) => pill(t.name, 'qs-more-topic'))}</div>
          {above.length ? (
            <p className="qs-quiethint" role="status">
              {above.map((t) => t.name).join(', ')} {above.length === 1 ? 'is' : 'are'} in this week’s list, above.
            </p>
          ) : null}
          {!shown.length && !above.length ? <p className="qs-quiethint" role="status">Nothing on that yet. You can still write about it in the box below.</p> : null}
          <div id="qs-more-topic">
            {shown.some((t) => t.name === open) ? <FromLibrary name={open} disabled={disabled} onWrite={(t) => write(t, 'library')} /> : null}
          </div>
        </section>
      ) : null}
    </>
  );
}

function WriteBar({ topic, disabled, onWrite }: { topic: WeeklyTopic; disabled: boolean; onWrite: () => void }) {
  return (
    <div className="qs-scout__bar">
      <Button variant="secondary" disabled={disabled} onClick={onWrite}>Write about this</Button>
      <span className="qs-quiethint">
        {topic.readers.toLocaleString()} views this week, {topic.before.toLocaleString()} last week, for{' '}
        <a href={topic.url} target="_blank" rel="noopener noreferrer">“{topic.article}” on Wikipedia</a>.
      </span>
    </div>
  );
}
