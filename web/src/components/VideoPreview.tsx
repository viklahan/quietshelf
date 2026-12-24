import React from 'react';
import type { Narration } from '../narration';
import { safeHttpUrl } from '../safeUrl';
import type { ShotListCard } from '../types';
import { drawFrame, type Picture } from '../videoDraw';
import { clipTimeAt, clock, type Caption, type PlanScene, type VideoPlan } from '../videoPlan';

// The video preview and timeline, shared by the old Promote video panel and
// #make's Video step. The preview canvas is drawn at half the output size.

const PX_PER_SECOND = 26;
const LOOKAHEAD_SECONDS = 3;

/**
 * Draws the plan onto a canvas, following an <audio> element as the clock.
 * Clips load a few seconds before they are needed and are let go after.
 */
export function useVideoPreview({
  plan,
  captions,
  previewUrls,
  width,
  height,
  playing,
  audioUrl,
  onTime,
}: {
  plan: VideoPlan;
  captions: Caption[];
  previewUrls: Map<number, string>; // scene number -> small preview clip
  width: number; // output size; the canvas is half of it
  height: number;
  playing: boolean;
  audioUrl: string;
  onTime: (t: number) => void;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const videosRef = React.useRef(new Map<number, HTMLVideoElement>());
  const onTimeRef = React.useRef(onTime);
  onTimeRef.current = onTime;

  const drawRef = React.useRef<(t: number, running: boolean) => void>(() => {});
  drawRef.current = (t, running) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const videos = videosRef.current;
    const live = new Set<number>();
    const videoFor = (scene: PlanScene): HTMLVideoElement | null => {
      const src = previewUrls.get(scene.index);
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
    drawFrame(ctx, width / 2, height / 2, plan, t, captions, (scene): Picture | null => {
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
      onTimeRef.current(t);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [playing, plan, captions, previewUrls, width, height, audioUrl]);

  React.useEffect(() => {
    const videos = videosRef.current;
    return () => {
      videos.forEach((v) => {
        v.pause();
        v.removeAttribute('src');
      });
      videos.clear();
    };
  }, []);

  const redraw = React.useCallback((t: number, running: boolean) => drawRef.current(t, running), []);
  return { canvasRef, audioRef, redraw };
}

/** Scene number -> preview clip, for useVideoPreview. */
export function previewUrlsFor(cards: Map<number, ShotListCard>): Map<number, string> {
  const out = new Map<number, string>();
  cards.forEach((c, index) => {
    const url = safeHttpUrl(c.clip?.preview_url);
    if (url) out.set(index, url);
  });
  return out;
}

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

/** Video / Voice / Text lanes under the preview. Click a scene to choose it, anywhere else to seek. */
export function VideoTimeline({
  plan,
  cards,
  narration,
  captions,
  showText,
  now,
  playing,
  selected,
  onChoose,
  onSeek,
}: {
  plan: VideoPlan;
  cards: Map<number, ShotListCard>;
  narration: Narration | null;
  captions: Caption[]; // all of them, shown dimmed when the text is off
  showText: boolean;
  now: number;
  playing: boolean;
  selected: number; // scene number
  onChoose: (scene: PlanScene) => void;
  onSeek: (t: number) => void;
}) {
  const laneRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    const lane = laneRef.current;
    if (!lane || !playing) return;
    const x = now * PX_PER_SECOND;
    if (x < lane.scrollLeft || x > lane.scrollLeft + lane.clientWidth - 40) lane.scrollLeft = Math.max(0, x - 40);
  }, [now, playing]);

  const at = (from: number, to: number): React.CSSProperties => ({
    left: from * PX_PER_SECOND,
    width: Math.max(2, (to - from) * PX_PER_SECOND),
  });

  return (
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
          style={{ width: plan.duration * PX_PER_SECOND }}
          onClick={(e) => onSeek((e.clientX - e.currentTarget.getBoundingClientRect().left) / PX_PER_SECOND)}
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
                    onChoose(s);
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
            {(captions.length
              ? captions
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
  );
}
