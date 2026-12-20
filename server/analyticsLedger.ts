import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { resolveRequestGeo, type RequestGeoInfo } from './geoLookup.ts';

export type LedgerServiceName =
  | 'format'
  | 'blurb'
  | 'promote'
  | 'storymap'
  | 'scout'
  | 'health'
  | 'feedback'
  | 'tour'
  | 'page';

export interface ServerLedgerEvent {
  id: string;
  serviceName: LedgerServiceName;
  endpoint: string;
  method: 'GET' | 'POST';
  statusCode: number;
  durationMs: number;
  source: 'server_live';
  sessionId: string;
  createdAtMs: number;
  geo?: RequestGeoInfo;
}

export interface LocationRollup {
  key: string;
  label: string;
  country: string;
  countryCode: string;
  region: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  totalCalls: number;
  errorCalls: number;
  lastAccessedMs: number;
  geoSource: RequestGeoInfo['geoSource'];
}

interface ServiceCounter {
  totalCalls: number;
  errorCalls: number;
  totalDurationMs: number;
  lastAccessedMs: number;
}

interface LedgerState {
  startedAtMs: number;
  totalRequests: number;
  errorRequests: number;
  totalDurationMs: number;
  byService: Record<string, ServiceCounter>;
  recent: ServerLedgerEvent[];
}

const MAX_RECENT = 300;
const LEDGER_PATH = path.resolve(process.cwd(), 'server', 'usage-ledger.json');

function defaultState(): LedgerState {
  return {
    startedAtMs: Date.now(),
    totalRequests: 0,
    errorRequests: 0,
    totalDurationMs: 0,
    byService: {
      format: { totalCalls: 0, errorCalls: 0, totalDurationMs: 0, lastAccessedMs: 0 },
      blurb: { totalCalls: 0, errorCalls: 0, totalDurationMs: 0, lastAccessedMs: 0 },
      promote: { totalCalls: 0, errorCalls: 0, totalDurationMs: 0, lastAccessedMs: 0 },
      storymap: { totalCalls: 0, errorCalls: 0, totalDurationMs: 0, lastAccessedMs: 0 },
      scout: { totalCalls: 0, errorCalls: 0, totalDurationMs: 0, lastAccessedMs: 0 },
    },
    recent: [],
  };
}

function loadLedger(): LedgerState {
  try {
    if (fs.existsSync(LEDGER_PATH)) {
      const raw = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf-8')) as Partial<LedgerState>;
      const base = defaultState();
      return {
        startedAtMs: typeof raw.startedAtMs === 'number' ? raw.startedAtMs : base.startedAtMs,
        totalRequests: typeof raw.totalRequests === 'number' ? raw.totalRequests : 0,
        errorRequests: typeof raw.errorRequests === 'number' ? raw.errorRequests : 0,
        totalDurationMs: typeof raw.totalDurationMs === 'number' ? raw.totalDurationMs : 0,
        byService: { ...base.byService, ...(raw.byService || {}) },
        recent: Array.isArray(raw.recent) ? raw.recent.slice(0, MAX_RECENT) : [],
      };
    }
  } catch {
    // Fall back to fresh ledger if corrupted
  }
  return defaultState();
}

const state: LedgerState = loadLedger();
let persistTimer: NodeJS.Timeout | null = null;

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      fs.writeFileSync(LEDGER_PATH, JSON.stringify(state, null, 2), 'utf-8');
    } catch {
      // Ignore disk write issues in read-only sandboxes
    }
  }, 600);
}

export function classifyApiService(reqPath: string): LedgerServiceName | null {
  if (!reqPath.startsWith('/api/')) return null;
  if (reqPath.startsWith('/api/analytics')) return null;
  if (reqPath.startsWith('/api/format')) return 'format';
  if (reqPath.startsWith('/api/blurb')) return 'blurb';
  if (reqPath.startsWith('/api/promote')) return 'promote';
  if (reqPath.startsWith('/api/storymap')) return 'storymap';
  if (reqPath.startsWith('/api/scout')) return 'scout';
  if (reqPath.startsWith('/api/health')) return 'health';
  if (reqPath.startsWith('/api/feedback')) return 'feedback';
  return 'page';
}

export function formatLocationLabel(geo?: RequestGeoInfo): string {
  if (!geo) return 'Unknown';
  if (geo.geoSource === 'local' || geo.countryCode === 'LOCAL') return 'Local / Preview';
  const parts: string[] = [];
  if (geo.city && geo.city !== 'Unknown') parts.push(geo.city);
  if (geo.region && geo.region !== geo.city) parts.push(geo.region);
  if (geo.countryCode && geo.countryCode !== 'XX') parts.push(geo.countryCode);
  else if (geo.country && geo.country !== 'Unresolved') parts.push(geo.country);
  return parts.length > 0 ? parts.join(', ') : 'Unknown';
}

export function analyticsMiddleware(req: Request, res: Response, next: NextFunction) {
  const serviceName = classifyApiService(req.path);
  if (!serviceName) {
    next();
    return;
  }

  const started = Date.now();
  const { initial: initialGeo, pendingPromise } = resolveRequestGeo(req);

  res.on('finish', () => {
    const durationMs = Math.max(0, Date.now() - started);
    const statusCode = res.statusCode || 200;
    const isErr = statusCode >= 400;
    const method: 'GET' | 'POST' = req.method === 'POST' ? 'POST' : 'GET';
    const sessionHeader = String(req.headers['x-qs-session'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const sessionId = sessionHeader.slice(0, 64) || 'direct_api';

    state.totalRequests += 1;
    if (isErr) state.errorRequests += 1;
    state.totalDurationMs += durationMs;

    if (!state.byService[serviceName]) {
      state.byService[serviceName] = {
        totalCalls: 0,
        errorCalls: 0,
        totalDurationMs: 0,
        lastAccessedMs: 0,
      };
    }
    const bucket = state.byService[serviceName];
    bucket.totalCalls += 1;
    if (isErr) bucket.errorCalls += 1;
    bucket.totalDurationMs += durationMs;
    bucket.lastAccessedMs = Date.now();

    const event: ServerLedgerEvent = {
      id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      serviceName,
      endpoint: req.path.slice(0, 120),
      method,
      statusCode,
      durationMs,
      source: 'server_live',
      sessionId,
      createdAtMs: Date.now(),
      geo: initialGeo,
    };

    state.recent.unshift(event);
    if (state.recent.length > MAX_RECENT) {
      state.recent.length = MAX_RECENT;
    }
    schedulePersist();

    // Update the recorded event in-place once background IP geolocation resolves
    if (pendingPromise) {
      void pendingPromise
        .then((resolvedGeo) => {
          event.geo = resolvedGeo;
          schedulePersist();
        })
        .catch(() => {
          /* non-fatal */
        });
    }
  });

  next();
}

function buildLocationRollups(events: ServerLedgerEvent[]): LocationRollup[] {
  const map = new Map<string, LocationRollup>();
  for (const ev of events) {
    const geo = ev.geo;
    if (!geo) continue;
    const key = `${geo.countryCode || 'XX'}|${geo.region || ''}|${geo.city || ''}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        key,
        label: formatLocationLabel(geo),
        country: geo.country || 'Unknown',
        countryCode: geo.countryCode || 'XX',
        region: geo.region || '',
        city: geo.city || 'Unknown',
        latitude: geo.latitude ?? null,
        longitude: geo.longitude ?? null,
        totalCalls: 0,
        errorCalls: 0,
        lastAccessedMs: 0,
        geoSource: geo.geoSource || 'unknown',
      };
      map.set(key, entry);
    }
    entry.totalCalls += 1;
    if (ev.statusCode >= 400) entry.errorCalls += 1;
    if (ev.createdAtMs > entry.lastAccessedMs) entry.lastAccessedMs = ev.createdAtMs;
    if (entry.latitude === null && geo.latitude !== null) entry.latitude = geo.latitude;
    if (entry.longitude === null && geo.longitude !== null) entry.longitude = geo.longitude;
  }
  return Array.from(map.values()).sort((a, b) => b.totalCalls - a.totalCalls);
}

export function getServerAnalyticsSummary() {
  const avgDurationMs =
    state.totalRequests > 0 ? Math.round(state.totalDurationMs / state.totalRequests) : 0;
  return {
    startedAtMs: state.startedAtMs,
    totalRequests: state.totalRequests,
    errorRequests: state.errorRequests,
    avgDurationMs,
    byService: state.byService,
    byLocation: buildLocationRollups(state.recent),
    recent: state.recent.slice(0, 100),
  };
}
