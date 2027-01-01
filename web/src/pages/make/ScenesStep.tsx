import React from 'react';
import { Tooltip } from '../../components/SharedUi';
import { Icon, SearchChip, Stamp } from '../../components/DesignSystem';
import { FootagePicks } from '../../components/FootagePicks';
import * as api from '../../api';
import { saveBlob } from '../../make/saveBlob';
import { toCard } from '../../make/cards';
import { prefetch } from '../../make/footageCache';
import { otherSites } from '../../make/extras';
import { countWords, MAKE_MIN_WORDS, type Cast, type FlowAction } from '../../make/flowState';
import { castingOffers, recordCasting, remapSpans, spliceRemapped } from '../../make/scenes';
import { safeHttpUrl, type Castings } from '../../safeUrl';
import type { FootageClip, ShotListCard, StoryMapData } from '../../types';

const PREFETCH_AHEAD = 2;

function pexelsSearch(term: string, orientation: string): string {
  return `https://www.pexels.com/search/videos/${encodeURIComponent(term)}/${orientation ? `?orientation=${orientation}` : ''}`;
}

/** Step 2: the selected scene's text, its picked clip, and Pexels clips to pick from. */
export function ScenesStep({
  scenes,
  selected,
  mapping,
  cast,
  storyMap,
  missed,
  orientation,
  maxClip,
  dispatch,
  castings,
  onCastings,
}: {
  scenes: ShotListCard[];
  selected: number;
  mapping: boolean;
  cast: Cast | null;
  storyMap: StoryMapData | null; // the map these scenes were grounded in, for a remap
  missed: number;
  orientation: string; // Pexels orientation, '' = any
  maxClip: number; // seconds
  dispatch: React.Dispatch<FlowAction>;
  castings: Castings;
  onCastings: (next: Castings) => void;
}) {
  const scene = scenes[selected];
  const [remapBusy, setRemapBusy] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [searchAt, setSearchAt] = React.useState<Record<string, number>>({}); // by scene text: which search shows its clips
  const scenesRef = React.useRef(scenes);
  scenesRef.current = scenes;
  const remapStopRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => remapStopRef.current?.(), []);

  // Warm the next scenes' first clips so they are there when the writer gets to them.
  React.useEffect(() => {
    for (let i = selected + 1; i <= selected + PREFETCH_AHEAD && i < scenes.length; i++) {
      const term = scenes[i].terms[0];
      if (term) void prefetch(term, orientation, api.promoteFootage, maxClip);
    }
  }, [selected, scenes.length, orientation, maxClip]);

  const withClip = scenes.filter((c) => c.clip).length;
  const remap = mapping ? null : remapSpans(scenes, MAKE_MIN_WORDS);
  const remapCount = scenes.filter((c) => c.needsRemap).length;

  function pick(card: ShotListCard, clip: FootageClip | null) {
    dispatch({ type: 'pick', index: card.index, clip });
    if (clip && card.cast.length) {
      const next = recordCasting(castings, card.cast, clip);
      if (next !== castings) onCastings(next);
    }
  }

  async function downloadClip(card: ShotListCard) {
    const url = safeHttpUrl(card.clip?.video_url);
    if (!url) return;
    setSaving(true);
    setNote('');
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error();
      saveBlob(`scene-${String(card.index).padStart(2, '0')}-pexels-${card.clip?.id}.mp4`, await resp.blob());
    } catch {
      setNote('That clip couldn’t be downloaded. Try again.');
    } finally {
      setSaving(false);
    }
  }

  function editTerm(at: number, value: string) {
    if (!scene) return;
    dispatch({
      type: 'scenes',
      cards: scenes.map((c) => (c.index === scene.index ? { ...c, edited: true, terms: c.terms.length ? c.terms.map((t, i) => (i === at ? value : t)) : [value] } : c)),
    });
  }

  function remapUnmapped() {
    if (!remap || remapBusy) return;
    if (!remap.spans.length) {
      setNote('This piece is too short to remap a part of it on its own — use “New piece” in Script to run the whole script again.');
      return;
    }
    const jobs = remap.spans.map((sp) => scenes.slice(sp.a, sp.b));
    setRemapBusy(true);
    setNote('');
    let ri = 0;
    const next = () => {
      if (ri >= jobs.length) {
        remapStopRef.current = null;
        setRemapBusy(false);
        return;
      }
      const cards = jobs[ri++];
      const buffer: Record<number, ShotListCard[]> = {};
      remapStopRef.current = api.promoteStream(
        'Remap pass\n\n' + cards.map((c) => c.excerpt).join('\n'),
        storyMap,
        {
          onChunk(segs, _d, _t, chunkIndex) {
            buffer[chunkIndex] = segs.map(toCard);
          },
          onDone() {
            const fresh = Object.keys(buffer)
              .map(Number)
              .sort((a, b) => a - b)
              .flatMap((k) => buffer[k]);
            const out = spliceRemapped(scenesRef.current, cards[0].excerpt, cards.length, fresh);
            if (out !== scenesRef.current) {
              const words = (list: ShotListCard[]) => list.reduce((n, c) => n + countWords(c.excerpt), 0);
              dispatch({ type: 'missed', more: words(scenesRef.current) - words(out) });
              dispatch({ type: 'scenes', cards: out });
            }
            next();
          },
          onError(msg) {
            remapStopRef.current = null;
            setNote(msg || 'Remap failed — try again in a moment.');
            setRemapBusy(false);
          },
        },
        orientation as '' | 'landscape' | 'portrait' | 'square'
      );
    };
    next();
  }

  if (!scene) {
    return (
      <section className="qs-make__work" aria-label="Scene">
        <p className="qs-quiethint">{mapping ? 'Your first scenes are on their way…' : 'No scenes yet.'}</p>
      </section>
    );
  }

  const terms = scene.terms.length ? scene.terms : [''];
  const at = Math.min(searchAt[scene.excerpt] || 0, terms.length - 1);
  const term = terms[at];
  const clip = scene.clip;
  const offers = castingOffers(scene, scenes, castings);

  return (
    <section className="qs-make__work" aria-label={`Scene ${scene.index}`}>
      <div className="qs-make__workhead">
        <span className="qs-make__count">
          {withClip} of {scenes.length} scenes have a clip
        </span>
        {remap && remap.needed ? (
          <button type="button" className="qs-payoff__again qs-make__remap" disabled={remapBusy} onClick={remapUnmapped}>
            <Icon name="rotate-ccw" size={13} />
            {remapBusy ? 'Remapping…' : `Remap ${remapCount} unmapped`}
          </button>
        ) : null}
      </div>
      {cast ? (
        <p className="qs-quiethint">
          Grounded by your story map · {cast.n} {cast.n === 1 ? 'character' : 'characters'}
          {cast.fabricated ? ' · imagined cast, on your request' : ''}
        </p>
      ) : null}
      {missed && !mapping ? (
        <p className="qs-quiethint qs-make__warn">
          <Icon name="circle-alert" size={14} /> {missed.toLocaleString('en-US')} {missed === 1 ? 'word' : 'words'} of your script didn’t make it into a scene, so the voice won’t read {missed === 1 ? 'it' : 'them'}.
        </p>
      ) : null}
      {note ? (
        <p className="qs-note" role="status">
          <Icon name="circle-alert" size={16} />
          <span>{note}</span>
        </p>
      ) : null}

      <div className="qs-make__scenehead">
        <span className="qs-make__num">{String(scene.index).padStart(2, '0')}</span>
        <span className="qs-make__time">
          {scene.startTime}–{scene.endTime}
        </span>
        {scene.mood ? <Stamp tone={scene.moodTone}>{scene.mood}</Stamp> : null}
      </div>
      <p className="qs-make__text">{scene.excerpt}</p>
      {scene.needsRemap ? (
        <p className="qs-quiethint qs-make__warn">
          <Icon name="circle-alert" size={14} /> Placeholder search terms from your text — “Remap” tries again.
        </p>
      ) : null}

      <div className="qs-make__preview">
        {clip ? (
          <video
            key={clip.id}
            src={safeHttpUrl(clip.video_url) || undefined}
            poster={safeHttpUrl(clip.thumb_url) || undefined}
            controls
            muted
            loop
            playsInline
            preload="none"
            aria-label={`Picked clip: ${clip.title || term}`}
          />
        ) : (
          <span className="qs-make__emptyclip">No clip yet — pick one below</span>
        )}
      </div>
      {clip ? (
        <button type="button" className="qs-payoff__again" disabled={saving} onClick={() => void downloadClip(scene)}>
          <Icon name="download" size={13} />
          {saving ? 'Downloading…' : 'Download this clip'}
        </button>
      ) : null}

      {offers.map((o) => (
        <p key={o.name} className="qs-make__cast">
          <span>You used this clip for {o.name}</span>
          {o.clip ? (
            <button
              type="button"
              className="qs-payoff__again"
              disabled={remapBusy}
              onClick={() => pick(scene, o.clip)}
            >
              Use it
            </button>
          ) : (
            <a className="qs-casting__link" href={o.url} target="_blank" rel="noreferrer">
              Open it ↗
            </a>
          )}
        </p>
      ))}

      <div className="qs-make__term" role="group" aria-label="Searches for this scene">
        <span className="qs-make__label">Search Pexels for <Tooltip text="Click a search to see its clips below. Type over the words to search for something else." /></span>
        <div className="qs-mcard__terms">
          {terms.map((t, i) => (
            <SearchChip
              key={i}
              term={t}
              best={i === 0}
              active={i === at}
              onSelect={() => setSearchAt((m) => ({ ...m, [scene.excerpt]: i }))}
              onTermChange={(v) => editTerm(i, v)}
            />
          ))}
        </div>
      </div>
      <FootagePicks
        term={term}
        orientation={orientation}
        maxSeconds={maxClip}
        searchUrl={pexelsSearch(term, orientation)}
        selected={clip}
        onPick={remapBusy ? undefined : (c) => pick(scene, c)}
      />
      {term.trim() ? (
        <p className="qs-quiethint qs-make__sites">
          Same search on{' '}
          {otherSites(term).map((x) => (
            <a key={x.label} className="qs-casting__link" href={x.url} target="_blank" rel="noreferrer">
              {x.label} ↗
            </a>
          ))}
          <Tooltip text="Opens the other free video sites in a new tab. Only Pexels clips can go into your video here." />
        </p>
      ) : null}
    </section>
  );
}
