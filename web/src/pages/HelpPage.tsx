import React from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/DesignSystem';
import { CopyButton } from '../components/SharedUi';
import type { TabId } from '../types';

interface GuideStep {
  text: string;
  /** A picture of this step, in /assets/help. */
  shot: string;
}

const STUDIO_GUIDES: Array<{
  id: TabId;
  num: string;
  title: string;
  summary: string;
  inputs: string;
  outputs: string;
  steps: GuideStep[];
}> = [
  {
    id: 'format',
    num: '01',
    title: 'Format',
    summary: 'Turns plain manuscripts into EPUB 3 books with their fonts built in.',
    inputs: 'A Word, RTF, text or Markdown manuscript + optional custom cover image',
    outputs: 'An .epub book, its cover, and in-browser OpenBook reader',
    steps: [
      { text: 'Drop in your manuscript, then add the title and author. Start over, at the top, clears the page.', shot: 'format-1' },
      { text: 'Choose a feeling for the pages: Classic Literary, Cozy, Modern Clean, Children’s, Romantic, Dark and Tense, Poetic or Epic. It sets the fonts, the spacing and the look of a generated cover.', shot: 'format-2' },
      { text: 'Pick a cover. Ask for three that suit your story, and the one you pick gets your title and name. Or upload your own, or skip this and get a simple one.', shot: 'format-3' },
      { text: 'Press Begin. Your book comes back bound, with every word as you wrote it.', shot: 'format-4' },
      { text: 'Click the book to turn its pages, then download the EPUB.', shot: 'format-5' },
    ],
  },
  {
    id: 'blurb',
    num: '02',
    title: 'Blurb',
    summary: 'Drafts back-cover copy, taglines, query hooks, and store keywords directly from your text.',
    inputs: 'Pasted manuscript excerpt (50+ words) or uploaded file + optional Story Map grounding',
    outputs: 'Up to three distinct back-cover takes, taglines, query paragraph, comps, and store keywords',
    steps: [
      { text: 'Paste a chapter or upload your draft. If you made a Story Map, your cast comes along. Start over, at the top, clears the page; blurbs you kept stay.', shot: 'blurb-1' },
      { text: 'Choose how it should sound (Warm, Literary, Punchy, Mysterious, Playful, Romantic, Hopeful or Dark) and how long it should be, then Find my words.', shot: 'blurb-2' },
      { text: 'Compare up to three takes on a real back cover, and keep the ones you like.', shot: 'blurb-3' },
      { text: 'Taglines, a store description and keywords are underneath, each with its own Copy. Download all puts everything in one text file.', shot: 'blurb-4' },
    ],
  },
  {
    id: 'scout',
    num: '03',
    title: 'Scout',
    summary: 'Shows what people are thinking about this week, and gives you the place to write your script.',
    inputs: 'The mood right now, a topic of the week or one you search for, one of seven feelings, or a script of your own, written here or from a file',
    outputs: 'A finished script, up to 1,000 words, ready to become a video in Promote',
    steps: [
      { text: 'Start with the mood right now: what people sound like today, which feelings came up, and a few of their own words. Update now listens again, shows each step as it happens, and rests for 20 minutes between readings.', shot: 'scout-1' },
      { text: 'Or open one of the week’s five topics, or search the others, for a way in, clips to go with it, and what people ask and say. Write about this gives you a titled, empty page with the idea beside you.', shot: 'scout-2' },
      { text: 'Or pick a feeling and its finished script opens. The original is locked, so picking it again always gives you a clean copy.', shot: 'scout-3' },
      { text: 'Write in the box or drop in a Word, RTF or text file, up to 1,000 words. Copy or Download it whenever you like. Versions keeps your last 200, so you can always go back.', shot: 'scout-4' },
      { text: 'When it is ready, choose Create video. It opens in Promote, where you pick clips, record a voice and make the video.', shot: 'scout-5' },
    ],
  },
  {
    id: 'promote',
    num: '04',
    title: 'Promote',
    summary: 'Takes a script to a finished video in four steps: Script, Scenes, Voice, Video.',
    inputs: 'A script from Scout, or your own: 100 to about 1,000 words, pasted or from a file',
    outputs: 'An MP4 with your clips, a recorded voice and, if you like, the words on screen, plus a thumbnail and the shot list',
    steps: [
      { text: 'Script: choose a shape (wide, tall or square) and a clip length (0–5, 0–10, 0–20 or 0–30 seconds), then Find my scenes. Copy and Download keep the script as text. Start over, under the steps, clears everything.', shot: 'promote-1' },
      { text: 'Scenes: pick a clip for each scene. Click another search box for different clips, or type your own search. Start right away: your choices stay put while later scenes arrive. A clip shorter than its scene repeats.', shot: 'promote-2' },
      { text: 'Voice: press Hear it to try Michael, Heart and Emma, click a name to choose, then record. The first recording downloads the voice to your browser, so give it a few minutes.', shot: 'promote-3' },
      { text: 'Video: choose how scenes change and whether the words show, press Play to check it, then Download MP4.', shot: 'promote-4' },
      { text: 'Other ways to use this, at the bottom, has a thumbnail, the voice on its own and the shot list.', shot: 'promote-5' },
    ],
  },
  {
    id: 'storymap',
    num: '05',
    title: 'Story Map',
    summary: 'Puts your cast on a corkboard: their pictures, the strings between them, and the places and objects that are theirs.',
    inputs: '10 to 3,000 words, pasted or from a file, or a saved Story Map + optional pictures of your characters',
    outputs: 'Draggable corkboard, a picture of it (PNG), a map file you can load again, text for Notion, Imagine questions, and an opening scene for an imagined cast',
    steps: [
      { text: 'Paste your story, or choose “Or use a sample story” to try a full board of ten people first. Start over, at the top, clears the page.', shot: 'storymap-1' },
      { text: 'Your cast goes up on the corkboard. Drag the cards anywhere. Small notes with icons show the places and objects tied to each person. Save as picture gives you the board as an image.', shot: 'storymap-2' },
      { text: 'Click a string to see what is between two people.', shot: 'storymap-3' },
      { text: 'Click a card to read or edit that person’s profile.', shot: 'storymap-4' },
      { text: 'Switch to List to read everyone straight through. Edit changes anything about a person, their relationships included, or removes them. Add someone is at the end. Stuck? Open the Imagine door below: it can invent a few characters or a whole cast, or ask you questions. An invented cast can then get an opening scene, 300 to 500 words long. Anything invented is stamped Imagined.', shot: 'storymap-5' },
      { text: 'Choose Add picture under anyone in List to put their face on the corkboard. Your map stays in this browser when you leave; Save map puts it all in a file you can load anywhere.', shot: 'storymap-6' },
    ],
  },
];

const API_EXAMPLES = [
  {
    service: 'Health',
    method: 'GET',
    path: '/api/health',
    desc: 'Verify server status, the active AI provider, the running build, and registered studios.',
    curl: 'curl -s https://quietshelf.studio/api/health',
  },
  {
    service: 'Call Quotas',
    method: 'GET',
    path: '/api/allowance',
    desc: 'See what you and the site have left. Asking uses nothing up.',
    curl: 'curl -s https://quietshelf.studio/api/allowance',
  },
  {
    service: 'Format',
    method: 'POST',
    path: '/api/format',
    desc: 'Convert a manuscript file into an EPUB 3 book.',
    curl: 'curl -s -X POST https://quietshelf.studio/api/format -F "title=Harbor Glass" -F "author=Elena Vance" -F "theme=classic" -F "file=@manuscript.txt" -o book.epub',
  },
  {
    service: 'Blurb',
    method: 'POST',
    path: '/api/blurb',
    desc: 'Generate up to three back-cover blurb takes, taglines, and keywords.',
    curl: 'curl -s -X POST https://quietshelf.studio/api/blurb -F "tone=literary" -F "length=medium" -F "file=@chapter1.txt"',
  },
  {
    service: 'Promote',
    method: 'POST',
    path: '/api/promote/stream',
    desc: 'Stream scenes as they are found (server-sent events). script.json holds {"script": "your 100 to 1,120 words"}.',
    curl: 'curl -sN -X POST https://quietshelf.studio/api/promote/stream -H "Content-Type: application/json" -d @script.json',
  },
  {
    service: 'Story Map',
    method: 'POST',
    path: '/api/storymap/map',
    desc: 'Extract characters, roles, traits, and relationship links.',
    curl: 'curl -s -X POST https://quietshelf.studio/api/storymap/map -F "text=Clara met Mateo by the lighthouse on the night her father came home from the sea."',
  },
  {
    service: 'Scout',
    method: 'GET',
    path: '/api/scout/topics',
    desc: 'The five topics of the week, each with an idea and the numbers behind it.',
    curl: 'curl -s https://quietshelf.studio/api/scout/topics',
  },
  {
    service: 'Scout',
    method: 'GET',
    path: '/api/scout/topics/mood',
    desc: 'The mood right now: the feelings counted, the words for it and when it was read. POST to the same address starts a new reading.',
    curl: 'curl -s https://quietshelf.studio/api/scout/topics/mood',
  },
];

const shotUrl = (shot: string) => `/assets/help/${shot}.webp`;

export function HelpPage({
  onNavigate,
  onStartTour,
}: {
  onNavigate: (tab: TabId) => void;
  onStartTour: () => void;
}) {
  const [activeGuide, setActiveGuide] = React.useState<TabId>('format');
  const [open, setOpen] = React.useState<number | null>(null) /* the step shown full screen */;
  const [failedImages, setFailedImages] = React.useState<Record<string, boolean>>({});

  const guide = STUDIO_GUIDES.find((g) => g.id === activeGuide) || STUDIO_GUIDES[0];
  const last = guide.steps.length - 1;

  React.useEffect(() => {
    if (open === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : Math.min(last, i + 1)));
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, last]);

  return (
    <div className="qs-page qs-help">
      {/* Split Editorial Hero */}
      <section className="qs-help-hero" data-tour="help-hero">
        <div className="qs-help-hero__copy">
          <p className="qs-kicker">Help · How to use it</p>
          <h1 className="qs-page-title">The Quiet Shelf Handbook</h1>
          <p className="qs-page-lead">
            Everything you need to take a raw draft from first outline to finished EPUB, back-cover
            jacket, story corkboard, and book trailer—plus live typography specimens and API
            references.
          </p>
        </div>
        <button type="button" className="qs-btn qs-btn--primary qs-btn--md" onClick={onStartTour}>
          <Icon name="compass" size={15} />
          <span>Start Guided Tour</span>
        </button>
      </section>

      {/* Interactive guide: the five studios */}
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
              <h3>{guide.title} Studio</h3>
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

          <p className="qs-muted-mono">Start to finish, {guide.steps.length} steps. Click a picture to see it larger.</p>
          <ol className="qs-guide-steps">
            {guide.steps.map((s, idx) => (
              <li key={s.shot}>
                <button
                  type="button"
                  className="qs-guide-steps__shot"
                  aria-label={`See step ${idx + 1} larger`}
                  onClick={() => setOpen(idx)}
                >
                  {failedImages[s.shot] ? (
                    <span className="qs-img-fallback">
                      <Icon name="image" size={24} />
                    </span>
                  ) : (
                    <img
                      src={shotUrl(s.shot)}
                      alt=""
                      width={1200}
                      height={750}
                      onError={() => setFailedImages((prev) => ({ ...prev, [s.shot]: true }))}
                    />
                  )}
                </button>
                <span className="qs-guide-steps__idx">0{idx + 1}</span>
                <span>{s.text}</span>
              </li>
            ))}
          </ol>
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
      {open !== null && createPortal(
        <div
          className="qs-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${guide.title}, step ${open + 1}`}
          onClick={() => setOpen(null)}
        >
          <div className="qs-lightbox__inner" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="qs-lightbox__close"
              onClick={() => setOpen(null)}
              aria-label="Close full-screen picture"
            >
              <Icon name="x" size={18} />
            </button>
            <img src={shotUrl(guide.steps[open].shot)} alt={guide.steps[open].text} />
            <div className="qs-lightbox__meta">
              <h3>
                {guide.title}, step {open + 1} of {guide.steps.length}
              </h3>
              <p>{guide.steps[open].text}</p>
              <div className="qs-lightbox__nav">
                <button type="button" className="qs-btn qs-btn--secondary qs-btn--sm" disabled={open === 0} onClick={() => setOpen(open - 1)}>
                  Back
                </button>
                <button type="button" className="qs-btn qs-btn--secondary qs-btn--sm" disabled={open === last} onClick={() => setOpen(open + 1)}>
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
