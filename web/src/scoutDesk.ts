// The Scout desk as plain data: no React, no network, so Node can test it.
import type { FootageClip } from './types';

/**
 * Research and write is off the page until it moves to its own place (owner, 2026-12-28).
 * Everything behind it still works: true brings back the box, the other angles, the reading,
 * and About's count of scripts left.
 */
export const SHOW_RESEARCH: boolean = false;

export const SCOUT_MIN = 800;
export const SCOUT_MAX = 1000;
const SEND_MIN = 100; // the video maker needs this many (MAKE_MIN_WORDS)
export const DESK_KEY = 'qs.scout.desk';
export const MAX_VERSIONS = 200;

export interface ScoutEvidence {
  id: number;
  source: string;
  text: string;
  url: string | null;
  date: string | null;
  likes: number;
  replies: number;
}
export interface ScoutResearch {
  evidence: ScoutEvidence[];
  gathered: number;
  trend: { article: string; url: string; this_week: number; last_week: number; change_pct: number } | null;
  terms: { term: string; count: number }[];
  errors: string[];
  since: string;
}
export interface ScoutAngle {
  title: string;
  contradiction: string;
  moment: string;
  question: string;
  why: string;
  evidence_ids: number[];
  others?: ScoutAngle[]; // the runners-up Scout found in the same reading
}
/** A suggested way into a topic, written each morning. */
export type TopicStart = Pick<ScoutAngle, 'title' | 'contradiction' | 'moment' | 'question'> & {
  clips?: FootageClip[]; // absent before 1.38.0
  made_at?: number;
};
/** A topic in the library: up to three ways in, the newest first. */
export interface LibraryTopic {
  name: string;
  ways: TopicStart[];
  questions: string[];
  posts: WeeklyTopic['posts'];
}

/** Topics whose name or everyday phrases hold every typed word, names first. Nothing typed: the first few. */
export function findTopics<T extends { name: string; phrases: string[] }>(all: T[], typed: string, most = 8): T[] {
  const words = typed.toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean);
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const byName = all.filter((t) => has(t.name));
  return [...byName, ...all.filter((t) => !byName.includes(t) && has(`${t.name} ${t.phrases.join(' ')}`))].slice(0, most);
}

/** One of the five topics of the week, as the server saves it. */
export interface WeeklyTopic {
  name: string;
  rising: boolean;
  change_pct: number;
  readers: number;
  before: number;
  article: string;
  url: string;
  questions: string[];
  posts: { text: string; url: string; date: string; source?: string }[]; // no source: saved before 1.35.0, Bluesky
  start?: TopicStart | null; // absent until the morning's writing reaches it
}
export type TopicNote = Pick<WeeklyTopic, 'name' | 'questions' | 'start'>;
export interface ScoutVersion {
  id: number;
  label: string;
  at: string;
  title: string;
  script: string;
  angle: ScoutAngle | null;
  problems: string[];
  stale?: boolean; // edited by hand since the problems were found
  writer: string;
  feeling?: string; // absent on versions saved before 1.22.3; '' is the writer's own
  topic?: TopicNote | null; // the topic of the week it was written about
}
export interface ScoutDesk {
  feeling: string;
  topic?: TopicNote | null; // kept beside the script as a reminder
  research: ScoutResearch | null;
  aside?: { feeling: string; research: ScoutResearch } | null; // the last other feeling's reading
  title: string;
  script: string;
  versions: ScoutVersion[];
  current: number; // version id the text came from
  used: string[]; // contradictions already tried, so "Different angle" is different
  final: boolean;
  houseStyle: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const EMPTY_DESK: ScoutDesk = {
  feeling: '', research: null, title: '', script: '', versions: [], current: 0, used: [], final: false, houseStyle: '',
};

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function currentVersion(d: ScoutDesk): ScoutVersion | undefined {
  return d.versions.find((v) => v.id === d.current);
}

/** Runners-up from the current draft's reading that have not been written yet. */
export function otherAngles(d: ScoutDesk): ScoutAngle[] {
  const others = currentVersion(d)?.angle?.others;
  return (Array.isArray(others) ? others : []).filter((a) => a?.contradiction && !d.used.includes(a.contradiction));
}

export function hasEdits(d: ScoutDesk): boolean {
  const v = currentVersion(d);
  return !!d.script.trim() && (!v || v.script !== d.script || v.title !== d.title);
}

export function addVersion(
  d: ScoutDesk,
  next: Pick<ScoutVersion, 'title' | 'script' | 'label'> & Partial<ScoutVersion>,
): ScoutDesk {
  // Clock-based, so two tabs don't both make "version 2".
  const id = d.versions.reduce((m, v) => Math.max(m, v.id + 1), Date.now());
  const v: ScoutVersion = {
    angle: currentVersion(d)?.angle ?? null, feeling: d.feeling, topic: d.topic ?? null, problems: [], writer: '', at: new Date().toISOString(), ...next, id,
  };
  return { ...d, title: v.title, script: v.script, versions: [...d.versions, v].slice(-MAX_VERSIONS), current: id, final: false };
}

/** Hand edits become a version of their own before anything replaces them. */
export function keepEdits(d: ScoutDesk): ScoutDesk {
  if (!hasEdits(d)) return d;
  const problems = currentVersion(d)?.problems ?? [];
  return addVersion(d, { title: d.title, script: d.script, label: 'Your edit', problems, stale: problems.length > 0 });
}

/** The feeling a version was written for; '' when nothing says. */
export function feelingOf(v: ScoutVersion): string {
  return v.feeling || /^(.{1,60}): (?:first draft|starter script|reference script|written overnight)$/.exec(v.label)?.[1] || '';
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Back to an earlier version, and to its feeling: left on Trust, a Faith script was revised
 * into a Trust one. Each feeling keeps its own reading, so the other one's is set aside. */
export function restore(d: ScoutDesk, id: number): ScoutDesk {
  const v = d.versions.find((x) => x.id === id); // first: keeping edits can push the oldest out
  if (!v) return d;
  const back = { ...keepEdits(d), topic: v.topic ?? null, title: v.title, script: v.script, current: id, final: false };
  return switchFeeling(back, v.feeling === '' ? '' : feelingOf(v) || d.feeling);
}

function switchFeeling(d: ScoutDesk, feeling: string): ScoutDesk {
  if (same(feeling, d.feeling)) return d;
  return {
    ...d, feeling,
    research: d.aside && same(d.aside.feeling, feeling) ? d.aside.research : null,
    aside: d.research ? { feeling: d.feeling, research: d.research } : d.aside,
  };
}

/** A clean copy of a feeling's locked script. Opened before and unchanged since, that same
 * version comes back, so clicking around the feelings doesn't fill the list. */
export function openReference(d: ScoutDesk, feeling: string, r: Pick<ScoutVersion, 'title' | 'script' | 'angle' | 'problems' | 'writer'>): ScoutDesk {
  const had = d.versions.find((v) => v.script === r.script && v.title === r.title && same(feelingOf(v), feeling));
  if (had) return restore(d, had.id);
  return addVersion({ ...switchFeeling(keepEdits(d), feeling), topic: null }, { ...r, label: `${feeling}: reference script` });
}

/** An empty page, for the writer's own script or one about a topic, titled if the topic suggests one. What was there is a version first. */
export function startOwn(d: ScoutDesk, topic: TopicNote | null = null): ScoutDesk {
  const note = topic && { name: topic.name, questions: topic.questions, start: topic.start };
  return { ...switchFeeling(keepEdits(d), topic?.name ?? ''), topic: note, title: topic?.start?.title ?? '', script: '', current: 0, final: false };
}

/** A script from a file. Writing about a topic, it stays about that topic. */
export function importScript(d: ScoutDesk, script: string, fileName: string): ScoutDesk {
  return addVersion(startOwn(d, d.topic), { title: '', script, label: `From ${fileName}`, angle: null });
}

/** Every version either tab knows, so neither can erase the other's. */
export function mergeVersions(mine: ScoutDesk, theirs: ScoutDesk): ScoutDesk {
  const have = new Set(mine.versions.map((v) => v.id));
  const extra = theirs.versions.filter((v) => !have.has(v.id));
  if (!extra.length) return mine;
  return { ...mine, versions: [...mine.versions, ...extra].sort((a, b) => a.id - b.id).slice(-MAX_VERSIONS) };
}

/** The whole lines a selection touches: the AI rewrites lines, not half-lines. */
export function wholeLines(script: string, from: number, to: number): [number, number] {
  if (!script.slice(from, to).trim()) return [0, 0];
  const start = script.lastIndexOf('\n', from - 1) + 1;
  if (script[to - 1] === '\n') return [from ? start : 0, to];
  const end = script.indexOf('\n', to);
  return [from ? start : 0, end < 0 ? script.length : end];
}

/** The scene finder lifts an unpunctuated first line out as the title, so give it one. */
export function forPromote(title: string, script: string): string {
  const t = title.trim().replace(/[.\u2026,?!"'\s]+$/, '').slice(0, 69);
  return t ? `${t}\n\n${script.trim()}` : script.trim();
}

/** What Copy and Download hand over: the title exactly as typed. */
export function withTitle(title: string, script: string): string {
  return [title.trim(), script.trim()].filter(Boolean).join('\n\n');
}

/** The version that went to the video maker. Sent again unchanged, it isn't saved twice. */
export function markFinal(d: ScoutDesk): ScoutDesk {
  const v = currentVersion(d);
  if (v?.label === 'Final' && !hasEdits(d)) return { ...d, final: true };
  const problems = v?.problems ?? [];
  const next = addVersion(d, {
    title: d.title, script: d.script, label: 'Final', problems, stale: problems.length > 0 && (hasEdits(d) || !!v?.stale), writer: v?.writer ?? '',
  });
  return { ...next, final: true };
}

export function sendBlock(script: string): string {
  // The title isn't counted: forPromote keeps it to 69 characters, and the video maker has room.
  const over = countWords(script) - SCOUT_MAX;
  if (!script.trim()) return 'There is no script yet.';
  if (countWords(script) < SEND_MIN) return `A video needs at least ${SEND_MIN} words.`;
  if (over > 0) return `The most is 1,000 words. Cut ${over} and it is ready.`;
  return '';
}

export function loadDesk(storage: Store): ScoutDesk {
  try {
    const d = JSON.parse(storage.getItem(DESK_KEY) || 'null') as ScoutDesk | null;
    if (!d || typeof d.script !== 'string' || !Array.isArray(d.versions)) return EMPTY_DESK;
    return { ...EMPTY_DESK, ...d };
  } catch {
    return EMPTY_DESK;
  }
}

/** False when the browser refused, so the page can say the work isn't saved. */
export function saveDesk(storage: Store, d: ScoutDesk): boolean {
  try {
    storage.setItem(DESK_KEY, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}

// The video maker's saved piece. Its own loader (make/flowState.ts) fills in
// whatever is missing; the tests here run what we write through that loader.
const MAKE_FLOW = 'qs.make.flow';

function makeState(storage: Store): Record<string, unknown> {
  try {
    const state = JSON.parse(storage.getItem(MAKE_FLOW) || 'null')?.state;
    return state && typeof state === 'object' ? state : {};
  } catch {
    return {};
  }
}

export function makeHasWork(storage: Store): boolean {
  const { script, scenes } = makeState(storage);
  return (typeof script === 'string' && !!script.trim()) || (Array.isArray(scenes) && scenes.length > 0);
}

/** A new piece in the video maker, keeping the writer's shape, voice, fade, captions and clip length. */
export function sendToMake(title: string, script: string, storage: Store): boolean {
  const { shape, voice, fade, captions, maxClip } = makeState(storage);
  try {
    storage.setItem(MAKE_FLOW, JSON.stringify({ version: 1, state: { shape, voice, fade, captions, maxClip, script: forPromote(title, script) } }));
    return true;
  } catch {
    return false;
  }
}
