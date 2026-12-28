import React from 'react';
import { Icon } from './DesignSystem';
import type { TabId } from '../types';

export interface TourStep {
  id: string;
  tab: TabId;
  selector: string;
  chapter: string;
  title: string;
  body: string;
  tip: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'home-orb',
    tab: 'home',
    selector: '[data-tour="home-orb"]',
    chapter: '01. The Quiet Table',
    title: 'Meet the 360° Antique Service Globe',
    body: 'Instead of static tiles, Quiet Shelf greets you with a turnable antique parchment and brass library globe planted with five cloth flags across the world—Edinburgh for Format, Kyoto for Blurb, New York for Scout, Buenos Aires for Promote, and Cape Town for Story Map. Drag 360° or click any flag to enter its studio.',
    tip: 'Press keys 1–5 from Home to jump directly into any studio. Hover a flag to see where it’s pinned. The same five are on the shelf below.',
  },
  {
    id: 'format',
    tab: 'format',
    selector: '.qs-page',
    chapter: '02. Format Studio',
    title: 'Turn manuscripts into real EPUB 3 books',
    body: 'Drop a .txt, .rtf, or .docx manuscript, pick a classic or cozy typography theme, choose an atmospheric cover, and build a validated EPUB 3 file you can inspect immediately inside the built-in OpenBook reader.',
    tip: 'No AI is used here at all, and the open-source literary fonts are built in.',
  },
  {
    id: 'blurb',
    tab: 'blurb',
    selector: '.qs-page',
    chapter: '03. Blurb Studio',
    title: 'Find the words for the back cover',
    body: 'Draft three distinct back-cover blurbs, taglines, query paragraphs, store descriptions, comps, and keywords grounded directly in your chapters—and compare them on a live paperback jacket preview.',
    tip: 'If you have mapped your story in Story Map, Blurb automatically grounds its copy in your real cast.',
  },
  {
    id: 'promote',
    tab: 'promote',
    selector: '.qs-page',
    chapter: '04. Promote Studio',
    title: 'Choose clips, record a voice, make the video',
    body: 'Paste a script and scenes appear one part at a time. Start choosing right away: click any search box to see its clips underneath, or type your own search. You set the clip length, up to 30 seconds. When every scene is in, design a thumbnail, record the narration, and download the finished video.',
    tip: 'What you choose stays put while later scenes arrive. Press Hear it to try each voice before you pick one.',
  },
  {
    id: 'storymap',
    tab: 'storymap',
    selector: '.qs-page',
    chapter: '05. Story Map',
    title: 'Pin characters and threads on the corkboard',
    body: 'Scan your manuscript into a draggable corkboard where characters connect by relationship threads. Edit character traits in the slide-out drawer, export to Notion, or step through the Imagine door for fresh story seeds.',
    tip: 'No story to hand? Choose “Or use a sample story” to see a full board of ten people at once.',
  },
  {
    id: 'scout',
    tab: 'scout',
    selector: '.qs-page',
    chapter: '06. Scout Studio',
    title: 'Start from a feeling, leave with a script',
    body: 'Pick a feeling and its script opens, ready to change. Add lines or take lines out. Then press Make the video, or copy or download the script.',
    tip: 'The originals are locked, so you can’t spoil them. Pick the feeling again for a clean copy; your own changes stay under Versions.',
  },
  {
    id: 'make',
    tab: 'make',
    selector: '.qs-page',
    chapter: '07. Video Maker',
    title: 'From script to finished video in four steps',
    body: 'Script, Scenes, Voice, Video. Choose a shape and a clip length, pick a clip for each scene, record a voice, and download the MP4. Scout’s Make the video button brings you here with your script filled in.',
    tip: 'Press Hear it to try each voice first. Your work is kept in this browser, so you can leave and come back.',
  },
  {
    id: 'allowance',
    tab: 'about',
    selector: '[data-tour="allowance"]',
    chapter: '08. How Much Is Left',
    title: 'See what is left before you start',
    body: 'The About page shows how many runs and clip searches you have left, and what the services behind the site last told us. When a service does not say, the page says so.',
    tip: 'Looking uses nothing up. The numbers refresh every minute.',
  },
  {
    id: 'help',
    tab: 'help',
    selector: '[data-tour="help-hero"]',
    chapter: '09. Help & Showcase',
    title: 'Editorial guide, typefaces, and API reference',
    body: 'Browse full-resolution studio previews, inspect Quiet Shelf’s Newsreader, Source Serif 4, and IBM Plex Mono typography specimens, and copy ready-to-run API cURL commands.',
    tip: 'You can relaunch this guided tour at any time: press Tour in the menu at the top.',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function SpotlightTour({
  open,
  currentTab,
  onNavigate,
  onClose,
}: {
  open: boolean;
  currentTab: TabId;
  onNavigate: (tab: TabId) => void;
  onClose: () => void;
}) {
  const [stepIndex, setStepIndex] = React.useState(0);
  const [rect, setRect] = React.useState<TargetRect | null>(null);

  const step = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];

  // Reset to step 0 when freshly opened
  React.useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  // Navigate to step's tab automatically
  React.useEffect(() => {
    if (!open) return;
    if (currentTab !== step.tab) {
      onNavigate(step.tab);
    }
  }, [open, step.tab, currentTab, onNavigate]);

  // Measure target element rect smoothly after tab switches or viewport resizes
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const measure = () => {
      if (cancelled) return;
      const el = document.querySelector(step.selector) as HTMLElement | null;
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const pad = 10;
      const clampedTop = Math.max(68, Math.min(r.top - pad, window.innerHeight - 160));
      const clampedHeight = Math.min(
        Math.max(120, r.height + pad * 2),
        Math.max(180, window.innerHeight - clampedTop - 32),
      );
      setRect({
        top: clampedTop,
        left: Math.max(12, r.left - pad),
        width: Math.min(window.innerWidth - 24, r.width + pad * 2),
        height: clampedHeight,
      });
    };

    const timerA = window.setTimeout(() => {
      const el = document.querySelector(step.selector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      measure();
    }, 90);
    const timerB = window.setTimeout(measure, 360);

    // Content that loads late (the numbers on About) moves the focus area.
    const grown = new ResizeObserver(measure);
    grown.observe(document.body);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      cancelled = true;
      window.clearTimeout(timerA);
      window.clearTimeout(timerB);
      grown.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
    };
  }, [open, step.selector, step.tab, currentTab]);

  // Keyboard navigation
  React.useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStepIndex((i) => (i < TOUR_STEPS.length - 1 ? i + 1 : i));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIndex((i) => (i > 0 ? i - 1 : i));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  function finishTour() {
    try {
      window.localStorage.setItem('qs.tour.completed', '1');
    } catch {
      /* ignore storage errors */
    }
    onClose();
  }

  return (
    <div className={`qs-tour-backdrop${rect ? ' qs-tour-backdrop--lit' : ''}`} role="dialog" aria-modal="true" aria-label="Quiet Shelf guided tour">
      {rect && (
        <div
          className="qs-tour-spotlight"
          style={{
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
          }}
        />
      )}

      <div className="qs-tour-card">
        <div className="qs-tour-card__top">
          <span className="qs-tour-card__chapter">{step.chapter}</span>
          <span className="qs-tour-card__counter">
            {stepIndex + 1} / {TOUR_STEPS.length}
          </span>
        </div>

        <h2 className="qs-tour-card__title">{step.title}</h2>
        <p className="qs-tour-card__body">{step.body}</p>
        <p className="qs-tour-card__tip">{step.tip}</p>

        <div className="qs-tour-dots" role="tablist" aria-label="Tour stops">
          {TOUR_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={idx === stepIndex}
              aria-label={`Jump to ${s.title}`}
              className={`qs-tour-dot${idx === stepIndex ? ' is-active' : ''}`}
              onClick={() => setStepIndex(idx)}
            />
          ))}
        </div>

        <div className="qs-tour-card__actions">
          <button type="button" className="qs-btn qs-btn--ghost qs-btn--sm" onClick={finishTour}>
            Skip tour
          </button>

          <div className="qs-tour-card__nav">
            <button
              type="button"
              className="qs-btn qs-btn--secondary qs-btn--sm"
              disabled={isFirst}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            >
              <Icon name="arrow-left" size={14} />
              <span>Back</span>
            </button>
            {isLast ? (
              <button
                type="button"
                className="qs-btn qs-btn--primary qs-btn--sm"
                onClick={finishTour}
              >
                <Icon name="check" size={14} />
                <span>Finish tour</span>
              </button>
            ) : (
              <button
                type="button"
                className="qs-btn qs-btn--primary qs-btn--sm"
                onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
              >
                <span>Next</span>
                <Icon name="arrow-right" size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
