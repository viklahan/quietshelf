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
        {state === 'sent' ? (
          <span className="qs-quiethint">Thanks — got it.</span>
        ) : state !== 'error' ? (
          <span className="qs-quiethint">We keep your message so we can act on it. Leave out anything private.</span>
        ) : null}
        {state === 'error' ? (
          <span className="qs-quiethint">Couldn&apos;t send that — try again?</span>
        ) : null}
      </div>
    </div>
  );
}

const TOOLS: Array<{ tab: TabId; icon: string; name: string; line: string }> = [
  { tab: 'format', icon: 'book-open', name: 'Format', line: 'your manuscript, typeset as an EPUB' },
  { tab: 'blurb', icon: 'feather', name: 'Blurb', line: 'back-cover copy, taglines and keywords' },
  { tab: 'storymap', icon: 'search', name: 'Story Map', line: 'your characters and how they connect' },
  { tab: 'scout', icon: 'sparkles', name: 'Scout', line: 'what people are thinking about, and a place to write' },
  { tab: 'promote', icon: 'film', name: 'Promote', line: 'a script turned into a finished video' },
];

const SERVICES: Record<string, string> = {
  groq: 'Groq', gemini: 'Google Gemini', cerebras: 'Cerebras', openrouter: 'OpenRouter', ollama: 'Ollama, on this server’s own computers',
};

/** Read against the code and the services' own terms on 2026-12-29. Change one, check the other. */
function WhereWordsGo({ asked, to }: { asked: number; to?: string[] }) {
  const ref = React.useRef<HTMLElement | null>(null);
  React.useEffect(() => {
    if (asked) ref.current?.scrollIntoView({ block: 'start' });
  }, [asked]);
  const names = (to || []).map((id) => SERVICES[id] || id);
  return (
    <section ref={ref} className="qs-about__words">
      <h2 className="qs-lead">Where your words go</h2>
      <ul className="qs-about__promise">
        <li>
          <strong>We don’t keep a copy.</strong> A file you bring is deleted once it has been read or your book is
          built. Drafts are saved in your own browser.
        </li>
        <li>
          <strong>Format works on our own server.</strong> Only “Suggest covers” sends anything out: the title and a short passage to the same AI service as below, and a few search words, sometimes from your title, to Unsplash, Pexels or Pixabay.
        </li>
        <li>
          <strong>Blurb, Promote and Story Map send your text to an AI service</strong> to do their work
          {names.length ? `: ${names[0]}${names.length > 1 ? `, or ${names.slice(1).join(' or ')} when that is busy` : ''}` : ''}.
          {to?.includes('groq') ? ' Groq says it doesn’t keep what it is sent, except for up to 30 days when it looks into an error or abuse.' : ''}
          {to?.includes('gemini') ? ' Google may use what it is sent on its free plan to improve its products, and people there may read it.' : ''}
          {' '}Promote also sends a few search words to Pexels, and for a thumbnail to Unsplash or Pixabay. Your voice is recorded in your browser; only the voice software is downloaded.
        </li>
      </ul>
    </section>
  );
}

export function AboutPage({ onNavigate, countsVisits, toFeedback, toPrivacy, textGoesTo }: {
  onNavigate: (tab: TabId) => void; countsVisits: boolean; toFeedback: number; toPrivacy: number; textGoesTo?: string[];
}) {
  const [lanternState, setLanternState] = React.useState<'dim' | 'lit' | 'roar'>(getLanternState);
  const [showThanks, setShowThanks] = React.useState(false);

  function handleDonate() {
    recordDonate();
    setLanternState('roar');
    setShowThanks(true);
    setTimeout(() => setLanternState('lit'), 1300);
  }

  return (
    <div className="qs-page qs-about">
      <h1 className="qs-home__name">About Quiet Shelf</h1>
      <p className="qs-home__tag">Your story, made real.</p>
      <p className="qs-home__intro">
        Free, open-source tools for finishing a book and getting it in front of readers. No accounts
        and nothing to pay.
      </p>
      <ul className="qs-about__tools">
        {TOOLS.map((t) => (
          <li key={t.tab}>
            <button type="button" onClick={() => onNavigate(t.tab)}>
              <Icon name={t.icon} size={18} />
              <span>
                <strong>{t.name}</strong> <span className="qs-about__line">{t.line}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <section>
        <h2 className="qs-lead">The one promise that matters</h2>
        <ul className="qs-about__promise">
          <li>
            <strong>Your story stays yours.</strong> Format never changes a word. Blurb, Promote and Story Map
            work from what you wrote. They use AI, which is told never to invent but can slip, so read what comes back.
          </li>
          <li>
            <strong>Anything imagined says so.</strong> If you ask Story Map to imagine something,
            it is marked Imagined, and the mark follows it into Blurb and Promote.
          </li>
          <li>
            <strong>Scout is the exception.</strong> It can hand you a finished script to change and make your own.
          </li>
        </ul>
      </section>

      <WhereWordsGo asked={toPrivacy} to={textGoesTo} />

      <AllowanceMeter />

      <section>
        <h2 className="qs-lead">Got a suggestion, or found something broken?</h2>
        <FeedbackBox asked={toFeedback} />
      </section>

      {countsVisits ? <VisitorPanel /> : null}

      <div className="qs-lantern-divider" />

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
          <div role="status">
            {showThanks ? <p className="qs-lantern-thankyou">Thank you for keeping the light on. ❤️</p> : null}
          </div>
        </div>
      </div>

      <p className="qs-quiethint qs-about__own">
        Running{' '}
        <a href="https://github.com/viklahan/quietshelf" target="_blank" rel="noreferrer">
          your own copy
        </a>
        ? Set <code>LLM_PROVIDER</code> in <code>.env</code> to Gemini or Ollama to use your own quota.
      </p>
    </div>
  );
}
