import React from 'react';
import { Icon } from '../components/DesignSystem';
import { Shelf } from '../components/SharedUi';
import { ServiceGlobe } from '../components/ServiceGlobe';
import type { TabId } from '../types';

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
          something you can hold. Turn the globe and click any planted flag to begin.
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

      <div className="qs-shelfwrap">
        <p className="qs-shelfcap">Your shelf is waiting</p>
        <Shelf />
        <p
          className="qs-quiethint"
          style={{ display: 'block', textAlign: 'center', marginTop: 'var(--space-6)' }}
        >
          Format your first manuscript, and it’ll feel like it belongs on a shelf.
        </p>
      </div>
    </div>
  );
}
