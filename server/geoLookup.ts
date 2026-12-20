import type { Request } from 'express';

export interface RequestGeoInfo {
  country: string;
  countryCode: string;
  region: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  ipMasked: string;
  geoSource: 'proxy_header' | 'ip_lookup' | 'local' | 'unknown';
}

interface CacheEntry {
  geo: RequestGeoInfo;
  expiresAt: number;
}

const GEO_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const GEO_CACHE_MAX = 500;
const geoCache = new Map<string, CacheEntry>();
const inFlightLookups = new Map<string, Promise<RequestGeoInfo>>();

const IPV4_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6_REGEX = /^[0-9a-fA-F:]{2,45}$/;

function cleanHeaderText(raw: unknown, maxLen = 80): string {
  const s = String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  if (!s || s === 'ZZ' || s === 'XX' || s.toLowerCase() === 'unknown') return '';
  try {
    return decodeURIComponent(s).slice(0, maxLen);
  } catch {
    return s.slice(0, maxLen);
  }
}

function normalizeIp(raw: string): string {
  let ip = raw.trim().replace(/^\[|\]$/g, '');
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  // Strip IPv4 port suffix if present (e.g. "203.0.113.10:54321")
  const portMatch = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(ip);
  if (portMatch) {
    ip = portMatch[1];
  }
  return ip;
}

function isValidIp(ip: string): boolean {
  if (IPV4_REGEX.test(ip)) {
    return ip.split('.').every((oct) => {
      const n = Number(oct);
      return Number.isInteger(n) && n >= 0 && n <= 255;
    });
  }
  return ip.includes(':') && IPV6_REGEX.test(ip);
}

export function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === 'localhost') return true;
  if (IPV4_REGEX.test(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
    return true;
  }
  return false;
}

export function maskIpForPrivacy(ip: string): string {
  if (!ip || isPrivateOrLoopbackIp(ip)) return 'local';
  if (IPV4_REGEX.test(ip)) {
    const parts = ip.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (ip.includes(':')) {
    const segs = ip.split(':').filter(Boolean).slice(0, 3);
    return `${segs.join(':')}::/48`;
  }
  return 'masked';
}

export function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const candidates: string[] = [];

  if (typeof xff === 'string') {
    for (const part of xff.split(',')) {
      const n = normalizeIp(part);
      if (isValidIp(n)) candidates.push(n);
    }
  } else if (Array.isArray(xff)) {
    for (const entry of xff) {
      for (const part of entry.split(',')) {
        const n = normalizeIp(part);
        if (isValidIp(n)) candidates.push(n);
      }
    }
  }

  const xReal = normalizeIp(String(req.headers['x-real-ip'] || ''));
  if (isValidIp(xReal)) candidates.push(xReal);

  const reqIp = normalizeIp(String(req.ip || req.socket?.remoteAddress || ''));
  if (isValidIp(reqIp)) candidates.push(reqIp);

  // Prefer the first public IP in the forwarded chain
  const publicIp = candidates.find((ip) => !isPrivateOrLoopbackIp(ip));
  return publicIp || candidates[0] || '';
}

function parseCoord(raw: unknown, min: number, max: number): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 10000) / 10000;
}

function extractProxyHeaderGeo(req: Request, ipMasked: string): RequestGeoInfo | null {
  const h = req.headers;

  const rawCode = cleanHeaderText(
    h['x-appengine-country'] ||
      h['cf-ipcountry'] ||
      h['x-vercel-ip-country'] ||
      h['x-geo-country'] ||
      h['x-country-code'],
    8,
  ).toUpperCase();

  if (!rawCode || rawCode === 'T1') return null;

  const region = cleanHeaderText(
    h['x-appengine-region'] ||
      h['cf-region'] ||
      h['x-vercel-ip-country-region'] ||
      h['x-geo-region'],
    80,
  );
  const city = cleanHeaderText(
    h['x-appengine-city'] ||
      h['cf-ipcity'] ||
      h['x-vercel-ip-city'] ||
      h['x-geo-city'],
    80,
  );

  let latitude: number | null = parseCoord(
    h['cf-iplatitude'] || h['x-vercel-ip-latitude'] || h['x-geo-latitude'],
    -90,
    90,
  );
  let longitude: number | null = parseCoord(
    h['cf-iplongitude'] || h['x-vercel-ip-longitude'] || h['x-geo-longitude'],
    -180,
    180,
  );

  const appEngineLatLng = cleanHeaderText(h['x-appengine-citylatlong'], 48);
  if ((latitude === null || longitude === null) && appEngineLatLng.includes(',')) {
    const [la, lo] = appEngineLatLng.split(',');
    latitude = parseCoord(la, -90, 90);
    longitude = parseCoord(lo, -180, 180);
  }

  let countryName = rawCode;
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'region' });
    const resolved = dn.of(rawCode);
    if (resolved) countryName = resolved;
  } catch {
    // Keep ISO code if DisplayNames unsupported
  }

  return {
    country: countryName.slice(0, 80),
    countryCode: rawCode.replace(/[^A-Z0-9_]/g, '').slice(0, 8) || 'XX',
    region,
    city: city || region || countryName,
    latitude,
    longitude,
    timezone: cleanHeaderText(h['x-vercel-ip-timezone'] || h['cf-timezone'], 64),
    ipMasked,
    geoSource: 'proxy_header',
  };
}

function makeLocalGeo(): RequestGeoInfo {
  return {
    country: 'Local / Preview',
    countryCode: 'LOCAL',
    region: '',
    city: 'Localhost',
    latitude: null,
    longitude: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    ipMasked: 'local',
    geoSource: 'local',
  };
}

function makePendingOrUnknownGeo(ipMasked: string): RequestGeoInfo {
  return {
    country: 'Unresolved',
    countryCode: 'XX',
    region: '',
    city: 'Unknown',
    latitude: null,
    longitude: null,
    timezone: '',
    ipMasked,
    geoSource: 'unknown',
  };
}

function getCachedGeo(ip: string): RequestGeoInfo | null {
  const hit = geoCache.get(ip);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    geoCache.delete(ip);
    return null;
  }
  return hit.geo;
}

function setCachedGeo(ip: string, geo: RequestGeoInfo) {
  if (geoCache.size >= GEO_CACHE_MAX) {
    const oldestKey = geoCache.keys().next().value;
    if (oldestKey) geoCache.delete(oldestKey);
  }
  geoCache.set(ip, { geo, expiresAt: Date.now() + GEO_CACHE_TTL_MS });
}

async function fetchPublicIpGeo(ip: string): Promise<RequestGeoInfo> {
  const ipMasked = maskIpForPrivacy(ip);
  if (!isValidIp(ip) || isPrivateOrLoopbackIp(ip)) {
    return makeLocalGeo();
  }

  const cached = getCachedGeo(ip);
  if (cached) return cached;

  const existing = inFlightLookups.get(ip);
  if (existing) return existing;

  const lookupPromise = (async (): Promise<RequestGeoInfo> => {
    // Primary: ipwho.is (HTTPS, zero API key, fast JSON)
    try {
      const resp = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
        signal: AbortSignal.timeout(2500),
        headers: { Accept: 'application/json' },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          success?: boolean;
          country?: string;
          country_code?: string;
          region?: string;
          city?: string;
          latitude?: number;
          longitude?: number;
          timezone?: { id?: string };
        };
        if (data && data.success !== false && data.country_code) {
          const geo: RequestGeoInfo = {
            country: cleanHeaderText(data.country, 80) || String(data.country_code),
            countryCode: String(data.country_code)
              .toUpperCase()
              .replace(/[^A-Z0-9_]/g, '')
              .slice(0, 8) || 'XX',
            region: cleanHeaderText(data.region, 80),
            city: cleanHeaderText(data.city, 80) || cleanHeaderText(data.region, 80) || 'Unknown',
            latitude: parseCoord(data.latitude, -90, 90),
            longitude: parseCoord(data.longitude, -180, 180),
            timezone: cleanHeaderText(data.timezone?.id, 64),
            ipMasked,
            geoSource: 'ip_lookup',
          };
          setCachedGeo(ip, geo);
          return geo;
        }
      }
    } catch {
      // Fall through to secondary provider
    }

    // Secondary fallback: ipapi.co
    try {
      const resp = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
        signal: AbortSignal.timeout(2500),
        headers: { Accept: 'application/json', 'User-Agent': 'QuietShelf/1.0' },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          error?: boolean;
          country_name?: string;
          country_code?: string;
          region?: string;
          city?: string;
          latitude?: number;
          longitude?: number;
          timezone?: string;
        };
        if (data && !data.error && data.country_code) {
          const geo: RequestGeoInfo = {
            country: cleanHeaderText(data.country_name, 80) || String(data.country_code),
            countryCode: String(data.country_code)
              .toUpperCase()
              .replace(/[^A-Z0-9_]/g, '')
              .slice(0, 8) || 'XX',
            region: cleanHeaderText(data.region, 80),
            city: cleanHeaderText(data.city, 80) || cleanHeaderText(data.region, 80) || 'Unknown',
            latitude: parseCoord(data.latitude, -90, 90),
            longitude: parseCoord(data.longitude, -180, 180),
            timezone: cleanHeaderText(data.timezone, 64),
            ipMasked,
            geoSource: 'ip_lookup',
          };
          setCachedGeo(ip, geo);
          return geo;
        }
      }
    } catch {
      // Ignore network/timeout errors gracefully
    }

    const fallback = makePendingOrUnknownGeo(ipMasked);
    // Cache unknown briefly (5 min) to avoid hammering external providers
    geoCache.set(ip, { geo: fallback, expiresAt: Date.now() + 5 * 60 * 1000 });
    return fallback;
  })();

  inFlightLookups.set(ip, lookupPromise);
  try {
    return await lookupPromise;
  } finally {
    inFlightLookups.delete(ip);
  }
}

/**
 * Synchronously resolves geo from edge headers or IP cache, plus returns an optional
 * background promise if the client has a public IP not yet cached.
 */
export function resolveRequestGeo(req: Request): {
  initial: RequestGeoInfo;
  pendingPromise: Promise<RequestGeoInfo> | null;
} {
  const clientIp = extractClientIp(req);
  const ipMasked = maskIpForPrivacy(clientIp);

  // 1. Instant edge/proxy geo headers (GCP/AppEngine, Cloudflare, Vercel)
  const fromHeaders = extractProxyHeaderGeo(req, ipMasked);
  if (fromHeaders) {
    return { initial: fromHeaders, pendingPromise: null };
  }

  // 2. Local / loopback / RFC1918 traffic
  if (!clientIp || isPrivateOrLoopbackIp(clientIp)) {
    return { initial: makeLocalGeo(), pendingPromise: null };
  }

  // 3. Cached public IP lookup
  const cached = getCachedGeo(clientIp);
  if (cached) {
    return { initial: cached, pendingPromise: null };
  }

  // 4. Non-blocking background lookup for newly seen public IP
  return {
    initial: makePendingOrUnknownGeo(ipMasked),
    pendingPromise: fetchPublicIpGeo(clientIp),
  };
}

/**
 * Resolves the caller's geo asynchronously (used by GET /api/analytics/geo-me).
 */
export async function resolveRequestGeoAsync(req: Request): Promise<RequestGeoInfo> {
  const { initial, pendingPromise } = resolveRequestGeo(req);
  if (!pendingPromise) return initial;
  return await pendingPromise;
}
