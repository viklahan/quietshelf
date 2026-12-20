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
  LocationRollup,
  RequestGeoInfo,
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

// Simplified equirectangular continent paths (viewBox 0 0 720 340, lon -180..180, lat 90..-90)
const WORLD_CONTINENTS: Array<[number, number][]> = [
  // North America
  [[-168, 66], [-145, 70], [-126, 69], [-96, 70], [-80, 62], [-64, 58], [-55, 50], [-65, 44], [-75, 36], [-81, 25], [-89, 21], [-97, 22], [-105, 19], [-92, 14], [-83, 10], [-79, 8], [-86, 13], [-102, 18], [-112, 27], [-118, 33], [-125, 42], [-131, 54], [-148, 60], [-164, 56]],
  // Greenland
  [[-52, 60], [-42, 61], [-24, 70], [-20, 81], [-46, 83], [-60, 76], [-54, 68]],
  // South America
  [[-79, 9], [-72, 12], [-61, 10], [-50, 1], [-35, -6], [-38, -14], [-41, -23], [-52, -33], [-58, -38], [-65, -43], [-68, -54], [-74, -52], [-73, -38], [-71, -18], [-81, -5]],
  // Europe
  [[-9, 37], [-9, 43], [-2, 44], [-4, 48], [2, 51], [8, 54], [10, 58], [5, 61], [16, 69], [28, 71], [40, 67], [58, 68], [60, 56], [48, 46], [36, 46], [28, 41], [23, 37], [16, 40], [12, 44], [5, 43], [-5, 36]],
  // UK & Ireland
  [[-6, 50], [1, 51], [1, 55], [-3, 58], [-6, 57], [-5, 53]],
  // Africa
  [[-17, 15], [-13, 28], [-6, 36], [10, 37], [15, 32], [25, 32], [33, 31], [43, 12], [51, 11], [41, -2], [40, -15], [33, -26], [28, -33], [18, -35], [14, -22], [12, -6], [8, 4], [-7, 5], [-16, 11]],
  // Madagascar
  [[44, -25], [47, -25], [50, -13], [47, -14], [44, -20]],
  // Asia
  [[27, 41], [36, 37], [48, 30], [56, 26], [60, 22], [52, 16], [43, 13], [35, 29], [48, 45], [60, 56], [64, 68], [90, 74], [125, 72], [165, 67], [176, 65], [160, 58], [142, 54], [135, 43], [129, 35], [121, 31], [118, 23], [108, 20], [109, 12], [101, 13], [103, 2], [99, 8], [94, 16], [89, 22], [80, 14], [77, 8], [72, 20], [67, 25], [56, 26]],
  // Japan
  [[130, 31], [136, 34], [141, 38], [145, 44], [141, 44], [137, 37], [131, 34]],
  // Indonesia / SE Asia islands
  [[96, 5], [105, -6], [116, -8], [118, 1], [109, 2]],
  // Australia
  [[114, -22], [122, -17], [131, -12], [137, -15], [142, -11], [146, -18], [153, -26], [150, -37], [140, -38], [131, -32], [115, -34], [113, -26]],
  // New Zealand
  [[167, -46], [174, -41], [178, -37], [174, -35], [172, -42], [168, -46]],
];

const MAP_W = 720;
const MAP_H = 340;

function projectLon(lon: number): number {
  return ((lon + 180) / 360) * MAP_W;
}

function projectLat(lat: number): number {
  return ((90 - lat) / 180) * MAP_H;
}

function continentToPath(coords: [number, number][]): string {
  return (
    coords
      .map(([lon, lat], idx) => `${idx === 0 ? 'M' : 'L'}${projectLon(lon).toFixed(1)},${projectLat(lat).toFixed(1)}`)
      .join(' ') + ' Z'
  );
}

function formatGeoLabel(geo?: RequestGeoInfo): string {
  if (!geo) return 'Unknown';
  if (geo.geoSource === 'local' || geo.countryCode === 'LOCAL') return 'Local / Preview';
  const parts: string[] = [];
  if (geo.city && geo.city !== 'Unknown') parts.push(geo.city);
  if (geo.region && geo.region !== geo.city) parts.push(geo.region);
  if (geo.countryCode && geo.countryCode !== 'XX') parts.push(geo.countryCode);
  else if (geo.country && geo.country !== 'Unresolved') parts.push(geo.country);
  return parts.length > 0 ? parts.join(', ') : 'Unknown';
}

function geoKeyOf(geo?: RequestGeoInfo): string {
  if (!geo) return 'XX||';
  return `${geo.countryCode || 'XX'}|${geo.region || ''}|${geo.city || ''}`;
}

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
  const [callerGeo, setCallerGeo] = React.useState<RequestGeoInfo | null>(null);
  const [cloudEvents, setCloudEvents] = React.useState<AnalyticsEventRecord[]>([]);
  const [cloudRollups, setCloudRollups] = React.useState<ServiceRollupRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [busyAction, setBusyAction] = React.useState(false);

  const [serviceFilter, setServiceFilter] = React.useState<'all' | AnalyticsServiceName>('all');
  const [locationFilter, setLocationFilter] = React.useState<string>('all');
  const [hoveredLocKey, setHoveredLocKey] = React.useState<string | null>(null);
  const [timeframe, setTimeframe] = React.useState<TimeframeFilter>('all');
  const [searchQuery, setSearchQuery] = React.useState('');

  React.useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Resolve current caller's server-detected geo-location once on mount
  React.useEffect(() => {
    let active = true;
    fetch('/api/analytics/geo-me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { geo?: RequestGeoInfo | null } | null) => {
        if (active && data?.geo) setCallerGeo(data.geo);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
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
      // Give background IP geo lookup a brief beat if first call from a new public IP
      await new Promise((r) => setTimeout(r, 350));
      await loadAll(user);
      setNotice(
        user
          ? 'Recorded a live /api/health ping with geo-location to both Express and Firebase Firestore.'
          : 'Recorded a live /api/health ping with geo-location to the Express server ledger.',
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
          ? `Committed ${synced} direct server request${synced === 1 ? '' : 's'} (with geo-location) into Firebase Firestore.`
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

  // Aggregate request geo-locations across both live server events and persisted cloud events
  const locationBreakdown = React.useMemo<LocationRollup[]>(() => {
    const map = new Map<string, LocationRollup>();
    for (const ev of mergedEvents) {
      if (!ev.geo) continue;
      const key = geoKeyOf(ev.geo);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          label: formatGeoLabel(ev.geo),
          country: ev.geo.country || 'Unknown',
          countryCode: ev.geo.countryCode || 'XX',
          region: ev.geo.region || '',
          city: ev.geo.city || 'Unknown',
          latitude: ev.geo.latitude ?? null,
          longitude: ev.geo.longitude ?? null,
          totalCalls: 0,
          errorCalls: 0,
          lastAccessedMs: 0,
          geoSource: ev.geo.geoSource || 'unknown',
        };
        map.set(key, entry);
      }
      entry.totalCalls += 1;
      if (ev.statusCode >= 400) entry.errorCalls += 1;
      if (ev.createdAtMs > entry.lastAccessedMs) entry.lastAccessedMs = ev.createdAtMs;
      if (entry.latitude === null && ev.geo.latitude !== null) entry.latitude = ev.geo.latitude;
      if (entry.longitude === null && ev.geo.longitude !== null) entry.longitude = ev.geo.longitude;
    }
    return Array.from(map.values()).sort((a, b) => b.totalCalls - a.totalCalls);
  }, [mergedEvents]);

  const mappedLocations = React.useMemo(
    () => locationBreakdown.filter((loc) => loc.latitude !== null && loc.longitude !== null),
    [locationBreakdown],
  );
  const totalGeoCalls = React.useMemo(
    () => locationBreakdown.reduce((acc, l) => acc + l.totalCalls, 0),
    [locationBreakdown],
  );
  const maxLocationCalls = Math.max(1, ...locationBreakdown.map((l) => l.totalCalls));
  const uniqueCountriesCount = React.useMemo(() => {
    const set = new Set<string>();
    for (const loc of locationBreakdown) {
      if (loc.countryCode && loc.countryCode !== 'XX' && loc.countryCode !== 'LOCAL') {
        set.add(loc.countryCode);
      }
    }
    return set.size;
  }, [locationBreakdown]);

  // Apply timeframe, service, location, and search filters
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
      if (locationFilter !== 'all' && geoKeyOf(ev.geo) !== locationFilter) return false;
      if (q) {
        const geoText = ev.geo
          ? `${ev.geo.city} ${ev.geo.region} ${ev.geo.country} ${ev.geo.countryCode} ${ev.geo.ipMasked || ''}`
          : '';
        const hay = `${ev.serviceName} ${ev.endpoint} ${ev.method} ${ev.statusCode} ${ev.source} ${geoText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedEvents, timeframe, serviceFilter, locationFilter, searchQuery]);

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

  function csvCell(val: unknown): string {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportCsv() {
    const header =
      'timestamp,service,method,endpoint,status,duration_ms,source,country,country_code,region,city,latitude,longitude,ip_masked';
    const rows = filteredEvents.map((ev) =>
      [
        new Date(ev.createdAtMs).toISOString(),
        ev.serviceName,
        ev.method,
        ev.endpoint,
        ev.statusCode,
        ev.durationMs,
        ev.source,
        ev.geo?.country || '',
        ev.geo?.countryCode || '',
        ev.geo?.region || '',
        ev.geo?.city || '',
        ev.geo?.latitude ?? '',
        ev.geo?.longitude ?? '',
        ev.geo?.ipMasked || '',
      ]
        .map(csvCell)
        .join(','),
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
  const activeLocationObj =
    locationBreakdown.find((l) => l.key === (hoveredLocKey || locationFilter)) || null;

  return (
    <div className="qs-page qs-insights">
      <div className="qs-insights__head">
        <div>
          <p className="qs-kicker">Usage, Geo-Locations &amp; API Telemetry</p>
          <h1 className="qs-page-title">Service Access Insights</h1>
          <p className="qs-page-lead">
            Track who is calling Quiet Shelf’s five studios and where requests originate around
            the world. Live Express geo-resolution merges with Firebase Firestore cloud history
            while masking visitor IPs for privacy.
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
          <span className="qs-kpi__label">Locations Reached</span>
          <span className="qs-kpi__val">
            {loading ? '—' : locationBreakdown.length.toLocaleString()}
          </span>
          <span className="qs-kpi__meta">
            {uniqueCountriesCount > 0
              ? `${uniqueCountriesCount} ${uniqueCountriesCount === 1 ? 'country' : 'countries'} · ${mappedLocations.length} pinned`
              : callerGeo
                ? `Your session: ${formatGeoLabel(callerGeo)}`
                : 'Awaiting geo-tagged hits'}
          </span>
        </div>
        <div className="qs-kpi">
          <span className="qs-kpi__label">Active Studios</span>
          <span className="qs-kpi__val">{loading ? '—' : `${activeStudiosCount} / 5`}</span>
          <span className="qs-kpi__meta">
            {successRate} success · {totalErrors} errors
          </span>
        </div>
        <div className="qs-kpi">
          <span className="qs-kpi__label">Avg Latency</span>
          <span className="qs-kpi__val">
            {loading ? '—' : avgLatencyMs > 0 ? `${avgLatencyMs} ms` : '—'}
          </span>
          <span className="qs-kpi__meta">Across recorded endpoints</span>
        </div>
      </div>

      {/* Request Geo-Locations Atlas & Ranked Breakdown */}
      <section className="qs-insights__section">
        <div className="qs-insights__section-head">
          <h2>Request Geo-Locations</h2>
          <div className="qs-geo-headmeta">
            {callerGeo && (
              <span className="qs-muted-mono">
                Current request: {formatGeoLabel(callerGeo)}
                {callerGeo.ipMasked && callerGeo.ipMasked !== 'local'
                  ? ` (${callerGeo.ipMasked})`
                  : ''}
              </span>
            )}
            {locationFilter !== 'all' && (
              <button
                type="button"
                className="qs-btn qs-btn--ghost qs-btn--sm"
                onClick={() => setLocationFilter('all')}
              >
                Clear location filter
              </button>
            )}
          </div>
        </div>

        <div className="qs-geo-grid">
          {/* Equirectangular World Atlas Plot */}
          <div className="qs-geo-mapcard">
            <div className="qs-geo-mapcard__top">
              <span className="qs-geo-mapcard__title">Origin Atlas</span>
              <span className="qs-muted-mono">
                {activeLocationObj
                  ? `${activeLocationObj.label} · ${activeLocationObj.totalCalls} ${activeLocationObj.totalCalls === 1 ? 'call' : 'calls'}`
                  : mappedLocations.length > 0
                    ? `${mappedLocations.length} plotted ${mappedLocations.length === 1 ? 'origin' : 'origins'} · click pin to filter`
                    : 'External public requests plot automatically by city'}
              </span>
            </div>

            <svg
              className="qs-geo-svg"
              viewBox={`0 0 ${MAP_W} ${MAP_H}`}
              role="img"
              aria-label="World map plotting geographic origins of Quiet Shelf API requests"
            >
              {/* Subtle graticule */}
              {[-60, -30, 0, 30, 60].map((lat) => {
                const y = projectLat(lat);
                return (
                  <line
                    key={`lat-${lat}`}
                    x1={0}
                    y1={y}
                    x2={MAP_W}
                    y2={y}
                    stroke={lat === 0 ? 'var(--geo-equator)' : 'var(--geo-grid)'}
                    strokeDasharray={lat === 0 ? '4 4' : undefined}
                    strokeWidth={1}
                  />
                );
              })}
              {[-120, -60, 0, 60, 120].map((lon) => {
                const x = projectLon(lon);
                return (
                  <line
                    key={`lon-${lon}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={MAP_H}
                    stroke="var(--geo-grid)"
                    strokeWidth={1}
                  />
                );
              })}

              {/* Parchment continent silhouettes */}
              {WORLD_CONTINENTS.map((poly, idx) => (
                <path
                  key={idx}
                  d={continentToPath(poly)}
                  fill="var(--geo-land-fill)"
                  stroke="var(--geo-land-stroke)"
                  strokeWidth={0.9}
                />
              ))}

              {/* Plotted real API request coordinates */}
              {mappedLocations.map((loc) => {
                const cx = projectLon(loc.longitude!);
                const cy = projectLat(loc.latitude!);
                const ratio = loc.totalCalls / maxLocationCalls;
                const coreR = 3.8 + ratio * 4.2;
                const isSelected = locationFilter === loc.key;
                const isHovered = hoveredLocKey === loc.key;
                return (
                  <g
                    key={loc.key}
                    className="qs-geo-pin"
                    onClick={() =>
                      setLocationFilter((cur) => (cur === loc.key ? 'all' : loc.key))
                    }
                    onMouseEnter={() => setHoveredLocKey(loc.key)}
                    onMouseLeave={() =>
                      setHoveredLocKey((cur) => (cur === loc.key ? null : cur))
                    }
                    style={{ cursor: 'pointer' }}
                  >
                    <title>
                      {`${loc.label} — ${loc.totalCalls} calls (${loc.latitude?.toFixed(2)}, ${loc.longitude?.toFixed(2)})`}
                    </title>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={coreR + (isSelected || isHovered ? 7 : 4.5)}
                      fill={
                        isSelected
                          ? 'rgba(227, 178, 106, 0.34)'
                          : 'rgba(197, 137, 59, 0.2)'
                      }
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={coreR}
                      fill={isSelected ? '#f2cf93' : '#d69745'}
                      stroke="#15110d"
                      strokeWidth={1.3}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Top Request Locations Breakdown */}
          <div className="qs-geo-listcard">
            <div className="qs-geo-mapcard__top">
              <span className="qs-geo-mapcard__title">Top Request Locations</span>
              <span className="qs-muted-mono">
                {totalGeoCalls} geo-tagged {totalGeoCalls === 1 ? 'hit' : 'hits'}
              </span>
            </div>

            {locationBreakdown.length === 0 ? (
              <div className="qs-geo-empty">
                <p>No geo-tagged API calls yet.</p>
                <p className="qs-insights__empty-sub">
                  Click <strong>Send Test API Ping</strong> or call any studio endpoint to capture
                  live city, region, and country origin data.
                </p>
              </div>
            ) : (
              <div className="qs-geo-bars">
                {locationBreakdown.slice(0, 8).map((loc) => {
                  const pct = Math.round((loc.totalCalls / maxLocationCalls) * 100);
                  const share =
                    totalGeoCalls > 0 ? Math.round((loc.totalCalls / totalGeoCalls) * 100) : 0;
                  const isSelected = locationFilter === loc.key;
                  return (
                    <button
                      key={loc.key}
                      type="button"
                      className={`qs-geo-row${isSelected ? ' is-active' : ''}`}
                      onClick={() =>
                        setLocationFilter((cur) => (cur === loc.key ? 'all' : loc.key))
                      }
                      onMouseEnter={() => setHoveredLocKey(loc.key)}
                      onMouseLeave={() =>
                        setHoveredLocKey((cur) => (cur === loc.key ? null : cur))
                      }
                    >
                      <div className="qs-geo-row__top">
                        <span className="qs-geo-row__label">
                          <span className="qs-geo-code">{loc.countryCode}</span>
                          <span>{loc.label}</span>
                        </span>
                        <span className="qs-sbar__nums">
                          <span>{loc.totalCalls}</span>
                          <span aria-hidden="true">·</span>
                          <span>{share}%</span>
                        </span>
                      </div>
                      <div className="qs-sbar__track">
                        <div
                          className="qs-sbar__fill"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                      <div className="qs-geo-row__sub">
                        <span>
                          {loc.latitude !== null && loc.longitude !== null
                            ? `${loc.latitude.toFixed(2)}°, ${loc.longitude.toFixed(2)}°`
                            : loc.geoSource === 'local'
                              ? 'Loopback / local dev'
                              : 'Proxy / header lookup'}
                        </span>
                        <span>Last: {formatRelTime(loc.lastAccessedMs)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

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
              placeholder="Filter endpoint, city, or country..."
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
                  <th>Location</th>
                  <th>Status</th>
                  <th className="num">Latency</th>
                  <th>Origin</th>
                </tr>
              </thead>
              <tbody>
                {filteredEvents.slice(0, 60).map((ev) => {
                  const isOk = ev.statusCode < 400;
                  const locLabel = formatGeoLabel(ev.geo);
                  return (
                    <tr key={`${ev.source}-${ev.id}`}>
                      <td className="mono">{formatClock(ev.createdAtMs)}</td>
                      <td className="cap">{ev.serviceName}</td>
                      <td className="mono">{ev.method}</td>
                      <td className="mono">{ev.endpoint}</td>
                      <td>
                        <div className="qs-loc-cell">
                          <span>{locLabel}</span>
                          {ev.geo?.ipMasked && ev.geo.ipMasked !== 'local' && (
                            <span className="qs-loc-cell__ip">{ev.geo.ipMasked}</span>
                          )}
                        </div>
                      </td>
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
