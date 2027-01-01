import React from 'react';
import ePub from 'epubjs';
import JSZip from 'jszip';
import { Button, Icon } from '../components/DesignSystem';
import { Becoming, Shelf, StartOver, StepLabel, Tooltip } from '../components/SharedUi';
import * as api from '../api';
import type { CoverSuggestion } from '../types';
import { useFileDrop } from '../fileDrop';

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
  romantic: {
    face: 'romantic',
    sample: 'He had written the letter four times, and every time it ended with her name.',
  },
  suspense: {
    face: 'suspense',
    sample: 'The light in the hall went out. She had not touched the switch.',
  },
  poetic: {
    face: 'poetic',
    sample: 'Morning again, and the field keeps what the night told it.',
  },
  epic: {
    face: 'epic',
    sample: 'Long before the walls were raised, there was a road, and a king who feared it.',
  },
};

const QS_THEME_FALLBACK: ThemeOption[] = [
  { id: 'classic', name: 'Classic Literary', note: 'Old-style serif, a drop cap, justified pages.' },
  { id: 'cozy', name: 'Cozy', note: 'Warm, roomy leading. A fireside read.' },
  { id: 'modern', name: 'Modern Clean', note: 'Tight, quiet, plenty of air.' },
  { id: 'children', name: "Children's", note: 'Big, gentle, generously spaced.' },
  { id: 'romantic', name: 'Romantic', note: 'Flowing italic titles and a soft, open page. For love stories.' },
  { id: 'suspense', name: 'Dark and Tense', note: 'Stark capitals, close lines and a night-dark cover. For thrillers and mysteries.' },
  { id: 'poetic', name: 'Poetic', note: 'Wide margins and quiet space between passages. For poems and reflections.' },
  { id: 'epic', name: 'Epic', note: 'Grand framed titles and a great opening letter. For fantasy and history.' },
];

const QS_COVER_PALETTE: Record<string, { bg: string; ink: string }> = {
  classic: { bg: '#f4f0e8', ink: '#28221c' },
  cozy: { bg: '#f7f1ee', ink: '#3c2e2e' },
  modern: { bg: '#fafafa', ink: '#18181c' },
  children: { bg: '#fff8e6', ink: '#2c3e50' },
  romantic: { bg: '#f6e7e4', ink: '#5e202c' },
  suspense: { bg: '#16181e', ink: '#e8e2d6' },
  poetic: { bg: '#ecf0ec', ink: '#2a3a36' },
  epic: { bg: '#1b2a38', ink: '#e2c88e' },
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
          {['modern', 'suspense'].includes(preview.face) ? <span className="qs-face-chapter">Chapter One</span> : null}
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

/** The cover that is really inside the finished book. */
async function coverInside(blob: Blob): Promise<Blob | null> {
  const zip = await JSZip.loadAsync(blob);
  const opfName = Object.keys(zip.files).find((n) => n.endsWith('.opf'));
  const opf = new DOMParser().parseFromString((await zip.file(opfName || '')?.async('string')) || '', 'application/xml');
  const href = [...opf.getElementsByTagName('item')]
    .find((i) => (i.getAttribute('properties') || '').split(' ').includes('cover-image'))
    ?.getAttribute('href');
  const image = href ? zip.file(opfName!.replace(/[^/]*$/, '') + href) : null;
  return image ? image.async('blob') : null;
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
  closing,
  onClose,
}: {
  blob: Blob | null;
  title: string;
  author: string;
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
                <p className="qs-ob__note">
                  The preview wouldn’t open here. Your whole book is in the download.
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
}: {
  blob: Blob | null;
  title: string;
  author: string;
  coverUrl: string | null;
  bg: string;
  ink: string;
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

  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const coverRef = React.useRef<HTMLInputElement | null>(null);

  const coverAsk = React.useRef(0); // covers that arrive after the page was cleared belong to nobody
  const suggestPage = React.useRef(0); // "Try different covers" asks for the next lot
  const [suggestNote, setSuggestNote] = React.useState('');
  const ownTitle = React.useRef(''); // the title we filled in from a file name, if it's still that

  const [boundCover, setBoundCover] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!result) return undefined;
    let url = '';
    let alive = true;
    coverInside(result.blob)
      .then((image) => {
        if (!image || !alive) return;
        url = URL.createObjectURL(image);
        setBoundCover(url);
      })
      .catch(() => {}); // the plain cover in the feeling's colours stays
    return () => {
      alive = false;
      setBoundCover(null);
      if (url) URL.revokeObjectURL(url);
    };
  }, [result]);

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

    suggestPage.current = 0;
    setSuggestNote('');
    if (!title || title === ownTitle.current) {
      ownTitle.current = stemFromFileName(file.name);
      setTitle(ownTitle.current);
    }
  }

  function onPickStory(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    e.target.value = ''; // so the same file can be chosen again
    if (f) void acceptStory(f);
  }

  function onPickCover(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) acceptCover(f);
  }

  function acceptCover(f: File) {
    setCoverFile(f);
    setChosenPhoto(null);
  }

  const storyDrop = useFileDrop((f) => void acceptStory(f));
  const coverDrop = useFileDrop(acceptCover);

  async function loadSuggestions() {
    if (!storyFile || suggestionsLoading) return;
    const ask = ++coverAsk.current;
    setSuggestionsLoading(true);
    setSuggestNote('');
    setSuggestions([]);
    setChosenPhoto(null);
    try {
      // Plain text is read here; Word and RTF go along for the server to read.
      const ext = (storyFile.name.split('.').pop() || '').toLowerCase();
      const plain = ext === 'txt' || ext === 'md' || ext === 'markdown';
      const passage = plain
        ? (await storyFile.text().catch(() => '')).split(/\s+/).slice(0, 600).join(' ')
        : '';
      const data = await api.getCoverSuggestions({
        title: title || storyFile.name,
        passage,
        file: plain ? null : storyFile,
        page: suggestPage.current + 1,
        n: 3,
      });
      if (ask !== coverAsk.current) return;
      const found = data.suggestions || [];
      suggestPage.current = found.length ? suggestPage.current + 1 : 0;
      setSuggestions(found);
      if (!found.length) setSuggestNote('No covers came back. Try again, upload your own, or carry on without one.');
    } catch (err) {
      if (ask === coverAsk.current) setSuggestNote(err instanceof Error ? err.message : 'Couldn’t look for covers just now.');
    } finally {
      if (ask === coverAsk.current) setSuggestionsLoading(false);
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
        coverToSend = new File([blob], 'cover', { type: blob.type });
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
          coverTitle: !coverFile, // a suggested photo has no words on it yet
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
    coverAsk.current += 1;
    setSuggestionsLoading(false);
    setPhase('compose');
    setStoryFile(null);
    setCoverFile(null);
    setChosenPhoto(null);
    setTitle('');
    ownTitle.current = '';
    suggestPage.current = 0;
    setSuggestNote('');
    setSubtitle('');
    setAuthor('');
    setTheme('classic');
    setAutoTypography(false);
    setError('');
    setResult(null);
    setSuggestions([]);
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
    const bookTitle = title || 'Your book';
    const bookAuthor = author || '';
    const pal = QS_COVER_PALETTE[theme] || QS_COVER_PALETTE.classic;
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
          coverUrl={boundCover}
          bg={pal.bg}
          ink={pal.ink}
        />
        <div className="qs-payoff__action qs-pay-actions">
          <Button size="lg" icon="book-open" onClick={download}>
            Download your ebook
          </Button>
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
      <div className="qs-pagetop">
        <p className="qs-lead">
          Turn your manuscript into a real EPUB 3 book without changing a single word of your writing.
        </p>
        <StartOver
          text="Clear everything on this page? Your own file isn’t touched."
          disabled={!(storyFile || coverFile || chosenPhoto || title || subtitle || author || autoTypography || theme !== 'classic')}
          onYes={reset}
        />
      </div>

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
            className={`qs-drop qs-scene qs-scene--books${storyDrop.over ? ' qs-drop--over' : ''}`}
            onClick={() => fileRef.current?.click()}
            {...storyDrop.drop}
          >
            <span className="qs-drop__ico">
              <Icon name="book-open" size={28} />
            </span>
            <p className="qs-drop__line">Bring me your story.</p>
            <p className="qs-drop__hint">Choose or drop a file: Word (.docx), RTF, plain text, or Markdown</p>
          </button>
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
            <Tooltip text="Suggestions are photos that suit your opening; I put your title and name on the one you pick. A cover you upload is used exactly as it is. Skip both and you get a simple one in the style of your feeling." />
          </StepLabel>

          {suggestNote ? (
            <p className="qs-note" role="status">
              <Icon name="circle-alert" size={16} />
              <span>{suggestNote}</span>
            </p>
          ) : null}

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
                    onSelect={(p) => {
                      setChosenPhoto(p);
                      setCoverFile(null);
                    }}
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
            accept="image/jpeg,image/png,image/webp"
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
              <button type="button" className="qs-payoff__again" onClick={() => setCoverFile(null)}>
                Remove
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`qs-drop${coverDrop.over ? ' qs-drop--over' : ''}`}
              style={{ padding: 'var(--space-6)' }}
              onClick={() => coverRef.current?.click()}
              {...coverDrop.drop}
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
        <Button size="lg" disabled={!storyFile} onClick={begin}>
          Begin
        </Button>
        <span className="qs-quiethint">When you&apos;re ready. No rush.</span>
      </div>
    </div>
  );
}
