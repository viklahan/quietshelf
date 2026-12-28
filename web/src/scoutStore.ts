// The desk lives outside React: a draft takes a minute or two, and leaving the
// tab must neither cancel it nor lose what comes back.
import * as api from './api';
import { countWords } from './make/flowState';
import { busyTitle } from './busyTitle';
import {
  addVersion, currentVersion, DESK_KEY, hasEdits, keepEdits, loadDesk, mergeVersions, otherAngles, saveDesk,
  type ScoutAngle, type ScoutDesk, type ScoutResearch,
} from './scoutDesk';

export interface ScoutState {
  desk: ScoutDesk;
  busy: string; // what is happening now, '' when idle
  since: number; // when this job started
  steps: string[]; // what this job has finished so far
  done: string; // what just finished, until dismissed or the next job
  seen: boolean; // the visitor has been shown it
  error: string;
  unsaved: boolean;
}

let state: ScoutState = { desk: loadDesk(window.localStorage), busy: '', since: 0, steps: [], done: '', seen: true, error: '', unsaved: false };
const listeners = new Set<() => void>();

function set(patch: Partial<ScoutState>) {
  state = { ...state, ...patch };
  if (patch.desk) {
    state.desk = mergeVersions(patch.desk, loadDesk(window.localStorage));
    state.unsaved = !saveDesk(window.localStorage, state.desk);
  }
  listeners.forEach((l) => l());
}

// Another tab saved. Take in its versions; if this tab holds edits, make them a
// version now, because the other tab's save just replaced them in storage.
window.addEventListener('storage', (e) => {
  if (e.key !== DESK_KEY) return;
  if (hasEdits(state.desk)) set({ desk: keepEdits(state.desk) });
  else {
    state = { ...state, desk: mergeVersions(state.desk, loadDesk(window.localStorage)) };
    listeners.forEach((l) => l());
  }
});

export const getState = () => state;
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export const updateDesk = (fn: (d: ScoutDesk) => ScoutDesk) => set({ desk: fn(state.desk) });

const progress = (busy: string) => {
  if (busy === state.busy) return;
  set({ busy, steps: [...state.steps, state.busy.replace(/…$/, '')] });
};

export const say = (done: string) => set({ done, seen: false });
export const clearDone = () => set({ done: '' });
/** Scout's page calls this on showing the note, so the menu can drop its tick. */
export const sawDone = () => {
  if (!state.seen) set({ seen: true });
};

async function run(first: string, job: () => Promise<void>, finished: string) {
  if (state.busy) return;
  set({ busy: first, since: Date.now(), steps: [], done: '', error: '' });
  const title = busyTitle('Writing…');
  try {
    await job();
  } catch (e) {
    set({ error: e instanceof Error ? e.message : 'Something went wrong. Your work is safe.' });
  } finally {
    set({ busy: '' });
    if (!state.error) say(`${finished} “${state.desk.title || 'Untitled'}”, ${countWords(state.desk.script).toLocaleString()} words.`);
    title(state.error ? 'Scout stopped' : 'Draft ready');
  }
}

interface Written {
  script: string;
  problems: string[];
  writer: string;
}

async function write(label: string, chosen?: ScoutAngle) {
  const { feeling, research, used, houseStyle } = state.desk;
  const evidence = (research?.evidence || []).map(({ id, source, text }) => ({ id, source, text }));
  const r = await api.scoutStream<Written & { angle: ScoutAngle }>(
    'script', {
      feeling, evidence, house_style: houseStyle,
      avoid: [...used, ...otherAngles(state.desk).map((a) => a.contradiction)].slice(-20),
      ...(chosen ? { angle: { title: chosen.title, contradiction: chosen.contradiction, moment: chosen.moment, question: chosen.question } } : {}),
    }, progress);
  // A chosen angle keeps its own reasons, and the ones it was offered beside.
  const angle = chosen ? { ...chosen, others: currentVersion(state.desk)?.angle?.others } : r.angle;
  updateDesk((d) => ({
    ...addVersion(d, { label, title: angle.title, script: r.script, angle, problems: r.problems, writer: r.writer }),
    used: [...d.used, angle.contradiction],
  }));
}

export const start = (feeling: string) =>
  run('Listening to this week…', async () => {
    const research = await api.scoutStream<ScoutResearch>('research', { feeling }, progress);
    updateDesk((d) => ({
      ...keepEdits(d), feeling, research, final: false,
      used: d.feeling.toLowerCase() === feeling.toLowerCase() ? d.used : [],
    }));
    await write(`${feeling}: first draft`);
  }, 'Done. Your script is ready:');

/** One the best writer finished overnight, with the reading it came from; or a copy of a locked reference script, which has none. */
export const openReady = (feeling: string) =>
  run('Opening…', async () => {
    const r = await api.readyScript<Written & { angle: ScoutAngle; research: ScoutResearch | null; written_at: number }>(feeling.toLowerCase());
    updateDesk((d) => ({
      ...addVersion({ ...keepEdits(d), feeling, research: r.research }, {
        label: `${feeling}: ${r.written_at ? 'written overnight' : 'reference script'}`, title: r.angle.title, script: r.script, angle: r.angle, problems: r.problems, writer: r.writer,
      }),
      used: [...(d.feeling.toLowerCase() === feeling.toLowerCase() ? d.used : []), r.angle.contradiction],
    }));
  }, 'Opened:');

export const differentAngle = () =>
  run('Looking for another way in…', async () => {
    updateDesk(keepEdits);
    await write('Different angle');
  }, 'Done. A new version is ready:');

export const writeAngle = (angle: ScoutAngle) =>
  run('Writing…', async () => {
    updateDesk(keepEdits);
    await write(angle.title || 'Another angle', angle);
  }, 'Done. A new version is ready:');

export const revise = (instruction: string, from: number, to: number) =>
  run('Rewriting…', async () => {
    updateDesk(keepEdits);
    const { script, feeling, title, research, houseStyle } = state.desk;
    const whole = from === to;
    const angle = currentVersion(state.desk)?.angle;
    const r = await api.scoutStream<Written>('revise', {
      feeling: feeling || 'life', instruction, house_style: houseStyle,
      before: whole ? '' : script.slice(0, from),
      passage: whole ? script : script.slice(from, to),
      after: whole ? '' : script.slice(to),
      angle: angle ? { title, contradiction: angle.contradiction, moment: angle.moment, question: angle.question } : {},
      evidence: (research?.evidence || []).map(({ id, source, text }) => ({ id, source, text })),
    }, progress);
    updateDesk((d) => addVersion(d, { label: instruction, title, script: r.script, problems: r.problems, writer: r.writer }));
  }, 'Done. Your changes are in:');
