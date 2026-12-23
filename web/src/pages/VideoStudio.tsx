import React from 'react';
import { FootagePicks } from '../components/FootagePicks';
import { Icon } from '../components/DesignSystem';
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
import { drawFrame, type Picture } from '../videoDraw';
import { TAIL_SECONDS, buildCaptions, buildPlan, clipTimeAt, clock, type PlanScene } from '../videoPlan';

const SHAPES = [
  { id: 'horizontal', label: 'Wide 16:9', w: 1280, h: 720 },
  { id: 'vertical', label: 'Tall 9:16', w: 720, h: 1280 },
  { id: 'square', label: 'Square', w: 720, h: 720 },
];
const FADES = [
  { s: 0, label: 'Cut' },
  { s: 0.5, label: 'Short fade' },
  { s: 1, label: 'Long fade' },
];
const PX_PER_SECOND = 26;
const LOOKAHEAD_SECONDS = 3;

function Wave({ audio, width }: { audio: Float32Array; width: number }) {
  const ref = React.useRef<HTMLCanvasElement | null>(null);
  React.useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = getComputedStyle(c).color;
    const step = audio.length / c.width;
    for (let x = 0; x < c.width; x += 2) {
      let peak = 0;
      for (let i = Math.floor(x * step); i < (x + 2) * step && i < audio.length; i += 8) {
        peak = Math.max(peak, Math.abs(audio[i]));
      }
      const h = Math.max(1, peak * c.height);
      ctx.fillRect(x, (c.height - h) / 2, 1, h);
    }
  }, [audio, width]);
  return <canvas ref={ref} width={Math.max(1, Math.round(width))} height={36} aria-hidden="true" />;
}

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
  onPick,
  onDurations,
  onClose,
}: {
  segments: ShotListCard[];
  title: string;
  shape: string;
  onShape: (shape: string) => void;
  onPick: (index: number, clip: FootageClip | null) => void;
  onDurations: (durs: Array<{ index: number; seconds: number }>) => void;
  onClose: () => void;
}) {
  const [narration, setNarration] = React.useState<Narration | null>(() => narrationFor(segments));
  const [voice, setVoice] = React.useState(narration?.voice || QS_NARRATE_VOICES[0].id);
  const [voiceBusy, setVoiceBusy] = React.useState('');
  const [fade, setFade] = React.useState(0.5);
  const [showText, setShowText] = React.useState(true);
  const [selected, setSelected] = React.useState(segments[0]?.index ?? 0);
  const [playing, setPlaying] = React.useState(false);
  const [now, setNow] = React.useState(0);
  const [error, setError] = React.useState('');
  const [progress, setProgress] = React.useState(-1); // -1: not exporting
  const [savingClip, setSavingClip] = React.useState(false);

  const size = SHAPES.find((s) => s.id === shape) || SHAPES[0];
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const laneRef = React.useRef<HTMLDivElement | null>(null);
  const videosRef = React.useRef(new Map<number, HTMLVideoElement>());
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
  const drawRef = React.useRef<(t: number, running: boolean) => void>(() => {});
  drawRef.current = (t, running) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const videos = videosRef.current;
    const live = new Set<number>();
    const videoFor = (scene: PlanScene): HTMLVideoElement | null => {
      const src = safeHttpUrl(cards.get(scene.index)?.clip?.preview_url);
      if (!src) return null;
      live.add(scene.index);
      let v = videos.get(scene.index);
      if (!v || v.src !== src) {
        v?.pause();
        v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.loop = true;
        v.preload = 'auto';
        v.src = src;
        const redraw = () => {
          if (audioRef.current?.paused !== false) drawRef.current(audioRef.current?.currentTime || 0, false);
        };
        v.addEventListener('loadeddata', redraw);
        v.addEventListener('seeked', redraw);
        videos.set(scene.index, v);
      }
      return v;
    };
    plan.scenes.forEach((s) => {
      if (s.from > t && s.from < t + LOOKAHEAD_SECONDS) videoFor(s);
    });
    drawFrame(ctx, size.w / 2, size.h / 2, plan, t, captions, (scene): Picture | null => {
      const v = videoFor(scene);
      if (!v || v.readyState < 1) return null;
      const want = clipTimeAt(scene, t, v.duration);
      const off = Math.abs(v.currentTime - want);
      const drift = Math.min(off, Math.abs(v.duration - off)); // either side of a loop
      if (drift > (running ? 0.4 : 0.04) && !v.seeking) v.currentTime = want;
      if (running && v.paused) void v.play().catch(() => {});
      if (!running && !v.paused) v.pause();
      return v.readyState >= 2 ? { image: v, width: v.videoWidth, height: v.videoHeight } : null;
    });
    videos.forEach((v, index) => {
      const visible = plan.scenes.some((s) => s.index === index && t >= s.from && t < s.to);
      if (!live.has(index)) {
        v.pause();
        v.removeAttribute('src');
        v.load();
        videos.delete(index);
      } else if (!visible && !v.paused) v.pause();
    });
  };

  React.useEffect(() => {
    if (!playing) {
      drawRef.current(audioRef.current?.currentTime || 0, false);
      return undefined;
    }
    let raf = 0;
    const tick = () => {
      const t = audioRef.current?.currentTime || 0;
      drawRef.current(t, true);
      setNow(t);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [playing, plan, captions, cards, size, audioUrl]);

  React.useEffect(() => {
    const lane = laneRef.current;
    if (!lane || !playing) return;
    const x = now * PX_PER_SECOND;
    if (x < lane.scrollLeft || x > lane.scrollLeft + lane.clientWidth - 40) lane.scrollLeft = Math.max(0, x - 40);
  }, [now, playing]);

  React.useEffect(() => {
    const videos = videosRef.current;
    return () => {
      cancelVoiceRef.current = true;
      exportRef.current?.abort();
      videos.forEach((v) => {
        v.pause();
        v.removeAttribute('src');
      });
      videos.clear();
    };
  }, []);

  function seek(t: number) {
    const a = audioRef.current;
    if (!a || !narration) return;
    a.currentTime = Math.max(0, Math.min(plan.duration - 0.05, t));
    setNow(a.currentTime);
    drawRef.current(a.currentTime, !a.paused);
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
    audioRef.current?.pause();
    cancelVoiceRef.current = false;
    try {
      const n = await narrate(segments, useVoice, setVoiceBusy, () => cancelVoiceRef.current);
      if (n) {
        setNarration(n);
        onDurations(n.segments.map((s) => ({ index: s.index, seconds: s.seconds })));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Narration failed. Try again.');
    } finally {
      setVoiceBusy('');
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
  const width = plan.duration * PX_PER_SECOND;
  const at = (from: number, to: number): React.CSSProperties => ({
    left: from * PX_PER_SECOND,
    width: Math.max(2, (to - from) * PX_PER_SECOND),
  });
  const pills = (
    label: string,
    items: Array<{ key: string; label: string; on: boolean; pick: () => void }>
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

      {pills('Narration voice', QS_NARRATE_VOICES.map((v) => ({
        key: v.id,
        label: v.label,
        on: voice === v.id,
        pick: () => (narration ? void speak(v.id) : setVoice(v.id)),
      })))}
      {pills('Video shape', SHAPES.map((s) => ({ key: s.id, label: s.label, on: size.id === s.id, pick: () => onShape(s.id) })))}
      {pills('Between scenes', FADES.map((f) => ({ key: f.label, label: f.label, on: fade === f.s, pick: () => setFade(f.s) })))}

      {error ? (
        <p className="qs-note" role="alert">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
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
                ? `${totalWords} words is over the ${QS_NARRATE_MAX}-word narration limit. Map a shorter cut to make a video.`
                : voiceBusy || 'The voice sets the timing, so it comes first.'}
            </p>
            {voiceBusy ? (
              <button type="button" className="qs-payoff__again" onClick={() => { cancelVoiceRef.current = true; }}>
                Cancel
              </button>
            ) : (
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
        <span style={{ flex: 1 }} />
        {narration && voiceBusy ? <span className="qs-quiethint">{voiceBusy}</span> : null}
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

      <div className="qs-tl">
        <div className="qs-tl__names" aria-hidden="true">
          <span />
          <span>Video</span>
          <span>Voice</span>
          <span>Text</span>
        </div>
        <div className="qs-tl__scroll" ref={laneRef}>
          <div
            className="qs-tl__inner"
            style={{ width }}
            onClick={(e) => seek((e.clientX - e.currentTarget.getBoundingClientRect().left) / PX_PER_SECOND)}
          >
            <div className="qs-tl__ruler" aria-hidden="true">
              {Array.from({ length: Math.floor(plan.duration / 5) + 1 }, (_, i) => (
                <span key={i} style={{ left: i * 5 * PX_PER_SECOND }}>
                  {clock(i * 5)}
                </span>
              ))}
            </div>
            <div className="qs-tl__lane qs-tl__lane--video">
              {plan.scenes.map((s) => {
                const clip = cards.get(s.index)?.clip;
                const thumb = safeHttpUrl(clip?.thumb_url);
                return (
                  <button
                    key={s.index}
                    type="button"
                    className={`qs-tl__scene${selected === s.index ? ' qs-tl__scene--on' : ''}`}
                    style={{ ...at(s.from, s.to), backgroundImage: thumb ? `url("${encodeURI(thumb)}")` : undefined }}
                    aria-label={`Scene ${s.index}, ${clip ? clip.title || 'clip chosen' : 'no clip yet'}`}
                    aria-pressed={selected === s.index}
                    onClick={(e) => {
                      e.stopPropagation();
                      choose(s);
                    }}
                  >
                    <span>{String(s.index).padStart(2, '0')}</span>
                  </button>
                );
              })}
            </div>
            <div className="qs-tl__lane">
              {plan.scenes.map((s) => {
                const seg = narration?.segments.find((n) => n.index === s.index);
                return (
                  <span key={s.index} className="qs-tl__voice" style={at(s.start, s.end)}>
                    {seg ? <Wave audio={seg.audio} width={(s.end - s.start) * PX_PER_SECOND} /> : null}
                  </span>
                );
              })}
            </div>
            <div className={`qs-tl__lane${showText ? '' : ' qs-tl__lane--off'}`}>
              {(allCaptions.length
                ? allCaptions
                : plan.scenes.map((s) => ({ text: cards.get(s.index)?.excerpt || '', start: s.start, end: s.end }))
              ).map((c, i) => (
                <span key={i} className="qs-tl__text" style={at(c.start, c.end)} title={c.text}>
                  {c.text}
                </span>
              ))}
            </div>
            {narration ? <span className="qs-tl__head" style={{ left: now * PX_PER_SECOND }} /> : null}
          </div>
        </div>
      </div>

      {card ? (
        <section className="qs-video__scene" aria-label={`Scene ${card.index}`}>
          <p className="qs-readalong__seg">
            <span className="qs-readalong__num">{String(card.index).padStart(2, '0')}</span>
            {card.excerpt}
          </p>
          <FootagePicks
            key={card.index}
            term={card.terms[0] || ''}
            orientation={{ horizontal: 'landscape', vertical: 'portrait', square: 'square' }[size.id] || ''}
            searchUrl={`https://www.pexels.com/search/videos/${encodeURIComponent(card.terms[0] || '')}/`}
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
