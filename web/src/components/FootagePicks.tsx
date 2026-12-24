import React from 'react';
import * as api from '../api';
import { safeHttpUrl } from '../safeUrl';
import { cacheKey, getClips, putClips, whenReady } from '../make/footageCache';
import type { FootageClip } from '../types';
import { Icon } from './DesignSystem';
import { Flame } from './SharedUi';

const SHOWN = 3;
const TYPING_PAUSE_MS = 600;

function clipLength(s: number): string {
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
}

/** Pexels clips for one scene, three at a time. Searches only once the scene
 *  scrolls near view: a long script has dozens of scenes and Pexels' hourly
 *  allowance is shared by every visitor. */
export function FootagePicks({
  term,
  orientation,
  maxSeconds,
  searchUrl,
  selected,
  onPick,
}: {
  term: string;
  orientation: string;
  maxSeconds: number; // 0: any length
  searchUrl: string;
  selected?: FootageClip;
  onPick?: (clip: FootageClip | null) => void; // absent: browsing only
}) {
  const query = term.trim();
  const boxRef = React.useRef<HTMLDivElement | null>(null);
  const requestRef = React.useRef(0);
  const [near, setNear] = React.useState(false);
  const [clips, setClips] = React.useState<FootageClip[]>([]);
  const [start, setStart] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [busy, setBusy] = React.useState(true);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    const el = boxRef.current;
    if (!el || near) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '300px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  async function load(nextPage: number, have: FootageClip[]) {
    const id = ++requestRef.current;
    const key = cacheKey(query, orientation, nextPage, maxSeconds);
    setError('');
    try {
      // A prefetch for this page may already be on its way: ride it, don't search twice.
      const pending = whenReady(key);
      if (pending) {
        setBusy(true);
        await pending;
        if (id !== requestRef.current) return;
      }
      let res = getClips(key);
      if (!res) {
        setBusy(true);
        res = await api.promoteFootage({ term: query, orientation, page: nextPage, max_seconds: maxSeconds });
        putClips(key, res);
      }
      if (id !== requestRef.current) return;
      const seen = new Set(have.map((c) => c.id));
      const fresh = res.clips.filter((c) => !seen.has(c.id));
      setClips([...have, ...fresh]);
      setPage(nextPage);
      setHasMore(res.has_more);
      // Nothing new on that page: go round to the first clips again.
      setStart(fresh.length ? have.length : 0);
    } catch (err) {
      if (id !== requestRef.current) return;
      setError(err instanceof Error ? err.message : 'Couldn’t load clips just now.');
    } finally {
      if (id === requestRef.current) setBusy(false);
    }
  }

  const firstRef = React.useRef(true);
  React.useEffect(() => {
    if (!near) return undefined;
    requestRef.current += 1; // drop any answer still coming for the old term
    setClips([]);
    setStart(0);
    setPage(0);
    setHasMore(false);
    setError('');
    if (!query) {
      setBusy(false);
      return undefined;
    }
    setBusy(true);
    const k1 = cacheKey(query, orientation, 1, maxSeconds);
    const cached = !!getClips(k1) || !!whenReady(k1);
    const wait = firstRef.current || cached ? 0 : TYPING_PAUSE_MS;
    const timer = setTimeout(() => {
      firstRef.current = false;
      void load(1, []);
    }, wait);
    return () => {
      clearTimeout(timer);
      requestRef.current += 1;
    };
  }, [near, query, orientation, maxSeconds]);

  function next() {
    const at = start + SHOWN;
    if (at < clips.length) setStart(at);
    else if (hasMore) void load(page + 1, clips);
    else setStart(0);
  }

  const shown = clips.slice(start, start + SHOWN);

  return (
    <div className="qs-footage" ref={boxRef}>
      {selected && !shown.some((c) => c.id === selected.id) ? (
        <p className="qs-footage__chosen">
          <img src={safeHttpUrl(selected.thumb_url) || undefined} alt="" />
          <span>Chosen: {selected.title || selected.photographer}</span>
          {onPick ? (
            <button type="button" className="qs-payoff__again" onClick={() => onPick(null)}>
              Remove
            </button>
          ) : null}
        </p>
      ) : null}
      {query && !error ? (
        <p className="qs-footage__for" role="status">
          {busy ? <Flame /> : null}
          {busy ? 'Finding clips for' : 'Clips for'} “{query}”
        </p>
      ) : null}
      {error ? (
        <p className="qs-quiethint" role="status">
          {error}
        </p>
      ) : null}
      {!busy && !error && query && !clips.length ? (
        <p className="qs-quiethint" role="status">
          Pexels has no clips{maxSeconds ? ` of ${maxSeconds} seconds or less` : ''} for “{query}”. Try another search above, or
          edit this one.
        </p>
      ) : null}
      {busy || shown.length ? (
        <div className="qs-footage__grid" aria-busy={busy ? 'true' : 'false'}>
          {busy
            ? Array.from({ length: SHOWN }, (_, i) => (
                <span key={i} className="qs-footage__card qs-footage__card--wait" aria-hidden="true">
                  <span className="qs-footage__frame qs-clipshimmer" />
                </span>
              ))
            : shown.map((c) => (
                <span
                  key={c.id}
                  className={`qs-footage__card${selected?.id === c.id ? ' qs-footage__card--on' : ''}`}
                  title={c.title}
                >
                  <button
                    type="button"
                    className="qs-footage__frame"
                    disabled={!onPick}
                    aria-pressed={selected?.id === c.id}
                    aria-label={`Use clip: ${c.title || query}`}
                    onClick={() => onPick?.(selected?.id === c.id ? null : c)}
                  >
                    <img src={safeHttpUrl(c.thumb_url) || undefined} alt={c.title || query} loading="lazy" />
                    <span className="qs-footage__len">{clipLength(c.duration)}</span>
                    {selected?.id === c.id ? (
                      <span className="qs-footage__tick" aria-hidden="true">
                        <Icon name="check" size={13} strokeWidth={3} />
                      </span>
                    ) : null}
                  </button>
                  <a
                    className="qs-footage__by"
                    href={safeHttpUrl(c.url) || undefined}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {c.photographer} ↗
                  </a>
                </span>
              ))}
        </div>
      ) : null}
      <div className="qs-footage__row">
        {error ? (
          <button type="button" className="qs-payoff__again" disabled={busy} onClick={() => void load(page + 1, clips)}>
            <Icon name="rotate-ccw" size={13} />
            Try again
          </button>
        ) : clips.length > SHOWN || hasMore ? (
          <button type="button" className="qs-payoff__again" disabled={busy} onClick={next}>
            <Icon name="rotate-ccw" size={13} />
            More clips
          </button>
        ) : null}
        <a className="qs-casting__link" href={searchUrl} target="_blank" rel="noreferrer">
          Videos from Pexels ↗
        </a>
      </div>
    </div>
  );
}
