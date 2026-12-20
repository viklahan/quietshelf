import React from 'react';
import ePub from 'epubjs';
import JSZip from 'jszip';
import { Button, Icon } from '../components/DesignSystem';
import { Becoming, Shelf, StepLabel, Tooltip } from '../components/SharedUi';
import * as api from '../api';
import type { CoverSuggestion, ManuscriptInspectResult } from '../types';

// Ensure epub.js sees JSZip in browser bundles
if (typeof window !== 'undefined' && !(window as unknown as { JSZip?: typeof JSZip }).JSZip) {
  (window as unknown as { JSZip?: typeof JSZip }).JSZip = JSZip;
}

const QS_ALLOWED = ['docx', 'rtf', 'txt', 'md', 'markdown'];

const QS_HIDDEN_INPUT: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
  opacity: 0,
};

interface ThemeOption {
  id: string;
  name: string;
  note: string;
}

const QS_THEME_PREVIEWS: Record<string, { face: string; sample: string }> = {
  classic: {
    face: 'classic',
    sample: 'It was the hour the lamp was lit, and the sea, for once, held its breath against the rocks below.',
  },
  cozy: {
    face: 'cozy',
    sample: 'She kept the kettle on past midnight, the way her mother had, listening for the gull that never came.',
  },
  modern: {
    face: 'modern',
    sample: 'The map said nothing of the island. He folded it anyway and set it beside the window.',
  },
  children: {
    face: 'children',
    sample: 'And the little boat went out, and out, and out — until the harbour was just a freckle of gold.',
  },
};

const QS_THEME_FALLBACK: ThemeOption[] = [
  { id: 'classic', name: 'Classic Literary', note: 'Old-style serif, a drop cap, justified pages.' },
  { id: 'cozy', name: 'Cozy', note: 'Warm, roomy leading. A fireside read.' },
  { id: 'modern', name: 'Modern Clean', note: 'Tight, quiet, plenty of air.' },
  { id: 'children', name: "Children's", note: 'Big, gentle, generously spaced.' },
];

const QS_COVER_PALETTE: Record<string, { bg: string; ink: string }> = {
  classic: { bg: '#f4f0e8', ink: '#28221c' },
  cozy: { bg: '#f7f1ee', ink: '#3c2e2e' },
  modern: { bg: '#fafafa', ink: '#18181c' },
  children: { bg: '#fff8e6', ink: '#2c3e50' },
};

function slugify(s: string): string {
  return (s || 'your-book').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'your-book';
}

function stemFromFileName(name: string): string {
  const base = (name || '').replace(/\.[^.]+$/, '');
  return base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function ThemeCard({
  theme,
  selected,
  onSelect,
}: {
  theme: ThemeOption;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const preview = QS_THEME_PREVIEWS[theme.id] || QS_THEME_PREVIEWS.classic;
  const faceClass = 'qs-face-' + preview.face;
  return (
    <button
      type="button"
      className={`qs-theme${selected ? ' qs-theme--on' : ''}`}
      onClick={() => onSelect(theme.id)}
      aria-pressed={selected}
    >
      <span className="qs-theme__check" aria-hidden="true">
        <Icon name="circle-check" size={18} />
      </span>
      <div className="qs-theme__paper">
        <p className={`qs-theme__sample ${faceClass}`}>
          {preview.face === 'modern' ? <span className="qs-face-chapter">Chapter One</span> : null}
          {preview.sample}
        </p>
      </div>
      <span className="qs-theme__name">{theme.name}</span>
      <p className="qs-theme__note">{theme.note}</p>
    </button>
  );
}

function PhotoCard({
  photo,
  selected,
  onSelect,
}: {
  photo: CoverSuggestion;
  selected: boolean;
  onSelect: (photo: CoverSuggestion | null) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(selected ? null : photo)}
      aria-pressed={selected}
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '2/3',
        borderRadius: 'var(--radius-xs)',
        overflow: 'hidden',
        border: selected ? '2px solid var(--ember-400)' : '2px solid transparent',
        cursor: 'pointer',
        background: 'var(--surface-raised)',
        transition: 'border-color 0.15s',
        padding: 0,
      }}
    >
      <img
        src={photo.thumb_url}
        alt={photo.search_term}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
      {selected && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(197,137,59,0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="circle-check" size={32} style={{ color: 'var(--ember-400)' }} />
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          background: 'linear-gradient(transparent, rgba(0,0,0,0.6))',
          padding: '8px 6px 4px',
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: '10px',
            color: 'rgba(255,255,255,0.7)',
            fontFamily: 'var(--font-body)',
            lineHeight: 1.2,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {photo.photographer} · {photo.source}
        </p>
      </div>
    </button>
  );
}

function PayoffBook({
  title,
  author,
  coverUrl,
  bg,
  ink,
  opening,
  onOpen,
}: {
  title: string;
  author: string;
  coverUrl: string | null;
  bg: string;
  ink: string;
  opening: boolean;
  onOpen: () => void;
}) {
  const themed = !!bg && !coverUrl;
  return (
    <div className="qs-pb-stage">
      <button
        type="button"
        className={`qs-pb${opening ? ' qs-pb--opening' : ''}`}
        onClick={onOpen}
        aria-label={`Open ${title} and look inside`}
        title="Look inside"
      >
        <span className="qs-pb__pages" aria-hidden="true" />
        <span
          className="qs-pb__spine"
          aria-hidden="true"
          style={themed ? { background: bg } : undefined}
        >
          <span style={themed ? { color: ink } : undefined}>{title}</span>
        </span>
        <span className="qs-pb__sheet" aria-hidden="true">
          <span className="qs-pb__sheet-t">{title}</span>
        </span>
        <span className="qs-pb__cover" aria-hidden="true">
          {coverUrl ? (
            <span
              className="qs-pb__front qs-pb__front--img"
              style={{ backgroundImage: `url(${coverUrl})` }}
            >
              <span className="qs-pb__ptitle">{title}</span>
              {author ? <span className="qs-pb__pauthor">{author}</span> : null}
            </span>
          ) : (
            <span className="qs-pb__front" style={{ background: bg || 'var(--ink-700)' }}>
              <span className="qs-pb__rule" style={{ background: ink || 'var(--ember-500)' }} />
              <span className="qs-pb__title" style={{ color: ink || 'var(--text-body)' }}>
                {title}
              </span>
              {author ? (
                <span className="qs-pb__author" style={{ color: ink || 'var(--text-muted)' }}>
                  {author}
                </span>
              ) : null}
            </span>
          )}
          <span className="qs-pb__back" aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}

interface EpubLocationLike {
  start?: {
    location?: number;
    displayed?: { page?: number; total?: number };
  };
}

interface EpubRenditionLike {
  display: (target?: string) => Promise<void>;
  next: () => void;
  prev: () => void;
  currentLocation: () => EpubLocationLike | null;
  on: (event: string, fn: (arg: unknown) => void) => void;
}

interface EpubBookLike {
  ready: Promise<void>;
  spine?: { items?: Array<{ href?: string }> };
  locations: {
    total?: number;
    generate: (chars: number) => Promise<string[]>;
  };
  renderTo: (el: HTMLElement, opts: Record<string, unknown>) => EpubRenditionLike;
  destroy: () => void;
}

function OpenBook({
  blob,
  title,
  author,
  sample,
  closing,
  onClose,
}: {
  blob: Blob | null;
  title: string;
  author: string;
  sample: string;
  closing: boolean;
  onClose: () => void;
}) {
  const PAGE_H = 560;
  const pagesRef = React.useRef<HTMLDivElement | null>(null);
  const holderRef = React.useRef<HTMLDivElement | null>(null);
  const bookRef = React.useRef<EpubBookLike | null>(null);
  const rendRef = React.useRef<EpubRenditionLike | null>(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const [mode, setMode] = React.useState<'loading' | 'epub' | 'peek'>('loading');
  const [pg, setPg] = React.useState<{ page: number; total: number } | null>(null);

  React.useEffect(() => {
    let dead = false;
    if (!blob) {
      setMode('peek');
      return undefined;
    }
    blob
      .arrayBuffer()
      .then((buf) => {
        if (dead || !holderRef.current) return;
        const book = ePub(buf) as unknown as EpubBookLike;
        bookRef.current = book;
        const w = Math.max(
          320,
          Math.floor((pagesRef.current ? pagesRef.current.clientWidth : 640) / 2) * 2
        );
        const rendition = book.renderTo(holderRef.current, {
          width: w,
          height: PAGE_H,
          flow: 'paginated',
          spread: 'always',
          minSpreadWidth: 0,
          gap: 56,
        });
        rendRef.current = rendition;
        rendition.on('relocated', (rawLoc) => {
          if (dead) return;
          const loc = rawLoc as EpubLocationLike;
          setMode('epub');
          try {
            const locs = book.locations;
            if (locs && locs.total) {
              setPg({
                page: Math.min(locs.total, (loc.start?.location || 0) + 1),
                total: locs.total,
              });
            } else if (loc.start?.displayed?.page && loc.start?.displayed?.total) {
              setPg({ page: loc.start.displayed.page, total: loc.start.displayed.total });
            }
          } catch {
            /* ignore */
          }
        });
        rendition.on('keydown', (rawEvt) => {
          const e = rawEvt as KeyboardEvent;
          if (e.key === 'ArrowRight') {
            try {
              rendition.next();
            } catch {
              /* ignore */
            }
          } else if (e.key === 'ArrowLeft') {
            try {
              rendition.prev();
            } catch {
              /* ignore */
            }
          } else if (e.key === 'Escape') {
            onCloseRef.current();
          }
        });
        rendition.on('click', (rawEvt) => {
          const e = rawEvt as MouseEvent & { view?: Window };
          try {
            const innerW = e.view ? e.view.innerWidth : 0;
            if (!innerW) return;
            const frac = e.clientX / innerW;
            if (frac > 0.8) rendition.next();
            else if (frac < 0.2) rendition.prev();
          } catch {
            /* ignore */
          }
        });
        book.ready
          .then(() => {
            const items = (book.spine && book.spine.items) || [];
            const firstChapter = items.find((it) => /ch\d+/i.test(it.href || ''));
            const start = firstChapter || items[1] || items[0];
            return rendition.display(start && start.href);
          })
          .catch(() => rendition.display())
          .then(() => book.locations.generate(900))
          .then(() => {
            if (dead) return;
            try {
              const loc = rendition.currentLocation();
              if (loc && loc.start && book.locations.total) {
                setPg({
                  page: Math.min(book.locations.total, (loc.start.location || 0) + 1),
                  total: book.locations.total,
                });
              }
            } catch {
              /* ignore */
            }
          })
          .catch(() => {});
      })
      .catch(() => {
        if (!dead) setMode('peek');
      });

    return () => {
      dead = true;
      try {
        if (bookRef.current) bookRef.current.destroy();
      } catch {
        /* ignore */
      }
    };
  }, [blob]);

  React.useEffect(() => {
    if (mode !== 'loading') return undefined;
    const t = setTimeout(() => setMode((m) => (m === 'loading' ? 'peek' : m)), 6000);
    return () => clearTimeout(t);
  }, [mode]);

  const canTurn = mode === 'epub';
  const prev = React.useCallback(() => {
    try {
      if (rendRef.current) rendRef.current.prev();
    } catch {
      /* ignore */
    }
  }, []);
  const next = React.useCallback(() => {
    try {
      if (rendRef.current) rendRef.current.next();
    } catch {
      /* ignore */
    }
  }, []);

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCloseRef.current();
      else if (e.key === 'ArrowLeft' && canTurn) prev();
      else if (e.key === 'ArrowRight' && canTurn) next();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canTurn, prev, next]);

  return (
    <div className={`qs-ob${closing ? ' qs-ob--closing' : ''}`}>
      <div className="qs-ob__board">
        <div className="qs-ob__pages" ref={pagesRef} role="region" aria-label={`Inside ${title}`}>
          {mode !== 'peek' && (
            <div ref={holderRef} className="qs-ob__holder" style={{ opacity: canTurn ? 1 : 0 }} />
          )}
          {mode === 'peek' && (
            <div className="qs-ob__peek">
              <div className="qs-ob__pg qs-ob__pg--l">
                <span className="qs-ob__halfrule" aria-hidden="true" />
                <h3>{title}</h3>
                {author ? <span className="qs-ob__by">by {author}</span> : null}
              </div>
              <div className="qs-ob__pg qs-ob__pg--r">
                {sample ? <p className="qs-ob__opening">{sample}</p> : null}
                <p className="qs-ob__note">
                  Your words, exactly as you set them — the full book is in the download.
                </p>
              </div>
            </div>
          )}
          {mode === 'loading' && (
            <div className="qs-ob__wait">
              <span className="qs-ob__emberdot" aria-hidden="true" />
              <span>Opening your book…</span>
            </div>
          )}
          <div className="qs-ob__gutter" aria-hidden="true" />
          {canTurn && (
            <>
              <button
                type="button"
                className="qs-ob__turn qs-ob__turn--l"
                onClick={prev}
                aria-label="Previous page"
              >
                ‹
              </button>
              <button
                type="button"
                className="qs-ob__turn qs-ob__turn--r"
                onClick={next}
                aria-label="Next page"
              >
                ›
              </button>
            </>
          )}
        </div>
      </div>
      <div className="qs-ob__row">
        <span className="qs-ob__pgnum">
          {canTurn && pg ? `${pg.page} · ${pg.total}` : '\u00a0'}
        </span>
        <button type="button" className="qs-payoff__again" onClick={onClose}>
          Close the book
        </button>
      </div>
    </div>
  );
}

function BookExperience({
  blob,
  title,
  author,
  coverUrl,
  bg,
  ink,
  sample,
}: {
  blob: Blob | null;
  title: string;
  author: string;
  coverUrl: string | null;
  bg: string;
  ink: string;
  sample: string;
}) {
  const [stage, setStage] = React.useState<'closed' | 'opening' | 'open' | 'closing'>('closed');
  const [returned, setReturned] = React.useState(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  function open() {
    if (stage !== 'closed') return;
    setStage('opening');
    timerRef.current = setTimeout(() => setStage('open'), 720);
  }

  function close() {
    if (stage !== 'open') return;
    setStage('closing');
    timerRef.current = setTimeout(() => {
      setStage('closed');
      setReturned(true);
    }, 280);
  }

  if (stage === 'open' || stage === 'closing') {
    return (
      <OpenBook
        blob={blob}
        title={title}
        author={author}
        sample={sample}
        closing={stage === 'closing'}
        onClose={close}
      />
    );
  }
  return (
    <div className={returned ? 'qs-pay-back' : 'qs-pay-reveal'}>
      <div className="qs-shelfwrap qs-shelfwrap--lg">
        <Shelf lit={true}>
          <PayoffBook
            title={title}
            author={author}
            coverUrl={coverUrl}
            bg={bg}
            ink={ink}
            opening={stage === 'opening'}
            onOpen={open}
          />
        </Shelf>
      </div>
      <p className="qs-pay-hint">Click the book to look inside.</p>
    </div>
  );
}

function formatCategoryLabel(cat: string): string {
  switch (cat) {
    case 'frontmatter':
      return 'Front matter';
    case 'backmatter':
      return 'Back matter';
    case 'part':
      return 'Part divider';
    case 'uncategorized':
      return 'Review role';
    default:
      return 'Body';
  }
}

function formatMethodLabel(method: string): string {
  switch (method) {
    case 'style':
      return 'heading style';
    case 'contents':
      return 'from TOC';
    case 'new-page':
      return 'new page';
    case 'page-name':
      return 'named page';
    default:
      return method;
  }
}

function ManuscriptReportPanel({
  inspection,
  open,
  onToggle,
  onDownloadMarkdown,
}: {
  inspection: ManuscriptInspectResult;
  open: boolean;
  onToggle: () => void;
  onDownloadMarkdown: () => void;
}) {
  const { report } = inspection;
  const { wordCheck, headingsFound, removed, leftForWriter, titlePage } = report;
  const totalRemoved = removed.reduce((acc, r) => acc + r.count, 0);
  const writerItemsCount =
    leftForWriter.unfoundTocTitles.length +
    leftForWriter.uncertainHyphens.length +
    leftForWriter.uncategorizedPages.length +
    leftForWriter.ambiguousLines.length;

  return (
    <div className="qs-freport">
      <div className="qs-freport__bar">
        <div className="qs-freport__status">
          <span
            className={`qs-freport__dot${wordCheck.verified ? ' qs-freport__dot--ok' : ' qs-freport__dot--warn'}`}
            aria-hidden="true"
          />
          <div>
            <p className="qs-freport__headline">
              {wordCheck.verified
                ? `Verbatim word check passed — ${wordCheck.outputWords.toLocaleString()} words`
                : `Word check review needed — ${wordCheck.outputWords.toLocaleString()} words`}
            </p>
            <p className="qs-freport__meta">
              {headingsFound.length} heading{headingsFound.length === 1 ? '' : 's'} detected
              {' · '}
              {totalRemoved} non-book artifact{totalRemoved === 1 ? '' : 's'} cleaned
              {writerItemsCount > 0
                ? ` · ${writerItemsCount} item${writerItemsCount === 1 ? '' : 's'} left for your eye`
                : ' · Ready to typeset'}
            </p>
          </div>
        </div>

        <div className="qs-freport__actions">
          <button
            type="button"
            className="qs-payoff__again"
            onClick={onDownloadMarkdown}
            title="Download clean Beuk-ready Markdown"
          >
            <Icon name="file-text" size={13} />
            Clean .md
          </button>
          <button
            type="button"
            className="qs-payoff__again"
            onClick={onToggle}
            aria-expanded={open}
          >
            {open ? 'Hide report' : 'Inspect structure'}
          </button>
        </div>
      </div>

      {open && (
        <div className="qs-freport__body">
          {/* 1. Structure found */}
          <div className="qs-freport__section">
            <h4 className="qs-freport__subhead">1. Structure found</h4>
            {titlePage.title || titlePage.author || titlePage.dedication ? (
              <p className="qs-freport__tp">
                <strong>Title page:</strong> {titlePage.title || '—'}
                {titlePage.subtitle ? ` · ${titlePage.subtitle}` : ''}
                {titlePage.byLine ? ` · ${titlePage.byLine}` : ''}
                {titlePage.dedication ? ' · Includes unheaded dedication' : ''}
              </p>
            ) : (
              <p className="qs-freport__tp">
                No separate title page detected — manuscript opens directly into the book.
              </p>
            )}

            {headingsFound.length > 0 ? (
              <div className="qs-freport__list">
                {headingsFound.map((h, idx) => (
                  <div
                    key={`${h.title}-${idx}`}
                    className={`qs-freport__row${h.level === 2 ? ' qs-freport__row--sub' : ''}`}
                  >
                    <span className="qs-freport__lvl">{h.level === 1 ? '#' : '##'}</span>
                    <span className="qs-freport__htitle">{h.title}</span>
                    <span className="qs-freport__tag">{formatMethodLabel(h.foundBy)}</span>
                    <span className="qs-freport__role">{formatCategoryLabel(h.category)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="qs-freport__empty">
                No chapter headings were found in the source — your manuscript will flow as continuous text without inventing a “Chapter One”.
              </p>
            )}
          </div>

          {/* 2. Removed */}
          <div className="qs-freport__section">
            <h4 className="qs-freport__subhead">2. Removed non-book material</h4>
            {removed.length > 0 ? (
              <ul className="qs-freport__ul">
                {removed.map((item) => (
                  <li key={item.kind}>
                    <strong>{item.count}</strong> {item.label.toLowerCase()}
                    {item.kind === 'contact_lines'
                      ? ' (private details omitted from report)'
                      : item.firstExample
                        ? ` — e.g. “${item.firstExample}”`
                        : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="qs-freport__empty">
                No page numbers, running headers, typed tables of contents, or draft notes needed removal.
              </p>
            )}
          </div>

          {/* 3. Left for the writer */}
          <div className="qs-freport__section">
            <h4 className="qs-freport__subhead">3. Left for the writer</h4>
            {writerItemsCount === 0 ? (
              <p className="qs-freport__empty">
                Everything resolved cleanly — no unfound TOC titles, uncertain hyphen breaks, or ambiguous headings.
              </p>
            ) : (
              <ul className="qs-freport__ul">
                {leftForWriter.unfoundTocTitles.map((t, i) => (
                  <li key={`toc-${i}`}>
                    <strong>TOC entry not found in body:</strong> “{t}” (not guessed or placed)
                  </li>
                ))}
                {leftForWriter.uncategorizedPages.map((p, i) => (
                  <li key={`uncat-${i}`}>
                    <strong>Named page kept as chapter:</strong> “{p}” — confirm if it belongs in front or back matter
                  </li>
                ))}
                {leftForWriter.uncertainHyphens.map((h, i) => (
                  <li key={`hyph-${i}`}>
                    <strong>Line-end hyphen kept verbatim:</strong> “{h}” (joined form wasn’t found intact elsewhere)
                  </li>
                ))}
                {leftForWriter.ambiguousLines.map((a, i) => (
                  <li key={`amb-${i}`}>
                    <strong>Kept as prose:</strong> {a}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 4. Exact Word-Check Audit */}
          <div className="qs-freport__section">
            <h4 className="qs-freport__subhead">4. Word-count audit</h4>
            <div className="qs-freport__audit">
              <span>
                Source: <strong>{wordCheck.originalWords.toLocaleString()}</strong>
              </span>
              <span>
                Cleaned: <strong>{wordCheck.outputWords.toLocaleString()}</strong>
              </span>
              <span>
                Removed artifacts: <strong>{wordCheck.removedWords.toLocaleString()}</strong>
              </span>
              <span>
                Hyphen joins: <strong>{wordCheck.hyphenMerges.toLocaleString()}</strong>
              </span>
              <span>
                Unexplained delta: <strong>{wordCheck.unexplainedDelta}</strong>
              </span>
            </div>
            <p className="qs-freport__summary">{wordCheck.summary}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export function FormatPage() {
  const [phase, setPhase] = React.useState<'compose' | 'becoming' | 'done'>('compose');
  const [storyFile, setStoryFile] = React.useState<File | null>(null);
  const [coverFile, setCoverFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState('');
  const [subtitle, setSubtitle] = React.useState('');
  const [author, setAuthor] = React.useState('');
  const [theme, setTheme] = React.useState('classic');
  const [autoTypography, setAutoTypography] = React.useState(false);
  const [error, setError] = React.useState('');
  const [themes, setThemes] = React.useState<ThemeOption[]>(QS_THEME_FALLBACK);
  const [result, setResult] = React.useState<{ blob: Blob; filename: string } | null>(null);
  const [suggestions, setSuggestions] = React.useState<CoverSuggestion[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = React.useState(false);
  const [chosenPhoto, setChosenPhoto] = React.useState<CoverSuggestion | null>(null);
  const [inspection, setInspection] = React.useState<ManuscriptInspectResult | null>(null);
  const [inspecting, setInspecting] = React.useState(false);
  const [reportOpen, setReportOpen] = React.useState(false);

  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const coverRef = React.useRef<HTMLInputElement | null>(null);

  const [coverPreviewUrl, setCoverPreviewUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!coverFile) {
      setCoverPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(coverFile);
    setCoverPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const [photoPreviewUrl, setPhotoPreviewUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    setPhotoPreviewUrl(chosenPhoto ? chosenPhoto.thumb_url : null);
  }, [chosenPhoto]);

  React.useEffect(() => {
    let alive = true;
    api
      .fetchThemes()
      .then((list) => {
        if (!alive || !list.length) return;
        setThemes(list.map((t) => ({ id: t.id, name: t.display_name, note: t.description })));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function acceptStory(file: File) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!QS_ALLOWED.includes(ext)) {
      setError('I can read Word (.docx), RTF, plain text (.txt), or Markdown (.md) manuscripts.');
      return;
    }
    setError('');
    setStoryFile(file);
    setSuggestions([]);
    setChosenPhoto(null);
    setInspection(null);
    setReportOpen(false);

    const fallbackStem = stemFromFileName(file.name);
    if (!title) setTitle(fallbackStem);

    setInspecting(true);
    try {
      const inspected = await api.inspectManuscript(file);
      setInspection(inspected);
      if (inspected.titlePage.title) {
        setTitle(inspected.titlePage.title);
      } else if (!title) {
        setTitle(fallbackStem);
      }
      if (inspected.titlePage.subtitle) {
        setSubtitle(inspected.titlePage.subtitle);
      }
      if (inspected.titlePage.author) {
        setAuthor(inspected.titlePage.author);
      }
      // Open the report automatically if anything was cleaned or left for the writer
      const needsEye =
        inspected.report.removed.length > 0 ||
        inspected.report.leftForWriter.unfoundTocTitles.length > 0 ||
        inspected.report.leftForWriter.uncertainHyphens.length > 0 ||
        inspected.report.leftForWriter.uncategorizedPages.length > 0;
      if (needsEye) setReportOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not inspect that manuscript.');
    } finally {
      setInspecting(false);
    }
  }

  function onPickStory(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    if (f) void acceptStory(f);
  }

  function onPickCover(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    if (f) {
      setCoverFile(f);
      setChosenPhoto(null);
    }
  }

  function downloadCleanMarkdown() {
    if (!inspection) return;
    const stem = slugify(title || storyFile?.name || 'manuscript');
    const blob = new Blob([inspection.cleanMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${stem}-clean.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function loadSuggestions() {
    if (!storyFile || suggestionsLoading) return;
    setSuggestionsLoading(true);
    setSuggestions([]);
    setChosenPhoto(null);
    try {
      const passage = inspection
        ? inspection.cleanMarkdown.split(/\s+/).slice(0, 600).join(' ')
        : (await storyFile.text().catch(() => '')).split(/\s+/).slice(0, 600).join(' ');
      const data = await api.getCoverSuggestions({
        title: title || storyFile.name,
        passage,
        n: 3,
      });
      setSuggestions(data.suggestions || []);
    } catch {
      /* optional */
    } finally {
      setSuggestionsLoading(false);
    }
  }

  async function begin() {
    if (!storyFile) {
      setError('Bring me your story first — then we’ll begin.');
      return;
    }
    setError('');
    setResult(null);
    setPhase('becoming');
    try {
      let coverToSend: File | null = coverFile;
      if (!coverToSend && chosenPhoto) {
        const blob = await api.fetchCoverImage(chosenPhoto.url);
        const ext = blob.type.includes('svg') ? 'svg' : 'jpg';
        coverToSend = new File([blob], `cover.${ext}`, { type: blob.type || 'image/svg+xml' });
      }
      const [out] = await Promise.all([
        api.formatBook({
          file: storyFile,
          title: title || stemFromFileName(storyFile.name),
          subtitle,
          author: author || 'Unknown Author',
          theme,
          autoTypography,
          cover: coverToSend,
        }),
        api.calmDelay(1100),
      ]);
      setResult(out);
      setPhase('done');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong. Try again.';
      setError(msg);
      setPhase('compose');
    }
  }

  function reset() {
    setPhase('compose');
    setStoryFile(null);
    setCoverFile(null);
    setChosenPhoto(null);
    setTitle('');
    setSubtitle('');
    setAuthor('');
    setTheme('classic');
    setAutoTypography(false);
    setError('');
    setResult(null);
    setSuggestions([]);
    setInspection(null);
    setReportOpen(false);
  }

  function download() {
    if (!result) return;
    const name = result.filename || slugify(title) + '.epub';
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (phase === 'becoming') {
    return (
      <div className="qs-page qs-page--narrow">
        <Becoming
          lines={[
            'Preserving every word verbatim…',
            'Mapping chapters, parts, and front matter…',
            'Binding your EPUB 3 edition…',
            'Almost bound…',
          ]}
          sub="Every word kept intact. Every heading properly marked."
          duration={3600}
        />
      </div>
    );
  }

  if (phase === 'done') {
    const displayCover = coverPreviewUrl || photoPreviewUrl;
    const bookTitle = title || 'Your book';
    const bookAuthor = author || '';
    const pal = QS_COVER_PALETTE[theme] || QS_COVER_PALETTE.classic;
    const sample = (QS_THEME_PREVIEWS[theme] || QS_THEME_PREVIEWS.classic).sample;
    return (
      <div className="qs-page qs-page--narrow qs-payoff">
        <p className="qs-pay-announce">It’s your book now.</p>
        <p className="qs-pay-sub">
          {bookTitle}
          {bookAuthor ? ` — by ${bookAuthor}` : ''}. Bound in EPUB 3, word-for-word.
        </p>
        <BookExperience
          blob={result ? result.blob : null}
          title={bookTitle}
          author={bookAuthor}
          coverUrl={displayCover}
          bg={pal.bg}
          ink={pal.ink}
          sample={sample}
        />
        <div className="qs-payoff__action qs-pay-actions">
          <Button size="lg" icon="book-open" onClick={download}>
            Download your ebook
          </Button>
          {inspection && (
            <button type="button" className="qs-payoff__again" onClick={downloadCleanMarkdown}>
              <Icon name="file-text" size={13} />
              Download clean .md
            </button>
          )}
          <button type="button" className="qs-payoff__again" onClick={reset}>
            <Icon name="rotate-ccw" size={13} />
            Format another
          </button>
        </div>
      </div>
    );
  }

  const storyName = storyFile ? storyFile.name : '';
  const coverName = coverFile ? coverFile.name : '';
  const hasCover = !!(coverFile || chosenPhoto);

  return (
    <div className="qs-page qs-page--narrow">
      <p className="qs-lead">
        Turn your manuscript into a publication-grade EPUB 3 without changing a single word of your writing.
      </p>

      <div className="qs-step">
        <StepLabel n="1">Bring your story</StepLabel>
        <input
          ref={fileRef}
          type="file"
          accept=".docx,.rtf,.txt,.md,.markdown"
          onChange={onPickStory}
          style={QS_HIDDEN_INPUT}
          tabIndex={-1}
        />
        {storyName ? (
          <div className="qs-file qs-drop--filled">
            <span className="qs-file__name">
              <Icon name="file-text" size={18} className="qs-file__ico" />
              {storyName}
            </span>
            <button
              type="button"
              className="qs-payoff__again"
              onClick={() => fileRef.current?.click()}
            >
              Change
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="qs-drop"
            onClick={() => fileRef.current?.click()}
          >
            <span className="qs-drop__ico">
              <Icon name="book-open" size={28} />
            </span>
            <p className="qs-drop__line">Bring me your story.</p>
            <p className="qs-drop__hint">Word (.docx), RTF, plain text, or Markdown</p>
          </button>
        )}

        {inspecting && (
          <p className="qs-freport__loading">
            <Icon name="sparkles" size={14} />
            Inspecting headings, line wraps, scene breaks, and word integrity…
          </p>
        )}

        {inspection && !inspecting && (
          <ManuscriptReportPanel
            inspection={inspection}
            open={reportOpen}
            onToggle={() => setReportOpen((v) => !v)}
            onDownloadMarkdown={downloadCleanMarkdown}
          />
        )}

        {error ? (
          <p className="qs-note">
            <Icon name="circle-alert" size={16} />
            <span>{error}</span>
          </p>
        ) : null}
      </div>

      <div className="qs-step">
        <StepLabel n="2">Title &amp; author</StepLabel>
        <div className="qs-fields qs-fields--two">
          <div className="qs-field">
            <label className="qs-field__label" htmlFor="qs-title">
              Title
            </label>
            <input
              id="qs-title"
              className="qs-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="The name on the cover"
            />
          </div>
          <div className="qs-field">
            <label className="qs-field__label" htmlFor="qs-author">
              Author
            </label>
            <input
              id="qs-author"
              className="qs-input"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Your name"
            />
          </div>
        </div>
        <div className="qs-field" style={{ marginTop: 'var(--space-4)' }}>
          <label className="qs-field__label" htmlFor="qs-subtitle">
            Subtitle <span className="qs-field__opt">(optional)</span>
          </label>
          <input
            id="qs-subtitle"
            className="qs-input"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="A novel, a memoir, or leave blank"
          />
        </div>
      </div>

      <div className="qs-step">
        <StepLabel n="3">Choose a feeling</StepLabel>
        <div className="qs-themes">
          {themes.map((t) => (
            <ThemeCard key={t.id} theme={t} selected={theme === t.id} onSelect={setTheme} />
          ))}
        </div>

        <label className="qs-fopt">
          <input
            type="checkbox"
            checked={autoTypography}
            onChange={(e) => setAutoTypography(e.target.checked)}
          />
          <span>
            <strong>Auto-format typography</strong>
            <small>
              Curl straight quotes and convert <code>--</code> / <code>...</code> into em-dashes and ellipses. Off by default so your exact punctuation stays verbatim.
            </small>
          </span>
        </label>
      </div>

      {storyFile && (
        <div className="qs-step">
          <StepLabel n="4">
            Cover mood{' '}
            <Tooltip text="I'll read your story and suggest atmospheric covers. Pick one, upload your own, or skip — I'll generate a clean typographic cover either way." />
          </StepLabel>

          {suggestions.length === 0 && !suggestionsLoading && (
            <button
              type="button"
              className="qs-drop"
              style={{ padding: 'var(--space-6)', marginBottom: 'var(--space-4)' }}
              onClick={loadSuggestions}
            >
              <span className="qs-drop__ico">
                <Icon name="sparkles" size={22} />
              </span>
              <p className="qs-drop__line" style={{ fontSize: 'var(--fs-script)' }}>
                Suggest covers from your story
              </p>
              <p className="qs-drop__hint">I&apos;ll read your opening and find 3 atmospheric plates</p>
            </button>
          )}

          {suggestionsLoading && (
            <div className="qs-freport__loading" style={{ marginBottom: 'var(--space-4)' }}>
              <Icon name="sparkles" size={15} />
              Reading your story and finding atmospheric covers…
            </div>
          )}

          {suggestions.length > 0 && (
            <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 'var(--space-4)',
                  marginBottom: 'var(--space-3)',
                }}
              >
                {suggestions.map((photo, i) => (
                  <PhotoCard
                    key={i}
                    photo={photo}
                    selected={!!(chosenPhoto && chosenPhoto.url === photo.url)}
                    onSelect={setChosenPhoto}
                  />
                ))}
              </div>
              <button
                type="button"
                className="qs-payoff__again"
                onClick={loadSuggestions}
                disabled={suggestionsLoading}
                style={{ marginBottom: 'var(--space-4)' }}
              >
                <Icon name="refresh-cw" size={13} />
                {suggestionsLoading ? 'Finding more...' : 'Try different covers'}
              </button>
            </>
          )}

          {chosenPhoto && (
            <p className="qs-quiethint" style={{ marginBottom: 'var(--space-3)' }}>
              Art by {chosenPhoto.photographer} via {chosenPhoto.source}.{' '}
              <button
                type="button"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--ember-400)',
                  cursor: 'pointer',
                  padding: 0,
                  font: 'inherit',
                }}
                onClick={() => setChosenPhoto(null)}
              >
                Clear
              </button>
            </p>
          )}

          <input
            ref={coverRef}
            type="file"
            accept="image/*"
            onChange={onPickCover}
            style={QS_HIDDEN_INPUT}
            tabIndex={-1}
          />
          {coverName ? (
            <div className="qs-file qs-drop--filled">
              <span className="qs-file__name">
                <Icon name="file-text" size={18} className="qs-file__ico" />
                {coverName}
              </span>
              <button
                type="button"
                className="qs-payoff__again"
                onClick={() => coverRef.current?.click()}
              >
                Change
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="qs-drop"
              style={{ padding: 'var(--space-6)' }}
              onClick={() => coverRef.current?.click()}
            >
              <p className="qs-drop__line" style={{ fontSize: 'var(--fs-script)' }}>
                {hasCover ? 'Or upload your own cover' : 'Have a cover? Upload it.'}
              </p>
              <p
                className="qs-drop__hint"
                style={{
                  textTransform: 'none',
                  letterSpacing: 0,
                  fontFamily: 'var(--font-body)',
                  fontStyle: 'italic',
                }}
              >
                {hasCover ? 'Replaces the selected cover' : 'If not, I’ll make a simple one.'}
              </p>
            </button>
          )}
        </div>
      )}

      <div className="qs-actionrow">
        <Button size="lg" disabled={!storyFile || inspecting} onClick={begin}>
          Begin
        </Button>
        <span className="qs-quiethint">When you&apos;re ready. No rush.</span>
      </div>
    </div>
  );
}
