import React from 'react';
import * as api from '../api';
import { PracticeNotes } from './PracticeNotes';

const REFRESH_MS = 60_000;
const TAB_NAMES: Record<string, string> = {
  home: 'Home', format: 'Format', blurb: 'Blurb', promote: 'Promote', make: 'Make a video',
  storymap: 'Story Map', scout: 'Scout', help: 'Help', about: 'About',
};

const placeOf = (v: api.Visitor) =>
  [v.city, v.region !== v.city ? v.region : '', v.country].filter(Boolean).join(', ') || 'Place unknown';
const time = (s: number) =>
  new Date(s * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Tally({ title, rows, empty }: { title: string; rows: api.Count[]; empty: string }) {
  return (
    <div>
      <h3 className="qs-kicker">{title}</h3>
      {rows.length ? (
        <ul>
          {rows.map((r) => (
            <li key={r.name} className="qs-left__row"><span>{r.name || 'Unknown'}</span><span className="qs-left__value">{r.count}</span></li>
          ))}
        </ul>
      ) : <p className="qs-left__note">{empty}</p>}
    </div>
  );
}

/** Who has been here. Everyone sees that visits are counted; only the owner's code opens the counts. */
export function VisitorPanel() {
  const [code, setCode] = React.useState(api.ownerCode);
  const [typed, setTyped] = React.useState('');
  const [asking, setAsking] = React.useState(false);
  const [data, setData] = React.useState<api.Visits | null>(null);
  const [error, setError] = React.useState('');
  const [said, setSaid] = React.useState<api.Feedback[] | null>(null);

  React.useEffect(() => {
    if (!code) return undefined;
    let gone = false;
    const load = () => {
      if (document.hidden) return;
      api.feedbackReceived(code).then((f) => { if (!gone) setSaid(f); }).catch(() => {});
      api.visits(code).then((d) => {
        if (gone) return;
        api.setOwnerCode(code);
        setData(d);
        setError('');
      }).catch((e: Error & { status?: number }) => {
        if (gone) return;
        setError(e.message);
        if (e.status === 403) {
          api.setOwnerCode('');
          setCode('');
          setData(null);
          setAsking(true);
        }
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
  }, [code]);

  const lock = () => {
    api.setOwnerCode('');
    setCode('');
    setData(null);
    setSaid(null);
    setError('');
    setAsking(false);
  };
  const today = data?.days[data.days.length - 1]?.count ?? 0;
  const week = data?.days.slice(-7).reduce((n, d) => n + d.count, 0) ?? 0;
  const most = Math.max(1, ...(data?.days.map((d) => d.count) ?? []));

  return (
    <section className="qs-allowance qs-visits" aria-labelledby="qs-visits-title">
      <h2 id="qs-visits-title" className="qs-lead">Visits</h2>
      <p className="qs-quiethint">
        This site counts visits: which tools were opened, the rough area, the kind of device and the site you came
        from. The visit counts never include your address or anything you write.
        {!code && !asking ? <> <button type="button" className="qs-visits__link" onClick={() => setAsking(true)}>Owner</button></> : null}
      </p>
      {asking && !code ? (
        <form className="qs-visits__form" onSubmit={(e) => { e.preventDefault(); setError(''); setCode(typed.trim()); setTyped(''); }}>
          <input type="password" className="qs-input" aria-label="Owner code" placeholder="Owner code" autoComplete="current-password" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit" className="qs-btn qs-btn--primary qs-btn--md" disabled={!typed.trim()}>Show visits</button>
        </form>
      ) : null}
      {error ? <p className="qs-quiethint" role="alert">{error}</p> : null}
      {code && !data && !error ? <p className="qs-quiethint">Checking…</p> : null}
      {data ? (
        <>
          <p className="qs-visits__now"><b>{data.now}</b> here now <b>{today}</b> today <b>{week}</b> in 7 days</p>
          <div className="qs-visits__days" role="img" aria-label={`Visitors a day for ${data.days.length} days, ${today} today`}>
            {data.days.map((d) => (
              <span key={d.day} title={`${d.day}: ${d.count}`} style={{ height: d.count ? `${Math.max(6, (d.count / most) * 100)}%` : '2px' }} />
            ))}
          </div>
          <p className="qs-left__note">The last {data.days.length} days, Pacific time. Someone who comes back another day counts again. This browser isn’t counted.</p>
          <div className="qs-allowance__cols">
            <Tally title="Where from" rows={data.countries} empty="Nobody yet." />
            <Tally title="What they opened" rows={data.tabs.map((t) => ({ ...t, name: TAB_NAMES[t.name] || t.name }))} empty="Nothing yet." />
            <Tally title="Sites that sent them" rows={data.sources} empty="None yet: people typed the address or the link didn’t say." />
          </div>
          <h3 className="qs-kicker">Scout’s ideas: Write about this</h3>
          <div className="qs-allowance__cols">
            <Tally title="From the week’s five" rows={data.picks.week} empty="Not pressed yet." />
            <Tally title="From the other topics" rows={data.picks.library} empty="Not pressed yet." />
          </div>
          <p className="qs-left__note">{data.picks.ready} topics have an idea ready.{data.picks.since ? ` Counted since ${time(data.picks.since)}.` : ''}</p>
          <PracticeNotes code={code} />
          {said ? (
            <>
              <h3 className="qs-kicker">What people told you ({said.length})</h3>
              {said.length ? (
                <ul className="qs-visits__recent">
                  {said.map((f, i) => (
                    <li key={`${f.ts}-${i}`}>
                      <p className="qs-visits__said">{f.message}</p>
                      <p className="qs-left__note">{time(Date.parse(f.ts) / 1000)}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="qs-left__note">Nothing yet.</p>}
            </>
          ) : null}
          <h3 className="qs-kicker">Latest visitors</h3>
          {data.recent.length ? (
            <ul className="qs-visits__recent">
              {data.recent.map((v, i) => (
                <li key={`${v.first}-${i}`}>
                  <div className="qs-left__row"><strong>{placeOf(v)}</strong><span className="qs-left__value">{time(v.last)}</span></div>
                  <p className="qs-left__note">{[v.device, v.source && `from ${v.source}`, v.tabs.map((t) => TAB_NAMES[t] || t).join(', ')].filter(Boolean).join(' · ')}</p>
                </li>
              ))}
            </ul>
          ) : <p className="qs-left__note">Nobody else has been here yet.</p>}
          {!data.knows_places ? <p className="qs-quiethint">Places are unknown until the location file is on the server: python tools/geo_update.py</p> : null}
          <p className="qs-left__note">
            Places are a guess from the network, and can be a different city. <a href="https://db-ip.com" target="_blank" rel="noreferrer">IP Geolocation by DB-IP</a>.
            Kept for {data.keep_days} days. <button type="button" className="qs-visits__link" onClick={lock}>Lock</button>
          </p>
        </>
      ) : null}
    </section>
  );
}
