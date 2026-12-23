// Builds the finished MP4 in the browser: clips are decoded, cross-faded,
// captioned and encoded here, frame by frame. Nothing is uploaded.
// Loaded on demand; mediabunny is only needed when someone exports.
import {
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from 'mediabunny';
import { drawFrame, type Picture } from './videoDraw';
import { clipTimeAt, frameRange, type Caption, type PlanScene, type VideoPlan } from './videoPlan';

const FPS = 30;
const AUDIO_RATE = 48000;

export interface ExportJob {
  plan: VideoPlan;
  clipUrls: Map<number, string>; // scene number -> mp4
  captions: Caption[];
  audio: Float32Array;
  sampleRate: number;
  width: number;
  height: number;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
}

interface SceneReader {
  next: () => Promise<Picture | null>;
  close: () => void;
}

async function fetchClip(url: string, scene: number, signal: AbortSignal): Promise<Blob> {
  try {
    const resp = await fetch(url, { signal });
    if (!resp.ok) throw new Error(String(resp.status));
    return await resp.blob();
  } catch (err) {
    if (signal.aborted) throw err;
    throw new Error(`Scene ${scene}’s clip couldn’t be downloaded. Try again, or pick another clip for it.`);
  }
}

/** The clip's pictures for exactly the output frames this scene is visible on. */
async function openScene(scene: PlanScene, blob: Blob, width: number, height: number): Promise<SceneReader> {
  const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) {
    input.dispose();
    throw new Error(`This browser can’t read scene ${scene.index}’s clip. Pick another clip for it.`);
  }
  const first = await track.getFirstTimestamp();
  const length = (await track.computeDuration()) - first;
  const [a, b] = frameRange(scene, FPS);
  function* times() {
    for (let k = a; k < b; k++) yield first + clipTimeAt(scene, k / FPS, length);
  }
  const frames = new CanvasSink(track, { width, height, fit: 'cover', poolSize: 3 }).canvasesAtTimestamps(times());
  let last: Picture | null = null;
  return {
    async next() {
      const r = await frames.next();
      if (!r.done && r.value) last = { image: r.value.canvas, width, height };
      return last;
    },
    close() {
      void frames.return();
      input.dispose();
    },
  };
}

async function toAudioBuffer(job: ExportJob): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(job.plan.duration * AUDIO_RATE), AUDIO_RATE);
  const mono = ctx.createBuffer(1, job.audio.length, job.sampleRate);
  mono.getChannelData(0).set(job.audio);
  const src = ctx.createBufferSource();
  src.buffer = mono;
  src.connect(ctx.destination);
  src.start();
  return ctx.startRendering();
}

export async function exportVideo(job: ExportJob): Promise<Blob> {
  const { plan, width, height, signal } = job;
  const unsupported = 'This browser can’t make video files. Chrome or Edge on a computer can.';
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') throw new Error(unsupported);
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height, quality: QUALITY_HIGH });
  const audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus'], {
    numberOfChannels: 2,
    sampleRate: AUDIO_RATE,
    quality: QUALITY_HIGH,
  });
  if (!videoCodec || !audioCodec) throw new Error(unsupported);

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error(unsupported);

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const video = new CanvasSource(canvas, { codec: videoCodec, quality: QUALITY_HIGH });
  const sound = new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(sound);

  const readers = new Map<number, SceneReader>();
  const downloads = new Map<number, Promise<Blob>>();
  const download = (scene: PlanScene | undefined) => {
    const url = scene && job.clipUrls.get(scene.index);
    if (!scene || !url || downloads.has(scene.index)) return;
    const p = fetchClip(url, scene.index, signal);
    p.catch(() => {}); // reported when the scene is reached
    downloads.set(scene.index, p);
  };

  try {
    await output.start();
    // All the sound first: it is small, so the muxer never buffers pictures.
    await sound.add(await toAudioBuffer(job));
    sound.close();

    const total = Math.floor(plan.duration * FPS);
    const ranges = plan.scenes.map((s) => frameRange(s, FPS));
    for (let k = 0; k < total; k++) {
      signal.throwIfAborted();
      const pictures = new Map<number, Picture | null>();
      for (let i = 0; i < plan.scenes.length; i++) {
        const scene = plan.scenes[i];
        const [a, b] = ranges[i];
        if (k === b) {
          readers.get(scene.index)?.close();
          readers.delete(scene.index);
          downloads.delete(scene.index);
        }
        if (k < a || k >= b || !job.clipUrls.has(scene.index)) continue;
        let reader = readers.get(scene.index);
        if (!reader) {
          download(scene);
          download(plan.scenes[i + 1]); // fetched while this one renders
          reader = await openScene(scene, await downloads.get(scene.index)!, width, height);
          readers.set(scene.index, reader);
        }
        pictures.set(scene.index, await reader.next());
      }
      drawFrame(ctx, width, height, plan, k / FPS, job.captions, (s) => pictures.get(s.index) || null);
      await video.add(k / FPS, 1 / FPS);
      if (k % 10 === 0) job.onProgress(k / total);
    }
    video.close();
    await output.finalize();
    if (!target.buffer) throw new Error('The video came out empty. Try again.');
    return new Blob([target.buffer], { type: 'video/mp4' });
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
    throw err;
  } finally {
    readers.forEach((r) => r.close());
  }
}
