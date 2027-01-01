import React from 'react';
import { Icon, Stamp } from './DesignSystem';
import { withoutPictures } from '../safeUrl';
import type { StoryMapData } from '../types';
import { tipPlace } from '../tipPlace';

export function useKeptDraft(key: string): [string, (next: string) => void] {
  const [value, setValue] = React.useState<string>(() => {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  });
  const set = React.useCallback(
    (next: string) => {
      setValue(next);
      try {
        if (next) localStorage.setItem(key, next);
        else localStorage.removeItem(key);
      } catch {
        /* ignore storage quota errors */
      }
    },
    [key]
  );
  return [value, set];
}

const QS_LAST_MAP_KEY = 'qs.storymap.last';

export function loadLastMap(): StoryMapData | null {
  try {
    const raw = localStorage.getItem(QS_LAST_MAP_KEY);
    if (!raw) return null;
    const m = JSON.parse(raw) as StoryMapData;
    if (!m || !Array.isArray(m.characters) || !m.characters.length) return null;
    return m;
  } catch {
    return null;
  }
}

export function saveLastMap(m: StoryMapData): void {
  try {
    localStorage.setItem(QS_LAST_MAP_KEY, JSON.stringify(withoutPictures(m)));
  } catch {
    /* ignore */
  }
}

export { mapFitsText } from '../grounding';

export function GroundRow({
  map,
  use,
  onChange,
}: {
  map: StoryMapData;
  use: boolean;
  onChange: (next: boolean) => void;
}) {
  const n = (map.characters || []).length;
  return (
    <div className="qs-groundrow">
      <button
        type="button"
        className={`qs-pill${use ? ' qs-pill--on' : ''}`}
        aria-pressed={use}
        onClick={() => onChange(!use)}
      >
        <Icon name="book-open" size={13} /> Ground with your story map · {n}{' '}
        {n === 1 ? 'character' : 'characters'}
      </button>
      {map.fabricated ? <Stamp tone="ember">Imagined</Stamp> : null}
    </div>
  );
}

/** Says "copied" only when it was. The third value is true when the browser refused. */
export function useCopied(timeout = 1600): [boolean, (text: string) => void, boolean] {
  const [state, setState] = React.useState<'' | 'copied' | 'failed'>('');
  const tref = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const copy = React.useCallback(
    (text: string) => {
      const say = (how: 'copied' | 'failed') => {
        setState(how);
        if (tref.current) clearTimeout(tref.current);
        tref.current = setTimeout(() => setState(''), how === 'copied' ? timeout : 4000);
      };
      const write = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'));
      write.then(() => say('copied'), () => say('failed'));
    },
    [timeout]
  );
  React.useEffect(
    () => () => {
      if (tref.current) clearTimeout(tref.current);
    },
    []
  );
  return [state === 'copied', copy, state === 'failed'];
}

export function CopyButton({
  text,
  label = 'Copy',
  ariaLabel,
}: {
  text: string;
  label?: string;
  ariaLabel?: string;
}) {
  const [copied, copy, failed] = useCopied();
  return (
    <button
      type="button"
      className={`qs-copy${copied ? ' qs-copy--done' : ''}`}
      onClick={() => copy(text)}
      aria-label={failed ? 'Couldn’t copy' : ariaLabel || (copied ? 'Copied' : label)}
    >
      <Icon name={copied ? 'check' : 'copy'} size={13} strokeWidth={copied ? 3 : 2} />
      {copied ? 'Copied' : failed ? 'Couldn’t copy' : label}
    </button>
  );
}

export function Shelf({
  children,
  lit = false,
  className,
}: {
  children?: React.ReactNode;
  lit?: boolean;
  className?: string;
}) {
  return (
    <div className={`qs-shelf${lit ? ' qs-shelf--lit' : ''}${className ? ' ' + className : ''}`}>
      <div className="qs-shelf__glow" aria-hidden="true" />
      <div className="qs-shelf__books">{children}</div>
      <div className="qs-shelf__plank" />
      <div className="qs-shelf__lip" />
    </div>
  );
}

export function Spine({
  title,
  height = 118,
  tone,
}: {
  title: string;
  height?: number;
  tone?: 'ember';
}) {
  return (
    <div
      className={`qs-spine${tone === 'ember' ? ' qs-spine--ember' : ''}`}
      style={{ height }}
      aria-hidden="true"
    >
      <span className="qs-spine__t">{title}</span>
    </div>
  );
}

export function FinishedBook({
  title,
  author,
  coverUrl,
  bg,
  ink,
  face,
  coverStyle,
  accent,
}: {
  title: string;
  author: string;
  coverUrl?: string | null;
  bg?: string;
  ink?: string;
  face?: string;
  coverStyle?: string;
  accent?: string;
}) {
  const themed = !!bg && !coverUrl;
  const light = themed || !!coverUrl;
  const vars = themed
    ? ({ '--cov-bg': bg, '--cov-ink': ink, '--cov-accent': accent || ink } as React.CSSProperties)
    : undefined;
  return (
    <div className="qs-bookstage">
      <div className="qs-book" role="img" aria-label={`${title} by ${author}, a finished ebook`}>
        <div className={`qs-book__pages${light ? ' qs-book__pages--themed' : ''}`} aria-hidden="true" />
        <div
          className={`qs-book__spine${themed ? ' qs-book__spine--themed' : ''}`}
          aria-hidden="true"
          style={themed ? { background: bg } : undefined}
        >
          <span style={themed ? { color: ink } : undefined}>{title}</span>
        </div>
        {coverUrl ? (
          <div className="qs-book__face qs-book__face--img" style={{ backgroundImage: `url(${coverUrl})` }} />
        ) : (
          <div
            className={`qs-book__face${
              themed
                ? ` qs-book__face--themed qs-book__face--${face || 'classic'} qs-book__face--st-${coverStyle || 'quiet'}`
                : ''
            }`}
            style={vars}
          >
            <div className="qs-book__rule" aria-hidden="true" />
            <h3 className="qs-book__title">{title}</h3>
            <span className="qs-book__author">{author}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** The small flame that means "working on it", wherever a dot used to be. */
export function Flame() {
  return (
    <span className="qs-flame" aria-hidden="true">
      <span className="qs-flame__outer" />
      <span className="qs-flame__inner" />
    </span>
  );
}

export function Lantern({ state = 'lit' }: { state?: 'dim' | 'lit' | 'roar' }) {
  return (
    <div
      className={
        'qs-lantern' +
        (state === 'dim' ? ' qs-lantern--dim' : '') +
        (state === 'roar' ? ' qs-lantern--roar' : '')
      }
      aria-hidden="true"
    >
      <div className="qs-lantern__hook" />
      <div className="qs-lantern__cap" />
      <div className="qs-lantern__body">
        <Flame />
      </div>
      <div className="qs-lantern__base" />
    </div>
  );
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The lit lantern for a long job: what is happening now, and for how long. */
export function BusyLantern({
  message,
  since,
  note,
  done = [],
  children,
}: {
  message: string;
  since: number;
  note?: string;
  done?: string[]; // steps already finished
  children?: React.ReactNode; // a Stop button
}) {
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="qs-busy">
      <div className="qs-busy__lantern"><Lantern /></div>
      <div className="qs-busy__body">
        {done.length ? (
          <ul className="qs-busy__done" aria-label="Finished">
            {done.map((d, i) => (
              <li key={i}><Icon name="check" size={12} strokeWidth={3} />{d}</li>
            ))}
          </ul>
        ) : null}
        <p className="qs-busy__line" role="status" aria-live="polite">{message}</p>
        <p className="qs-busy__note">
          <span className="qs-busy__clock" role="timer" aria-live="off">{clock(now - since)}</span>
          {note ? ` · ${note}` : ''}
        </p>
      </div>
      {children}
    </div>
  );
}

/** What the lantern leaves behind: the job is finished. */
export function ReadyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="qs-ready" role="status">
      <Icon name="circle-check" size={18} />
      <span>{children}</span>
    </p>
  );
}

export function Becoming({
  lines,
  sub,
  onDone,
  duration = 4200,
}: {
  lines: string[];
  sub?: string;
  onDone?: () => void;
  duration?: number;
}) {
  const [i, setI] = React.useState(0);
  const linesLen = lines.length;
  React.useEffect(() => {
    const per = Math.max(900, Math.floor(duration / Math.max(1, linesLen)));
    const step = setInterval(() => setI((p) => p + 1), per);
    const finish = onDone ? setTimeout(() => onDone(), duration) : null;
    return () => {
      clearInterval(step);
      if (finish) clearTimeout(finish);
    };
  }, [duration, linesLen, onDone]);
  return (
    <div className="qs-becoming" role="status" aria-live="polite">
      <Lantern />
      <p className="qs-becoming__line" key={i}>
        {lines[i % lines.length]}
      </p>
      {sub ? <p className="qs-becoming__sub">{sub}</p> : null}
    </div>
  );
}

export function StepLabel({ n, children }: { n?: string | number; children: React.ReactNode }) {
  return (
    <p className="qs-steplabel">
      {n ? <span className="qs-steplabel__n">{n}</span> : null}
      {children}
    </p>
  );
}

/** Clears a tab back to blank. Always there, greyed when there is nothing to clear, and it always asks. */
export function StartOver({ text, disabled, onYes }: { text: string; disabled: boolean; onYes: () => void }) {
  const [asking, setAsking] = React.useState(false);
  if (asking && !disabled) {
    return (
      <p className="qs-make__ask qs-startover" role="group" aria-label={text}>
        <span>{text}</span>
        <button type="button" className="qs-payoff__again" onClick={() => { setAsking(false); onYes(); }}>Yes, start over</button>
        <button type="button" className="qs-payoff__again" autoFocus onClick={() => setAsking(false)}>Keep</button>
      </p>
    );
  }
  return (
    <button type="button" className="qs-payoff__again qs-startover" disabled={disabled} onClick={() => setAsking(true)}>
      <Icon name="rotate-ccw" size={13} />
      Start over
    </button>
  );
}

export function Tooltip({ text, label = 'More info' }: { text: string; label?: string }) {
  const id = React.useId();
  const mark = React.useRef<HTMLButtonElement | null>(null);
  const bubble = React.useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = React.useState(false);

  // Shown in the browser's top layer, so neither the menu nor a neighbouring card can cover it.
  React.useLayoutEffect(() => {
    const el = bubble.current;
    const at = mark.current;
    if (!open || !el || !at) return undefined;
    el.showPopover?.();
    const place = () => {
      const { clientWidth, clientHeight } = document.documentElement;
      const menu = document.querySelector('.qs-header')?.getBoundingClientRect().bottom ?? 0;
      const spot = tipPlace(at.getBoundingClientRect(), { width: el.offsetWidth, height: el.offsetHeight }, { width: clientWidth, height: clientHeight }, menu);
      el.style.left = `${spot.left}px`;
      el.style.top = `${spot.top}px`;
    };
    place();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('keydown', key);
      if (el.isConnected) el.hidePopover?.();
    };
  }, [open, text]);

  return (
    <span className="qs-tip" onMouseEnter={() => setOpen(true)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onMouseLeave={() => { if (!mark.current?.matches(':focus-visible')) setOpen(false); }}>
      <button ref={mark} type="button" className="qs-tip__trigger" aria-label={label} aria-describedby={id} tabIndex={0}>
        ?
      </button>
      <span ref={bubble} id={id} {...{ popover: 'manual' }} className={`qs-tip__bubble${open ? ' qs-tip__bubble--open' : ''}`} role="tooltip">
        {text}
      </span>
    </span>
  );
}
