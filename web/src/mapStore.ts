// Keeps the open Story Map in this browser, pictures and all, so changing tabs or
// closing the page loses nothing. IndexedDB, because pictures outgrow localStorage.
import type { StoryMapData, StoryPromptsData } from './types';

export interface MapDesk {
  phase: 'map' | 'prompts';
  map: StoryMapData | null;
  foundMap: StoryMapData | null;
  ownMap: StoryMapData | null;
  sample: boolean;
  prompts: StoryPromptsData | null;
  lastImagine: { mode: string; nudge: string } | null;
}

const STORE = 'desk';
const KEY = 'open';
let here: MapDesk | null | undefined; // undefined: not read yet on this visit

async function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('quietshelf-storymap', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = ask(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** The map left open last time. Null when there is none, or the browser won't say within a second. */
export async function loadDesk(): Promise<MapDesk | null> {
  if (here !== undefined) return here;
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1000));
  const got = await Promise.race([run('readonly', (s) => s.get(KEY)), late]).catch(() => null);
  if (here === undefined) here = (got as MapDesk) || null;
  return here;
}

/** For this visit, at once. */
export function holdDesk(desk: MapDesk): void {
  here = desk;
}

/** The writer cleared it. The only thing that deletes: a slow or failed read never does. */
export async function dropDesk(): Promise<void> {
  here = null;
  await run('readwrite', (s) => s.delete(KEY));
}

/** For the next visit. Throws when the browser refuses, so the page can say so. */
export async function keepDesk(): Promise<void> {
  const desk = here;
  if (desk) await run('readwrite', (s) => s.put(desk, KEY));
}
