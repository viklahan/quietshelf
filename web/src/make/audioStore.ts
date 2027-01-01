import type { NarratedSegment, Narration } from '../narration';

// The Voice step's recordings, kept in IndexedDB so a reload doesn't cost
// minutes of re-synthesis. Keyed by sceneVoiceKey (voice + scene texts):
// a different text or voice is simply a miss. Typed arrays go in as-is
// (structured clone). Nothing here ever throws to the page.

const DB_NAME = 'qs-make';
const STORE = 'voice';
const KEEP = 3;

type Stored = Narration & { savedAt: number };

/** One scene's new recording in place of its old one (or added, in scene order). */
export function replaceSegment(n: Narration, seg: NarratedSegment): Narration {
  const others = n.segments.filter((s) => s.index !== seg.index);
  const segments = [...others, seg].sort((a, b) => a.index - b.index);
  return { ...n, segments };
}

/** The real spoken length of each scene, for the `durations` action. */
export function narrationDurations(n: Narration): Array<{ index: number; seconds: number }> {
  return n.segments.map((s) => ({ index: s.index, seconds: s.seconds }));
}

/** Scenes with words but no recording yet, in scene order. Empty scenes are never spoken. */
export function scenesNeedingVoice<T extends { index: number; excerpt: string }>(scenes: T[], n: Narration | null): T[] {
  const have = new Set((n?.segments || []).map((x) => x.index));
  return scenes.filter((c) => (c.excerpt || '').trim() && !have.has(c.index));
}

/** Every scene with words has its recording: only then is the voice done. */
export function voiceComplete(scenes: Array<{ index: number; excerpt: string }>, n: Narration | null): boolean {
  return !!n && n.segments.length > 0 && scenesNeedingVoice(scenes, n).length === 0;
}

/**
 * Records `todo` one scene at a time onto `base`, so a Stop keeps every scene
 * already finished (the scenes after it stay unrecorded). So does an error, which
 * is told to `failed`; it is thrown when no scene was finished. Null when nothing
 * was recorded at all. `base` itself is never changed.
 */
export async function recordScenes(
  base: Narration,
  todo: Array<{ index: number; excerpt: string }>,
  speak: (scene: { index: number; excerpt: string }) => Promise<NarratedSegment>,
  stopped: () => boolean,
  say: (message: string) => void,
  of: number,
  failed: (message: string) => void = () => {}
): Promise<Narration | null> {
  let n = base;
  for (const scene of todo) {
    if (stopped()) break;
    say(`Recording scene ${scene.index} of ${of}…`);
    let seg: NarratedSegment;
    try {
      seg = await speak(scene);
    } catch (e) {
      if (n === base) throw e;
      failed(`Recording stopped at scene ${scene.index}. The scenes before it are kept: use “Record the rest”.`);
      break;
    }
    n = replaceSegment(n, seg);
    if (seg.sampleRate) n = { ...n, sampleRate: seg.sampleRate };
  }
  return n.segments.length ? n : null;
}

/** Keys beyond the `keep` most recently saved. */
export function keysToEvict(entries: Array<{ key: string; savedAt: number }>, keep = KEEP): string[] {
  return [...entries]
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(keep)
    .map((e) => e.key);
}

/**
 * Where the open scene should move while the whole track plays: the position of the
 * scene being spoken, or -1 to stay put (not playing, no word lit, already there).
 */
export function sceneToFollow(wholePlaying: boolean, segment: number | undefined, sceneIndexes: number[], selected: number): number {
  if (!wholePlaying || segment === undefined) return -1;
  const at = sceneIndexes.indexOf(segment);
  return at >= 0 && at !== selected ? at : -1;
}

// This visit's last recording: the step still has it when IndexedDB is
// unavailable (private mode, quota), it just won't survive a reload.
let memory: { key: string; n: Narration } | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });
}

function stripped(v: Stored): Narration {
  const { savedAt: _ignored, ...n } = v;
  return n;
}

/** The recording for this key, or null on a miss or ANY storage failure. */
export async function loadVoice(key: string): Promise<Narration | null> {
  if (memory && memory.key === key) return memory.n;
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readonly');
      const v = await new Promise<Stored | undefined>((resolve, reject) => {
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => resolve(req.result as Stored | undefined);
        req.onerror = () => reject(req.error);
      });
      if (!v || !Array.isArray(v.segments) || typeof v.sampleRate !== 'number') return null;
      const n = stripped(v);
      memory = { key, n };
      return n;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/** Keeps the recording for next time; throws only so the step can say it couldn't. Keeps the 3 newest. */
export async function saveVoice(key: string, n: Narration): Promise<void> {
  memory = { key, n };
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.put({ ...n, savedAt: Date.now() } satisfies Stored, key);
    const entries: Array<{ key: string; savedAt: number }> = [];
    const cur = store.openCursor();
    cur.onsuccess = () => {
      const c = cur.result;
      if (c) {
        const v = c.value as Partial<Stored>;
        entries.push({ key: String(c.key), savedAt: typeof v.savedAt === 'number' ? v.savedAt : 0 });
        c.continue();
      } else {
        for (const old of keysToEvict(entries)) store.delete(old);
      }
    };
    await done(tx);
  } finally {
    db.close();
  }
}
