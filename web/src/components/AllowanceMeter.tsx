import React from 'react';
import * as api from '../api';
import { SHOW_RESEARCH } from '../scoutDesk';

const YOURS: Record<api.Allowance['yours'][number]['id'], string> = {
  tools: 'Runs of Blurb, Promote and Story Map',
  clips: 'Clip searches',
  drafts: 'New Scout scripts',
  revisions: 'Scout revisions',
};
const LOW = 0.15;
const REFRESH_MS = 60_000;

const num = (n: number) => n.toLocaleString('en-US');

function ago(seconds: number): string {
  const m = Math.floor((Date.now() / 1000 - seconds) / 60);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ago`;
}

function when(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function Meter({ name, detail, left, limit, value, note }: {
  name: string;
  detail?: string;
  left: number | null;
  limit: number | null;
  value: string;
  note?: string;
}) {
  const share = left === 0 ? 0 : left !== null && limit ? left / limit : null;
  const state = share === null ? '' : share === 0 ? ' qs-left--out' : share < LOW ? ' qs-left--low' : '';
  return (
    <li className={`qs-left${state}`}>
      <div className="qs-left__row">
        <span>
          <strong>{name}</strong>
          {detail ? <span className="qs-left__for"> · {detail}</span> : null}
        </span>
        <span className="qs-left__value">{value}</span>
      </div>
      {share !== null ? (
        <div
          className="qs-left__track"
          role="meter"
          aria-label={`${name}${detail ? `, ${detail}` : ''}: calls left`}
          aria-valuemin={0}
          aria-valuemax={limit || 1}
          aria-valuenow={left || 0}
          aria-valuetext={value}
        >
          <span style={{ width: `${share * 100}%` }} />
        </div>
      ) : null}
      {note ? <p className="qs-left__note">{note}</p> : null}
    </li>
  );
}

const left = (n: number, of: number, period: string) =>
  `${num(n)} of ${num(of)} left ${period === 'day' ? 'today' : `this ${period}`}`;

function serviceRow(s: api.AllowanceService) {
  const base = { name: s.name, detail: s.used_for, left: s.left, limit: s.limit };
  if (s.left === 0)
    return { ...base, value: 'Used up', note: s.resets_at ? `Starts again ${when(s.resets_at)}.` : undefined };
  if (s.left !== null && s.limit)
    return {
      ...base,
      value: left(s.left, s.limit, s.period),
      note: `${s.name} told us ${ago(s.as_of || 0)}.${s.resets_at ? ` Starts again ${when(s.resets_at)}.` : ''}`,
    };
  if (s.calls !== null)
    return {
      ...base,
      value: `${num(s.calls)} ${s.calls === 1 ? 'call' : 'calls'} made`,
    };
  return { ...base, value: 'Not known yet', note: `${s.name} tells us each time it’s used, and it hasn’t been used lately.` };
}

/** What is left before a limit, shown only as far as anyone actually knows it. */
export function AllowanceMeter() {
  const [data, setData] = React.useState<api.Allowance | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let gone = false;
    const load = () => {
      if (document.hidden) return;
      api
        .allowance()
        .then((d) => {
          if (gone) return;
          setData(d);
          setFailed(false);
        })
        .catch(() => {
          if (!gone) setFailed(true);
        });
    };
    load();
    const id = window.setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      gone = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  return (
    <section className="qs-allowance" data-tour="allowance" aria-labelledby="qs-allowance-title">
      <h2 id="qs-allowance-title" className="qs-lead">
        How much is left
      </h2>
      {failed ? <p className="qs-quiethint">Couldn’t check just now. It will try again in a minute.</p> : null}
      {data ? (
        <div className="qs-allowance__cols">
          <div>
            <h3 className="qs-kicker">For you</h3>
            <ul>
              {data.yours.filter((y) => SHOW_RESEARCH || (y.id !== 'drafts' && y.id !== 'revisions')).map((y) => (
                <Meter
                  key={y.id}
                  name={YOURS[y.id]}
                  left={y.left}
                  limit={y.limit}
                  value={left(y.left, y.limit, y.period)}
                />
              ))}
            </ul>
          </div>
          <div>
            <h3 className="qs-kicker">For the whole site</h3>
            <ul>
              {data.services.map((s) => (
                <Meter key={s.id} {...serviceRow(s)} />
              ))}
            </ul>
            {data.services.some((s) => s.calls !== null) ? (
              <p className="qs-left__note">
                Google doesn’t say how many Gemini calls are left, so those are counted from {when(data.since)}. If a
                day’s run out, it shows here.
              </p>
            ) : null}
          </div>
        </div>
      ) : failed ? null : (
        <p className="qs-quiethint">Checking…</p>
      )}
      <p className="qs-quiethint">
        Looking here uses nothing up, and neither do Format, Scout’s scripts or recording a voice.
      </p>
    </section>
  );
}
