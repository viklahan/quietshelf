import React from 'react';
import * as api from '../api';
import type { TopicNote } from '../scoutDesk';
import { Backdrop } from './Backdrop';
import { Button, Icon } from './DesignSystem';
import { Tooltip } from './SharedUi';
import { PLACES } from './TopicsOfTheWeek';

const POLL_MS = 1000;
const clock = (s: number) => new Date(s * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const when = (s: number) => {
  const d = new Date(s * 1000);
  return d.toDateString() === new Date().toDateString() ? clock(s) : `${d.toLocaleDateString([], { weekday: 'long' })}, ${clock(s)}`;
};

/** What people sound like today, and a button that goes and listens again while you watch. */
export function MoodNow({ onWrite, disabled }: { onWrite: (t: TopicNote) => void; disabled: boolean }) {
  const [now, setNow] = React.useState<api.MoodState | null>(null);
  const [error, setError] = React.useState('');
  const [, tick] = React.useState(0);
  const running = !!now?.running;

  React.useEffect(() => {
    let here = true;
    api.moodNow().then((m) => here && setNow(m)).catch(() => undefined); // the page works without it
    return () => { here = false; };
  }, []);

  // Anyone's reading shows here while it runs, whoever asked for it.
  React.useEffect(() => {
    if (!running) return undefined;
    let here = true;
    const id = window.setInterval(() => {
      api.moodNow().then((m) => here && setNow(m)).catch(() => undefined);
    }, POLL_MS);
    return () => { here = false; window.clearInterval(id); };
  }, [running]);

  // The button comes back by itself when the rest is over.
  const again = now?.again_at || 0;
  React.useEffect(() => {
    const left = again * 1000 - Date.now();
    if (left <= 0) return undefined;
    const id = window.setTimeout(() => tick((n) => n + 1), left + 200);
    return () => window.clearTimeout(id);
  }, [again]);

  if (!now?.on) return null;
  const mood = now.mood;
  const resting = again * 1000 > Date.now();
  const most = Math.max(1, ...(mood?.feelings.map((f) => f.count) || []));
  const update = () => {
    setError('');
    api.moodUpdate().then(setNow).catch((e) => setError(e instanceof Error ? e.message : 'Could not start just now. Try again in a minute.'));
  };

  return (
    <section className="qs-mood qs-backed" aria-label="The mood right now">
      <Backdrop clip={mood?.start.clips?.[0]} feeling={mood?.feelings[0]?.name} />
      <div className="qs-mood__head">
        <h2 className="qs-topics__title">
          The mood right now{mood?.occasion ? `, ${mood.occasion}` : ''}
          <Tooltip text="We never search for a feeling, because then we’d only find what we looked for. We read how people start their sentences, like “today I…”, on Bluesky, Mastodon, blogs and a forum, along with anything they say about the time of year and what’s typed into search boxes. Then we count the feelings that turn up in the posts. AI puts the result into words." />
        </h2>
        <Button variant="secondary" disabled={running || resting} onClick={update}>
          {running ? 'Listening…' : 'Update now'}
        </Button>
      </div>

      {running ? (
        <ol className="qs-mood__steps" role="status">
          {now.steps.map((s, i) => (
            <li key={i} className={s.done ? 'qs-mood__step--done' : ''}>
              <Icon name={s.done ? 'check' : 'sparkles'} size={14} />
              <span>{s.text}{s.done ? '' : '…'}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {error || (now.note && !running) ? (
        <p className="qs-note" role="alert"><Icon name="circle-alert" size={16} /><span>{error || `${now.note}${mood ? ' This is the last reading.' : ''}`}</span></p>
      ) : null}

      {mood ? (
        <div className={running ? 'qs-mood__old' : ''}>
          <p className="qs-mood__title">{mood.title}</p>
          <p className="qs-mood__line">{mood.line}</p>
          <div className="qs-mood__cols">
            <div>
              <h3>Feelings that came up</h3>
              <ul className="qs-mood__felt">
                {mood.feelings.map((f) => (
                  <li key={f.name}>
                    <span>{f.name}</span>
                    <i style={{ width: `${Math.round((f.count / most) * 100)}%` }} aria-hidden="true" />
                    <b>{f.count}</b>
                  </li>
                ))}
              </ul>
              <p className="qs-scout__meta">Posts with words for each, out of {mood.read} written as “I” in the last {mood.days} days.</p>
            </div>
            {mood.posts.length ? (
              <div>
                <h3>In their words</h3>
                <ul>
                  {mood.posts.map((p) => (
                    <li key={p.url}>
                      {p.text}
                      <span className="qs-scout__meta">{PLACES[p.source || 'bluesky'] || p.source} · {p.date} · <a href={p.url} target="_blank" rel="noopener noreferrer nofollow">open</a></span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <div className="qs-scout__bar">
            <Button variant="secondary" disabled={disabled} onClick={() => onWrite({ name: mood.name, questions: mood.questions, start: mood.start })}>Write about this</Button>
            <span className="qs-quiethint">
              Read at {when(mood.made_at)}{mood.before ? `. Before that: “${mood.before.title}”, ${when(mood.before.made_at)}` : ''}.
              {resting && !running ? ` You can update again at ${clock(again)}.` : ''}
            </span>
          </div>
        </div>
      ) : running ? null : <p className="qs-quiethint">Nothing read yet today. Update now takes under a minute, and you can watch what we do.</p>}
    </section>
  );
}
