// The corkboard as a PNG. It reads what is on the page (colours, type, where each
// word sits) and draws the same on a canvas, so the picture can't drift from the board.
const W = 1200;
const H = 680;
const FOOT = 46;
const SHARP = 2;

const px = (v: string) => parseFloat(v) || 0;
const clear = (c: string) => !c || c === 'transparent' || /,\s*0\)$/.test(c);

function loaded(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
}

export async function boardPicture(board: HTMLElement, note: string): Promise<Blob> {
  await document.fonts?.ready;
  const at = board.getBoundingClientRect();
  const k = at.width / W; // the board is shrunk to fit narrow windows
  const box = (r: DOMRect) => ({ x: (r.left - at.left) / k, y: (r.top - at.top) / k, w: r.width / k, h: r.height / k });

  const canvas = document.createElement('canvas');
  canvas.width = W * SHARP;
  canvas.height = (H + FOOT) * SHARP;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no canvas');
  g.scale(SHARP, SHARP);

  const frame = getComputedStyle(board.parentElement as HTMLElement);
  g.fillStyle = frame.backgroundColor;
  g.fillRect(0, 0, W, H + FOOT);
  g.fillStyle = 'rgba(160, 145, 120, 0.13)';
  for (let y = 9; y < H; y += 18) for (let x = 9; x < W; x += 18) g.fillRect(x - 1, y - 1, 2, 2);

  board.querySelectorAll<SVGElement>('.qs-cork__svg line, .qs-cork__svg path:not(.qs-thread__hit)').forEach((el) => {
    const s = getComputedStyle(el);
    const n = (a: string) => Number(el.getAttribute(a));
    const p = new Path2D(el.getAttribute('d') || `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`);
    g.save();
    if (el.getAttribute('transform')) g.translate(1, 2); // the string's shadow
    g.globalAlpha = Number(s.opacity) * Number(s.strokeOpacity || 1);
    g.strokeStyle = s.stroke;
    g.lineWidth = px(s.strokeWidth);
    g.lineCap = 'round';
    g.setLineDash(s.strokeDasharray === 'none' ? [] : s.strokeDasharray.split(/[ ,]+/).map(px));
    g.stroke(p);
    g.restore();
  });

  function words(node: Text, el: HTMLElement) {
    const s = getComputedStyle(el);
    const text = node.data;
    const shown = (w: string) => (s.textTransform === 'uppercase' ? w.toUpperCase() : w);
    g!.fillStyle = s.color;
    g!.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    if ('letterSpacing' in g!) g!.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
    const m = g!.measureText('x');
    const up = m.fontBoundingBoxAscent;
    const down = m.fontBoundingBoxDescent;
    const edge = s.overflow === 'hidden' ? box(el.getBoundingClientRect()) : null;
    let last: { x: number; y: number } | null = null;
    for (const hit of text.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, hit.index!);
      range.setEnd(node, hit.index! + hit[0].length);
      const r = box(range.getBoundingClientRect());
      const y = r.y + (r.h - up - down) / 2 + up;
      if (edge && last && (r.y + r.h / 2 > edge.y + edge.h || r.x + r.w > edge.x + edge.w + 1)) {
        g!.fillText('…', last.x, last.y);
        return;
      }
      g!.fillText(shown(hit[0]), r.x, y);
      last = { x: r.x + r.w, y };
    }
  }

  async function paint(el: Element): Promise<void> {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return;
    const b = box(el.getBoundingClientRect());
    g!.save();
    g!.globalAlpha *= Number(s.opacity);
    if (el instanceof SVGElement) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="${s.stroke}" stroke-width="${px(s.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round">${el.innerHTML}</svg>`;
      g!.drawImage(await loaded(`data:image/svg+xml,${encodeURIComponent(svg)}`), b.x, b.y, b.w, b.h);
      g!.restore();
      return;
    }
    const round = s.borderTopLeftRadius.endsWith('%') ? b.w / 2 : Math.min(px(s.borderTopLeftRadius), b.h / 2, b.w / 2);
    const shape = (inset: number) => {
      g!.beginPath();
      g!.roundRect(b.x + inset, b.y + inset, b.w - 2 * inset, b.h - 2 * inset, Math.max(0, round - inset));
    };
    if (!clear(s.backgroundColor)) {
      g!.save();
      if (s.boxShadow !== 'none') {
        g!.shadowColor = 'rgba(0, 0, 0, 0.35)';
        g!.shadowBlur = 16 * SHARP;
        g!.shadowOffsetY = 6 * SHARP;
      }
      g!.fillStyle = s.backgroundColor;
      shape(0);
      g!.fill();
      g!.restore();
    }
    if (el instanceof HTMLImageElement && el.naturalWidth) {
      const cut = Math.max(b.w / el.naturalWidth, b.h / el.naturalHeight);
      const w = b.w / cut;
      const h = b.h / cut;
      g!.drawImage(el, (el.naturalWidth - w) / 2, (el.naturalHeight - h) / 2, w, h, b.x, b.y, b.w, b.h);
    }
    const line = px(s.borderTopWidth);
    if (line && s.borderTopStyle !== 'none' && !clear(s.borderTopColor)) {
      g!.strokeStyle = s.borderTopColor;
      g!.lineWidth = line;
      g!.setLineDash(s.borderTopStyle === 'dashed' ? [4, 3] : []);
      shape(line / 2);
      g!.stroke();
      if (px(s.borderLeftWidth) > line) {
        g!.fillStyle = s.borderLeftColor;
        g!.fillRect(b.x, b.y, px(s.borderLeftWidth), b.h);
      }
    }
    for (const kid of Array.from(el.childNodes)) {
      if (kid instanceof Text) words(kid, el as HTMLElement);
      else if (kid instanceof Element) await paint(kid);
    }
    g!.restore();
  }
  for (const el of Array.from(board.children)) if (!el.matches('.qs-cork__svg')) await paint(el);

  const ink = getComputedStyle(board);
  g.fillStyle = 'rgba(160, 145, 120, 0.35)';
  g.fillRect(0, H, W, 1);
  g.fillStyle = ink.color;
  g.globalAlpha = 0.75;
  g.font = `italic 15px ${ink.fontFamily}`;
  g.textBaseline = 'middle';
  g.fillText(note, 20, H + FOOT / 2);
  g.textAlign = 'right';
  g.fillText('Made with Quiet Shelf · quietshelf.studio', W - 20, H + FOOT / 2);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'));
}
