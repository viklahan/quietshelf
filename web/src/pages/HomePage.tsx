import React from 'react';
import { Button, Icon } from '../components/DesignSystem';
import { Shelf } from '../components/SharedUi';
import { GLOBE_FLAGS, ServiceGlobe } from '../components/ServiceGlobe';
import type { TabId } from '../types';

// Where a writer is, not the order of the tabs.
const GROUPS: { name: string; ids: TabId[] }[] = [
  { name: 'While you’re writing', ids: ['storymap', 'scout'] },
  { name: 'When it’s written', ids: ['format', 'blurb', 'promote'] },
];

export function HomePage({ onNavigate, onPrivacy }: { onNavigate: (tab: TabId) => void; onPrivacy: () => void }) {
  // Point at a flag and its card lights up, and the other way round.
  const [lit, setLit] = React.useState<TabId | null>(null);
  const unlight = (id: TabId) => setLit((cur) => (cur === id ? null : cur));

  return (
    <div className="qs-page qs-home">
      <div className="qs-home__hero">
        <h1 className="qs-home__name">Quiet Shelf</h1>
        <p className="qs-home__tag">Your story, made real.</p>
        <p className="qs-home__intro">
          You’ve carried this long enough. Set it down here, and let it become
          something you can hold.
        </p>
        <Button size="lg" iconAfter="arrow-right" onClick={() => onNavigate('format')}>Start with your manuscript</Button>
        <p className="qs-home__privacy">
          We don’t keep a copy of your manuscript.{' '}
          <button type="button" className="qs-linkbtn" onClick={onPrivacy}>Where your words go</button>
        </p>
      </div>

      {/* Interactive 360° Antique Parchment & Brass Library Globe with 5 studio flags */}
      <div className="qs-globewrap"><ServiceGlobe onNavigate={onNavigate} lit={lit} onLit={setLit} /></div>

      <nav className="qs-shelfwrap qs-shelfwrap--cards" aria-label="Studios on the shelf">
        <Shelf lit>
          {GROUPS.map((g) => (
            <div key={g.name} className="qs-shelfgroup" role="group" aria-label={g.name} style={{ flexGrow: g.ids.length }}>
              <p className="qs-shelfcap" aria-hidden="true">{g.name}</p>
              <div className="qs-shelfgroup__cards">
                {g.ids.map((id) => GLOBE_FLAGS.find((f) => f.id === id)!).map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className={`qs-shelfcard${lit === s.id ? ' is-lit' : ''}`}
                    style={{ '--spine': s.flagHex } as React.CSSProperties}
                    onMouseEnter={() => setLit(s.id)}
                    onMouseLeave={() => unlight(s.id)}
                    onFocus={() => setLit(s.id)}
                    onBlur={() => unlight(s.id)}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey) return; // let it open in a new tab
                      e.preventDefault();
                      onNavigate(s.id);
                    }}
                  >
                    <Icon name={s.icon} size={20} />
                    <span className="qs-shelfcard__name">{s.title}</span>
                    <span className="qs-shelfcard__gives">{s.gives}</span>
                    <span className="qs-shelfcard__line">{s.line}</span>
                    <span className="qs-shelfcard__go">Open <Icon name="arrow-right" size={13} /></span>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </Shelf>
      </nav>
    </div>
  );
}
