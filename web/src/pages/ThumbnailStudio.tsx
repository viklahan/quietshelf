import React from 'react';
import { Icon } from '../components/DesignSystem';
import * as api from '../api';
import type { CoverSuggestion, ShotListCard } from '../types';

const QS_THUMB_W = 1280;
const QS_THUMB_H = 720;

function extractHooks(segments: ShotListCard[], max = 5): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];
  (segments || []).forEach((s) => {
    const raw = (s.excerpt || '').trim();
    raw.split(/\n|(?<=[.!?…])\s+/).forEach((line) => {
      const t = line.trim().replace(/[“”‘’]/g, '');
      if (!t) return;
      const words = t.split(/\s+/);
      if (words.length < 2 || words.length > 6) return;
      const cleaned = t.replace(/[.…]+$/, '').trim();
      if (cleaned.split(/\s+/).length < 2) return;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push(cleaned.toUpperCase());
    });
  });
  candidates.sort((a, b) => a.split(/\s+/).length - b.split(/\s+/).length);
  return candidates.slice(0, max);
}

const QS_EMOTION_POOLS = {
  warm: [
    'hopeful person soft light portrait looking away',
    'woman gentle smile warm window light',
    'man quiet contentment golden hour portrait',
    'person peaceful expression soft daylight',
    'candid portrait warm tender mood looking up',
    'person calm serene face natural light',
  ],
  dark: [
    'somber person dramatic low light portrait',
    'man serious shadowed face moody',
    'woman intense gaze dark background portrait',
    'person troubled expression dim light',
    'brooding portrait harsh shadow close up',
    'person distressed face dark cinematic',
  ],
  quiet: [
    'pensive person looking away window moody portrait',
    'woman thoughtful gaze soft shadow',
    'man reflective expression muted light portrait',
    'person melancholy looking out window',
    'wistful portrait subdued tone looking down',
    'person contemplative face grey light',
  ],
  neutral: [
    'contemplative person moody portrait looking away',
    'person candid expression natural portrait',
    'thoughtful face soft studio light',
    'person quiet mood cinematic portrait',
    'introspective portrait muted background',
    'person calm gaze editorial photo',
  ],
};

const QS_QUERY_MODIFIERS = [
  '',
  'cinematic',
  'black and white',
  'golden hour',
  'close up',
  'side profile',
  'over shoulder',
  'natural light',
];

function emotionPool(mood: string): string[] {
  const m = (mood || '').toLowerCase();
  if (/(hope|warm|joy|tender|uplift|bright|relief|comfort)/.test(m)) return QS_EMOTION_POOLS.warm;
  if (/(tense|dark|grief|fear|anger|despair|dread|anxious|conflict)/.test(m)) return QS_EMOTION_POOLS.dark;
  if (/(quiet|still|somber|reflect|melanchol|wistful|pensive|resigned|bittersweet)/.test(m)) {
    return QS_EMOTION_POOLS.quiet;
  }
  return QS_EMOTION_POOLS.neutral;
}

function dominantMood(segments: ShotListCard[]): string {
  const counts: Record<string, number> = {};
  (segments || []).forEach((s) => {
    const m = (s.mood || 'reflective').toLowerCase();
    counts[m] = (counts[m] || 0) + 1;
  });
  let best = 'reflective';
  let bestN = 0;
  Object.keys(counts).forEach((m) => {
    if (counts[m] > bestN) {
      best = m;
      bestN = counts[m];
    }
  });
  return best;
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image failed to load'));
    };
    img.src = url;
  });
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, offsetX = 0.5) {
  const cw = QS_THUMB_W;
  const ch = QS_THUMB_H;
  const scale = Math.max(cw / img.width, ch / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  const x = (cw - w) * offsetX;
  const y = (ch - h) * 0.5;
  ctx.drawImage(img, x, y, w, h);
}

function drawScrim(ctx: CanvasRenderingContext2D, side: 'left' | 'bottom' | 'center') {
  const cw = QS_THUMB_W;
  const ch = QS_THUMB_H;
  let grad: CanvasGradient;
  if (side === 'left') {
    grad = ctx.createLinearGradient(0, 0, cw * 0.72, 0);
    grad.addColorStop(0, 'rgba(8,7,6,0.92)');
    grad.addColorStop(0.55, 'rgba(8,7,6,0.62)');
    grad.addColorStop(1, 'rgba(8,7,6,0)');
  } else if (side === 'bottom') {
    grad = ctx.createLinearGradient(0, ch, 0, ch * 0.32);
    grad.addColorStop(0, 'rgba(8,7,6,0.94)');
    grad.addColorStop(0.6, 'rgba(8,7,6,0.55)');
    grad.addColorStop(1, 'rgba(8,7,6,0)');
  } else {
    grad = ctx.createLinearGradient(0, ch * 0.3, 0, ch * 0.72);
    grad.addColorStop(0, 'rgba(8,7,6,0)');
    grad.addColorStop(0.5, 'rgba(8,7,6,0.82)');
    grad.addColorStop(1, 'rgba(8,7,6,0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);
  ctx.fillStyle = 'rgba(10,8,7,0.18)';
  ctx.fillRect(0, 0, cw, ch);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = words[i];
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function drawHeadline(
  ctx: CanvasRenderingContext2D,
  text: string,
  opts: { accent: string | null; tx: number; ty: number; scale: number }
): BBox {
  const tx = opts.tx * QS_THUMB_W;
  const ty = opts.ty * QS_THUMB_H;
  const boxW = Math.max(280, Math.min(QS_THUMB_W * 0.6, QS_THUMB_W - tx - 48));
  const maxLines = 3;

  const scale = opts.scale || 1;
  let size = Math.round(120 * scale);
  let lines: string[] = [];
  const minSize = Math.max(28, Math.round(40 * scale * 0.6));
  for (; size >= minSize; size -= 4) {
    ctx.font = `400 ${size}px Anton, Impact, sans-serif`;
    lines = wrapText(ctx, text, boxW);
    if (lines.length <= maxLines) break;
  }
  ctx.font = `400 ${size}px Anton, Impact, sans-serif`;
  const lineH = size * 1.04;
  const totalH = lineH * lines.length;
  let widest = 0;
  lines.forEach((ln) => {
    widest = Math.max(widest, ctx.measureText(ln).width);
  });

  const pad = size * 0.35;
  const bx = tx - pad;
  const by = ty - totalH / 2 - pad;
  const bw = Math.min(widest, boxW) + pad * 2;
  const bh = totalH + pad * 1.6;
  ctx.save();
  ctx.fillStyle = 'rgba(8,7,6,0.34)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx - 8, by - 8, bw + 16, bh + 16, 20);
  } else {
    ctx.rect(bx - 8, by - 8, bw + 16, bh + 16);
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(8,7,6,0.30)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, bw, bh, 14);
  } else {
    ctx.rect(bx, by, bw, bh);
  }
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let y = ty - totalH / 2 + size * 0.82;
  lines.forEach((ln) => {
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#f7f4ef';
    ctx.fillText(ln, tx, y);
    y += lineH;
  });
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  if (opts.accent && lines.length) {
    const lastW = Math.min(boxW, ctx.measureText(lines[lines.length - 1]).width);
    const uy = y - lineH + size * 0.16;
    ctx.fillStyle = opts.accent;
    ctx.fillRect(tx, uy, Math.max(120, lastW * 0.42), Math.max(6, size * 0.06));
  }

  return { x: bx, y: by, w: bw, h: bh };
}

function paintThumb(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  hook: string,
  accent: string | null,
  tx: number,
  ty: number,
  scale: number,
  withHandle: boolean
): BBox {
  drawCover(ctx, img, 0.78);
  drawScrim(ctx, ty > 0.62 ? 'bottom' : 'left');
  const bbox = drawHeadline(ctx, hook || ' ', { accent, tx, ty, scale: scale || 1 });
  if (withHandle && bbox) {
    const hx = bbox.x + bbox.w;
    const hy = bbox.y + bbox.h;
    ctx.save();
    ctx.fillStyle = 'rgba(197,137,59,0.95)';
    ctx.strokeStyle = 'rgba(8,7,6,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  return bbox;
}

const QS_THUMB_ACCENTS = [
  { id: 'oxblood', label: 'Red', hex: '#c0392b' },
  { id: 'ember', label: 'Ember', hex: '#c5893b' },
  { id: 'none', label: 'None', hex: null as string | null },
];

type DragState =
  | { mode: 'resize'; startScale: number; anchorX: number; anchorY: number; startDist: number }
  | { mode: 'move'; dx: number; dy: number };

export function ThumbnailStudio({
  segments,
  title,
  onClose,
}: {
  segments: ShotListCard[];
  title: string;
  onClose: () => void;
}) {
  const hookOptions = React.useMemo(() => {
    const hooks = extractHooks(segments, 5);
    if (title) hooks.unshift(title.toUpperCase());
    return hooks.length ? hooks : ['YOUR HOOK HERE'];
  }, [segments, title]);

  const mood = React.useMemo(() => dominantMood(segments), [segments]);

  const [hook, setHook] = React.useState(hookOptions[0]);
  const [accentId, setAccentId] = React.useState('oxblood');
  const [photoImg, setPhotoImg] = React.useState<HTMLImageElement | null>(null);
  const [photoLabel, setPhotoLabel] = React.useState('');
  const [people, setPeople] = React.useState<CoverSuggestion[]>([]);
  const [loadingPeople, setLoadingPeople] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const uploadRef = React.useRef<HTMLInputElement | null>(null);
  const queryIdxRef = React.useRef(0);
  const shownCountRef = React.useRef<Record<string, number>>({});
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const bboxRef = React.useRef<BBox | null>(null);
  const dragRef = React.useRef<DragState | null>(null);
  const [textPos, setTextPos] = React.useState({ tx: 0.055, ty: 0.5 });
  const [textScale, setTextScale] = React.useState(1);

  const accent = (QS_THUMB_ACCENTS.find((a) => a.id === accentId) || QS_THUMB_ACCENTS[0]).hex;

  React.useEffect(() => {
    if (!photoImg) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = QS_THUMB_W;
    canvas.height = QS_THUMB_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, QS_THUMB_W, QS_THUMB_H);
    try {
      bboxRef.current = paintThumb(
        ctx,
        photoImg,
        hook,
        accent,
        textPos.tx,
        textPos.ty,
        textScale,
        true
      );
    } catch {
      /* ignore */
    }
  }, [photoImg, hook, accent, textPos, textScale]);

  function canvasPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (QS_THUMB_W / r.width),
      y: (e.clientY - r.top) * (QS_THUMB_H / r.height),
    };
  }

  function onCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const b = bboxRef.current;
    if (!b) return;
    const pt = canvasPoint(e);
    const hx = b.x + b.w;
    const hy = b.y + b.h;
    const nearHandle = Math.hypot(pt.x - hx, pt.y - hy) <= 30;
    if (nearHandle) {
      dragRef.current = {
        mode: 'resize',
        startScale: textScale,
        anchorX: textPos.tx * QS_THUMB_W,
        anchorY: textPos.ty * QS_THUMB_H,
        startDist: Math.max(
          40,
          Math.hypot(pt.x - textPos.tx * QS_THUMB_W, pt.y - textPos.ty * QS_THUMB_H)
        ),
      };
    } else if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
      dragRef.current = {
        mode: 'move',
        dx: pt.x - textPos.tx * QS_THUMB_W,
        dy: pt.y - textPos.ty * QS_THUMB_H,
      };
    } else {
      return;
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }

  function onCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = dragRef.current;
    if (!d) return;
    const pt = canvasPoint(e);
    if (d.mode === 'resize') {
      const dist = Math.max(40, Math.hypot(pt.x - d.anchorX, pt.y - d.anchorY));
      const next = d.startScale * (dist / d.startDist);
      setTextScale(Math.min(1.7, Math.max(0.45, next)));
    } else {
      setTextPos({
        tx: Math.min(0.85, Math.max(0.02, (pt.x - d.dx) / QS_THUMB_W)),
        ty: Math.min(0.92, Math.max(0.08, (pt.y - d.dy) / QS_THUMB_H)),
      });
    }
  }

  function onCanvasPointerUp() {
    dragRef.current = null;
  }

  React.useEffect(() => {
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (photoImg) setHook((h) => h);
      });
    }
  }, [photoImg]);

  function searchPeople() {
    setLoadingPeople(true);
    setError('');
    const pool = emotionPool(mood);
    const i = queryIdxRef.current;
    queryIdxRef.current += 1;
    const base = pool[i % pool.length];
    const modifier = QS_QUERY_MODIFIERS[Math.floor(i / pool.length) % QS_QUERY_MODIFIERS.length];
    const query = `${base} ${modifier}`.trim();
    api
      .thumbnailPeople({ emotion: query, n: 12 })
      .then((res) => {
        const all = (res.suggestions || []).filter((s) => s && (s.thumb_url || s.url));
        const counts = shownCountRef.current;
        const keyOf = (s: CoverSuggestion) => s.url || s.thumb_url;
        const never = all.filter((s) => !(counts[keyOf(s)] > 0));
        const once = all.filter((s) => counts[keyOf(s)] === 1);
        let list = never.concat(once).slice(0, 6);
        if (!list.length && all.length) {
          shownCountRef.current = {};
          list = all.slice(0, 6);
        }
        list.forEach((s) => {
          const k = keyOf(s);
          shownCountRef.current[k] = (shownCountRef.current[k] || 0) + 1;
        });
        setPeople(list);
        if (!list.length) setError('No images came back — try again or upload your own.');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Photo search failed.'))
      .finally(() => setLoadingPeople(false));
  }

  function pickStock(s: CoverSuggestion) {
    setBusy(true);
    setError('');
    api
      .fetchCoverImage(s.url || s.thumb_url)
      .then(loadImageFromBlob)
      .then((img) => {
        setPhotoImg(img);
        setPhotoLabel(s.photographer ? `Plate: ${s.photographer}` : 'Studio plate');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load that image.'))
      .finally(() => setBusy(false));
  }

  function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!/^image\//.test(f.type)) {
      setError('That is not an image file.');
      return;
    }
    setBusy(true);
    setError('');
    loadImageFromBlob(f)
      .then((img) => {
        setPhotoImg(img);
        setPhotoLabel('Your photo');
      })
      .catch(() => setError('Could not read that image.'))
      .finally(() => setBusy(false));
  }

  function download() {
    const canvas = canvasRef.current;
    if (!canvas || !photoImg) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, QS_THUMB_W, QS_THUMB_H);
    paintThumb(ctx, photoImg, hook, accent, textPos.tx, textPos.ty, textScale, false);
    canvas.toBlob((blob) => {
      if (!blob) {
        setError('Export failed — try a different photo.');
        return;
      }
      const a = document.createElement('a');
      const safe = (hook || 'thumbnail')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      a.download = `thumbnail-${safe || 'quietshelf'}.png`;
      a.href = URL.createObjectURL(blob);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      const ctx2 = canvas.getContext('2d');
      if (ctx2) {
        ctx2.clearRect(0, 0, QS_THUMB_W, QS_THUMB_H);
        bboxRef.current = paintThumb(
          ctx2,
          photoImg,
          hook,
          accent,
          textPos.tx,
          textPos.ty,
          textScale,
          true
        );
      }
    }, 'image/png');
  }

  return (
    <div className="qs-page">
      <div className="qs-thumbhead">
        <button type="button" className="qs-payoff__again" onClick={onClose}>
          <Icon name="arrow-left" size={13} />
          Back to your video
        </button>
        <p className="qs-lead" style={{ margin: 0 }}>
          Build a thumbnail. Pick a portrait, set the hook, download. It is always wide (1280 × 720), the size YouTube asks for.
        </p>
      </div>

      <div className="qs-thumbrow">
        <label className="qs-thumblabel">Hook</label>
        <input
          className="qs-input qs-input--hook"
          value={hook}
          maxLength={48}
          onChange={(e) => setHook(e.target.value.toUpperCase())}
          placeholder="SHORT PUNCHY LINE"
          aria-label="Thumbnail hook text"
        />
      </div>
      {hookOptions.length > 1 ? (
        <div className="qs-thumbchips">
          {hookOptions.map((h, i) => (
            <button
              key={i}
              type="button"
              className={`qs-thumbchip${h === hook ? ' qs-thumbchip--on' : ''}`}
              onClick={() => setHook(h)}
            >
              {h}
            </button>
          ))}
        </div>
      ) : null}

      <div className="qs-thumbrow">
        <label className="qs-thumblabel">Accent</label>
        <div className="qs-groundrow" role="radiogroup" aria-label="Accent color">
          {QS_THUMB_ACCENTS.map((a) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={accentId === a.id}
              className={`qs-pill${accentId === a.id ? ' qs-pill--on' : ''}`}
              onClick={() => setAccentId(a.id)}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <div className="qs-thumbrow">
        <label className="qs-thumblabel">Face</label>
        <div
          className="qs-actionrow"
          style={{ margin: 0, gap: 'var(--space-3)', justifyContent: 'flex-start' }}
        >
          <button
            type="button"
            className="qs-payoff__again"
            onClick={searchPeople}
            disabled={loadingPeople}
          >
            <Icon name={people.length ? 'shuffle' : 'search'} size={13} />
            {loadingPeople
              ? 'Searching...'
              : people.length
              ? 'Show me different faces'
              : 'Find a face'}
          </button>
          <button
            type="button"
            className="qs-payoff__again"
            onClick={() => uploadRef.current?.click()}
          >
            <Icon name="upload" size={13} />
            Upload your own
          </button>
          <input
            ref={uploadRef}
            type="file"
            accept="image/*"
            onChange={onUpload}
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }}
            tabIndex={-1}
          />
        </div>
      </div>

      {photoLabel ? (
        <p className="qs-quiethint" style={{ margin: '0 0 var(--space-4)' }}>
          {photoLabel}
        </p>
      ) : null}
      {error ? (
        <p className="qs-note">
          <Icon name="circle-alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}

      {people.length ? (
        <div className="qs-thumbstock">
          {people.map((s, i) => (
            <button
              key={i}
              type="button"
              className="qs-thumbstock__item"
              onClick={() => pickStock(s)}
              title={s.photographer ? `Art: ${s.photographer}` : 'Studio plate'}
            >
              <img src={s.thumb_url || s.url} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}

      {photoImg ? (
        <div className="qs-thumbcard qs-thumbcard--single">
          <div className="qs-thumbcanvas-wrap">
            <canvas
              ref={canvasRef}
              className="qs-thumbcanvas qs-thumbcanvas--drag"
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerUp}
              onPointerCancel={onCanvasPointerUp}
            />
          </div>
          <div className="qs-thumbcard__foot">
            <span className="qs-thumbcard__name">
              Drag the text to move it · drag the amber dot to resize
            </span>
            <button type="button" className="qs-payoff__again" onClick={download} disabled={busy}>
              <Icon name="download" size={13} />
              Download PNG
            </button>
          </div>
        </div>
      ) : (
        <div className="qs-thumbempty">
          <Icon name="image" size={40} />
          <p className="qs-quiethint">Find a face or upload a photo to build your thumbnail.</p>
        </div>
      )}
    </div>
  );
}
