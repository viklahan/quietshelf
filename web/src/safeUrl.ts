// Casting links arrive from localStorage and from story-map files a writer
// loads (possibly someone else's), so they are untrusted. Only absolute
// http(s) URLs may ever reach an href; javascript:, data: and the rest are dropped.

export type Castings = Record<string, { url: string }>;

export function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    return null;
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? value.trim() : null;
}

export function cleanCastings(raw: unknown): Castings {
  const out: Castings = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [name, entry] of Object.entries(raw as Record<string, unknown>)) {
    const url = entry && typeof entry === 'object' ? safeHttpUrl((entry as { url?: unknown }).url) : null;
    if (url) out[name] = { url };
  }
  return out;
}

// Character pictures come from map files too. Only image data held inside the
// file, or the sample cast's own files, may be shown: a web address would tell
// its owner who opened the map.
const PICTURE_DATA = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const SAMPLE_PICTURE = /^\/assets\/cast\/[a-z]+\.webp$/;
const PICTURE_MAX = 400_000;

export function safePicture(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > PICTURE_MAX) return undefined;
  return PICTURE_DATA.test(value) || SAMPLE_PICTURE.test(value) ? value : undefined;
}

export function cleanPictures<M extends { characters: Array<{ image?: string }> }>(map: M): M {
  return { ...map, characters: map.characters.map((c) => ({ ...c, image: safePicture(c && c.image) })) };
}

/** The map without its pictures: what Blurb and Promote read, and send on. */
export function withoutPictures<M extends { characters: Array<{ image?: string }> }>(map: M): M {
  return { ...map, characters: map.characters.map((c) => ({ ...c, image: undefined })) };
}
