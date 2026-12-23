// Draws one frame of the assembled video. The preview and the export both
// call this, so the file matches what was on screen.
import { blackAt, captionAt, layersAt, type Caption, type PlanScene, type VideoPlan } from './videoPlan';

export interface Picture {
  image: CanvasImageSource;
  width: number;
  height: number;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const EMPTY_SCENE = '#1c1812';

function drawCover(ctx: Ctx, p: Picture, w: number, h: number): void {
  const scale = Math.max(w / p.width, h / p.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(p.image, (p.width - sw) / 2, (p.height - sh) / 2, sw, sh, 0, 0, w, h);
}

function drawCaption(ctx: Ctx, text: string, w: number, h: number): void {
  const size = Math.round(Math.min(w, h) * 0.058);
  ctx.font = `600 ${size}px system-ui, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= w * 0.86) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else lines.push(word);
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.22;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
  ctx.fillStyle = '#ffffff';
  const bottom = h - Math.round(h * (h > w ? 0.16 : 0.08));
  lines.forEach((line, i) => {
    const y = bottom - (lines.length - 1 - i) * size * 1.28;
    ctx.strokeText(line, w / 2, y);
    ctx.fillText(line, w / 2, y);
  });
}

export function drawFrame(
  ctx: Ctx,
  w: number,
  h: number,
  plan: VideoPlan,
  t: number,
  captions: Caption[],
  pictureFor: (scene: PlanScene) => Picture | null,
): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);
  for (const { scene, alpha } of layersAt(plan, t)) {
    ctx.globalAlpha = alpha;
    const p = pictureFor(scene);
    if (p && p.width && p.height) drawCover(ctx, p, w, h);
    else {
      ctx.fillStyle = EMPTY_SCENE;
      ctx.fillRect(0, 0, w, h);
    }
  }
  ctx.globalAlpha = 1;
  const caption = captionAt(captions, t);
  if (caption) drawCaption(ctx, caption.text, w, h);
  const black = blackAt(plan, t);
  if (black > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${black})`;
    ctx.fillRect(0, 0, w, h);
  }
}
