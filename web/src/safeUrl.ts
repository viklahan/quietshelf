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
