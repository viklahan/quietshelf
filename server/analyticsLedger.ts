import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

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

export function analyticsMiddleware(req: Request, res: Response, next: NextFunction) {
  const serviceName = classifyApiService(req.path);
  if (!serviceName) {
    next();
    return;
  }

  const started = Date.now();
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
    };

    state.recent.unshift(event);
    if (state.recent.length > MAX_RECENT) {
      state.recent.length = MAX_RECENT;
    }
    schedulePersist();
  });

  next();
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
    recent: state.recent.slice(0, 100),
  };
}
