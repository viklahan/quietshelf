import React from 'react';
import * as api from '../api';
import { Button } from './DesignSystem';
import { Tooltip } from './SharedUi';
import type { TopicStart, WeeklyTopic } from '../scoutDesk';

const PLACES: Record<string, string> = { bluesky: 'Bluesky', blog: 'Personal blog', lemmy: 'Lemmy', mastodon: 'Mastodon' };

function updated(madeAt: number): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const made = new Date(madeAt * 1000);
  const days = Math.round((day(new Date()) - day(made)) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : made.toLocaleDateString([], { month: 'long', day: 'numeric' });
}

/** Beside the topic and, once writing, beside the script. */
export function WayIn({ start }: { start: TopicStart }) {
  return (
    <div className="qs-wayin">
      <h3>A way in <Tooltip text="An idea AI writes each morning from the questions and posts here. Use it, change it or ignore it." /></h3>
      <p className="qs-topics__name">{start.title}</p>
      <p>{start.contradiction}</p>
      <p><b>A moment to open on</b> {start.moment}</p>
      <p><b>The question underneath</b> {start.question}</p>
    </div>
  );
}

/** Five topics, worked out once a day by the server. Nothing to show means nothing shown. */
export function TopicsOfTheWeek({ onWrite, disabled }: { onWrite: (t: WeeklyTopic) => void; disabled: boolean }) {
  const [found, setFound] = React.useState<{ made_at: number | null; looked_at: number; topics: WeeklyTopic[] } | null>(null);
  const [open, setOpen] = React.useState('');

  React.useEffect(() => {
    let here = true;
    api.scoutTopics().then((r) => here && setFound(r)).catch(() => undefined); // the page works without them
    return () => {
      here = false;
    };
  }, []);

  if (!found?.made_at || !found.topics.length) return null;
  const topic = found.topics.find((t) => t.name === open);

  return (
    <section className="qs-topics" aria-label="Topics of the week">
      <h2 className="qs-topics__title">
        This week, people are thinking about
        <Tooltip text={`We count how many people read about ${found.looked_at} human topics on Wikipedia, this week against last. A percentage means a real rise. “Much read” means many readers, but no clear rise.`} />
        <span className="qs-scout__count">Updated {updated(found.made_at)}</span>
      </h2>
      <div className="qs-pills" role="group" aria-label="Topics">
        {found.topics.map((t) => (
          <button key={t.name} type="button" aria-expanded={open === t.name} aria-controls="qs-topic"
            className={`qs-pill${open === t.name ? ' qs-pill--on' : ''}`} onClick={() => setOpen(open === t.name ? '' : t.name)}>
            {t.name} <span className="qs-topics__rise">{t.rising ? `+${t.change_pct}%` : 'Much read'}</span>
          </button>
        ))}
      </div>
      <div id="qs-topic">
        {topic ? (
          <div className="qs-topics__open">
            {topic.start ? <WayIn start={topic.start} /> : null}
            <div className="qs-scout__bar">
              <Button variant="secondary" disabled={disabled} onClick={() => onWrite(topic)}>Write about this</Button>
              <span className="qs-quiethint">
                {topic.readers.toLocaleString()} readers this week, {topic.before.toLocaleString()} last week, for{' '}
                <a href={topic.url} target="_blank" rel="noopener noreferrer">“{topic.article}” on Wikipedia</a>.
              </span>
            </div>
            <div className="qs-topics__cols">
              {topic.questions.length ? (
                <div>
                  <h3>What they ask</h3>
                  <ul>{topic.questions.map((q) => <li key={q}>{q}</li>)}</ul>
                </div>
              ) : null}
              {topic.posts.length ? (
                <div>
                  <h3>What they say <Tooltip text="Up to two public posts, in the writer’s own words. Open goes to the original." /></h3>
                  <ul>
                    {topic.posts.map((p) => (
                      <li key={p.url}>
                        {p.text}
                        <span className="qs-scout__meta">{PLACES[p.source || 'bluesky'] || p.source} · {p.date} · <a href={p.url} target="_blank" rel="noopener noreferrer nofollow">open</a></span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
