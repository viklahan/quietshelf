import React from 'react';
import { Icon } from '../components/DesignSystem';
import { Lantern } from '../components/SharedUi';
import { AllowanceMeter } from '../components/AllowanceMeter';
import { VisitorPanel } from '../components/VisitorPanel';
import * as api from '../api';
import type { TabId } from '../types';

const QS_LANTERN_KEY = 'qs.lantern.lastDonate';
const QS_LANTERN_DIM_DAYS = 5;

function getLanternState(): 'dim' | 'lit' | 'roar' {
  try {
    const raw = localStorage.getItem(QS_LANTERN_KEY);
    if (!raw) return 'dim';
    const last = parseInt(raw, 10);
    if (isNaN(last)) return 'dim';
    const daysSince = (Date.now() - last) / (1000 * 60 * 60 * 24);
    return daysSince < QS_LANTERN_DIM_DAYS ? 'lit' : 'dim';
  } catch {
    return 'dim';
  }
}

function recordDonate() {
  try {
    localStorage.setItem(QS_LANTERN_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

const BOOKS = [
  { w: 14, h: 68, c: '#2d3a4a' },
  { w: 22, h: 80, c: '#3a2a1e' },
  { w: 16, h: 72, c: '#1e3028' },
  { w: 10, h: 60, c: '#3d2a3a' },
  { w: 20, h: 76, c: '#4a3820' },
  { w: 14, h: 64, c: '#2a3240' },
  { w: 12, h: 58, c: '#3a1e1e' },
  { w: 18, h: 74, c: '#283830' },
  { w: 24, h: 82, c: '#2e2818' },
  { w: 14, h: 66, c: '#3a2c40' },
  { w: 16, h: 70, c: '#1e2c3a' },
  { w: 20, h: 78, c: '#3c2c1c' },
];

function BookShelf({ lanternState }: { lanternState: 'dim' | 'lit' | 'roar' }) {
  const leftBooks = BOOKS.slice(0, 6);
  const rightBooks = BOOKS.slice(6);
  return (
    <div className="qs-shelf">
      <div className="qs-shelf__books">
        {leftBooks.map((b, i) => (
          <div
            key={i}
            className="qs-book-spine"
            style={{ '--w': `${b.w}px`, '--h': `${b.h}px`, '--c': b.c } as React.CSSProperties}
          />
        ))}
        <div style={{ width: '60px', flexShrink: 0, position: 'relative' }}>
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: '50%',
              transform: 'translateX(-50%)',
            }}
          >
            <Lantern state={lanternState} />
          </div>
        </div>
        {rightBooks.map((b, i) => (
          <div
            key={i + 6}
            className="qs-book-spine"
            style={{ '--w': `${b.w}px`, '--h': `${b.h}px`, '--c': b.c } as React.CSSProperties}
          />
        ))}
      </div>
      <div className="qs-shelf__plank" />
    </div>
  );
}

function FeedbackBox({ asked }: { asked: number }) {
  const box = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    if (!asked) return undefined;
    const show = () => box.current?.scrollIntoView({ block: 'center' });
    show();
    box.current?.focus({ preventScroll: true });
    // Parts above the box are still loading and push it down: stay on it until they settle.
    const watch = new ResizeObserver(show);
    watch.observe(document.body);
    const stop = () => watch.disconnect();
    const timer = window.setTimeout(stop, 3000);
    const hands = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    hands.forEach((h) => window.addEventListener(h, stop, { once: true, passive: true }));
    return () => {
      stop();
      window.clearTimeout(timer);
      hands.forEach((h) => window.removeEventListener(h, stop));
    };
  }, [asked]);
  const [msg, setMsg] = React.useState('');
  const [state, setState] = React.useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  async function send() {
    if (!msg.trim() || state === 'sending') return;
    setState('sending');
    try {
      await api.sendFeedback(msg.trim());
      setMsg('');
      setState('sent');
    } catch {
      setState('error');
    }
  }

  return (
    <div>
      <textarea
        ref={box}
        aria-label="Your feedback"
        maxLength={4000}
        value={msg}
        onChange={(e) => {
          setMsg(e.target.value);
          if (state !== 'idle') setState('idle');
        }}
        placeholder="What's working, what's not, what you wish it did…"
        rows={3}
        style={{
          display: 'block',
          width: '100%',
          maxWidth: '520px',
          minHeight: '84px',
          resize: 'vertical',
          background: 'var(--surface-raised)',
          border: '1px solid var(--edge-strong)',
          borderRadius: 'var(--radius-xs)',
          color: 'var(--text-body)',
          fontFamily: 'var(--font-body)',
          fontSize: 'var(--fs-body)',
          padding: '10px 12px',
        }}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--space-4)',
          marginTop: 'var(--space-3)',
        }}
      >
        <button
          type="button"
          onClick={send}
          disabled={!msg.trim() || state === 'sending'}
          style={{
            background: 'none',
            border: '1px solid var(--edge-strong)',
            borderRadius: 'var(--radius-xs)',
            color: 'var(--ember-400)',
            padding: '7px 16px',
            cursor: msg.trim() ? 'pointer' : 'default',
            fontFamily: 'var(--font-body)',
            fontSize: 'var(--fs-body)',
            opacity: msg.trim() ? 1 : 0.5,
          }}
        >
          {state === 'sending' ? 'Sending…' : 'Send'}
        </button>
        {state === 'sent' ? <span className="qs-quiethint">Thanks — got it.</span> : null}
        {state === 'error' ? (
          <span className="qs-quiethint">Couldn&apos;t send that — try again?</span>
        ) : null}
      </div>
    </div>
  );
}

function AboutRow({
  icon,
  title,
  line,
  onOpen,
}: {
  icon: string;
  title: string;
  line: string;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="qs-door" onClick={onOpen}>
      <span className="qs-door__ico">
        <Icon name={icon} size={20} />
      </span>
      <h2 className="qs-door__title">{title}</h2>
      <p className="qs-door__line">{line}</p>
      <span className="qs-door__go">
        Open
        <Icon name="arrow-right" size={13} />
      </span>
    </button>
  );
}

export function AboutPage({ onNavigate, countsVisits, toFeedback }: { onNavigate: (tab: TabId) => void; countsVisits: boolean; toFeedback: number }) {
  const [lanternState, setLanternState] = React.useState<'dim' | 'lit' | 'roar'>(getLanternState);
  const [showThanks, setShowThanks] = React.useState(false);

  function handleDonate() {
    recordDonate();
    setLanternState('roar');
    setShowThanks(true);
    setTimeout(() => setLanternState('lit'), 1300);
  }

  return (
    <div className="qs-page">
      <div className="qs-lantern-scene">
        <div className="qs-lantern-scene__glow" />
        <BookShelf lanternState={lanternState} />

        <div className="qs-lantern-copy">
          <p className="qs-lantern-copy__headline">
            {lanternState === 'dim'
              ? 'The shelf is quiet tonight.'
              : 'The shelf is burning warm.'}
          </p>
          <p className="qs-lantern-copy__body">
            Quiet Shelf is free forever. The tools are free. The code is free. The{' '}
            <strong>lights stay on for writers everywhere.</strong> If your story found its shelf
            here — keep the light on.
          </p>
          <a
            className="qs-donate-btn"
            href="https://ko-fi.com/quietshelf"
            target="_blank"
            rel="noreferrer"
            onClick={handleDonate}
          >
            🕯️ Keep the light on
          </a>
          <p className={'qs-lantern-thankyou' + (showThanks ? ' qs-lantern-thankyou--show' : '')}>
            The shelf roars. Thank you. ❤️
          </p>
        </div>
      </div>

      <div className="qs-lantern-divider" />

      <div style={{ maxWidth: '640px' }}>
        <h1 className="qs-home__name" style={{ marginBottom: 'var(--space-3)' }}>
          About Quiet Shelf
        </h1>
        <p className="qs-home__tag">Your story, made real.</p>
        <p className="qs-home__intro">
          A free, open-source toolkit for the parts of finishing a book that have nothing to do with
          writing it — the formatting, the blurb, the promotion, the keeping-track. Five quiet
          tools. No accounts. No cost to run on a free model key.
        </p>
      </div>

      <p className="qs-note" style={{ marginTop: 'var(--space-6)', marginBottom: 'var(--space-8)' }}>
        <Icon name="circle-alert" size={16} />
        <span>
          Blurb, Promote, Story Map and Scout use outside AI services, and each one has limits. If
          one runs dry, wait for it to start again. Self-hosting{' '}
          <a
            className="qs-casting__link"
            href="https://github.com/viklahan/quietshelf"
            target="_blank"
            rel="noreferrer"
          >
            your own copy
          </a>
          ? Switch <code>LLM_PROVIDER</code> in <code>.env</code> to Gemini or Ollama. Format needs no
          AI at all and always works.
        </span>
      </p>

      <AllowanceMeter />

      <div className="qs-doors">
        <AboutRow
          icon="book-open"
          title="Format"
          line="Turns your manuscript into a properly typeset EPUB — four themes, real chapter breaks. No AI involved."
          onOpen={() => onNavigate('format')}
        />
        <AboutRow
          icon="feather"
          title="Blurb"
          line="Writes the back-cover copy, taglines, and keywords that are miserable to write about your own book."
          onOpen={() => onNavigate('blurb')}
        />
        <AboutRow
          icon="film"
          title="Promote"
          line="Maps your writing into a scene-by-scene stock-footage shot list."
          onOpen={() => onNavigate('promote')}
        />
        <AboutRow
          icon="search"
          title="Story Map"
          line="Reflects your story's characters and how they connect, so you can find your way back in."
          onOpen={() => onNavigate('storymap')}
        />
        <AboutRow
          icon="sparkles"
          title="Scout"
          line="Starts from a feeling, listens to how people are living with it this week, and drafts a script you revise until it is yours."
          onOpen={() => onNavigate('scout')}
        />
      </div>

      <p className="qs-lead" style={{ marginTop: 'var(--space-10)' }}>
        The one promise that matters
      </p>
      <p className="qs-quiethint" style={{ display: 'block', maxWidth: '640px' }}>
        Format, Blurb, Promote and Story Map read what you actually wrote and never invent your
        story. Scout is different: it drafts a script for you to change and make your own. Story
        Map&apos;s character readings are drawn only from your own text. If you ever ask it to
        imagine something instead, that result is always marked <strong>Imagined</strong>, and that
        mark travels with it into Blurb and Promote — so you never lose track of what&apos;s yours
        and what the tool made up on your request.
      </p>

      <p className="qs-lead" style={{ marginTop: 'var(--space-10)' }}>
        Got a suggestion, or found something broken?
      </p>
      <FeedbackBox asked={toFeedback} />

      {countsVisits ? <div style={{ marginTop: 'var(--space-16)' }}><VisitorPanel /></div> : null}
    </div>
  );
}
