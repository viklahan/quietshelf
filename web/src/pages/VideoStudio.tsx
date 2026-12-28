import React from 'react';
import { busyTitle } from '../busyTitle';
import { BusyLantern, ReadyNote, Tooltip } from '../components/SharedUi';
import { VoicePicker } from '../components/VoicePicker';
import { FootagePicks } from '../components/FootagePicks';
import { Icon, SearchChip } from '../components/DesignSystem';
import { previewUrlsFor, useVideoPreview, VideoTimeline } from '../components/VideoPreview';
import {
  QS_NARRATE_MAX,
  QS_NARRATE_VOICES,
  QS_SEGMENT_GAP_S,
  countWords,
  floatToWavBlob,
  narrate,
  narrationFor,
  stitch,
  type Narration,
} from '../narration';
import { safeHttpUrl } from '../safeUrl';
import type { FootageClip, ShotListCard } from '../types';
import { TAIL_SECONDS, buildCaptions, buildPlan, clock, type PlanScene } from '../videoPlan';
import { FADES, VIDEO_SHAPES, videoSize } from '../videoOptions';

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export function VideoStudio({
  segments,
  title,
  shape,
  onShape,
  maxClip,
  onPick,
  onDurations,
  onClose,
}: {
  segments: ShotListCard[];
  title: string;
  shape: string;
  onShape: (shape: string) => void;
  maxClip: number;
  onPick: (index: number, clip: FootageClip | null) => void;
  onDurations: (durs: Array<{ index: number; seconds: number }>) => void;
  onClose: () => void;
}) {
  const [narration, setNarration] = React.useState<Narration | null>(() => narrationFor(segments));
  const [voice, setVoice] = React.useState(narration?.voice || QS_NARRATE_VOICES[0].id);
  const [voiceBusy, setVoiceBusy] = React.useState('');
  const [voiceSince, setVoiceSince] = React.useState(0);
  const [voiceDone, setVoiceDone] = React.useState(false);
  const [fade, setFade] = React.useState(0.5);
  const [showText, setShowText] = React.useState(true);
  const [selected, setSelected] = React.useState(segments[0]?.index ?? 0);
  const [searchAt, setSearchAt] = React.useState<Record<number, number>>({}); // by scene: which search shows its clips
  const [playing, setPlaying] = React.useState(false);
  const [now, setNow] = React.useState(0);
  const [error, setError] = React.useState('');
  const [progress, setProgress] = React.useState(-1); // -1: not exporting
  const [savingClip, setSavingClip] = React.useState(false);

  const size = videoSize(shape);
  const cancelVoiceRef = React.useRef(false);
  const exportRef = React.useRef<AbortController | null>(null);

  const track = React.useMemo(() => (narration ? stitch(narration, TAIL_SECONDS) : null), [narration]);
  const plan = React.useMemo(
    () =>
      narration && track
        ? buildPlan(narration.segments, track.gap, fade)
        : buildPlan(
            segments
              .filter((s) => s.excerpt.trim())
              .map((s) => ({ index: s.index, seconds: Math.max(1, s.clipDurationSeconds) })),
            QS_SEGMENT_GAP_S,
            fade
          ),
    [narration, track, fade, segments]
  );
  const allCaptions = React.useMemo(() => (track ? buildCaptions(track.words) : []), [track]);
  const captions = React.useMemo(() => (showText ? allCaptions : []), [showText, allCaptions]);
  const cards = React.useMemo(() => new Map(segments.map((s) => [s.index, s])), [segments]);
  const missing = plan.scenes.filter((s) => !cards.get(s.index)?.clip).length;

  const [audioUrl, setAudioUrl] = React.useState('');
  React.useEffect(() => {
    if (!track || !narration) return undefined;
    const url = URL.createObjectURL(floatToWavBlob(track.audio, narration.sampleRate));
    setAudioUrl(url);
    setPlaying(false);
    setNow(0);
    return () => URL.revokeObjectURL(url);
  }, [track, narration]);

  // --- preview -------------------------------------------------------------
  const previewUrls = React.useMemo(() => previewUrlsFor(cards), [cards]);
  const { canvasRef, audioRef, redraw } = useVideoPreview({
    plan,
    captions,
    previewUrls,
    width: size.w,
    height: size.h,
    playing,
    audioUrl,
    onTime: setNow,
  });

  React.useEffect(
    () => () => {
      cancelVoiceRef.current = true;
      exportRef.current?.abort();
    },
    []
  );

  function seek(t: number) {
    const a = audioRef.current;
    if (!a || !narration) return;
    a.currentTime = Math.max(0, Math.min(plan.duration - 0.05, t));
    setNow(a.currentTime);
    redraw(a.currentTime, !a.paused);
  }

  function choose(scene: PlanScene) {
    setSelected(scene.index);
    // Past the cross-fade, so the chosen scene is what the preview shows.
    seek(scene.start + Math.min(fade, (scene.end - scene.start) / 2));
  }

  // --- voice, export ---------------------------------------------------------
  const totalWords = segments.reduce((n, s) => n + countWords(s.excerpt), 0);
  const tooLong = totalWords > QS_NARRATE_MAX;
  const exporting = progress >= 0;
  const busy = !!voiceBusy || exporting;

  async function speak(useVoice: string) {
    setVoice(useVoice);
    setError('');
    setVoiceBusy('Preparing the voice…');
    setVoiceSince(Date.now());
    setVoiceDone(false);
    const title = busyTitle('Recording…');
    let result = '';
    audioRef.current?.pause();
    cancelVoiceRef.current = false;
    try {
      const n = await narrate(segments, useVoice, setVoiceBusy, () => cancelVoiceRef.current);
      if (n) {
        setNarration(n);
        setVoiceDone(true);
        result = 'Narration ready';
        onDurations(n.segments.map((s) => ({ index: s.index, seconds: s.seconds })));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Narration failed. Try again.');
      result = 'Narration stopped';
    } finally {
      setVoiceBusy('');
      title(result);
    }
  }

  function fileBase(): string {
    return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'quiet-shelf-video';
  }

  async function makeVideo() {
    if (!narration || !track) return;
    audioRef.current?.pause();
    setError('');
    setProgress(0);
    const ctl = new AbortController();
    exportRef.current = ctl;
    const clipUrls = new Map<number, string>();
    segments.forEach((s) => {
      const url = safeHttpUrl(s.clip?.video_url);
      if (url) clipUrls.set(s.index, url);
    });
    try {
      const { exportVideo } = await import('../videoExport');
      const blob = await exportVideo({
        plan,
        clipUrls,
        captions,
        audio: track.audio,
        sampleRate: narration.sampleRate,
        width: size.w,
        height: size.h,
        signal: ctl.signal,
        onProgress: setProgress,
      });
      save(blob, `${fileBase()}.mp4`);
    } catch (err) {
      if (!ctl.signal.aborted) setError(err instanceof Error ? err.message : 'The video could not be made. Try again.');
    } finally {
      exportRef.current = null;
      setProgress(-1);
    }
  }

  async function downloadClip(card: ShotListCard) {
    const url = safeHttpUrl(card.clip?.video_url);
    if (!url) return;
    setSavingClip(true);
    setError('');
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error();
      save(await resp.blob(), `scene-${String(card.index).padStart(2, '0')}-pexels-${card.clip?.id}.mp4`);
    } catch {
      setError('That clip couldn’t be downloaded. Try again.');
    } finally {
      setSavingClip(false);
    }
  }

  const card = cards.get(selected);
  const search = card?.terms[searchAt[card.index] || 0] ?? card?.terms[0] ?? '';
  const pills = (
    label: string,
    items: Array<{ key: string; label: string; on: boolean; pick: () => void }>,
    tip: string
  ) => (
    <div className="qs-groundrow" role="radiogroup" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          role="radio"
          aria-checked={it.on}
          disabled={busy}
          className={`qs-pill${it.on ? ' qs-pill--on' : ''}`}
          onClick={it.pick}
        >
          {it.label}
        </button>
      ))}
      <Tooltip text={tip} />
    </div>
  );

  return (
    <div className="qs-page qs-video">
      <div className="qs-thumbhead">
        <button type="button" className="qs-payoff__again" onClick={onClose}>
          <Icon name="arrow-left" size={13} />
          Back to shot list
        </button>
        <p className="qs-lead" style={{ margin: 0 }}>
          Your clips, your words, one video. It’s made in your browser; nothing is uploaded.
        </p>
      </div>

      <VoicePicker
        label="Narration voice"
        voice={voice}
        disabled={busy}
        onChoose={(id) => {
          if (!narration) setVoice(id);
          else if (id !== voice) void speak(id);
        }}
      />
      {pills('Video shape', VIDEO_SHAPES.map((s) => ({ key: s.id, label: s.label, on: size.id === s.id, pick: () => onShape(s.id) })), 'Wide suits YouTube, tall suits Shorts and Reels, square suits feeds.')}
      {pills('Between scenes', FADES.map((f) => ({ key: f.label, label: f.label, on: fade === f.s, pick: () => setFade(f.s) })), 'How one scene changes to the next: straight away, or by fading over half a second or a second.')}

      {error ? (
        <p className="qs-note" role="alert">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}

      {voiceBusy ? (
        <BusyLantern message={voiceBusy} since={voiceSince} note="The voice is made in your browser, so keep this open.">
          <button type="button" className="qs-payoff__again" onClick={() => { cancelVoiceRef.current = true; }}>
            Cancel
          </button>
        </BusyLantern>
      ) : voiceDone ? (
        <ReadyNote>Your narration is ready. Press Play to hear it with your clips.</ReadyNote>
      ) : null}

      <div className="qs-video__stage">
        <canvas
          ref={canvasRef}
          width={size.w / 2}
          height={size.h / 2}
          className="qs-video__screen"
          aria-label="Video preview"
        />
        {!narration ? (
          <div className="qs-video__cover">
            <p className="qs-quiethint">
              {tooLong
                ? `${totalWords} words is too long to narrate. Keep it close to 1,000; anything up to 1,100 is fine.`
                : voiceBusy ? 'Recording the voice…' : 'The voice sets the timing, so it comes first.'}
            </p>
            {voiceBusy ? null : (
              <button type="button" className="qs-payoff__again" disabled={tooLong || !plan.scenes.length} onClick={() => void speak(voice)}>
                <Icon name="mic" size={13} />
                Narrate it
              </button>
            )}
          </div>
        ) : null}
      </div>
      <audio
        ref={audioRef}
        src={audioUrl || undefined}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <div className="qs-video__bar">
        <button
          type="button"
          className="qs-payoff__again"
          disabled={!narration || busy}
          onClick={() => {
            const a = audioRef.current;
            if (!a) return;
            if (a.paused) void a.play().catch(() => setError('Playback was blocked. Press play again.'));
            else a.pause();
          }}
        >
          <Icon name={playing ? 'pause' : 'play'} size={13} />
          {playing ? 'Pause' : 'Play'}
        </button>
        <span className="qs-mapline__count">
          {clock(now)} / {clock(plan.duration)}
          {narration ? '' : ' (estimated)'}
        </span>
        <label className="qs-video__check">
          <input type="checkbox" checked={showText} disabled={busy} onChange={(e) => setShowText(e.target.checked)} />
          Text on the video
        </label>
        <Tooltip text="Shows the words on screen as the voice says them. They become part of the MP4." />
        <span style={{ flex: 1 }} />
        {exporting ? (
          <>
            <span className="qs-quiethint" role="status">
              Making your video… {Math.round(progress * 100)}%
            </span>
            <button type="button" className="qs-payoff__again" onClick={() => exportRef.current?.abort()}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className="qs-payoff__again" disabled={!narration || busy} onClick={() => void makeVideo()}>
            <Icon name="download" size={13} />
            Make video (.mp4)
          </button>
        )}
      </div>
      {missing ? (
        <p className="qs-quiethint">
          {missing} of {plan.scenes.length} scenes {missing === 1 ? 'has' : 'have'} no clip yet and will show a dark
          background. Click one below to choose.
        </p>
      ) : null}

      <VideoTimeline
        plan={plan}
        cards={cards}
        narration={narration}
        captions={allCaptions}
        showText={showText}
        now={now}
        playing={playing}
        selected={selected}
        onChoose={choose}
        onSeek={seek}
      />

      {card ? (
        <section className="qs-video__scene" aria-label={`Scene ${card.index}`}>
          <p className="qs-readalong__seg">
            <span className="qs-readalong__num">{String(card.index).padStart(2, '0')}</span>
            {card.excerpt}
          </p>
          <div className="qs-mcard__terms">
            {card.terms.map((t, i) => (
              <SearchChip
                key={i}
                term={t}
                best={i === 0}
                active={i === (searchAt[card.index] || 0)}
                onSelect={() => setSearchAt((m) => ({ ...m, [card.index]: i }))}
              />
            ))}
          </div>
          <FootagePicks
            key={card.index}
            term={search}
            maxSeconds={maxClip}
            orientation={{ horizontal: 'landscape', vertical: 'portrait', square: 'square' }[size.id] || ''}
            searchUrl={`https://www.pexels.com/search/videos/${encodeURIComponent(search)}/`}
            selected={card.clip}
            onPick={busy ? undefined : (clip) => onPick(card.index, clip)}
          />
          {card.clip ? (
            <button type="button" className="qs-payoff__again" disabled={savingClip} onClick={() => void downloadClip(card)}>
              <Icon name="download" size={13} />
              {savingClip ? 'Downloading…' : 'Download just this clip'}
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
