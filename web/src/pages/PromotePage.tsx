import React from 'react';
import { Button, Icon, ManuscriptCard, ScriptTextarea } from '../components/DesignSystem';
import {
  GroundRow,
  Tooltip,
  loadLastMap,
  mapFitsText,
  useKeptDraft,
  Flame,
  Lantern,
} from '../components/SharedUi';
import { FootagePicks } from '../components/FootagePicks';
import { ThumbnailStudio } from './ThumbnailStudio';
import { NarrateStudio } from './NarrateStudio';
import { VideoStudio } from './VideoStudio';
import * as api from '../api';
import { cleanCastings, safeHttpUrl } from '../safeUrl';
import { CLIP_LENGTHS, DEFAULT_CLIP_LENGTH } from '../videoOptions';
import { pexelsOrientation, toCard } from '../make/cards';
import { followFound, orderChunks, sceneKeys } from '../make/scenes';
import type { DisplayCard, FootageClip, ShotListCard } from '../types';

const QS_MIN_WORDS = 100;

function countWords(s: string): number {
  const t = s.trim();
  return t ? t.split(/\s+/).length : 0;
}

function runtimeFromWords(w: number): string {
  const secs = Math.round((w / 150) * 60);
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function orientationParam(orientation: string): string {
  const o = pexelsOrientation(orientation);
  return o ? `?orientation=${o}` : '';
}

const QS_CASTINGS_KEY = 'qs.promote.castings';
function loadCastings(): Record<string, { url: string }> {
  try {
    return cleanCastings(JSON.parse(localStorage.getItem(QS_CASTINGS_KEY) || '{}'));
  } catch {
    return {};
  }
}
function saveCastings(c: Record<string, { url: string }>): void {
  try {
    localStorage.setItem(QS_CASTINGS_KEY, JSON.stringify(c));
  } catch {
    /* ignore */
  }
}

interface StoredPromoteResult {
  segs: ShotListCard[];
  groundedBy: { n: number; fabricated: boolean } | null;
  found: Record<number, boolean>;
}

const QS_LAST_RESULT_KEY = 'qs.promote.lastresult';
function loadLastResult(): StoredPromoteResult | null {
  try {
    const raw = localStorage.getItem(QS_LAST_RESULT_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as StoredPromoteResult;
    if (!r || !Array.isArray(r.segs) || !r.segs.length) return null;
    return r;
  } catch {
    return null;
  }
}
function saveLastResult(r: StoredPromoteResult | null): void {
  try {
    if (r) localStorage.setItem(QS_LAST_RESULT_KEY, JSON.stringify(r));
    else localStorage.removeItem(QS_LAST_RESULT_KEY);
  } catch {
    /* ignore */
  }
}

const QS_SEARCH_STOPWORDS: Record<string, number> = {
  a: 1, an: 1, the: 1, of: 1, in: 1, on: 1, at: 1, by: 1, to: 1, with: 1, and: 1,
  or: 1, for: 1, from: 1, into: 1, over: 1, under: 1, near: 1, through: 1,
  against: 1, beside: 1, behind: 1, alone: 1, down: 1, up: 1, out: 1,
  two: 1, three: 1, four: 1, several: 1, many: 1, some: 1, one: 1,
  empty: 1, old: 1, new: 1, small: 1, large: 1, big: 1, dark: 1, bright: 1,
  quiet: 1, still: 1, grey: 1, gray: 1, abandoned: 1, weathered: 1, faded: 1,
  worn: 1, distant: 1, tiny: 1, huge: 1, warm: 1, cold: 1, soft: 1,
};

function qsCoreTerm(term: string): string {
  const words = String(term || '')
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9-]/g, ''))
    .filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (QS_SEARCH_STOPWORDS[w]) continue;
    if (w.length > 4 && (w.endsWith('ing') || w.endsWith('ly'))) continue;
    return w;
  }
  return words[0] || String(term || '');
}

const QS_VIDEO_SITES = [
  {
    id: 'pexels',
    label: 'Pexels',
    url: (term: string, op: string) =>
      `https://www.pexels.com/search/videos/${encodeURIComponent(term)}/${op}`,
  },
  {
    id: 'pixabay',
    label: 'Pixabay',
    url: (term: string) => `https://pixabay.com/videos/search/${encodeURIComponent(term)}/`,
  },
  {
    id: 'coverr',
    label: 'Coverr',
    url: (term: string) => `https://coverr.co/s?q=${encodeURIComponent(qsCoreTerm(term))}`,
  },
  {
    id: 'mixkit',
    label: 'Mixkit',
    url: (term: string) => `https://mixkit.co/free-stock-video/?q=${encodeURIComponent(term)}`,
  },
];

function isRealCard(c: DisplayCard): c is ShotListCard {
  return !c.pending;
}

export function PromotePage() {
  const [phase, setPhase] = React.useState<'compose' | 'becoming' | 'done'>(() =>
    loadLastResult() ? 'done' : 'compose'
  );
  const [text, setText] = useKeptDraft('qs.draft.promote');
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState('');
  const [found, setFound] = React.useState<Record<number, boolean>>(() => {
    const r = loadLastResult();
    return r ? r.found || {} : {};
  });
  const [segs, setSegs] = React.useState<DisplayCard[]>(() => {
    const r = loadLastResult();
    return r ? r.segs : [];
  });
  const [orientation, setOrientation] = React.useState('both');
  const [maxClip, setMaxClip] = React.useState(DEFAULT_CLIP_LENGTH);
  const [searchAt, setSearchAt] = React.useState<Record<string, number>>({}); // by scene text: which search shows its clips
  const [videoSite, setVideoSite] = React.useState('pexels');
  const [gmap] = React.useState(loadLastMap);
  const [useMap, setUseMap] = React.useState(() => {
    const m = loadLastMap();
    return !!(m && !m.fabricated);
  });
  const [groundedBy, setGroundedBy] = React.useState<{ n: number; fabricated: boolean } | null>(
    () => {
      const r = loadLastResult();
      return r ? r.groundedBy || null : null;
    }
  );
  const [castings, setCastings] = React.useState<Record<string, { url: string }>>(loadCastings);
  const [totalChunks, setTotalChunks] = React.useState(0);
  const [doneChunks, setDoneChunks] = React.useState(0);
  const [inputWordCount, setInputWordCount] = React.useState(0);
  const [showThumbnail, setShowThumbnail] = React.useState(false);
  const [showNarrate, setShowNarrate] = React.useState(false);
  const [showVideo, setShowVideo] = React.useState(false);
  const [mapTitle, setMapTitle] = React.useState('');
  const [remapBusy, setRemapBusy] = React.useState(false);
  const [mappableWords, setMappableWords] = React.useState(0);
  const [detectedTitle, setDetectedTitle] = React.useState('');
  const [exportOpen, setExportOpen] = React.useState(false);

  // What is on screen now, for scenes that arrive after the writer started choosing.
  const segsRef = React.useRef(segs);
  segsRef.current = segs;
  const foundRef = React.useRef(found);
  foundRef.current = found;

  const streamCleanupRef = React.useRef<(() => void) | null>(null);
  const chunkBufferRef = React.useRef<Record<number, ShotListCard[]>>({});
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const [, forceTick] = React.useState(0);
  const runStartRef = React.useRef(0);
  const lastEventRef = React.useRef(0);
  const chunkEstRef = React.useRef(4);

  const phrasePoolRef = React.useRef<string[]>([]);
  React.useEffect(() => {
    if (phase !== 'becoming') return;
    const ws = (text || '').split(/\s+/).filter(Boolean);
    const pool: string[] = [];
    for (let i = 0; i + 6 < ws.length && pool.length < 40; i += 17) {
      const frag = ws
        .slice(i, i + Math.min(7, 4 + (i % 4)))
        .join(' ')
        .replace(/[“”"]+/g, '')
        .replace(/[.,;:!?]+$/, '');
      if (frag.length > 12) pool.push(frag);
    }
    phrasePoolRef.current = pool.length ? pool : ['your piece'];
  }, [phase, text]);

  function busyReadingLine(): string {
    const pool = phrasePoolRef.current;
    if (!pool.length) return '';
    const elapsed = Math.max(0, (Date.now() - runStartRef.current) / 1000);
    const step = Math.floor(elapsed / 4);
    const frag = pool[step % pool.length];
    const verbs = [
      'Listening for names near “',
      'Weighing “',
      'Marking a beat around “',
      'Reading “',
      'Searching moods for “',
    ];
    const tails = ['”', '” against stock footage', '”', '”…', '”'];
    const v = step % verbs.length;
    return verbs[v] + frag + tails[v];
  }

  function elapsedLabel(): string {
    const s = Math.max(0, Math.floor((Date.now() - runStartRef.current) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  const mappingActive = totalChunks > 0 && doneChunks < totalChunks;
  React.useEffect(() => {
    if (!(phase === 'becoming' || mappingActive)) return undefined;
    const id = setInterval(() => forceTick((t) => t + 1), 400);
    return () => clearInterval(id);
  }, [phase, mappingActive]);

  function smoothPct(): number {
    if (totalChunks <= 0) return 0;
    const base = doneChunks / totalChunks;
    if (doneChunks >= totalChunks) return 100;
    const since = (Date.now() - (lastEventRef.current || runStartRef.current)) / 1000;
    const waveShare = Math.min(2, totalChunks - doneChunks) / totalChunks;
    const partial = Math.min(since / chunkEstRef.current, 0.92) * waveShare;
    return Math.min(99, Math.round((base + partial) * 100));
  }

  React.useEffect(
    () => () => {
      streamCleanupRef.current?.();
    },
    []
  );

  const words = countWords(text);

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!['docx', 'rtf', 'txt'].includes(ext)) {
      setError('I can only read Word (.docx), RTF, or plain text files. Try one of those?');
      return;
    }
    setError('');
    setFile(f);
    api
      .promoteExtract(f)
      .then((res) => {
        setText(res.text || '');
        if ((res.word_count || 0) < QS_MIN_WORDS) {
          setError(`That file looks short — make sure it has at least ${QS_MIN_WORDS} words.`);
        }
      })
      .catch((err) => {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not read that file. Try copying the text directly.'
        );
        setFile(null);
      });
  }

  function clearFile() {
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  function keepClip(names: string[], url: string) {
    const next = { ...castings };
    const safe = safeHttpUrl(url);
    names.forEach((n) => {
      if (safe) next[n] = { url: safe };
      else delete next[n];
    });
    setCastings(next);
    saveCastings(next);
  }

  function map() {
    const currentWords = countWords(text);
    if (currentWords < QS_MIN_WORDS) {
      setError(`Paste at least ${QS_MIN_WORDS} words to map your visuals.`);
      return;
    }
    const grounding = useMap && gmap && mapFitsText(gmap, text) ? gmap : null;
    setError('');
    setFound({});
    setSegs([]);
    segsRef.current = [];
    foundRef.current = {};
    setGroundedBy(null);
    setTotalChunks(0);
    setDoneChunks(0);
    setInputWordCount(currentWords);
    chunkBufferRef.current = {};
    runStartRef.current = Date.now();
    lastEventRef.current = 0;
    chunkEstRef.current = 4;
    setPhase('becoming');

    const cleanup = api.promoteStream(text, grounding, {
      onMeta(evt) {
        setMappableWords(evt.mappable_words || 0);
        setDetectedTitle(evt.title || '');
      },
      onChunk(newSegs, done, total, chunkIndex) {
        setTotalChunks(total);
        setDoneChunks(done);
        lastEventRef.current = Date.now();
        if (done > 0) {
          const measured = (Date.now() - runStartRef.current) / 1000 / done;
          chunkEstRef.current = Math.max(1, Math.min(90, measured));
        }
        chunkBufferRef.current[chunkIndex] = newSegs.map(toCard);
        const buffer = chunkBufferRef.current;
        const before = segsRef.current.filter(isRealCard);
        const { cards } = orderChunks(buffer, total, before);
        const nextFound = followFound(before, foundRef.current, cards);
        const ordered: DisplayCard[] = [];
        const limit = total || Object.keys(buffer).length;
        let at = 0;
        for (let k = 0; k < limit; k++) {
          if (buffer[k]) {
            ordered.push(...cards.slice(at, at + buffer[k].length));
            at += buffer[k].length;
          } else ordered.push({ pending: true, chunkIndex: k, index: `pending-${k}` });
        }
        if (ordered.length > 0) setPhase('done');
        segsRef.current = ordered;
        foundRef.current = nextFound;
        setSegs(ordered);
        setFound(nextFound);
        saveLastResult({
          segs: cards,
          groundedBy: grounding
            ? { n: grounding.characters.length, fabricated: !!grounding.fabricated }
            : null,
          found: nextFound,
        });
      },
      onDone(title) {
        setGroundedBy(
          grounding
            ? { n: grounding.characters.length, fabricated: !!grounding.fabricated }
            : null
        );
        setMapTitle(title || '');
        setPhase('done');
        setTotalChunks(0);
        setDoneChunks(0);
      },
      onError(msg) {
        // chunkBufferRef.current says whether anything arrived; the screen holds it, picks included.
        const received = Object.keys(chunkBufferRef.current).length ? segsRef.current.filter(isRealCard) : [];
        setTotalChunks(0);
        setDoneChunks(0);
        if (received.length) {
          // Keep what already arrived; the coverage line then reads
          // "⚠️ incomplete" and New piece re-runs the whole script.
          setSegs(received);
          setError(
            `${msg || 'Mapping stopped early.'} The cards below are what arrived; the rest of the piece wasn't mapped.`,
          );
          setPhase('done');
          return;
        }
        setError(msg || 'The mapping engine is unavailable right now. Try again in a moment.');
        setPhase('compose');
      },
    });
    streamCleanupRef.current = cleanup;
  }

  const realSegs = segs.filter(isRealCard);

  function toggle(i: number, v: boolean) {
    setFound((p) => {
      const next = { ...p, [i]: v };
      saveLastResult({ segs: realSegs, groundedBy, found: next });
      return next;
    });
  }

  function pickClip(index: number, clip: FootageClip | null) {
    const next = segs.map((s) => (isRealCard(s) && s.index === index ? { ...s, clip: clip || undefined } : s));
    const nextFound = { ...found, [index]: !!clip };
    setSegs(next);
    setFound(nextFound);
    saveLastResult({ segs: next.filter(isRealCard), groundedBy, found: nextFound });
  }

  function editTerm(cardIdx: number, termIdx: number, value: string) {
    setSegs((prev) => {
      const next = prev.map((s, i) => {
        if (i !== cardIdx || !isRealCard(s)) return s;
        return { ...s, edited: true, terms: s.terms.map((t, j) => (j === termIdx ? value : t)) };
      });
      saveLastResult({ segs: next.filter(isRealCard), groundedBy, found });
      return next;
    });
  }

  const doneCount = realSegs.filter((s) => found[s.index]).length;
  const mappedWords = realSegs.reduce((acc, s) => acc + countWords(s.excerpt), 0);
  const remapCount = realSegs.filter((s) => s.needsRemap).length;

  function notionText(): string {
    return realSegs
      .map(
        (s) =>
          `## ${String(s.index).padStart(2, '0')} · ${s.startTime}–${s.endTime} · ${s.mood}\n` +
          `${s.excerpt}\n` +
          `Clip ~${s.clipDurationSeconds}s\n` +
          `Search: ${s.terms.join(' / ')}\n`
      )
      .join('\n');
  }

  function remapUnmapped() {
    if (remapBusy) return;
    const runs: Array<{ a: number; n: number }> = [];
    realSegs.forEach((s, i) => {
      if (s.needsRemap) {
        const last = runs[runs.length - 1];
        if (last && last.a + last.n === i) last.n += 1;
        else runs.push({ a: i, n: 1 });
      }
    });
    if (!runs.length) return;

    const wordsIn = (a: number, b: number) =>
      countWords(
        realSegs
          .slice(a, b)
          .map((c) => c.excerpt)
          .join(' ')
      );

    const spans = runs.map((r) => {
      let a = r.a;
      let b = r.a + r.n;
      while (wordsIn(a, b) < QS_MIN_WORDS && (a > 0 || b < realSegs.length)) {
        if (b < realSegs.length) b += 1;
        else if (a > 0) a -= 1;
        if (wordsIn(a, b) >= QS_MIN_WORDS) break;
        if (a > 0) a -= 1;
      }
      return { a, b };
    });

    const merged: Array<{ a: number; b: number }> = [];
    spans
      .sort((x, y) => x.a - y.a)
      .forEach((s) => {
        const last = merged[merged.length - 1];
        if (last && s.a <= last.b) last.b = Math.max(last.b, s.b);
        else merged.push({ a: s.a, b: s.b });
      });

    const eligible = merged.filter((s) => wordsIn(s.a, s.b) >= QS_MIN_WORDS);
    if (!eligible.length) {
      setError('This piece is too short to remap a part of it on its own — use “New piece” to re-run the whole script.');
      return;
    }

    setRemapBusy(true);
    setError('');
    let ri = 0;

    function nextRun() {
      if (ri >= eligible.length) {
        setRemapBusy(false);
        return;
      }
      const span = eligible[ri++];
      const cards = realSegs.slice(span.a, span.b);
      const joined = 'Remap pass\n\n' + cards.map((c) => c.excerpt).join('\n');
      const buffer: Record<number, ShotListCard[]> = {};
      api.promoteStream(joined, null, {
        onChunk(newSegs, _d, _t, chunkIndex) {
          buffer[chunkIndex] = newSegs.map(toCard);
        },
        onDone() {
          const fresh: ShotListCard[] = [];
          Object.keys(buffer)
            .map(Number)
            .sort((a, b) => a - b)
            .forEach((k) => buffer[k].forEach((c) => fresh.push(c)));
          if (fresh.length) {
            setSegs((prev) => {
              const at = prev.findIndex((s) => isRealCard(s) && s.excerpt === cards[0].excerpt);
              if (at === -1) return prev;
              const out = prev.slice(0, at).concat(fresh, prev.slice(at + cards.length));
              let idx = 0;
              out.forEach((c) => {
                if (isRealCard(c)) {
                  idx += 1;
                  c.index = idx;
                }
              });
              saveLastResult({ segs: out.filter(isRealCard), groundedBy, found });
              return out;
            });
          }
          nextRun();
        },
        onError(msg) {
          setError(msg || 'Remap failed — try again in a moment.');
          setRemapBusy(false);
        },
      });
    }
    nextRun();
  }

  function downloadFile(name: string, mime: string, content: string) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function exportBase(): string {
    return (
      (mapTitle || 'shot-list')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'shot-list'
    );
  }

  function exportNotion() {
    downloadFile(
      `${exportBase()}.md`,
      'text/markdown',
      (mapTitle ? `# ${mapTitle}\n\n` : '') + notionText()
    );
  }

  function csvEscape(v: unknown): string {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportCsv() {
    const rows: Array<Array<string | number>> = [
      ['#', 'Start', 'End', 'Excerpt', 'Mood', 'Clip (s)', 'Search terms', 'Found'],
    ];
    realSegs.forEach((s) => {
      rows.push([
        s.index,
        s.startTime,
        s.endTime,
        s.excerpt,
        s.mood,
        s.clipDurationSeconds,
        s.terms.join(' / '),
        found[s.index] ? 'yes' : '',
      ]);
    });
    downloadFile(
      `${exportBase()}.csv`,
      'text/csv',
      rows.map((r) => r.map(csvEscape).join(',')).join('\n')
    );
  }

  function applyRealDurations(durs: Array<{ index: number; seconds: number }>) {
    setSegs((prev) => {
      let t = 0;
      const fmt = (s: number) => {
        const m = Math.floor(s / 60);
        const ss = Math.round(s % 60);
        return `${m}:${String(ss).padStart(2, '0')}`;
      };
      const out = prev.map((s) => {
        if (!isRealCard(s)) return s;
        const d = durs.find((x) => x.index === s.index);
        if (!d) return s;
        const start = t;
        const end = t + d.seconds;
        t = end;
        return {
          ...s,
          startTime: fmt(start),
          endTime: fmt(end),
          clipDurationSeconds: Math.max(1, Math.round(d.seconds)),
        };
      });
      saveLastResult({ segs: out.filter(isRealCard), groundedBy, found });
      return out;
    });
  }

  function clearAll() {
    setPhase('compose');
    setFound({});
    setError('');
    setSegs([]);
    setGroundedBy(null);
    setFile(null);
    setText('');
    if (fileRef.current) fileRef.current.value = '';
    saveLastResult(null);
  }

  if (phase === 'becoming') {
    const pct = smoothPct();
    const barLabel =
      totalChunks > 0
        ? `Mapping segment ${doneChunks + 1} of ${totalChunks}`
        : 'Reading your piece…';
    return (
      <div className="qs-page">
        <div className="qs-mapprogress">
          <Lantern />
          <p className="qs-mapprogress__title">Mapping your footage</p>
          <p className="qs-mapprogress__label">{barLabel}</p>
          <div
            className="qs-mapprogress__track"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Mapping progress"
          >
            <div
              className={`qs-mapprogress__fill${
                totalChunks === 0 ? ' qs-mapprogress__fill--indeterminate' : ''
              }`}
              style={totalChunks > 0 ? { width: `${pct}%` } : {}}
            />
          </div>
          <p className="qs-mapprogress__pct">
            {(totalChunks > 0 ? `${pct}%` : 'Getting started…') + ' · ' + elapsedLabel()}
          </p>
          <p
            className="qs-quiethint"
            style={{ marginTop: 'var(--space-4)', textAlign: 'center', minHeight: '1.4em' }}
          >
            {busyReadingLine()}
          </p>
        </div>
      </div>
    );
  }

  if (showNarrate) {
    return (
      <NarrateStudio
        segments={realSegs}
        onClose={() => setShowNarrate(false)}
        onDurations={applyRealDurations}
      />
    );
  }

  if (showVideo) {
    return (
      <VideoStudio
        segments={realSegs}
        title={mapTitle}
        shape={orientation === 'both' ? 'horizontal' : orientation}
        onShape={setOrientation}
        maxClip={maxClip}
        onPick={pickClip}
        onDurations={applyRealDurations}
        onClose={() => setShowVideo(false)}
      />
    );
  }

  if (showThumbnail) {
    return (
      <ThumbnailStudio
        segments={realSegs}
        title={mapTitle}
        onClose={() => setShowThumbnail(false)}
      />
    );
  }

  if (phase === 'done') {
    const isLoading = totalChunks > 0 && doneChunks < totalChunks;
    const keys = sceneKeys(realSegs);
    const currentSite = QS_VIDEO_SITES.find((x) => x.id === videoSite) || QS_VIDEO_SITES[0];
    return (
      <div className="qs-page">
        <p className="qs-lead">
          Your visuals, scene by scene. Pick a clip for each, then make the video.
        </p>
        {error ? (
          <p className="qs-note">
            <Icon name="circle-alert" size={16} />
            <span>{error}</span>
          </p>
        ) : null}

        <div className="qs-mapline">
          <Icon name="list-checks" size={16} />
          <span className="qs-mapline__count">
            {String(doneCount).padStart(2, '0')} of {String(realSegs.length).padStart(2, '0')} mapped
          </span>
          {mappedWords > 0 && inputWordCount > 0 ? (
            <span className="qs-quiethint" style={{ marginLeft: 'var(--space-3)' }}>
              · {mappedWords.toLocaleString()} of{' '}
              {(mappableWords || inputWordCount).toLocaleString()} words covered
              {isLoading
                ? null
                : mappedWords < (mappableWords || inputWordCount)
                ? ' ⚠️ incomplete'
                : ' ✓'}
              {!isLoading && detectedTitle ? (
                <span>
                  {' '}
                  · title: “{detectedTitle}”
                </span>
              ) : null}
            </span>
          ) : null}
          {isLoading ? <Flame /> : null}
          {isLoading ? (
            <span className="qs-quiethint" style={{ marginLeft: 'var(--space-3)' }}>
              — still finding scenes, {doneChunks} of {totalChunks} parts done. Choose clips and search meanwhile.
            </span>
          ) : null}
          <span style={{ flex: 1 }} />
          {!isLoading && remapCount > 0 ? (
            <button
              type="button"
              className="qs-payoff__again"
              disabled={remapBusy}
              style={{
                marginRight: 'var(--space-3)',
                color: 'var(--ember-400)',
                borderColor: 'var(--ember-500)',
              }}
              onClick={remapUnmapped}
            >
              <Icon name="rotate-ccw" size={13} />
              {remapBusy ? 'Remapping…' : `Remap ${remapCount} unmapped`}
            </button>
          ) : null}
          {!isLoading && realSegs.length > 0 ? (
            <button
              type="button"
              className="qs-payoff__again"
              style={{ marginRight: 'var(--space-3)' }}
              onClick={() => setShowThumbnail(true)}
            >
              <Icon name="image" size={13} />
              Thumbnail Studio
            </button>
          ) : null}
          {!isLoading && realSegs.length > 0 ? (
            <button
              type="button"
              className="qs-payoff__again"
              style={{ marginRight: 'var(--space-3)' }}
              onClick={() => setShowNarrate(true)}
            >
              <Icon name="mic" size={13} />
              Narrate
            </button>
          ) : null}
          {!isLoading && realSegs.length > 0 ? (
            <button
              type="button"
              className="qs-payoff__again"
              style={{ marginRight: 'var(--space-3)' }}
              onClick={() => setShowVideo(true)}
            >
              <Icon name="film" size={13} />
              Make video
            </button>
          ) : null}
          <button
            type="button"
            className="qs-payoff__again"
            style={{ marginRight: 'var(--space-3)' }}
            onClick={clearAll}
          >
            <Icon name="rotate-ccw" size={13} />
            New piece
          </button>
          <span className="qs-exportwrap">
            <button
              type="button"
              className="qs-payoff__again"
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              onClick={() => setExportOpen((o) => !o)}
            >
              <Icon name="download" size={13} />
              Export
              <Icon name="chevron-down" size={12} />
            </button>
            {exportOpen ? (
              <>
                <span className="qs-exportmenu__scrim" onClick={() => setExportOpen(false)} />
                <span className="qs-exportmenu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="qs-exportmenu__item"
                    onClick={() => {
                      setExportOpen(false);
                      exportNotion();
                    }}
                  >
                    <Icon name="file-text" size={13} />
                    For Notion (.md)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="qs-exportmenu__item"
                    onClick={() => {
                      setExportOpen(false);
                      exportCsv();
                    }}
                  >
                    <Icon name="table" size={13} />
                    Spreadsheet (.csv)
                  </button>
                </span>
              </>
            ) : null}
          </span>
        </div>

        <div className="qs-groundrow" role="radiogroup" aria-label="Video source">
          {QS_VIDEO_SITES.map((site) => (
            <button
              key={site.id}
              type="button"
              role="radio"
              aria-checked={videoSite === site.id}
              className={`qs-pill${videoSite === site.id ? ' qs-pill--on' : ''}`}
              onClick={() => setVideoSite(site.id)}
            >
              {site.label}
            </button>
          ))}
        </div>

        {groundedBy ? (
          <p className="qs-quiethint" style={{ margin: 'var(--space-4) 0 var(--space-6) 0' }}>
            Grounded by your story map · {groundedBy.n}{' '}
            {groundedBy.n === 1 ? 'character' : 'characters'}
            {groundedBy.fabricated ? ' · imagined cast, on your request' : ''}
          </p>
        ) : null}

        <div className="qs-board" style={{ marginTop: 'var(--space-6)' }}>
          {segs.map((s, idx) => {
            const key = isRealCard(s) ? keys[realSegs.indexOf(s)] : s.index;
            if (!isRealCard(s)) {
              return (
                <div className="qs-deal" key={key}>
                  <div className="qs-deal--pending" aria-busy="true" aria-live="polite">
                    <Flame />
                    <span className="qs-quiethint">Mapping this part of your story…</span>
                  </div>
                </div>
              );
            }
            const at = searchAt[s.excerpt] || 0;
            const search = s.terms[at] ?? s.terms[0];
            return (
              <div className="qs-deal" key={key} style={{ animationDelay: `${idx * 60}ms` }}>
                <ManuscriptCard
                  index={s.index}
                  startTime={s.startTime}
                  endTime={s.endTime}
                  excerpt={s.excerpt}
                  mood={s.mood}
                  moodTone={s.moodTone}
                  clipDurationSeconds={s.clipDurationSeconds}
                  terms={s.terms}
                  termHref={(t) => currentSite.url(t, orientationParam(orientation))}
                  onTermChange={(ti, v) => editTerm(idx, ti, v)}
                  activeTerm={videoSite === 'pexels' ? at : undefined}
                  onTermSelect={videoSite === 'pexels' ? (ti) => setSearchAt((m) => ({ ...m, [s.excerpt]: ti })) : undefined}
                  found={!!found[s.index]}
                  onFoundChange={(v) => toggle(s.index, v)}
                />
                <div className="qs-casting">
                  {s.needsRemap ? (
                    <p
                      className="qs-quiethint"
                      style={{ color: 'var(--ember-400)', margin: '0 0 var(--space-2) 0' }}
                    >
                      <Icon name="circle-alert" size={14} /> Placeholder terms from your text — hit
                      “Remap” above to try again.
                    </p>
                  ) : null}
                  {s.terms.length && videoSite === 'pexels' ? (
                    <FootagePicks
                      term={search}
                      orientation={pexelsOrientation(orientation)}
                      maxSeconds={maxClip}
                      searchUrl={currentSite.url(search, orientationParam(orientation))}
                      selected={s.clip}
                      onPick={remapBusy ? undefined : (clip) => pickClip(s.index, clip)}
                    />
                  ) : s.terms.length ? (
                    <a
                      className="qs-casting__link"
                      href={currentSite.url(s.terms[0], orientationParam(orientation))}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {`Open in ${currentSite.label}${
                        orientation !== 'both' ? ` (${orientation})` : ''
                      } ↗`}
                    </a>
                  ) : null}
                  {s.cast
                    .filter((n) => castings[n] && safeHttpUrl(castings[n].url))
                    .map((n) => (
                      <a
                        key={n}
                        className="qs-casting__link"
                        href={safeHttpUrl(castings[n].url) || undefined}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {`You used this clip for ${n} ↗`}
                      </a>
                    ))}
                  {found[s.index] && s.cast.length ? (
                    <input
                      className="qs-input qs-casting__input"
                      placeholder={`Keep the clip link for ${s.cast.join(' & ')} — paste it here…`}
                      defaultValue={(castings[s.cast[0]] || {}).url || ''}
                      onBlur={(e) => keepClip(s.cast, e.target.value.trim())}
                      aria-label={`Clip link for ${s.cast.join(' and ')}`}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {isLoading ? (
          <div style={{ marginTop: 'var(--space-6)' }}>
            <div
              className="qs-mapprogress__track"
              style={{ maxWidth: '440px', margin: '0 auto' }}
              role="progressbar"
              aria-valuenow={smoothPct()}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Mapping progress"
            >
              <div className="qs-mapprogress__fill" style={{ width: `${smoothPct()}%` }} />
            </div>
            <p className="qs-quiethint" style={{ textAlign: 'center', marginTop: 'var(--space-3)' }}>
              Mapping segment {doneChunks} of {totalChunks} — more on their way…
            </p>
          </div>
        ) : (
          <div
            className="qs-actionrow qs-actionrow--center"
            style={{ marginTop: 'var(--space-12)' }}
          >
            <button type="button" className="qs-payoff__again" onClick={clearAll}>
              <Icon name="rotate-ccw" size={13} />
              Map a different piece
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="qs-page">
      <p className="qs-lead">
        Paste your writing. I&apos;ll map it into a calm shot-by-shot video plan.
      </p>
      <div className="qs-markwrap">
        {!text ? (
          <span className="qs-markwrap__ico" aria-hidden="true">
            <Icon name="film" size={120} />
          </span>
        ) : null}
        <ScriptTextarea
          value={text}
          onChange={setText}
          placeholder="Paste your writing here…"
          minHeight={260}
          ariaLabel="Your writing"
        />
      </div>

      <div className="qs-or">
        <span>or</span>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".docx,.rtf,.txt"
        onChange={onPickFile}
        style={{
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
        }}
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
        <button type="button" className="qs-drop" onClick={() => fileRef.current?.click()}>
          <span className="qs-drop__ico">
            <Icon name="file-text" size={28} />
          </span>
          <p className="qs-drop__line">Bring me your writing.</p>
          <p className="qs-drop__hint">Word, RTF, or text</p>
        </button>
      )}
      <div className="qs-meter">
        <span>
          <strong>{words.toLocaleString()}</strong> words
        </span>
        <span aria-hidden="true">·</span>
        <span>
          ≈ <strong>{runtimeFromWords(words)}</strong> runtime
        </span>
        {text ? (
          <>
            <span aria-hidden="true">·</span>
            <span>draft kept</span>
          </>
        ) : null}
      </div>
      {gmap && mapFitsText(gmap, text) ? (
        <GroundRow map={gmap} use={useMap} onChange={setUseMap} />
      ) : null}
      <div className="qs-groundrow" role="radiogroup" aria-label="Preferred footage orientation">
        {['both', 'horizontal', 'vertical', 'square'].map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={orientation === o}
            className={`qs-pill${orientation === o ? ' qs-pill--on' : ''}`}
            onClick={() => setOrientation(o)}
          >
            {o === 'both'
              ? 'Any'
              : o === 'horizontal'
              ? 'Horizontal'
              : o === 'vertical'
              ? 'Vertical'
              : 'Square'}
          </button>
        ))}
        <Tooltip text="The shape of footage to look for: wide (horizontal), tall (vertical), or square. It applies to the clips under each scene and to the links. Your search words stay as they are." />
      </div>
      <div className="qs-groundrow" role="radiogroup" aria-label="Clip length">
        {CLIP_LENGTHS.map((l) => (
          <button
            key={l.s}
            type="button"
            role="radio"
            aria-checked={maxClip === l.s}
            className={`qs-pill${maxClip === l.s ? ' qs-pill--on' : ''}`}
            onClick={() => setMaxClip(l.s)}
          >
            {l.label}
          </button>
        ))}
        <Tooltip text="The longest Pexels clip to offer under each scene. A clip shorter than its scene repeats in the video. Links to other video sites are not filtered." />
      </div>
      {error ? (
        <p className="qs-note">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}
      <div className="qs-actionrow">
        <Button size="lg" icon="sparkles" onClick={map}>
          Map my visuals
        </Button>
      </div>
    </div>
  );
}
