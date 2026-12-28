import React from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/DesignSystem';
import { CopyButton } from '../components/SharedUi';
import type { TabId } from '../types';

interface ShowcaseShot {
  id: string;
  title: string;
  caption: string;
  src: string;
  aspect: 'wide' | 'card';
  studio?: TabId;
}

const SHOWCASE_SHOTS: ShowcaseShot[] = [
  {
    id: 'home',
    title: 'Home — 360° Antique Service Globe',
    caption: 'Live Home screen featuring the interactive 360° parchment and brass library globe with five planted studio flags.',
    src: '/assets/showcase/qs_shot_home.png',
    aspect: 'wide',
    studio: 'home',
  },
  {
    id: 'format',
    title: 'Format — EPUB 3 Book Builder',
    caption: 'Drop a manuscript, set title and author, and choose bundled open-source literary typography themes.',
    src: '/assets/showcase/qs_shot_format.png',
    aspect: 'card',
    studio: 'format',
  },
  {
    id: 'blurb',
    title: 'Blurb — Back-Cover Copy & Jacket',
    caption: 'Compare three generated back-cover takes on a live paperback jacket preview with ISBN barcode and taglines.',
    src: '/assets/showcase/qs_shot_blurb.png',
    aspect: 'card',
    studio: 'blurb',
  },
  {
    id: 'promote',
    title: 'Promote — Trailer Shot List',
    caption: 'Timed scenes with real clips under each one. Click any search box to see its clips, and choose while later scenes arrive.',
    src: '/assets/showcase/qs_shot_promote.png',
    aspect: 'card',
    studio: 'promote',
  },
  {
    id: 'storymap',
    title: 'Story Map — Character Corkboard',
    caption: 'Draggable character cards pinned onto a dark corkboard with live SVG relationship threads and roles.',
    src: '/assets/showcase/qs_shot_storymap.png',
    aspect: 'card',
    studio: 'storymap',
  },
  {
    id: 'scout',
    title: 'Scout — From a Feeling to a Script',
    caption: 'Pick a feeling, open its script, and change it until it is yours.',
    src: '/assets/showcase/qs_shot_scout.png',
    aspect: 'card',
    studio: 'scout',
  },
  {
    id: 'make',
    title: 'Video Maker — Script to MP4',
    caption: 'Four steps: script, scenes, voice, video. Pick a clip for each scene, hear the voices, and download the MP4.',
    src: '/assets/showcase/qs_shot_make.png',
    aspect: 'card',
    studio: 'make',
  },
  {
    id: 'help',
    title: 'Help — Studio Handbook & API Guide',
    caption: 'A guide to every studio and the video maker, pictures of each page, typography specimens, and a copyable API reference.',
    src: '/assets/showcase/qs_shot_help.png',
    aspect: 'card',
    studio: 'help',
  },
];

const STUDIO_GUIDES: Array<{
  id: TabId;
  num: string;
  title: string;
  summary: string;
  inputs: string;
  outputs: string;
  steps: string[];
}> = [
  {
    id: 'format',
    num: '01',
    title: 'Format',
    summary: 'Turns plain manuscripts into bookstore-ready EPUB 3 files with embedded typography.',
    inputs: '.txt, .rtf, or .docx manuscript + optional custom cover image',
    outputs: 'Validated .epub archive, 3D cover preview, and in-browser OpenBook reader',
    steps: [
      'Drop your manuscript file and enter your book title and author name.',
      'Choose one of four bundled literary themes: Classic Literary, Cozy, Modern Clean, or Children’s.',
      'Select an atmospheric cover or upload your own artwork, then build and inspect pages live.',
    ],
  },
  {
    id: 'blurb',
    num: '02',
    title: 'Blurb',
    summary: 'Drafts back-cover copy, taglines, query hooks, and store keywords directly from your text.',
    inputs: 'Pasted manuscript excerpt (50+ words) or uploaded file + optional Story Map grounding',
    outputs: 'Three distinct back-cover takes, taglines, query paragraph, comps, and store keywords',
    steps: [
      'Paste a chapter or upload your draft; if you created a Story Map, ground your cast automatically.',
      'Choose a tone (Warm, Literary, Punchy, or Mysterious) and a length (Short, Medium, or Full).',
      'Compare three takes on the live book jacket preview and keep your favorites.',
    ],
  },
  {
    id: 'scout',
    num: '03',
    title: 'Scout',
    summary: 'Gives you a finished script for a feeling, to change and turn into a video.',
    inputs: 'One of seven feelings: trust, loss, faith, hope, sadness, joy or anger',
    outputs: 'Your own version of the script, up to 1,000 words',
    steps: [
      'Pick a feeling and its script opens. The original is locked, so picking it again always gives you a clean copy.',
      'Add or take out anything you like, up to 1,000 words. Your changes are kept under Versions when you pick another feeling.',
      'Changed your mind? Go back to any of your last 200 versions.',
      'When it is right, choose Make the video to open it in the video maker. Copy and Download are beside it. Over 1,000 words, Make the video waits until you cut some.',
    ],
  },
  {
    id: 'promote',
    num: '04',
    title: 'Promote',
    summary: 'Turns a script into timed scenes with clips, a thumbnail, a narration and a finished video.',
    inputs: 'Script or excerpt (100+ words) or uploaded document + orientation preference',
    outputs: 'Scenes with clips you choose, 1280×720 PNG thumbnails, WAV narration and an MP4 video',
    steps: [
      'Paste your teaser script or extract text from a document.',
      'Scenes appear one part at a time. Start choosing right away: your clips and searches stay put while the rest arrive.',
      'Click any search box under a scene to see its clips, or type your own search. Before you start, choose the clip length: 0–5, 0–10, 0–20 or 0–30 seconds.',
      'Open Thumbnail Studio to drag/resize cover art, Narrate to record a voice in your browser (press Hear it to try each voice first; a green note tells you when it is ready), or Make video to turn your chosen clips, the narration and the text into one MP4.',
    ],
  },
  {
    id: 'storymap',
    num: '05',
    title: 'Story Map',
    summary: 'Scans your cast into an interactive corkboard with threads, arcs, and an Imagine door.',
    inputs: 'Excerpt (10+ words), uploaded draft, or saved Story Map JSON',
    outputs: 'Draggable corkboard, Notion copy format, reusable JSON, and Imagine prompt seeds',
    steps: [
      'Paste your story, or choose “Or use a sample story” to try a full board of ten people first.',
      'Drag cards across the corkboard, click a string to see what is between two people, and click a card to read or edit its profile. Small notes show the places and objects tied to each person.',
      'Save the Story Map JSON to carry your cast cleanly into Blurb and Promote.',
    ],
  },
  {
    id: 'make',
    num: '06',
    title: 'Video Maker',
    summary: 'Takes a script to a finished video in four steps: Script, Scenes, Voice, Video.',
    inputs: 'A script from Scout, or your own: 100 to about 1,000 words, pasted or from a file',
    outputs: 'An MP4 with your clips, a recorded voice and, if you like, the words on screen',
    steps: [
      'Script: choose a shape (wide, tall or square) and a clip length (0–5, 0–10, 0–20 or 0–30 seconds), then Find my scenes.',
      'Scenes: pick a clip for each scene. Click another search box for different clips, or type your own search. A clip shorter than its scene repeats.',
      'Voice: press Hear it to try Michael, Heart and Emma, click a name to choose, then record. The first recording downloads the voice to your browser, so give it a few minutes.',
      'Video: choose how scenes change and whether the words show, press Play to check it, then Download MP4.',
      'Other ways to use this, at the bottom, has the shot list, the voice on its own and a thumbnail.',
    ],
  },
];

const API_EXAMPLES = [
  {
    service: 'Health',
    method: 'GET',
    path: '/api/health',
    desc: 'Verify server status, the active AI provider, the running build, and registered studios.',
    curl: 'curl -s http://localhost:8000/api/health',
  },
  {
    service: 'Allowance',
    method: 'GET',
    path: '/api/allowance',
    desc: 'See what you and the site have left. Asking uses nothing up.',
    curl: 'curl -s http://localhost:8000/api/allowance',
  },
  {
    service: 'Format',
    method: 'POST',
    path: '/api/format',
    desc: 'Convert a manuscript file into a validated EPUB 3 archive.',
    curl: 'curl -s -X POST http://localhost:8000/api/format -F "title=Harbor Glass" -F "author=Elena Vance" -F "theme=classic" -F "file=@manuscript.txt" -o book.epub',
  },
  {
    service: 'Blurb',
    method: 'POST',
    path: '/api/blurb',
    desc: 'Generate three back-cover blurb takes, taglines, and keywords.',
    curl: 'curl -s -X POST http://localhost:8000/api/blurb -F "tone=literary" -F "length=medium" -F "file=@chapter1.txt"',
  },
  {
    service: 'Promote',
    method: 'POST',
    path: '/api/promote/stream',
    desc: 'Stream progressive Server-Sent Events (SSE) scene shot lists.',
    curl: 'curl -sN -X POST http://localhost:8000/api/promote/stream -H "Content-Type: application/json" -d \'{"script":"Your 100+ word trailer script..."}\'',
  },
  {
    service: 'Story Map',
    method: 'POST',
    path: '/api/storymap/map',
    desc: 'Extract characters, roles, traits, and relationship links.',
    curl: 'curl -s -X POST http://localhost:8000/api/storymap/map -F "text=Chapter One. Clara met Mateo by the lighthouse."',
  },
  {
    service: 'Scout',
    method: 'POST',
    path: '/api/scout/research',
    desc: 'Stream a week of evidence about a feeling (server-sent events).',
    curl: 'curl -s -X POST http://localhost:8000/api/scout/research -H "Content-Type: application/json" -d \'{"feeling":"trust"}\'',
  },
];

export function HelpPage({
  onNavigate,
  onStartTour,
}: {
  onNavigate: (tab: TabId) => void;
  onStartTour: () => void;
}) {
  const [activeGuide, setActiveGuide] = React.useState<TabId>('format');
  const [lightbox, setLightbox] = React.useState<ShowcaseShot | null>(null);
  const [failedImages, setFailedImages] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    if (!lightbox) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setLightbox(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const guide = STUDIO_GUIDES.find((g) => g.id === activeGuide) || STUDIO_GUIDES[0];

  return (
    <div className="qs-page qs-help">
      {/* Split Editorial Hero */}
      <section className="qs-help-hero" data-tour="help-hero">
        <div className="qs-help-hero__copy">
          <p className="qs-kicker">Help · Documentation · GitHub Showcase</p>
          <h1 className="qs-page-title">The Quiet Shelf Handbook</h1>
          <p className="qs-page-lead">
            Everything you need to take a raw draft from first outline to finished EPUB, back-cover
            jacket, story corkboard, and book trailer—plus live typography specimens and API
            references.
          </p>
        </div>
        <button type="button" className="qs-btn qs-btn--primary" onClick={onStartTour}>
          <Icon name="compass" size={15} />
          <span>Start Guided Tour</span>
        </button>
      </section>

      {/* Interactive guide: the five studios and the video maker */}
      <section className="qs-help-section">
        <div className="qs-help-section__head">
          <h2>How Each Studio Works</h2>
          <div className="qs-seg" role="tablist" aria-label="Studio guides">
            {STUDIO_GUIDES.map((g) => (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={activeGuide === g.id}
                className={`qs-seg__btn${activeGuide === g.id ? ' is-active' : ''}`}
                onClick={() => setActiveGuide(g.id)}
              >
                {g.title}
              </button>
            ))}
          </div>
        </div>

        <div className="qs-guide-panel">
          <div className="qs-guide-panel__intro">
            <span className="qs-guide-panel__num">{guide.num}.</span>
            <div>
              <h3>{guide.id === 'make' ? guide.title : `${guide.title} Studio`}</h3>
              <p>{guide.summary}</p>
            </div>
            <button
              type="button"
              className="qs-btn qs-btn--primary qs-btn--sm"
              onClick={() => onNavigate(guide.id)}
            >
              <span>Open {guide.title}</span>
              <Icon name="arrow-right" size={13} />
            </button>
          </div>

          <div className="qs-guide-panel__meta">
            <div>
              <span className="qs-guide-panel__label">What goes in</span>
              <p>{guide.inputs}</p>
            </div>
            <div>
              <span className="qs-guide-panel__label">What comes out</span>
              <p>{guide.outputs}</p>
            </div>
          </div>

          <ol className="qs-guide-steps">
            {guide.steps.map((s, idx) => (
              <li key={idx}>
                <span className="qs-guide-steps__idx">0{idx + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Live Application Screenshots with Fullscreen Lightbox */}
      <section className="qs-help-section">
        <div className="qs-help-section__head">
          <h2>Application Screenshots</h2>
          <span className="qs-muted-mono">Click any screenshot to inspect full screen</span>
        </div>

        <div className="qs-gallery-grid">
          {SHOWCASE_SHOTS.map((shot) => (
            <figure
              key={shot.id}
              className={`qs-gallery-card${shot.aspect === 'wide' ? ' is-wide' : ''}`}
            >
              <button
                type="button"
                className="qs-gallery-card__imgbtn"
                onClick={() => setLightbox(shot)}
              >
                {failedImages[shot.id] ? (
                  <div className="qs-img-fallback">
                    <Icon name="image" size={24} />
                    <span>{shot.title}</span>
                  </div>
                ) : (
                  <img
                    src={shot.src}
                    alt={shot.title}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages((prev) => ({ ...prev, [shot.id]: true }))}
                  />
                )}
              </button>
              <figcaption className="qs-gallery-card__cap">
                <div>
                  <h3>{shot.title}</h3>
                  <p>{shot.caption}</p>
                </div>
                {shot.studio && (
                  <button
                    type="button"
                    className="qs-gallery-card__go"
                    onClick={() => onNavigate(shot.studio!)}
                  >
                    Open
                    <Icon name="arrow-right" size={12} />
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* Typography & Palette Specimen */}
      <section className="qs-help-section">
        <div className="qs-help-section__head">
          <h2>Typefaces &amp; Editorial Palette</h2>
          <span className="qs-muted-mono">Self-hosted WOFF2 · Zero external font requests</span>
        </div>

        <div className="qs-specimen-grid">
          <div className="qs-specimen-card">
            <span className="qs-specimen-meta">Display Serif · Newsreader</span>
            <p className="qs-specimen-display">Your story, made real.</p>
            <p className="qs-specimen-sample-display">
              Aa Bb Cc Dd Ee Ff Gg Hh Ii Jj Kk Ll Mm Nn Oo Pp Qq Rr Ss Tt Uu Vv Ww Xx Yy Zz
            </p>
          </div>

          <div className="qs-specimen-card">
            <span className="qs-specimen-meta">Reading Serif · Source Serif 4</span>
            <p className="qs-specimen-body">
              Set at a quiet 65-character measure with warm optical contrast for drafting blurbs,
              reading EPUB proofs, and reviewing story notes late into the evening.
            </p>
          </div>

          <div className="qs-specimen-card">
            <span className="qs-specimen-meta">Tabular Mono · IBM Plex Mono</span>
            <p className="qs-specimen-mono">
              POST /api/format · 200 OK · 142 ms · 01:24:08
            </p>
            <div className="qs-palette-row">
              <div className="qs-swatch">
                <span style={{ background: '#15110d' }} />
                <span>#15110D · Desk</span>
              </div>
              <div className="qs-swatch">
                <span style={{ background: '#1d1812' }} />
                <span>#1D1812 · Sheet</span>
              </div>
              <div className="qs-swatch">
                <span style={{ background: '#ede4d3' }} />
                <span>#EDE4D3 · Paper</span>
              </div>
              <div className="qs-swatch">
                <span style={{ background: '#c5893b' }} />
                <span>#C5893B · Lamp</span>
              </div>
              <div className="qs-swatch">
                <span style={{ background: '#7e2b23' }} />
                <span>#7E2B23 · Seal</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* API Quick Reference */}
      <section className="qs-help-section">
        <div className="qs-help-section__head">
          <h2>Local &amp; Hosted API Reference</h2>
        </div>

        <div className="qs-table-wrap">
          <table className="qs-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Method</th>
                <th>Endpoint</th>
                <th>Purpose</th>
                <th className="num">Example</th>
              </tr>
            </thead>
            <tbody>
              {API_EXAMPLES.map((row) => (
                <tr key={row.path}>
                  <td>{row.service}</td>
                  <td className="mono">{row.method}</td>
                  <td className="mono">{row.path}</td>
                  <td className="muted">{row.desc}</td>
                  <td className="num">
                    <CopyButton text={row.curl} label="Copy cURL" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Outside the page, whose entrance animation would keep it under the menu. */}
      {lightbox && createPortal(
        <div
          className="qs-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
          onClick={() => setLightbox(null)}
        >
          <div className="qs-lightbox__inner" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="qs-lightbox__close"
              onClick={() => setLightbox(null)}
              aria-label="Close full-screen preview"
            >
              <Icon name="x" size={18} />
            </button>
            <img src={lightbox.src} alt={lightbox.title} referrerPolicy="no-referrer" />
            <div className="qs-lightbox__meta">
              <h3>{lightbox.title}</h3>
              <p>{lightbox.caption}</p>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
