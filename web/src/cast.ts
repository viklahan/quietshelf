// Changing the people on a Story Map: ties, adding, removing, and making sense
// of a map file. Pure functions, no DOM: tested under Node.
import type { Character, CharacterTexture, CorkPosition, StoryMapData } from './types';

/** One line of the form: what `with` is to the person being edited. */
export interface Tie {
  with: string;
  what: string;
  note: string;
  /** How the other person's own side puts it, when they have one. */
  theirs?: string;
}

const idOf = (c: Character, i: number) => c.id || `c${i}`; // as charId in corkboard.ts
const said = (r: { label?: string; type?: string }) => r.label || (r.type && r.type !== 'other' ? r.type : '');

/** Ids that depend on place in the list would move when somebody is removed. */
function named(map: StoryMapData): Character[] {
  return map.characters.map((c, i) => ({ ...c, id: idOf(c, i) }));
}

/** Everyone tied to this person, whichever side told it. */
export function tiesOf(cast: Character[], id: string): Tie[] {
  const at = cast.findIndex((c, i) => idOf(c, i) === id);
  if (at < 0) return [];
  const back = new Map<string, string>();
  cast.forEach((c, i) => {
    const r = i === at ? undefined : (c.relationships || []).find((x) => x.with === id);
    if (r) back.set(idOf(c, i), said(r) || r.note || '');
  });
  const out: Tie[] = (cast[at].relationships || []).map((r) => ({ with: r.with, what: said(r), note: r.note || '', theirs: back.get(r.with) }));
  back.forEach((theirs, other) => {
    if (!out.some((t) => t.with === other)) out.push({ with: other, what: '', note: '', theirs });
  });
  return out;
}

/** Saves one person's form. An id nobody has adds them. A tie taken away goes from both ends. */
export function savePerson(map: StoryMapData, id: string, patch: Partial<Character>, ties: Tie[]): StoryMapData {
  const cast = named(map);
  const old = cast.find((c) => c.id === id);
  const had = old?.relationships || [];
  const kept = new Set(ties.map((t) => t.with));
  const relationships = ties
    .filter((t) => t.with && t.with !== id)
    .filter((t) => t.what.trim() || t.note.trim() || t.theirs === undefined || had.some((r) => r.with === t.with))
    .map((t) => {
      const what = t.what.trim();
      const same = had.find((r) => r.with === t.with && said(r) === what);
      return { ...(same || { type: what || 'other', label: what }), with: t.with, note: t.note.trim() };
    });
  const person = { ...(old || { id, name: '', role: '', importance: 3, added: true }), ...patch, id, relationships };
  const characters = old
    ? cast.map((c) => (c.id === id ? person : { ...c, relationships: (c.relationships || []).filter((r) => r.with !== id || kept.has(c.id)) }))
    : [...cast, person];
  // A new card may land where a place or object is pinned, so those find their spots again.
  const positions = old ? map.positions : only(map.positions, new Set(cast.map((c) => c.id)));
  return { ...map, characters, positions, edited: true };
}

export function removePerson(map: StoryMapData, id: string): StoryMapData {
  const characters = named(map)
    .filter((c) => c.id !== id)
    .map((c) => ({ ...c, relationships: (c.relationships || []).filter((r) => r.with !== id) }));
  const { [id]: _gone, ...positions } = map.positions || {};
  return { ...map, characters, positions, edited: true };
}

export function freshId(cast: Character[]): string {
  const taken = new Set(cast.map(idOf));
  let n = cast.length + 1;
  while (taken.has(`added-${n}`)) n += 1;
  return `added-${n}`;
}

function only(positions: Record<string, CorkPosition> | undefined, ids: Set<string>) {
  return positions && Object.fromEntries(Object.entries(positions).filter(([k]) => ids.has(k)));
}

const TEXTURE: Array<keyof CharacterTexture> = ['appearance', 'clothing', 'habits', 'routines', 'notable_objects', 'associated_places'];
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** A map from a file, with anything the page couldn't draw left out. Null when it holds nobody. */
export function tidyMap(raw: unknown): StoryMapData | null {
  const m = obj(raw);
  if (!Array.isArray(m.characters)) return null;
  const seen = new Set<string>();
  const characters: Character[] = [];
  m.characters.forEach((v, i) => {
    const c = obj(v);
    const id = str(c.id) || `c${i}`;
    if (!str(c.name).trim() || seen.has(id)) return;
    seen.add(id);
    const t = obj(c.texture);
    characters.push({
      id,
      name: str(c.name),
      role: str(c.role),
      importance: typeof c.importance === 'number' && c.importance >= 1 && c.importance <= 5 ? Math.round(c.importance) : 3,
      personality: str(c.personality),
      arc: str(c.arc),
      image: str(c.image) || undefined,
      ...(c.added === true ? { added: true } : {}),
      texture: Object.fromEntries(TEXTURE.filter((k) => str(t[k])).map((k) => [k, str(t[k])])),
      relationships: (Array.isArray(c.relationships) ? c.relationships : [])
        .map(obj)
        .filter((r) => str(r.with))
        .map((r) => ({ with: str(r.with), type: str(r.type) || 'other', label: str(r.label), note: str(r.note) })),
    });
  });
  if (!characters.length) return null;
  const positions: Record<string, CorkPosition> = {};
  Object.entries(obj(m.positions)).forEach(([k, v]) => {
    const { x, y } = obj(v);
    if (Number.isFinite(x) && Number.isFinite(y)) positions[k] = { x: x as number, y: y as number };
  });
  return {
    story_detected: m.story_detected === true,
    fabricated: m.fabricated === true,
    confidence: str(m.confidence) || 'low',
    note: str(m.note),
    characters,
    positions,
    ...(m.edited === true ? { edited: true } : {}),
    ...(str(m.nudge) ? { nudge: str(m.nudge) } : {}),
    ...(m.fabricated === true && str(obj(m.opening).text)
      ? { opening: { title: str(obj(m.opening).title), text: str(obj(m.opening).text), ...(obj(m.opening).older === true ? { older: true } : {}) } }
      : {}),
    ...(m.castings ? { castings: m.castings as StoryMapData['castings'] } : {}),
  };
}
