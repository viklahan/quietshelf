// The Scout desk as plain data: no React, no network, so Node can test it.

export const SCOUT_MIN = 800;
export const SCOUT_MAX = 1000; // Promote and Narrate stop here
export const DESK_KEY = 'qs.scout.desk';
const MAX_VERSIONS = 60;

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
}
export interface ScoutVersion {
  id: number;
  label: string;
  at: string;
  title: string;
  script: string;
  angle: ScoutAngle | null;
  problems: string[];
  writer: string;
}
export interface ScoutDesk {
  feeling: string;
  research: ScoutResearch | null;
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

export function hasEdits(d: ScoutDesk): boolean {
  const v = currentVersion(d);
  return !!d.script.trim() && (!v || v.script !== d.script || v.title !== d.title);
}

export function addVersion(
  d: ScoutDesk,
  next: Pick<ScoutVersion, 'title' | 'script' | 'label'> & Partial<ScoutVersion>,
): ScoutDesk {
  const id = d.versions.reduce((m, v) => Math.max(m, v.id), 0) + 1;
  const v: ScoutVersion = {
    angle: currentVersion(d)?.angle ?? null, problems: [], writer: '', at: new Date().toISOString(), ...next, id,
  };
  return { ...d, title: v.title, script: v.script, versions: [...d.versions, v].slice(-MAX_VERSIONS), current: id, final: false };
}

/** Hand edits become a version of their own before anything replaces them. */
export function keepEdits(d: ScoutDesk): ScoutDesk {
  return hasEdits(d) ? addVersion(d, { title: d.title, script: d.script, label: 'Your edit' }) : d;
}

export function restore(d: ScoutDesk, id: number): ScoutDesk {
  const kept = keepEdits(d);
  const v = kept.versions.find((x) => x.id === id);
  return v ? { ...kept, title: v.title, script: v.script, current: id, final: false } : d;
}

/** Promote lifts an unpunctuated first line out as the title, so give it one. */
export function forPromote(title: string, script: string): string {
  const t = title.trim().replace(/[.\u2026,?!"'\s]+$/, '').slice(0, 69);
  return t ? `${t}\n\n${script.trim()}` : script.trim();
}

export function finalizeBlock(title: string, script: string): string {
  const n = countWords(forPromote(title, script));
  if (!script.trim()) return 'There is no script yet.';
  if (n > SCOUT_MAX) return `${n} words with the title. Promote stops at ${SCOUT_MAX}, so cut ${n - SCOUT_MAX} first.`;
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

const PROMOTE_DRAFT = 'qs.draft.promote';
const PROMOTE_RESULT = 'qs.promote.lastresult';

export function promoteHasWork(storage: Store): boolean {
  try {
    return !!storage.getItem(PROMOTE_RESULT) || !!(storage.getItem(PROMOTE_DRAFT) || '').trim();
  } catch {
    return false;
  }
}

export function sendToPromote(title: string, script: string, storage: Store): boolean {
  try {
    storage.setItem(PROMOTE_DRAFT, forPromote(title, script)); // first: if this throws, nothing is lost
    storage.removeItem(PROMOTE_RESULT);
    return true;
  } catch {
    return false;
  }
}
