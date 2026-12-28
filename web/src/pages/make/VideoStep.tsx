import React from 'react';
import { Tooltip } from '../../components/SharedUi';
import { Icon } from '../../components/DesignSystem';
import { previewUrlsFor, useVideoPreview, VideoTimeline } from '../../components/VideoPreview';
import { loadVoice, voiceComplete } from '../../make/audioStore';
import { clipUrlsFor, fileBase } from '../../make/extras';
import { sceneVoiceKey, type FlowAction } from '../../make/flowState';
import { floatToWavBlob, stitch, type Narration } from '../../narration';
import type { ShotListCard } from '../../types';
import { PartialNote } from './PartialNote';
import { FADES, videoSize } from '../../videoOptions';
import { TAIL_SECONDS, buildCaptions, buildPlan, clock, type PlanScene } from '../../videoPlan';

interface Made {
  url: string;
  name: string;
  bytes: number;
}

function megabytes(n: number): string {
  return `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
}

/** Step 4: the preview, fade and captions, and the MP4 (started by the page's main button). */
export function VideoStep({
  scenes,
  selected,
  shape,
  title,
  voice,
  fade,
  captions,
  partial,
  dispatch,
  exportAsk,
  onReady,
  onExporting,
}: {
  scenes: ShotListCard[];
  selected: number;
  shape: string;
  title: string;
  voice: string;
  fade: number;
  captions: boolean;
  partial: boolean;
  dispatch: React.Dispatch<FlowAction>;
  exportAsk: number; // goes up each time the main button asks for the MP4
  onReady: (ready: boolean) => void; // an MP4 can be started now
  onExporting: (on: boolean) => void; // an MP4 is being made: the page must not unmount this step
}) {
  const key = sceneVoiceKey(scenes, voice);
  const [narration, setNarration] = React.useState<Narration | null>(null);
  const [checked, setChecked] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [now, setNow] = React.useState(0);
  const [error, setError] = React.useState('');
  const [progress, setProgress] = React.useState(-1); // -1: not exporting
  const [made, setMade] = React.useState<Made | null>(null);
  const exportRef = React.useRef<AbortController | null>(null);
  const size = videoSize(shape);

  React.useEffect(() => {
    let live = true;
    setChecked(false);
    setNarration(null);
    loadVoice(key).then((n) => {
      if (!live) return;
      // Half a recording (a stopped take) can't time a whole video: the Voice step finishes it.
      setNarration(voiceComplete(scenes, n) ? n : null);
      setChecked(true);
    });
    return () => {
      live = false;
    };
  }, [key]);

  const track = React.useMemo(() => (narration ? stitch(narration, TAIL_SECONDS) : null), [narration]);
  const plan = React.useMemo(
    () => (narration && track ? buildPlan(narration.segments, track.gap, fade) : buildPlan([], 0, fade)),
    [narration, track, fade]
  );
  const allCaptions = React.useMemo(() => (track ? buildCaptions(track.words) : []), [track]);
  const shown = React.useMemo(() => (captions ? allCaptions : []), [captions, allCaptions]);
  const cards = React.useMemo(() => new Map(scenes.map((c) => [c.index, c])), [scenes]);
  const previewUrls = React.useMemo(() => previewUrlsFor(cards), [cards]);
  const clipUrls = React.useMemo(() => clipUrlsFor(scenes), [scenes]);
  const missing = plan.scenes.filter((p) => !clipUrls.has(p.index)).length;

  const [audioUrl, setAudioUrl] = React.useState('');
  React.useEffect(() => {
    if (!track || !narration) {
      setAudioUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(floatToWavBlob(track.audio, narration.sampleRate));
    setAudioUrl(url);
    setPlaying(false);
    setNow(0);
    return () => URL.revokeObjectURL(url);
  }, [track, narration]);

  const { canvasRef, audioRef, redraw } = useVideoPreview({
    plan,
    captions: shown,
    previewUrls,
    width: size.w,
    height: size.h,
    playing,
    audioUrl,
    onTime: setNow,
  });

  // A finished file belongs to the choices it was made with.
  React.useEffect(() => {
    setMade((m) => {
      if (m) URL.revokeObjectURL(m.url);
      return null;
    });
  }, [plan, shown, clipUrls, size.id]);
  const madeRef = React.useRef(made);
  madeRef.current = made;
  React.useEffect(
    () => () => {
      exportRef.current?.abort();
      if (madeRef.current) URL.revokeObjectURL(madeRef.current.url);
    },
    []
  );

  const exporting = progress >= 0;
  const ready = !!narration && !exporting;
  React.useEffect(() => onReady(ready), [ready, onReady]);
  React.useEffect(() => {
    onExporting(exporting);
    if (!exporting) return undefined;
    // Closing or reloading the tab would throw the render away: the browser asks first.
    const hold = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', hold);
    return () => {
      window.removeEventListener('beforeunload', hold);
      onExporting(false);
    };
  }, [exporting, onExporting]);

  function seek(t: number) {
    const a = audioRef.current;
    if (!a || !narration) return;
    a.currentTime = Math.max(0, Math.min(plan.duration - 0.05, t));
    setNow(a.currentTime);
    redraw(a.currentTime, !a.paused);
  }

  // The open scene (from the list or the timeline) is what the preview shows: past its cross-fade.
  const open = scenes[selected]?.index;
  React.useEffect(() => {
    const p = plan.scenes.find((x) => x.index === open);
    if (p) seek(p.start + Math.min(fade, (p.end - p.start) / 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, narration]);

  function choose(p: PlanScene) {
    const at = scenes.findIndex((c) => c.index === p.index);
    if (at >= 0) dispatch({ type: 'select', index: at });
  }

  async function makeVideo() {
    if (!narration || !track || exportRef.current) return;
    audioRef.current?.pause();
    setError('');
    setProgress(0);
    const ctl = new AbortController();
    exportRef.current = ctl;
    try {
      const { exportVideo } = await import('../../videoExport');
      const blob = await exportVideo({
        plan,
        clipUrls,
        captions: shown,
        audio: track.audio,
        sampleRate: narration.sampleRate,
        width: size.w,
        height: size.h,
        signal: ctl.signal,
        onProgress: (f) => {
          if (!ctl.signal.aborted) setProgress(f);
        },
      });
      const m: Made = { url: URL.createObjectURL(blob), name: `${fileBase(title, 'quiet-shelf-video')}.mp4`, bytes: blob.size };
      setMade((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return m;
      });
      const a = document.createElement('a');
      a.href = m.url;
      a.download = m.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      if (!ctl.signal.aborted) setError(err instanceof Error ? err.message : 'The video could not be made. Try again.');
    } finally {
      exportRef.current = null;
      setProgress(-1);
    }
  }

  const asked = React.useRef(exportAsk);
  React.useEffect(() => {
    if (exportAsk === asked.current) return;
    asked.current = exportAsk;
    void makeVideo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportAsk]);

  if (!checked) {
    return (
      <section className="qs-make__work" aria-label="Video" aria-busy="true">
        <p className="qs-quiethint">Finding your recording…</p>
      </section>
    );
  }

  if (!narration) {
    return (
      <section className="qs-make__work" aria-label="Video">
        <PartialNote partial={partial} dispatch={dispatch} />
        <p className="qs-make__ask" role="status">
          <span>Record the voice first — it sets the timing, so the video can&apos;t be made without it.</span>
          <button type="button" className="qs-payoff__again" onClick={() => dispatch({ type: 'step', step: 'voice' })}>
            <Icon name="mic" size={13} />
            Go to Voice
          </button>
        </p>
      </section>
    );
  }

  return (
    <section className="qs-make__work" aria-label="Video">
      <PartialNote partial={partial} dispatch={dispatch} />
      <div className="qs-make__workhead">
        <div className="qs-groundrow" role="radiogroup" aria-label="Between scenes">
          {FADES.map((f) => (
            <button
              key={f.label}
              type="button"
              role="radio"
              aria-checked={fade === f.s}
              disabled={exporting}
              className={`qs-pill${fade === f.s ? ' qs-pill--on' : ''}`}
              onClick={() => dispatch({ type: 'fade', seconds: f.s })}
            >
              {f.label}
            </button>
          ))}
          <Tooltip text="How one scene changes to the next: straight away, or by fading over half a second or a second." />
        </div>
        <label className="qs-video__check">
          <input
            type="checkbox"
            checked={captions}
            disabled={exporting}
            onChange={(e) => dispatch({ type: 'captions', on: e.target.checked })}
          />
          Words on the video
        </label>
        <Tooltip text="Shows the words on screen as the voice says them. They become part of the MP4." />
      </div>

      {error ? (
        <p className="qs-note" role="alert">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}

      <div className="qs-video__stage">
        <canvas ref={canvasRef} width={size.w / 2} height={size.h / 2} className="qs-video__screen" aria-label="Video preview" />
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
          disabled={exporting}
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
        </span>
        <span style={{ flex: 1 }} />
        {exporting ? (
          <>
            <progress className="qs-make__meter" value={progress} max={1} aria-label="Making your video" />
            <span className="qs-quiethint" role="status">
              Making your video… {Math.round(progress * 100)}%
            </span>
            <button type="button" className="qs-payoff__again" onClick={() => exportRef.current?.abort()}>
              <Icon name="x" size={13} />
              Cancel
            </button>
          </>
        ) : made ? (
          <a className="qs-payoff__again" href={made.url} download={made.name}>
            <Icon name="download" size={13} />
            {made.name} · {megabytes(made.bytes)}
          </a>
        ) : null}
      </div>
      {missing ? (
        <p className="qs-quiethint">
          {missing} of {plan.scenes.length} scenes {missing === 1 ? 'has' : 'have'} no clip and will show a dark background.
          Pick one in Scenes.
        </p>
      ) : null}

      <VideoTimeline
        plan={plan}
        cards={cards}
        narration={narration}
        captions={allCaptions}
        showText={captions}
        now={now}
        playing={playing}
        selected={open ?? -1}
        onChoose={choose}
        onSeek={seek}
      />

      <p className="qs-quiethint">Upload to YouTube is coming.</p>
    </section>
  );
}
