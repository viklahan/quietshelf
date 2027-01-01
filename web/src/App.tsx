import React from 'react';
import { Icon } from './components/DesignSystem';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SpotlightTour } from './components/SpotlightTour';
import { UpdateNotice } from './components/UpdateNotice';
import { Flame } from './components/SharedUi';
import { HomePage } from './pages/HomePage';
import { FormatPage } from './pages/FormatPage';
import { BlurbPage } from './pages/BlurbPage';
import { MakePage } from './pages/make/MakePage';
import { StoryMapPage } from './pages/StoryMapPage';
import { ScoutPage } from './pages/ScoutPage';
import { HelpPage } from './pages/HelpPage';
import { AboutPage } from './pages/AboutPage';
import * as api from './api';
import * as scout from './scoutStore';
import type { TabId } from './types';

const QS_TABS: Array<{ id: TabId; label: string; icon: string }> = [
  { id: 'format', label: 'Format', icon: 'book-open' },
  { id: 'blurb', label: 'Blurb', icon: 'feather' },
  { id: 'promote', label: 'Promote', icon: 'film' },
  { id: 'storymap', label: 'Story Map', icon: 'search' },
  { id: 'scout', label: 'Scout', icon: 'sparkles' },
];

const QS_VALID_TABS: TabId[] = [
  'home',
  'format',
  'blurb',
  'promote',
  'storymap',
  'scout',
  'help',
  'about',
];

function tabFromLocation(): TabId {
  const raw = window.location.hash.replace('#', '');
  const hash = (raw === 'make' ? 'promote' : raw) as TabId; // the video maker's old address
  return QS_VALID_TABS.includes(hash) ? hash : 'home';
}

function initialTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem('qs.theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* ignore */
  }
  return 'dark';
}

export function App() {
  const [tab, setTab] = React.useState<TabId>(tabFromLocation);
  const desk = React.useSyncExternalStore(scout.subscribe, scout.getState);
  const writing = !!desk.busy;
  const written = !!desk.done && !desk.seen; // finished while they were elsewhere
  const [tourOpen, setTourOpen] = React.useState(false);
  const [theme, setTheme] = React.useState<'dark' | 'light'>(initialTheme);
  // What is actually running, read from the server — never assumed. If
  // health fails the footer simply isn't shown.
  const [health, setHealth] = React.useState<api.HealthInfo | null>(null);
  const build = health?.build ? health : null;

  React.useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => {});
  }, []);

  const [toPrivacy, setToPrivacy] = React.useState(0); // times Home's privacy link was clicked
  const [toFeedback, setToFeedback] = React.useState(0); // times "Send feedback" was clicked
  const counting = !!health?.counts_visits;
  React.useEffect(() => {
    if (!counting) return undefined;
    api.countVisit(tab);
    const id = window.setInterval(() => {
      if (!document.hidden) api.countVisit(tab, true);
    }, 120_000);
    return () => window.clearInterval(id);
  }, [tab, counting]);

  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('qs.theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  const toggleTheme = React.useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const navigateTo = React.useCallback(
    (nextTab: TabId) => {
      if (nextTab === tab) return;
      window.history.pushState({ tab: nextTab }, '', `#${nextTab}`);
      setTab(nextTab);
      setToFeedback(0);
      setToPrivacy(0);
      window.scrollTo({ top: 0 });
    },
    [tab],
  );

  React.useEffect(() => {
    window.history.replaceState({ tab }, '', `#${tab}`);

    function onPop(e: PopStateEvent) {
      const stateTab = tabFromLocation();
      setToFeedback(0);
      setToPrivacy(0);
      setTab(QS_VALID_TABS.includes(stateTab) ? stateTab : 'home');
      window.scrollTo({ top: 0 });
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let view: React.ReactNode = null;
  if (tab === 'home') {
    view = <HomePage onNavigate={navigateTo} onPrivacy={() => { navigateTo('about'); setToPrivacy((n) => n + 1); }} />;
  } else if (tab === 'format') view = <FormatPage />;
  else if (tab === 'blurb') view = <BlurbPage />;
  else if (tab === 'promote') view = <MakePage />;
  else if (tab === 'storymap') view = <StoryMapPage />;
  else if (tab === 'scout') view = <ScoutPage onNavigate={navigateTo} />;
  else if (tab === 'help') {
    view = <HelpPage onNavigate={navigateTo} onStartTour={() => setTourOpen(true)} />;
  } else if (tab === 'about') view = <AboutPage onNavigate={navigateTo} countsVisits={counting} toFeedback={toFeedback} toPrivacy={toPrivacy} textGoesTo={health?.text_goes_to} />;

  return (
    <div className="qs-app">
      <header className="qs-header">
        <button
          type="button"
          className="qs-brand"
          onClick={() => navigateTo('home')}
          aria-label="Quiet Shelf, home"
        >
          <img
            src="/assets/logo-mark.svg"
            alt=""
            width={26}
            height={26}
            style={{ display: 'block' }}
          />
          <span className="qs-brand__text">
            <span className="qs-brand__name">Quiet Shelf</span>
            <span className="qs-brand__sub">Your story, made real.</span>
          </span>
        </button>
        <nav className="qs-nav" aria-label="Sections">
          {QS_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`qs-nav__tab${tab === t.id ? ' qs-nav__tab--active' : ''}`}
              onClick={() => navigateTo(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              title={t.id !== 'scout' ? undefined : writing ? 'Scout is writing' : written ? 'Your script is ready' : undefined}
            >
              {t.id === 'scout' && writing ? <Flame /> : t.id === 'scout' && written ? <Icon name="circle-check" size={15} className="qs-nav__done" /> : <Icon name={t.icon} size={15} className="qs-nav__ico" />}
              <span>{t.label}</span>
            </button>
          ))}
          <span className="qs-nav__sep" aria-hidden="true" />
          <button type="button" className="qs-nav__tab" onClick={() => setTourOpen(true)} title="Take the guided tour" data-tour="start-tour-btn">
            <Icon name="compass" size={15} className="qs-nav__ico qs-nav__ico--compact" />
            <span>Tour</span>
          </button>
          <button
            type="button"
            className={`qs-nav__tab${tab === 'help' ? ' qs-nav__tab--active' : ''}`}
            onClick={() => navigateTo('help')}
            aria-current={tab === 'help' ? 'page' : undefined}
          >
            <Icon name="help-circle" size={15} className="qs-nav__ico qs-nav__ico--compact" />
            <span>Help</span>
          </button>
          <button
            type="button"
            className={`qs-nav__tab${tab === 'about' ? ' qs-nav__tab--active' : ''}`}
            onClick={() => navigateTo('about')}
            aria-current={tab === 'about' ? 'page' : undefined}
          >
            <Icon name="info" size={15} className="qs-nav__ico qs-nav__ico--compact" />
            <span>About</span>
          </button>
          <span className="qs-nav__sep" aria-hidden="true" />
          <button
            type="button"
            className="qs-theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
            <span className="qs-theme-toggle__label">{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </nav>
      </header>
      <main className="qs-main" key={tab}>
        <ErrorBoundary>{view}</ErrorBoundary>
      </main>
      <div className="qs-foot">
        {tab !== 'about' ? (
          <button
            type="button"
            className="qs-foot__link"
            onClick={() => {
              navigateTo('about');
              setToFeedback((n) => n + 1);
            }}
          >
            Send feedback
          </button>
        ) : null}
        <UpdateNotice label={build?.build ?? ''} />
      </div>
      {build && (
        <footer
          className="qs-build"
          title={build.commit_date ? `Built from ${build.commit} · ${build.commit_date}` : undefined}
        >
          v{build.version} · {build.commit}
          {build.build.endsWith('-dirty') ? ' · modified' : ''}
        </footer>
      )}
      <SpotlightTour
        open={tourOpen}
        currentTab={tab}
        onNavigate={navigateTo}
        onClose={() => setTourOpen(false)}
      />
    </div>
  );
}
