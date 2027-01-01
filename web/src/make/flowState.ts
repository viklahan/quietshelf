import type { FootageClip, ShotListCard } from '../types';

export type Step = 'script' | 'scenes' | 'voice' | 'video';
export type Shape = 'horizontal' | 'vertical' | 'square';

/** The Story Map a run was grounded in; `fabricated` when the writer asked for an imagined cast. */
export interface Cast {
  n: number;
  fabricated: boolean;
}

export interface FlowState {
  script: string;
  shape: Shape;
  grounded: boolean;
  title: string;
  scenes: ShotListCard[];
  mapping: boolean;
  partial: boolean; // the scenes cover only part of the script (the stream stopped short)
  voice: string;
  voiceKey: string;
  step: Step;
  selected: number;
  fade: number; // seconds between scenes: one of FADE_CHOICES
  captions: boolean; // words on the video
  cast: Cast | null; // the Story Map these scenes were grounded in
  missed: number; // words of the script that ended up in no scene
  maxClip: number; // longest clip to offer, in seconds: one of CLIP_LENGTHS
}

export type FlowAction =
  | { type: 'script'; text: string }
  | { type: 'shape'; shape: Shape }
  | { type: 'grounded'; on: boolean }
  | { type: 'mapStart' }
  | { type: 'scenes'; cards: ShotListCard[] }
  | { type: 'cast'; cast: Cast | null }
  | { type: 'mapDone'; title: string; missed?: number }
  | { type: 'mapFail' }
  | { type: 'pick'; index: number; clip: FootageClip | null }
  | { type: 'durations'; durs: Array<{ index: number; seconds: number }>; gap?: number } // gap: the pause between scenes
  | { type: 'missed'; more: number }
  | { type: 'voice'; id: string }
  | { type: 'voiced'; key: string }
  | { type: 'step'; step: Step }
  | { type: 'select'; index: number }
  | { type: 'fade'; seconds: number }
  | { type: 'captions'; on: boolean }
  | { type: 'maxClip'; seconds: number }
  | { type: 'reset' };

export const MAKE_MIN_WORDS = 100; // server config.MIN_WORDS
export const MAKE_MAX_WORDS = 1120; // "about 1,000": 1,100 is fine, and the title counts too
export const FLOW_KEY = 'qs.make.flow';
const STEPS: Step[] = ['script', 'scenes', 'voice', 'video'];
const SHAPES: Shape[] = ['horizontal', 'vertical', 'square'];
export const FADE_CHOICES = [0, 0.5, 1]; // Cut, Short fade, Long fade (videoOptions FADES)
const DEFAULT_FADE = 0.5;
const CLIP_LENGTHS = [5, 10, 20, 30]; // videoOptions CLIP_LENGTHS
const DEFAULT_MAX_CLIP = 30;

export function initialFlow(): FlowState {
  return {
    script: '',
    shape: 'horizontal',
    grounded: false,
    title: '',
    scenes: [],
    mapping: false,
    partial: false,
    voice: '',
    voiceKey: '',
    step: 'script',
    selected: 0,
    fade: DEFAULT_FADE,
    captions: true,
    cast: null,
    missed: 0,
    maxClip: DEFAULT_MAX_CLIP,
  };
}

/** Same rule as the server's Python `len(script.split())`. */
export function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Identifies what a recording was made from: the voice and the narrated text. */
export function sceneVoiceKey(scenes: ShotListCard[], voice: string): string {
  const src = voice + '\u0001' + scenes.map((s) => s.excerpt).join('\u0002');
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${scenes.length}:${h.toString(16)}`;
}

function fmt(s: number): string {
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function clampSel(i: number, n: number): number {
  return Math.min(Math.max(0, Math.trunc(i) || 0), Math.max(0, n - 1));
}

const TONES = ['ember', 'oxblood', 'paper', 'neutral'];

/** A stored scene, or null when it can't be one. Optional fields get safe defaults. */
function cleanScene(c: unknown): ShotListCard | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  if (typeof o.index !== 'number' || !Number.isFinite(o.index) || typeof o.excerpt !== 'string') return null;
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const clip = o.clip as Record<string, unknown> | undefined;
  const okClip = !!clip && typeof clip === 'object' && typeof clip.id === 'number' && typeof clip.video_url === 'string';
  const card: ShotListCard = {
    index: o.index,
    startTime: typeof o.startTime === 'string' ? o.startTime : '0:00',
    endTime: typeof o.endTime === 'string' ? o.endTime : '0:00',
    excerpt: o.excerpt,
    mood: typeof o.mood === 'string' ? o.mood : '',
    moodTone: TONES.includes(o.moodTone as string) ? (o.moodTone as ShotListCard['moodTone']) : 'neutral',
    clipDurationSeconds:
      typeof o.clipDurationSeconds === 'number' && Number.isFinite(o.clipDurationSeconds) ? o.clipDurationSeconds : 5,
    terms: strs(o.terms),
    cast: strs(o.cast),
    needsRemap: o.needsRemap === true,
  };
  if (o.edited === true) card.edited = true;
  if (okClip) card.clip = clip as unknown as FootageClip;
  return card;
}

function cleanCast(c: unknown): Cast | null {
  const o = c as Record<string, unknown> | null;
  return o && typeof o === 'object' && typeof o.n === 'number' ? { n: o.n, fabricated: o.fabricated === true } : null;
}

export function flowReducer(s: FlowState, a: FlowAction): FlowState {
  switch (a.type) {
    case 'script':
      if (s.scenes.length > 0) {
        return {
          ...s,
          script: a.text,
          title: '',
          scenes: [],
          mapping: false,
          partial: false,
          cast: null,
          missed: 0,
          voiceKey: '',
          step: 'script',
          selected: 0,
        };
      }
      return { ...s, script: a.text };
    case 'shape':
      return { ...s, shape: a.shape };
    case 'grounded':
      return { ...s, grounded: a.on };
    case 'mapStart':
      return { ...s, mapping: true, partial: false, missed: 0, scenes: [], voiceKey: '', selected: 0 };
    case 'cast':
      return { ...s, cast: a.cast };
    case 'scenes': {
      // Earlier chunks can land after later ones and the list is renumbered, so
      // follow the open scene by its text; fall back to the same position.
      const open = s.scenes[s.selected];
      const at = open ? a.cards.findIndex((c) => c.excerpt === open.excerpt) : -1;
      return { ...s, scenes: a.cards, selected: at >= 0 ? at : clampSel(s.selected, a.cards.length) };
    }
    case 'mapDone':
      // Scenes may already be on screen while the stream runs: keep the writer's place.
      return {
        ...s,
        mapping: false,
        partial: false,
        title: a.title,
        missed: a.missed || 0,
        step: s.step === 'script' ? 'scenes' : s.step,
        selected: s.step === 'script' ? 0 : clampSel(s.selected, s.scenes.length),
      };
    case 'mapFail':
      // The stream stopped short (or was stopped): keep what arrived, if anything.
      if (s.scenes.length === 0) return { ...s, mapping: false, partial: false, step: 'script', selected: 0 };
      return { ...s, mapping: false, partial: true, step: s.step === 'script' ? 'scenes' : s.step };
    case 'pick':
      return {
        ...s,
        scenes: s.scenes.map((c) => (c.index === a.index ? { ...c, clip: a.clip || undefined } : c)),
      };
    case 'durations': {
      let t = 0;
      const scenes = s.scenes.map((c) => {
        const d = a.durs.find((x) => x.index === c.index);
        if (!d) return c;
        const start = t;
        const end = t + d.seconds;
        t = end + (a.gap || 0);
        return {
          ...c,
          startTime: fmt(start),
          endTime: fmt(end),
          clipDurationSeconds: Math.max(1, Math.round(d.seconds)),
        };
      });
      return { ...s, scenes };
    }
    case 'missed':
      return { ...s, missed: Math.max(0, s.missed + a.more) };
    case 'voice':
      return { ...s, voice: a.id, voiceKey: '' };
    case 'voiced':
      return { ...s, voiceKey: a.key };
    case 'step':
      return { ...s, step: a.step };
    case 'select':
      return { ...s, selected: clampSel(a.index, s.scenes.length) };
    case 'fade':
      return FADE_CHOICES.includes(a.seconds) ? { ...s, fade: a.seconds } : s;
    case 'captions':
      return { ...s, captions: a.on };
    case 'maxClip':
      return CLIP_LENGTHS.includes(a.seconds) ? { ...s, maxClip: a.seconds } : s;
    case 'reset':
      return initialFlow();
  }
}

export function saveFlow(s: FlowState): string {
  // A save taken mid-stream holds only the scenes that have arrived so far:
  // it must load as partial, never as a finished list.
  const partial = s.partial || (s.mapping && s.scenes.length > 0);
  return JSON.stringify({ version: 1, state: { ...s, mapping: false, partial } });
}

export function loadFlow(raw: string | null): FlowState {
  const base = initialFlow();
  if (!raw) return base;
  try {
    const o = JSON.parse(raw);
    if (!o || o.version !== 1 || !o.state || typeof o.state !== 'object') return base;
    const st = o.state;
    let scenes: ShotListCard[] = [];
    if (Array.isArray(st.scenes)) {
      const cleaned = st.scenes.map(cleanScene);
      if (cleaned.every((c: ShotListCard | null) => c)) scenes = cleaned as ShotListCard[];
    }
    const have = scenes.length > 0;
    return {
      script: typeof st.script === 'string' ? st.script : base.script,
      shape: SHAPES.includes(st.shape) ? st.shape : base.shape,
      grounded: st.grounded === true,
      title: typeof st.title === 'string' ? st.title : base.title,
      scenes,
      mapping: false,
      partial: have && st.partial === true,
      voice: typeof st.voice === 'string' ? st.voice : base.voice,
      voiceKey: have && typeof st.voiceKey === 'string' ? st.voiceKey : base.voiceKey,
      step: have && STEPS.includes(st.step) ? st.step : base.step,
      selected: have && Number.isInteger(st.selected) ? clampSel(st.selected, scenes.length) : base.selected,
      fade: FADE_CHOICES.includes(st.fade) ? st.fade : base.fade,
      captions: typeof st.captions === 'boolean' ? st.captions : base.captions,
      cast: have ? cleanCast(st.cast) : null,
      missed: have && Number.isInteger(st.missed) && st.missed > 0 ? st.missed : 0,
      maxClip: CLIP_LENGTHS.includes(st.maxClip) ? st.maxClip : base.maxClip,
    };
  } catch {
    return base;
  }
}

export const OLD_RESULT_KEY = 'qs.promote.lastresult';
export const OLD_DRAFT_KEY = 'qs.draft.promote';

/**
 * Work left on the Promote page this flow replaced: its scenes (picks included), or just its text.
 * Only into an empty flow. `used` names the old keys whose contents are now in the flow.
 */
export function adoptOldPromote(s: FlowState, rawResult: string | null, draft: string | null): { flow: FlowState; used: string[] } {
  if (s.script.trim() || s.scenes.length) return { flow: s, used: [] };
  const text = (draft || '').trim() ? (draft as string) : '';
  let old: { segs?: unknown; groundedBy?: unknown } | null = null;
  try {
    old = JSON.parse(rawResult || 'null');
  } catch {
    /* unreadable: nothing to bring over */
  }
  const scenes = old && Array.isArray(old.segs) ? old.segs.map(cleanScene) : [];
  if (scenes.length && scenes.every((c) => c)) {
    const cards = scenes as ShotListCard[];
    const squash = (t: string) => t.replace(/\s+/g, ' ');
    // The kept text may have been changed since: then the scenes' own words are the script.
    const same = !!text && cards.every((c) => squash(text).includes(squash(c.excerpt)));
    return {
      flow: { ...s, script: same ? text : cards.map((c) => c.excerpt).join('\n\n'), scenes: cards, cast: cleanCast(old?.groundedBy), step: 'scenes' },
      used: same ? [OLD_RESULT_KEY, OLD_DRAFT_KEY] : [OLD_RESULT_KEY],
    };
  }
  return text ? { flow: { ...s, script: text }, used: [OLD_DRAFT_KEY] } : { flow: s, used: [] };
}

export function mainButton(s: FlowState): { label: string; to: Step | 'map' | null; disabled: boolean; why: string } {
  if (s.step !== 'script' && s.scenes.length === 0) {
    const label = s.step === 'scenes' ? 'Next: Voice →' : s.step === 'voice' ? 'Next: Video →' : 'Download MP4';
    return { label, to: null, disabled: true, why: 'Find your scenes first' };
  }
  switch (s.step) {
    case 'script': {
      const n = countWords(s.script);
      if (n > MAKE_MAX_WORDS) {
        return {
          label: 'Find my scenes',
          to: 'map',
          disabled: true,
          why: `Keep it close to 1,000 words. This one has ${n.toLocaleString('en-US')}; anything up to 1,100 is fine.`,
        };
      }
      if (n < MAKE_MIN_WORDS) {
        return {
          label: 'Find my scenes',
          to: 'map',
          disabled: true,
          why: `Paste at least ${MAKE_MIN_WORDS} words to find scenes (you have ${n}).`,
        };
      }
      if (s.mapping) return { label: 'Finding your scenes…', to: 'map', disabled: true, why: 'Working on it.' };
      if (s.partial) return { label: 'Find my scenes', to: 'map', disabled: false, why: '' };
      if (s.scenes.length > 0) return { label: 'Next: Scenes →', to: 'scenes', disabled: false, why: '' };
      return { label: 'Find my scenes', to: 'map', disabled: false, why: '' };
    }
    case 'scenes': {
      const missing = s.scenes.filter((c) => !c.clip).length;
      if (missing > 0) {
        return {
          label: `Next: Voice — ${missing} ${missing === 1 ? 'scene' : 'scenes'} without a clip`,
          to: 'voice',
          disabled: false,
          why: '',
        };
      }
      return { label: 'Next: Voice →', to: 'voice', disabled: false, why: '' };
    }
    case 'voice': {
      if (s.voiceKey !== sceneVoiceKey(s.scenes, s.voice)) {
        return { label: 'Next: Video →', to: 'video', disabled: true, why: 'Record the voice first' };
      }
      return { label: 'Next: Video →', to: 'video', disabled: false, why: '' };
    }
    case 'video':
      return { label: 'Download MP4', to: null, disabled: false, why: '' };
  }
}
