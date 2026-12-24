import React from 'react';
import { Icon } from '../components/DesignSystem';
import { Shelf } from '../components/SharedUi';
import { GLOBE_FLAGS, ServiceGlobe } from '../components/ServiceGlobe';
import type { TabId } from '../types';

// The order of the tabs at the top of the page.
const ON_THE_SHELF = (['format', 'blurb', 'promote', 'storymap', 'scout'] as TabId[]).map(
  (id) => GLOBE_FLAGS.find((f) => f.id === id)!,
);

export function HomePage({
  onNavigate,
  onStartTour,
}: {
  onNavigate: (tab: TabId) => void;
  onStartTour: () => void;
}) {
  return (
    <div className="qs-page qs-home">
      <div className="qs-home__hero">
        <h1 className="qs-home__name">Quiet Shelf</h1>
        <p className="qs-home__tag">Your story, made real.</p>
        <p className="qs-home__intro">
          You’ve carried this long enough. Set it down here, and let it become
          something you can hold. Click a flag on the globe, or take a card from the shelf.
        </p>
        <div className="qs-home__actions">
          <button
            type="button"
            className="qs-home__tour-btn"
            onClick={onStartTour}
            data-tour="start-tour-btn"
          >
            <Icon name="compass" size={15} />
            <span>Take the guided tour</span>
          </button>
          <button
            type="button"
            className="qs-home__help-link"
            onClick={() => onNavigate('help')}
          >
            <span>Read the Help &amp; Studio Guide</span>
            <Icon name="arrow-right" size={13} />
          </button>
        </div>
      </div>

      {/* Interactive 360° Antique Parchment & Brass Library Globe with 5 studio flags */}
      <ServiceGlobe onNavigate={onNavigate} />

      <nav className="qs-shelfwrap qs-shelfwrap--cards" aria-label="Studios on the shelf">
        <p className="qs-shelfcap">Your shelf is waiting</p>
        <Shelf lit>
          {ON_THE_SHELF.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="qs-shelfcard"
              style={{ '--spine': s.flagHex } as React.CSSProperties}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return; // let it open in a new tab
                e.preventDefault();
                onNavigate(s.id);
              }}
            >
              <Icon name={s.icon} size={20} />
              <span className="qs-shelfcard__name">{s.title}</span>
              <span className="qs-shelfcard__line">{s.line}</span>
              <span className="qs-shelfcard__go">Open <Icon name="arrow-right" size={13} /></span>
            </a>
          ))}
        </Shelf>
      </nav>
    </div>
  );
}
