// The desk lives outside React: a draft takes a minute or two, and leaving the
// tab must neither cancel it nor lose what comes back.
import * as api from './api';
import {
  addVersion, currentVersion, DESK_KEY, hasEdits, keepEdits, loadDesk, mergeVersions, saveDesk,
  type ScoutAngle, type ScoutDesk, type ScoutResearch,
} from './scoutDesk';

export interface ScoutState {
  desk: ScoutDesk;
  busy: string; // what is happening now, '' when idle
  since: number; // when this job started
  error: string;
  unsaved: boolean;
}

let state: ScoutState = { desk: loadDesk(window.localStorage), busy: '', since: 0, error: '', unsaved: false };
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

const progress = (busy: string) => set({ busy });

const usual = document.title;

/** Say so in the browser tab, for a writer who went elsewhere meanwhile. The
 * result stays there until they come back to this tab. */
function watchTitle(): (result: string) => void {
  document.title = 'Writing… · Quiet Shelf';
  return (result) => {
    if (!document.hidden) {
      document.title = usual;
      return;
    }
    document.title = `${result} · Quiet Shelf`;
    const back = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', back);
      if (!state.busy) document.title = usual;
    };
    document.addEventListener('visibilitychange', back);
  };
}

async function run(first: string, job: () => Promise<void>) {
  if (state.busy) return;
  set({ busy: first, since: Date.now(), error: '' });
  const title = watchTitle();
  try {
    await job();
  } catch (e) {
    set({ error: e instanceof Error ? e.message : 'Something went wrong. Your work is safe.' });
  } finally {
    set({ busy: '' });
    title(state.error ? 'Scout stopped' : 'Draft ready');
  }
}

interface Written {
  script: string;
  problems: string[];
  writer: string;
}

async function write(label: string) {
  const { feeling, research, used, houseStyle } = state.desk;
  const evidence = (research?.evidence || []).map(({ id, source, text }) => ({ id, source, text }));
  const r = await api.scoutStream<Written & { angle: ScoutAngle }>(
    'script', { feeling, evidence, avoid: used.slice(-20), house_style: houseStyle }, progress);
  updateDesk((d) => ({
    ...addVersion(d, { label, title: r.angle.title, script: r.script, angle: r.angle, problems: r.problems, writer: r.writer }),
    used: [...d.used, r.angle.contradiction],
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
  });

export const differentAngle = () =>
  run('Looking for another way in…', async () => {
    updateDesk(keepEdits);
    await write('Different angle');
  });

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
      angle: angle ? { contradiction: angle.contradiction, moment: angle.moment, question: angle.question } : {},
      evidence: (research?.evidence || []).map(({ id, source, text }) => ({ id, source, text })),
    }, progress);
    updateDesk((d) => addVersion(d, { label: instruction, title, script: r.script, problems: r.problems, writer: r.writer }));
  });
