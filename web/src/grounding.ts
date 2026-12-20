// Does a saved Story Map belong to the text being worked on? A map may only
// ground a Blurb or Promote run when the text names one of its characters,
// otherwise another book's cast steers the copy.
import type { StoryMapData } from './types';

const QS_NAME_NOISE: Record<string, number> = {
  the: 1,
  mr: 1,
  mrs: 1,
  ms: 1,
  dr: 1,
  sir: 1,
  and: 1,
};

// Empty text "fits" so the toggle shows before anything is typed. Imagined
// (fabricated) maps carry their own stamp and are not name-matched.
//
// A name word only counts where the text writes it capitalised, as a name:
// "Old Bess" must not match a book that merely says "old".
export function mapFitsText(map: StoryMapData | null, text: string): boolean {
  if (!map || map.fabricated || !text || !text.trim()) return true;
  const named = new Set(
    (text.match(/[\p{L}\p{N}]+/gu) || []).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w.toLowerCase()),
  );
  return (map.characters || []).some((c) =>
    (String(c.name || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).some(
      (w) => w.length >= 3 && !QS_NAME_NOISE[w] && named.has(w),
    ),
  );
}

// An uploaded file is judged by its extracted text. Until that text is in
// hand (or if extraction failed) the map does not fit: never ground blind.
export function mapFitsSource(
  map: StoryMapData | null,
  text: string,
  file: boolean,
  fileText: string | null,
): boolean {
  if (!file) return mapFitsText(map, text);
  if (!fileText || !fileText.trim()) return false;
  return mapFitsText(map, fileText);
}
