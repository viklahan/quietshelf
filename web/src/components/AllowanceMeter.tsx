import React from 'react';
import * as api from '../api';
import { SHOW_RESEARCH } from '../scoutDesk';
import { Flame, Tooltip } from './SharedUi';

const YOURS: Record<api.Allowance['yours'][number]['id'], { name: string; detail: string }> = {
  tools: { name: 'Studio runs', detail: 'Each run of Blurb, Promote or Story Map uses one.' },
  clips: { name: 'Clip searches', detail: 'Each search for video clips in Promote uses one.' },
  drafts: { name: 'New scripts', detail: 'Each new script Scout writes uses one.' },
  revisions: { name: 'Script changes', detail: 'Each change you ask Scout to make uses one.' },
};
const LOW = 0.15;
const REFRESH_MS = 60_000;

const num = (n: number) => n.toLocaleString('en-US');
/** Big numbers, shortened. Always rounded down: never show more than is left. */
const short = (n: number) => (n < 10_000 ? num(n) : `${num(Math.floor(n / 100) / 10)}K`);
const span = (period: string) => (period === 'day' ? 'today' : `this ${period}`);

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

interface CandleProps {
  name: string;
  detail: string; // the exact words, behind the ?
  left: number | null; // null = nobody has told us
  limit: number | null;
  figure: string;
  unit: string;
}

/** One quota as a candle: the wax is what is left, the outline is a full one. */
function Candle({ name, detail, left, limit, figure, unit }: CandleProps) {
  const share = left === 0 ? 0 : left !== null && limit ? Math.min(1, left / limit) : null;
  const state = share === null ? 'unknown' : share === 0 ? 'out' : share < LOW ? 'low' : 'ok';
  return (
    <li className={`qs-candle qs-candle--${state}`}>
      <div
        className="qs-candle__stand"
        {...(share === null
          ? { 'aria-hidden': true }
          : {
              role: 'meter',
              'aria-label': `${name}: what is left`,
              'aria-valuemin': 0,
              'aria-valuemax': limit || 1,
              'aria-valuenow': left || 0,
              'aria-valuetext': `${figure} ${unit}`,
            })}
      >
        <span className="qs-candle__full">{share === null ? '?' : null}</span>
        {share !== null ? (
          <span className="qs-candle__wax" style={{ height: `${share * 100}%` }}>
            <span className="qs-candle__wick">{share > 0 ? <Flame /> : null}</span>
          </span>
        ) : null}
      </div>
      <div className="qs-candle__plank" />
      <p className="qs-candle__name">
        {name} <Tooltip label={`About ${name}`} text={detail} />
      </p>
      <p className="qs-candle__figure">{figure}</p>
      <p className="qs-candle__unit">{unit}</p>
      {state === 'low' ? <p className="qs-candle__state">Running low</p> : null}
    </li>
  );
}

function yourCandle(y: api.Allowance['yours'][number]): CandleProps {
  const { name, detail } = YOURS[y.id];
  return {
    name,
    left: y.left,
    limit: y.limit,
    figure: y.left === 0 ? 'Used up' : short(y.left),
    unit: y.left === 0 ? `more within the ${y.period}` : `of ${short(y.limit)} left ${span(y.period)}`,
    detail: `${detail} You get ${num(y.limit)} ${y.period === 'day' ? 'a day' : 'an hour'}. This one is only yours.`,
  };
}

function serviceCandle(s: api.AllowanceService): CandleProps {
  const base = { name: s.name, left: s.left, limit: s.limit };
  const uses = `Used for ${s.used_for}.`;
  const again = s.resets_at ? ` Starts again ${when(s.resets_at)}.` : '';
  if (s.left === 0)
    return { ...base, figure: 'Used up', unit: s.resets_at ? `until ${when(s.resets_at)}` : span(s.period), detail: uses };
  if (s.left !== null && s.limit)
    return {
      ...base,
      figure: short(s.left),
      unit: `of ${short(s.limit)} left ${span(s.period)}`,
      detail: `${uses} ${num(s.left)} left, as ${s.name} told us ${ago(s.as_of || 0)}.${again}`,
    };
  return {
    ...base,
    figure: 'Not known',
    unit: 'waiting for its next use',
    detail: `${uses} ${s.name} only tells us what is left when it’s used, so this fills in after its next use.`,
  };
}

const isGemini = (s: api.AllowanceService) => s.id.startsWith('gemini:');
const forStudios = (s: api.AllowanceService) => s.used_for.includes('Blurb');
const forIdeas = (s: api.AllowanceService) => s.used_for.includes('morning ideas');
/** While Scout's research is hidden, visitors can't reach the models only it uses. */
const geminiRows = (all: api.AllowanceService[]) => all.filter((s) => isGemini(s) && (SHOW_RESEARCH || forStudios(s) || forIdeas(s)));

/** Gemini's models share one candle: which one answers is no concern of a visitor. */
function geminiCandle(rows: api.AllowanceService[], since: number): CandleProps {
  const calls = rows.reduce((n, r) => n + (r.calls || 0), 0);
  const out = rows.filter((r) => r.left === 0);
  const usedFor = [SHOW_RESEARCH && 'Scout’s scripts', rows.some(forIdeas) && 'Scout’s morning ideas', rows.some(forStudios) && 'Blurb, Promote and Story Map']
    .filter(Boolean)
    .join(', and for ');
  if (out.length === rows.length)
    return serviceCandle({ ...out[0], used_for: usedFor });
  return {
    name: 'Gemini',
    left: null,
    limit: null,
    figure: short(calls),
    unit: `${calls === 1 ? 'call' : 'calls'} made, limit not told`,
    detail: `Used for ${usedFor}. Google doesn’t say how many calls are left, so these are counted from ${when(since)}.${
      out.length ? ' Part of today’s calls are used up.' : ''
    }`,
  };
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
        Call Quotas
      </h2>
      <p className="qs-quiethint">A tall candle means plenty left. A short one is nearly out.</p>
      {failed ? <p className="qs-quiethint">Couldn’t check just now. It will try again in a minute.</p> : null}
      {data ? (
        <div className="qs-candles">
          <div className="qs-candles__group">
            <h3 className="qs-kicker">For you</h3>
            <ul>
              {data.yours
                .filter((y) => SHOW_RESEARCH || (y.id !== 'drafts' && y.id !== 'revisions'))
                .map((y) => (
                  <Candle key={y.id} {...yourCandle(y)} />
                ))}
            </ul>
          </div>
          <div className="qs-candles__group">
            <h3 className="qs-kicker">For the whole site</h3>
            <ul>
              {data.services
                .filter((s) => !isGemini(s))
                .map((s) => (
                  <Candle key={s.id} {...serviceCandle(s)} />
                ))}
              {geminiRows(data.services).length ? (
                <Candle {...geminiCandle(geminiRows(data.services), data.since)} />
              ) : null}
            </ul>
          </div>
        </div>
      ) : failed ? null : (
        <p className="qs-quiethint">Checking…</p>
      )}
      <p className="qs-quiethint">
        Looking here uses nothing up, and neither do Format, Scout’s finished scripts or recording a voice.
      </p>
    </section>
  );
}
