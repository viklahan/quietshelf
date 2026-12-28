// The video choices both video makers offer (the old Promote video panel and
// #make's Video step), so the two cannot drift apart.

export const VIDEO_SHAPES = [
  { id: 'horizontal', label: 'Wide 16:9', w: 1280, h: 720 },
  { id: 'vertical', label: 'Tall 9:16', w: 720, h: 1280 },
  { id: 'square', label: 'Square', w: 720, h: 720 },
];

export const FADES = [
  { s: 0, label: 'Cut' },
  { s: 0.5, label: 'Short fade' },
  { s: 1, label: 'Long fade' },
];

export const CLIP_LENGTHS = [
  { s: 5, label: '0–5 sec' },
  { s: 10, label: '0–10 sec' },
  { s: 20, label: '0–20 sec' },
  { s: 30, label: '0–30 sec' },
];
export const DEFAULT_CLIP_LENGTH = 30;

export type VideoSize = (typeof VIDEO_SHAPES)[number];

/** The output size for a shape; anything unknown is wide. */
export function videoSize(shape: unknown): VideoSize {
  return VIDEO_SHAPES.find((s) => s.id === shape) || VIDEO_SHAPES[0];
}
