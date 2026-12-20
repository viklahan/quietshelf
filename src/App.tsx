import React from 'react';
import { Icon } from './components/DesignSystem';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SpotlightTour } from './components/SpotlightTour';
import { HomePage } from './pages/HomePage';
import { FormatPage } from './pages/FormatPage';
import { BlurbPage } from './pages/BlurbPage';
import { PromotePage } from './pages/PromotePage';
import { StoryMapPage } from './pages/StoryMapPage';
import { ScoutPage } from './pages/ScoutPage';
import { HelpPage } from './pages/HelpPage';
import { InsightsPage } from './pages/InsightsPage';
import { AboutPage } from './pages/AboutPage';
import { recordCloudUsageEvent } from './firebase';
import type { AnalyticsServiceName, TabId } from './types';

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
  'insights',
  'about',
];

function tabFromLocation(): TabId {
  const hash = window.location.hash.replace('#', '') as TabId;
  return QS_VALID_TABS.includes(hash) ? hash : 'home';
}

function tabToAnalyticsService(t: TabId): AnalyticsServiceName {
  if (t === 'format' || t === 'blurb' || t === 'promote' || t === 'storymap' || t === 'scout') {
    return t;
  }
  return 'page';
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
  const [tourOpen, setTourOpen] = React.useState(false);
  const [theme, setTheme] = React.useState<'dark' | 'light'>(initialTheme);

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
      window.scrollTo({ top: 0 });
      void recordCloudUsageEvent({
        serviceName: tabToAnalyticsService(nextTab),
        endpoint: `/view/${nextTab}`,
        method: 'NAV',
        statusCode: 200,
        durationMs: 0,
        source: 'web',
      }).catch(() => {});
    },
    [tab],
  );

  React.useEffect(() => {
    window.history.replaceState({ tab }, '', `#${tab}`);

    function onPop(e: PopStateEvent) {
      const stateTab = (e.state && (e.state as { tab?: TabId }).tab) || tabFromLocation();
      setTab(QS_VALID_TABS.includes(stateTab) ? stateTab : 'home');
      window.scrollTo({ top: 0 });
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let view: React.ReactNode = null;
  if (tab === 'home') {
    view = <HomePage onNavigate={navigateTo} onStartTour={() => setTourOpen(true)} />;
  } else if (tab === 'format') view = <FormatPage />;
  else if (tab === 'blurb') view = <BlurbPage />;
  else if (tab === 'promote') view = <PromotePage />;
  else if (tab === 'storymap') view = <StoryMapPage />;
  else if (tab === 'scout') view = <ScoutPage />;
  else if (tab === 'help') {
    view = <HelpPage onNavigate={navigateTo} onStartTour={() => setTourOpen(true)} />;
  } else if (tab === 'insights') {
    view = <InsightsPage onNavigate={navigateTo} />;
  } else if (tab === 'about') view = <AboutPage onNavigate={navigateTo} />;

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
            >
              <Icon name={t.icon} size={15} className="qs-nav__ico" />
              <span>{t.label}</span>
            </button>
          ))}
          <span className="qs-nav__sep" aria-hidden="true" />
          <button
            type="button"
            className={`qs-nav__tab${tab === 'help' ? ' qs-nav__tab--active' : ''}`}
            onClick={() => navigateTo('help')}
            aria-current={tab === 'help' ? 'page' : undefined}
          >
            <span>Help</span>
          </button>
          <button
            type="button"
            className={`qs-nav__tab${tab === 'insights' ? ' qs-nav__tab--active' : ''}`}
            onClick={() => navigateTo('insights')}
            aria-current={tab === 'insights' ? 'page' : undefined}
          >
            <span>Insights</span>
          </button>
          <button
            type="button"
            className={`qs-nav__tab${tab === 'about' ? ' qs-nav__tab--active' : ''}`}
            onClick={() => navigateTo('about')}
            aria-current={tab === 'about' ? 'page' : undefined}
            style={{ opacity: 0.78 }}
          >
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
      <SpotlightTour
        open={tourOpen}
        currentTab={tab}
        onNavigate={navigateTo}
        onClose={() => setTourOpen(false)}
      />
    </div>
  );
}
