import React from 'react';
import { Button, Icon, ScriptTextarea, Stamp } from '../components/DesignSystem';
import {
  Becoming,
  CopyButton,
  StartOver,
  GroundRow,
  Tooltip,
  loadLastMap,
  useKeptDraft,
} from '../components/SharedUi';
import { mapFitsSource } from '../grounding';
import { saveBlob } from '../make/saveBlob';
import * as api from '../api';
import type { BlurbResult, KeptBlurb } from '../types';
import { useFileDrop } from '../fileDrop';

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

const QS_TONES = [
  { id: 'warm', label: 'Warm', eg: 'A story about finding your way home — and the people who help you get there.' },
  { id: 'literary', label: 'Literary', eg: 'In the silence between sentences, the truth of who we are quietly assembles itself.' },
  { id: 'punchy', label: 'Punchy', eg: 'She had 48 hours. One name. No backup.' },
  { id: 'mysterious', label: 'Mysterious', eg: 'Something followed her home. She just didn’t know it yet.' },
  { id: 'playful', label: 'Playful', eg: 'She came home for one weekend. The goat had other plans.' },
  { id: 'romantic', label: 'Romantic', eg: 'He left the porch light on for eleven years and never once said why.' },
  { id: 'hopeful', label: 'Hopeful', eg: 'The roof was gone. The door still opened. That was enough to begin with.' },
  { id: 'dark', label: 'Dark', eg: 'The house was paid for. So was everything that happened in it.' },
];

const QS_LENGTHS = [
  { id: 'short', label: 'Short' },
  { id: 'medium', label: 'Medium' },
  { id: 'full', label: 'Full' },
];

const BLURB_READS = 2000; // words; server sample_text
const QS_KEPT_KEY = 'qs.blurb.kept';
const QS_OPEN_KEY = 'qs.blurb.open'; // the words on screen, so changing tabs doesn't lose them

interface OpenBlurb {
  result: BlurbResult;
  comps: string[];
  take: number;
  tone: string;
  length: string;
  groundedBy: { n: number; fabricated: boolean } | null;
}

function loadOpenBlurb(): OpenBlurb | null {
  try {
    const o = JSON.parse(localStorage.getItem(QS_OPEN_KEY) || 'null') as OpenBlurb | null;
    return o && o.result && typeof o.result.back_cover === 'string' ? o : null;
  } catch {
    return null;
  }
}

function loadKeptBlurbs(): KeptBlurb[] {
  try {
    return (JSON.parse(localStorage.getItem(QS_KEPT_KEY) || '[]') as KeptBlurb[]) || [];
  } catch {
    return [];
  }
}

function saveKeptBlurbs(list: KeptBlurb[]): boolean {
  try {
    localStorage.setItem(QS_KEPT_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

function countWordsB(s: string): number {
  const t = (s || '').trim();
  return t ? t.split(/\s+/).length : 0;
}

function RCard({
  label,
  copyText,
  children,
}: {
  label: string;
  copyText?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="qs-rcard">
      <div className="qs-rcard__head">
        <span className="qs-rcard__label">{label}</span>
        {copyText != null ? <CopyButton text={copyText} /> : null}
      </div>
      {children}
    </section>
  );
}

export function BlurbPage() {
  const [open] = React.useState(loadOpenBlurb);
  const [phase, setPhase] = React.useState<'compose' | 'becoming' | 'done'>(open ? 'done' : 'compose');
  const [text, setText] = useKeptDraft('qs.draft.blurb');
  const [file, setFile] = React.useState<File | null>(null);
  // The uploaded file's extracted text, used only to decide whether the saved
  // Story Map belongs to this book. null = not read yet (or unreadable).
  const [fileText, setFileText] = React.useState<string | null>(null);
  const fileTokenRef = React.useRef<File | null>(null);
  const [tone, setTone] = React.useState(open?.tone || 'warm');
  const [length, setLength] = React.useState(open?.length || 'medium');
  const [error, setError] = React.useState('');
  const [result, setResult] = React.useState<BlurbResult | null>(open?.result || null);
  const [take, setTake] = React.useState(open?.take || 0);
  const [comps, setComps] = React.useState<string[]>(open?.comps || []);
  const [kept, setKept] = React.useState<KeptBlurb[]>(loadKeptBlurbs);
  const [keptTakes, setKeptTakes] = React.useState<number[]>([]);
  const [notSaved, setNotSaved] = React.useState(false);
  const [gmap] = React.useState(loadLastMap);
  const [useMap, setUseMap] = React.useState(() => {
    const m = loadLastMap();
    return !!(m && !m.fabricated);
  });
  const [groundedBy, setGroundedBy] = React.useState<{ n: number; fabricated: boolean } | null>(open?.groundedBy || null);
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    try {
      if (phase === 'done' && result) {
        localStorage.setItem(QS_OPEN_KEY, JSON.stringify({ result, comps, take, tone, length, groundedBy }));
      } else if (phase === 'compose') localStorage.removeItem(QS_OPEN_KEY);
    } catch {
      /* ignore */
    }
  }, [phase, result, comps, take, tone, length, groundedBy]);

  const words = countWordsB(text);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    if (f) acceptFile(f);
  }

  function acceptFile(f: File) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!['docx', 'rtf', 'txt'].includes(ext)) {
      setError('I can only read Word (.docx), RTF, or text files for now. Try one of those?');
      return;
    }
    setError('');
    setFile(f);
    setFileText(null);
    fileTokenRef.current = f;
    api
      .promoteExtract(f)
      .then((res) => {
        if (fileTokenRef.current === f) setFileText(res.text || '');
      })
      .catch(() => {
        /* unreadable here: the map simply won't ground; /api/blurb still reads the file */
      });
  }

  const storyDrop = useFileDrop(acceptFile);

  /** Back to a blank page. Kept blurbs stay. */
  function startOver() {
    setPhase('compose');
    setText('');
    clearFile();
    setTone('warm');
    setLength('medium');
    setError('');
    setNotSaved(false);
    setResult(null);
    setGroundedBy(null);
  }

  function clearFile() {
    setFile(null);
    setFileText(null);
    fileTokenRef.current = null;
    if (fileRef.current) fileRef.current.value = '';
  }

  async function find() {
    if (!file && countWordsB(text) < 50) {
      setError('There’s not enough here yet. Paste a few paragraphs (50+ words), or bring the file.');
      return;
    }
    const grounding = useMap && gmap && mapFitsSource(gmap, text, !!file, fileText) ? gmap : null;
    setError('');
    setResult(null);
    setPhase('becoming');
    try {
      const [res] = await Promise.all([
        api.generateBlurb({
          text,
          file,
          tone,
          length,
          mapJson: grounding ? JSON.stringify(grounding) : undefined,
        }),
        api.calmDelay(1200),
      ]);
      setResult(res);
      setTake(0);
      setComps(res.comps || []);
      setKeptTakes([]);
      setGroundedBy(
        grounding ? { n: grounding.characters.length, fabricated: !!grounding.fabricated } : null
      );
      setPhase('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      setPhase('compose');
    }
  }

  if (phase === 'becoming') {
    return (
      <div className="qs-page qs-page--narrow">
        <Becoming
          lines={['Reading between the lines…', 'Listening for the heart of it…', 'Finding your words…']}
          sub="Almost there."
          duration={3600}
        />
      </div>
    );
  }

  if (phase === 'done' && result) {
    const taglines = result.taglines || [];
    const keywords = result.keywords || [];
    const taglineCopy = taglines.map((t, i) => `${i + 1}. ${t}`).join('\n');
    const variants =
      result.back_cover_variants && result.back_cover_variants.length
        ? result.back_cover_variants
        : [result.back_cover];
    const takeIdx = Math.min(take, variants.length - 1);

    const downloadAll = () => {
      const part = (head: string, body?: string) => (body && body.trim() ? `${head.toUpperCase()}\n\n${body.trim()}` : '');
      const all = [
        ...variants.map((v, i) => part(variants.length > 1 ? `Back cover, take ${i + 1}` : 'Back cover', v)),
        part('Taglines', taglineCopy),
        part('Query paragraph', result.query_paragraph || ''),
        part('Store description', result.short_description),
        part('Comp titles', comps.join('\n')),
        part('Suggested keywords', keywords.join(', ')),
      ];
      saveBlob('blurb.txt', new Blob([all.filter(Boolean).join('\n\n\n')], { type: 'text/plain' }));
    };

    const keepThis = () => {
      const entry: KeptBlurb = {
        id: 'k' + Date.now(),
        ts: Date.now(),
        tone,
        length,
        back_cover: variants[takeIdx],
        taglines,
        keywords,
        short_description: result.short_description,
        query_paragraph: result.query_paragraph,
        comps,
      };
      const next = [entry, ...kept];
      const saved = saveKeptBlurbs(next);
      setNotSaved(!saved);
      if (!saved) return;
      setKept(next);
      setKeptTakes([...keptTakes, takeIdx]);
    };

    return (
      <div className="qs-page qs-page--narrow">
        <div className="qs-pagetop">
          <p className="qs-lead">Here are your words. Take the ones that feel like the book.</p>
          <StartOver text="Clear your story and these words? Blurbs you kept stay." disabled={false} onYes={startOver} />
        </div>
        {groundedBy ? (
          <p className="qs-quiethint" style={{ marginBottom: 'var(--space-6)' }}>
            Grounded by your story map · {groundedBy.n}{' '}
            {groundedBy.n === 1 ? 'character' : 'characters'}
            {groundedBy.fabricated ? (
              <>
                {' '}
                <Stamp tone="ember">Imagined</Stamp>
              </>
            ) : null}
          </p>
        ) : null}
        <div className="qs-results">
          <section>
            <div
              className="qs-rcard__head"
              style={{ border: 'none', margin: '0 0 var(--space-4)', padding: 0 }}
            >
              <span className="qs-rcard__label">Back-cover copy</span>
            </div>
            {variants.length > 1 ? (
              <div className="qs-takes" role="radiogroup" aria-label="Back-cover takes">
                {variants.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={takeIdx === i}
                    className={`qs-take${takeIdx === i ? ' qs-take--on' : ''}`}
                    onClick={() => setTake(i)}
                  >
                    Take {String(i + 1).padStart(2, '0')}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="qs-bcr" aria-label="Back cover preview">
              <hr className="qs-bcr__rule" />
              <p className="qs-bcr__text">{variants[takeIdx]}</p>
              <hr className="qs-bcr__rule" />
              <div className="qs-bcr__code" aria-hidden="true">
                <span className="qs-bcr__bars" />
                <span className="qs-bcr__isbn">ISBN 978-1-83904-627-1</span>
              </div>
            </div>
            <div className="qs-bcr-actions">
              <CopyButton text={variants[takeIdx]} label="Copy back-cover copy" />
              <button type="button" className="qs-copy" onClick={keepThis} disabled={keptTakes.includes(takeIdx)}>
                <Icon name={keptTakes.includes(takeIdx) ? 'check' : 'feather'} size={13} />
                {keptTakes.includes(takeIdx) ? 'Kept on your shelf' : 'Keep this blurb'}
              </button>
              <button type="button" className="qs-copy" onClick={downloadAll}>
                <Icon name="download" size={13} />
                Download all
              </button>
              <Tooltip label="About saving" text="Keep this blurb puts this take in a list on this page, in this browser. Download all is a text file with every take and everything below." />
            </div>
            {notSaved ? (
              <p className="qs-note" role="status">
                <Icon name="circle-alert" size={16} />
                <span>This browser wouldn’t save it. Use Copy or Download all instead.</span>
              </p>
            ) : null}
          </section>

          <RCard label="Taglines" copyText={taglineCopy}>
            <ul className="qs-taglines">
              {taglines.map((t, i) => (
                <li className="qs-tagline" key={i}>
                  <span className="qs-tagline__n">{String(i + 1).padStart(2, '0')}</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </RCard>

          {result.query_paragraph ? (
            <RCard label="Query paragraph" copyText={result.query_paragraph}>
              <p className="qs-store">{result.query_paragraph}</p>
            </RCard>
          ) : null}

          <RCard label="Store description" copyText={result.short_description}>
            <p className="qs-store">{result.short_description}</p>
          </RCard>

          {comps.length ? (
            <RCard label="Comp titles" copyText={comps.join('\n')}>
              <div className="qs-comps">
                {comps.map((c, i) => (
                  <input
                    key={i}
                    className="qs-compinput"
                    value={c}
                    aria-label={`Comp title ${i + 1}`}
                    onChange={(e) =>
                      setComps((prev) => prev.map((p, j) => (j === i ? e.target.value : p)))
                    }
                  />
                ))}
              </div>
              <p className="qs-quiethint" style={{ marginTop: 'var(--space-3)' }}>
                Suggestions to edit — you know your shelf best.
              </p>
            </RCard>
          ) : null}

          <RCard label="Suggested keywords" copyText={keywords.join(', ')}>
            <div className="qs-keywords">
              {keywords.map((k) => (
                <span className="qs-kw" key={k}>
                  {k}
                </span>
              ))}
            </div>
          </RCard>
        </div>
        <div className="qs-actionrow">
          <button
            type="button"
            className="qs-payoff__again"
            onClick={() => setPhase('compose')}
          >
            <Icon name="refresh-cw" size={13} />
            Try a different tone
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="qs-page qs-page--narrow">
      <div className="qs-pagetop">
        <p className="qs-lead">
          Paste your story, or bring the file. I’ll find the words to describe it.
        </p>
        <StartOver text="Clear your story and choices? Blurbs you kept stay." disabled={!text && !file} onYes={startOver} />
      </div>

      <div className="qs-step">
        <div className="qs-markwrap">
          {!text && !file ? (
            <span className="qs-markwrap__ico" aria-hidden="true">
              <Icon name="feather" size={120} />
            </span>
          ) : null}
          <ScriptTextarea
            value={text}
            onChange={setText}
            placeholder="Paste your story here…"
            minHeight={220}
            ariaLabel="Your story"
            className="qs-scene qs-scene--desk"
          />
        </div>
        <div className="qs-or">
          <span>or</span>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".docx,.rtf,.txt"
          onChange={onPick}
          style={QS_HIDDEN_INPUT}
          tabIndex={-1}
        />
        {file ? (
          <div className="qs-file qs-drop--filled">
            <span className="qs-file__name">
              <Icon name="file-text" size={18} className="qs-file__ico" />
              {file.name}
            </span>
            <button type="button" className="qs-payoff__again" onClick={clearFile}>
              Remove
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={`qs-drop qs-scene qs-scene--desk${storyDrop.over ? ' qs-drop--over' : ''}`}
            onClick={() => fileRef.current?.click()}
            {...storyDrop.drop}
          >
            <span className="qs-drop__ico">
              <Icon name="file-text" size={28} />
            </span>
            <p className="qs-drop__line">Bring me your story.</p>
            <p className="qs-drop__hint">Choose or drop a file: Word, RTF, or text</p>
          </button>
        )}
        {file || words > BLURB_READS ? (
          <p className="qs-quiethint" style={{ marginTop: 'var(--space-3)' }}>
            {file ? 'Using your file. If it is long, I' : 'This is long, so I'}’ll read the opening 1,200 words and 800 from the middle.
          </p>
        ) : null}
        {!file && text ? (
          <div className="qs-meter">
            <span>
              <strong>{words.toLocaleString()}</strong> words
            </span>
            <span aria-hidden="true">·</span>
            <span>
              ≈ <strong>{Math.max(1, Math.round(words / 230))}</strong> min read
            </span>
            <span aria-hidden="true">·</span>
            <span>draft kept</span>
          </div>
        ) : null}
        {gmap && mapFitsSource(gmap, text, !!file, fileText) ? (
          <GroundRow map={gmap} use={useMap} onChange={setUseMap} />
        ) : null}
        {error ? (
          <p className="qs-note">
            <Icon name="circle-alert" size={16} />
            {error}
          </p>
        ) : null}
      </div>

      <div className="qs-step">
        <p className="qs-steplabel">
          How should it sound?{' '}
          <Tooltip text="Each one changes the sentences, not your story: how long they run, what they dwell on, what they hold back. The line on each card is our own example, not from your book." />
        </p>
        <div className="qs-tonecards">
          {QS_TONES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`qs-tonecard${tone === t.id ? ' qs-tonecard--on' : ''}`}
              onClick={() => setTone(t.id)}
              aria-pressed={tone === t.id}
            >
              <span className="qs-tonecard__label">{t.label}</span>
              <p className="qs-tonecard__eg">{t.eg}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="qs-step">
        <p className="qs-steplabel">How much of it?</p>
        <div className="qs-pills" role="radiogroup" aria-label="Blurb length">
          {QS_LENGTHS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={length === l.id}
              className={`qs-pill${length === l.id ? ' qs-pill--on' : ''}`}
              onClick={() => setLength(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {kept.length ? (
        <div className="qs-step">
          <p className="qs-steplabel">Kept blurbs</p>
          <div className="qs-kept">
            {kept.map((k) => (
              <div className="qs-keptrow" key={k.id}>
                <p className="qs-keptrow__line">{k.back_cover}</p>
                <span className="qs-keptrow__meta">
                  {k.tone} ·{' '}
                  {new Date(k.ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>
                <button
                  type="button"
                  className="qs-payoff__again"
                  onClick={() => {
                    setResult({
                      back_cover: k.back_cover,
                      back_cover_variants: [k.back_cover],
                      taglines: k.taglines || [],
                      keywords: k.keywords || [],
                      short_description: k.short_description,
                      query_paragraph: k.query_paragraph,
                      comps: k.comps || [],
                    });
                    setComps(k.comps || []);
                    setTone(k.tone);
                    setTake(0);
                    setLength(k.length || 'medium');
                    setKeptTakes([0]);
                    setGroundedBy(null);
                    setPhase('done');
                  }}
                >
                  Open
                </button>
                <button
                  type="button"
                  className="qs-payoff__again"
                  aria-label="Remove kept blurb"
                  onClick={() => {
                    const next = kept.filter((x) => x.id !== k.id);
                    setKept(next);
                    saveKeptBlurbs(next);
                  }}
                >
                  <Icon name="x" size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="qs-actionrow">
        <Button size="lg" icon="sparkles" onClick={find}>
          Find my words
        </Button>
      </div>
    </div>
  );
}
