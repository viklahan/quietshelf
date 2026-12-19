import React from 'react';
import type { User } from 'firebase/auth';
import { Icon } from '../components/DesignSystem';
import { fetchServerAnalytics, health } from '../api';
import {
  fetchCloudAnalytics,
  isAdminUser,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  syncServerEventsToCloud,
} from '../firebase';
import type {
  AnalyticsEventRecord,
  AnalyticsServiceName,
  ServerAnalyticsSummary,
  ServiceRollupRecord,
  TabId,
} from '../types';

const CORE_SERVICES: Array<{ id: AnalyticsServiceName; label: string; route: TabId }> = [
  { id: 'format', label: 'Format', route: 'format' },
  { id: 'blurb', label: 'Blurb', route: 'blurb' },
  { id: 'scout', label: 'Scout', route: 'scout' },
  { id: 'promote', label: 'Promote', route: 'promote' },
  { id: 'storymap', label: 'Story Map', route: 'storymap' },
];

type TimeframeFilter = '24h' | '7d' | 'all';

function formatRelTime(ts: number): string {
  if (!ts) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function formatClock(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(ts);
  }
}

export function InsightsPage({ onNavigate }: { onNavigate: (tab: TabId) => void }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [authReady, setAuthReady] = React.useState(false);
  const [serverData, setServerData] = React.useState<ServerAnalyticsSummary | null>(null);
  const [cloudEvents, setCloudEvents] = React.useState<AnalyticsEventRecord[]>([]);
  const [cloudRollups, setCloudRollups] = React.useState<ServiceRollupRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [busyAction, setBusyAction] = React.useState(false);

  const [serviceFilter, setServiceFilter] = React.useState<'all' | AnalyticsServiceName>('all');
  const [timeframe, setTimeframe] = React.useState<TimeframeFilter>('all');
  const [searchQuery, setSearchQuery] = React.useState('');

  React.useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadAll = React.useCallback(
    async (activeUser: User | null) => {
      setLoading(true);
      setErrorMsg('');
      try {
        const srv = await fetchServerAnalytics();
        setServerData(srv);
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : 'Could not load server usage ledger.');
      }

      if (activeUser && activeUser.emailVerified) {
        try {
          const cloud = await fetchCloudAnalytics(activeUser);
          setCloudEvents(cloud.events);
          setCloudRollups(cloud.rollups);
        } catch (e) {
          const raw = e instanceof Error ? e.message : 'Cloud analytics read failed.';
          setErrorMsg(raw.includes('permission') ? 'Cloud analytics require verified owner access.' : raw);
        }
      } else {
        setCloudEvents([]);
        setCloudRollups([]);
      }
      setLoading(false);
    },
    [],
  );

  React.useEffect(() => {
    if (!authReady) return;
    void loadAll(user);
  }, [authReady, user, loadAll]);

  async function handleSignIn() {
    setBusyAction(true);
    setNotice('');
    setErrorMsg('');
    try {
      await signInWithGoogle();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Sign-in was cancelled or blocked.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSignOut() {
    setBusyAction(true);
    try {
      await signOutUser();
      setNotice('Signed out of cloud analytics.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleTestPing() {
    setBusyAction(true);
    setNotice('');
    setErrorMsg('');
    try {
      await health();
      await loadAll(user);
      setNotice(
        user
          ? 'Recorded a live /api/health ping to both the Express server ledger and Firebase Firestore.'
          : 'Recorded a live /api/health ping to the Express server ledger.',
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Health ping failed.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSyncToCloud() {
    if (!user || !serverData) return;
    setBusyAction(true);
    setNotice('');
    setErrorMsg('');
    try {
      const existingIds = new Set(cloudEvents.map((e) => e.id));
      const synced = await syncServerEventsToCloud(user, serverData.recent, existingIds);
      await loadAll(user);
      setNotice(
        synced > 0
          ? `Committed ${synced} direct server request${synced === 1 ? '' : 's'} into Firebase Firestore.`
          : 'All recent server requests are already synced to Firebase Firestore.',
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not sync server events to Firestore.');
    } finally {
      setBusyAction(false);
    }
  }

  // Merge cloud events and live server events cleanly (de-duplicating synced IDs)
  const mergedEvents = React.useMemo(() => {
    const out: AnalyticsEventRecord[] = [];
    const seen = new Set<string>();
    for (const ev of cloudEvents) {
      seen.add(ev.id);
      out.push(ev);
    }
    for (const ev of serverData?.recent || []) {
      const syncKey = `srv_${ev.id}`;
      if (seen.has(syncKey) || seen.has(ev.id)) continue;
      out.push(ev);
    }
    return out.sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [cloudEvents, serverData]);

  // Apply timeframe, service, and search filters
  const filteredEvents = React.useMemo(() => {
    const now = Date.now();
    const cutoff =
      timeframe === '24h'
        ? now - 24 * 3600 * 1000
        : timeframe === '7d'
          ? now - 7 * 24 * 3600 * 1000
          : 0;
    const q = searchQuery.trim().toLowerCase();
    return mergedEvents.filter((ev) => {
      if (cutoff && ev.createdAtMs < cutoff) return false;
      if (serviceFilter !== 'all' && ev.serviceName !== serviceFilter) return false;
      if (q) {
        const hay = `${ev.serviceName} ${ev.endpoint} ${ev.method} ${ev.statusCode} ${ev.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedEvents, timeframe, serviceFilter, searchQuery]);

  // Per-service usage breakdown merging Firestore rollups + live server counters
  const serviceBreakdown = React.useMemo(() => {
    const rollupMap = new Map(cloudRollups.map((r) => [r.serviceName, r]));
    return CORE_SERVICES.map((svc) => {
      const cloud = rollupMap.get(svc.id);
      const srv = serverData?.byService?.[svc.id];
      const totalCalls = Math.max(cloud?.totalCalls || 0, srv?.totalCalls || 0);
      const errorCalls = Math.max(cloud?.errorCalls || 0, srv?.errorCalls || 0);
      const totalDurationMs = Math.max(cloud?.totalDurationMs || 0, srv?.totalDurationMs || 0);
      const avgMs = totalCalls > 0 ? Math.round(totalDurationMs / totalCalls) : 0;
      const lastMs = Math.max(cloud?.updatedAtMs || 0, srv?.lastAccessedMs || 0);
      return { ...svc, totalCalls, errorCalls, avgMs, lastMs };
    });
  }, [cloudRollups, serverData]);

  const maxServiceCalls = Math.max(1, ...serviceBreakdown.map((s) => s.totalCalls));

  // Overall KPI metrics computed strictly from real data
  const totalCalls = Math.max(
    serverData?.totalRequests || 0,
    cloudRollups.reduce((acc, r) => acc + r.totalCalls, 0),
    mergedEvents.length,
  );
  const totalErrors = Math.max(
    serverData?.errorRequests || 0,
    cloudRollups.reduce((acc, r) => acc + r.errorCalls, 0),
    mergedEvents.filter((e) => e.statusCode >= 400).length,
  );
  const successRate =
    totalCalls > 0 ? `${Math.round(((totalCalls - totalErrors) / totalCalls) * 100)}%` : '—';
  const activeStudiosCount = serviceBreakdown.filter((s) => s.totalCalls > 0).length;
  const avgLatencyMs =
    mergedEvents.length > 0
      ? Math.round(
          mergedEvents.reduce((acc, e) => acc + (e.durationMs || 0), 0) / mergedEvents.length,
        )
      : serverData?.avgDurationMs || 0;

  function exportCsv() {
    const header = 'timestamp,service,method,endpoint,status,duration_ms,source';
    const rows = filteredEvents.map((ev) =>
      [
        new Date(ev.createdAtMs).toISOString(),
        ev.serviceName,
        ev.method,
        ev.endpoint,
        ev.statusCode,
        ev.durationMs,
        ev.source,
      ].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quiet-shelf-usage-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const adminSignedIn = isAdminUser(user);

  return (
    <div className="qs-page qs-insights">
      <div className="qs-insights__head">
        <div>
          <p className="qs-kicker">Usage &amp; API Telemetry</p>
          <h1 className="qs-page-title">Service Access Insights</h1>
          <p className="qs-page-lead">
            Verify whether visitors or external scripts are calling Quiet Shelf’s five studios.
            Live Express request counts merge with persistent Firebase Firestore cloud analytics.
          </p>
        </div>

        <div className="qs-insights__auth">
          {user ? (
            <div className="qs-insights__account">
              <div className="qs-insights__who">
                <span className="qs-insights__email">{user.email}</span>
                <span className="qs-insights__role">
                  {adminSignedIn ? 'Owner · Full Cloud Access' : 'Signed In · Own Session History'}
                </span>
              </div>
              <button
                type="button"
                className="qs-btn qs-btn--secondary qs-btn--sm"
                onClick={handleSignOut}
                disabled={busyAction}
              >
                <Icon name="log-out" size={14} />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="qs-btn qs-btn--primary qs-btn--sm"
              onClick={handleSignIn}
              disabled={busyAction}
            >
              <Icon name="log-in" size={14} />
              <span>Sign in with Google for Cloud History</span>
            </button>
          )}
        </div>
      </div>

      {/* Action bar */}
      <div className="qs-insights__toolbar">
        <div className="qs-insights__toolbar-left">
          <button
            type="button"
            className="qs-btn qs-btn--secondary qs-btn--sm"
            onClick={() => void loadAll(user)}
            disabled={loading || busyAction}
          >
            <Icon name="refresh-cw" size={14} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="qs-btn qs-btn--secondary qs-btn--sm"
            onClick={handleTestPing}
            disabled={busyAction}
          >
            <Icon name="activity" size={14} />
            <span>Send Test API Ping</span>
          </button>
          {adminSignedIn && (
            <button
              type="button"
              className="qs-btn qs-btn--secondary qs-btn--sm"
              onClick={handleSyncToCloud}
              disabled={busyAction || !serverData?.recent.length}
            >
              <Icon name="upload" size={14} />
              <span>Sync Server Logs to Cloud</span>
            </button>
          )}
        </div>
        <button
          type="button"
          className="qs-btn qs-btn--ghost qs-btn--sm"
          onClick={exportCsv}
          disabled={filteredEvents.length === 0}
        >
          <Icon name="download" size={14} />
          <span>Export CSV</span>
        </button>
      </div>

      {notice && (
        <div className="qs-notice qs-notice--ok" role="status">
          <Icon name="circle-check" size={15} />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="qs-notice qs-notice--err" role="alert">
          <Icon name="circle-alert" size={15} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 4-column Tabular KPI Strip */}
      <div className="qs-kpi-strip" data-tour="insights-kpis">
        <div className="qs-kpi">
          <span className="qs-kpi__label">Total API Calls</span>
          <span className="qs-kpi__val">{loading ? '—' : totalCalls.toLocaleString()}</span>
          <span className="qs-kpi__meta">
            {cloudEvents.length} cloud · {serverData?.totalRequests || 0} server
          </span>
        </div>
        <div className="qs-kpi">
          <span className="qs-kpi__label">Active Studios</span>
          <span className="qs-kpi__val">{loading ? '—' : `${activeStudiosCount} / 5`}</span>
          <span className="qs-kpi__meta">Format, Blurb, Scout, Promote, Story Map</span>
        </div>
        <div className="qs-kpi">
          <span className="qs-kpi__label">Success Rate</span>
          <span className="qs-kpi__val">{loading ? '—' : successRate}</span>
          <span className="qs-kpi__meta">{totalErrors} error responses logged</span>
        </div>
        <div className="qs-kpi">
          <span className="qs-kpi__label">Avg Latency</span>
          <span className="qs-kpi__val">
            {loading ? '—' : avgLatencyMs > 0 ? `${avgLatencyMs} ms` : '—'}
          </span>
          <span className="qs-kpi__meta">Across recorded endpoints</span>
        </div>
      </div>

      {/* Per-Service Breakdown */}
      <section className="qs-insights__section">
        <div className="qs-insights__section-head">
          <h2>Calls by Quiet Shelf Service</h2>
          <span className="qs-muted-mono">
            Server started {serverData ? formatRelTime(serverData.startedAtMs) : '—'}
          </span>
        </div>
        <div className="qs-service-bars">
          {serviceBreakdown.map((svc) => {
            const pct = Math.round((svc.totalCalls / maxServiceCalls) * 100);
            return (
              <div key={svc.id} className="qs-sbar">
                <div className="qs-sbar__top">
                  <button
                    type="button"
                    className="qs-sbar__name"
                    onClick={() => onNavigate(svc.route)}
                  >
                    {svc.label}
                  </button>
                  <div className="qs-sbar__nums">
                    <span>{svc.totalCalls} calls</span>
                    <span aria-hidden="true">·</span>
                    <span>{svc.avgMs ? `${svc.avgMs} ms avg` : 'no hits yet'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Last: {formatRelTime(svc.lastMs)}</span>
                  </div>
                </div>
                <div className="qs-sbar__track">
                  <div
                    className="qs-sbar__fill"
                    style={{ width: `${svc.totalCalls > 0 ? Math.max(4, pct) : 0}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Filterable Recent API Log Table */}
      <section className="qs-insights__section">
        <div className="qs-insights__section-head">
          <h2>Recent API &amp; Studio Requests</h2>
          <div className="qs-insights__filters">
            <div className="qs-seg" role="group" aria-label="Timeframe">
              {(['24h', '7d', 'all'] as TimeframeFilter[]).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  className={`qs-seg__btn${timeframe === tf ? ' is-active' : ''}`}
                  onClick={() => setTimeframe(tf)}
                >
                  {tf === 'all' ? 'All time' : tf}
                </button>
              ))}
            </div>
            <input
              type="search"
              className="qs-insights__search"
              placeholder="Filter endpoint or status..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Filter recent requests"
            />
          </div>
        </div>

        <div className="qs-seg qs-seg--services" role="group" aria-label="Filter by service">
          <button
            type="button"
            className={`qs-seg__btn${serviceFilter === 'all' ? ' is-active' : ''}`}
            onClick={() => setServiceFilter('all')}
          >
            All Services
          </button>
          {CORE_SERVICES.map((svc) => (
            <button
              key={svc.id}
              type="button"
              className={`qs-seg__btn${serviceFilter === svc.id ? ' is-active' : ''}`}
              onClick={() => setServiceFilter(svc.id)}
            >
              {svc.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="qs-insights__empty">Loading usage records…</div>
        ) : filteredEvents.length === 0 ? (
          <div className="qs-insights__empty">
            <p>No matching API calls recorded yet for this filter.</p>
            <p className="qs-insights__empty-sub">
              Click <strong>Send Test API Ping</strong> above or try any of the five studios to see
              live traffic appear here immediately.
            </p>
          </div>
        ) : (
          <div className="qs-table-wrap">
            <table className="qs-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Service</th>
                  <th>Method</th>
                  <th>Endpoint</th>
                  <th>Status</th>
                  <th className="num">Latency</th>
                  <th>Origin</th>
                </tr>
              </thead>
              <tbody>
                {filteredEvents.slice(0, 60).map((ev) => {
                  const isOk = ev.statusCode < 400;
                  return (
                    <tr key={`${ev.source}-${ev.id}`}>
                      <td className="mono">{formatClock(ev.createdAtMs)}</td>
                      <td className="cap">{ev.serviceName}</td>
                      <td className="mono">{ev.method}</td>
                      <td className="mono">{ev.endpoint}</td>
                      <td className={`mono ${isOk ? 'qs-stat-ok' : 'qs-stat-err'}`}>
                        {ev.statusCode} {isOk ? 'OK' : 'ERR'}
                      </td>
                      <td className="mono num">{ev.durationMs} ms</td>
                      <td className="muted">
                        {ev.source === 'web'
                          ? 'Cloud (Firestore)'
                          : ev.source === 'server_sync'
                            ? 'Cloud (Synced)'
                            : 'Express Live'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
