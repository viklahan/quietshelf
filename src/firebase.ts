import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  AnalyticsEventRecord,
  AnalyticsServiceName,
  RequestGeoInfo,
  ServiceRollupRecord,
} from './types';

const ADMIN_EMAIL = 'viklahan@gmail.com';
const VALID_SERVICES: ReadonlySet<AnalyticsServiceName> = new Set([
  'format',
  'blurb',
  'promote',
  'storymap',
  'scout',
  'health',
  'feedback',
  'tour',
  'page',
]);

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity verification per Firebase SDK guidance
let connectionTested = false;
export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied on /test/connection still proves server connectivity
    return true;
  }
}

void testConnection();

export function isAdminUser(user: User | null): boolean {
  if (!user || !user.emailVerified) return false;
  return (user.email || '').toLowerCase() === ADMIN_EMAIL;
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

const SESSION_KEY = 'qs.analytics.session';
export function getSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) return existing;
    const generated = `qs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_KEY, generated);
    return generated;
  } catch {
    return `qs_${Date.now().toString(36)}_anon`;
  }
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `evt_${Date.now().toString(36)}`;
}

function sanitizeEndpoint(raw: string): string {
  const pathOnly = (raw || '/').split('?')[0].split('#')[0];
  const cleaned = pathOnly.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 120);
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

function sanitizeServiceName(raw: string): AnalyticsServiceName {
  return VALID_SERVICES.has(raw as AnalyticsServiceName)
    ? (raw as AnalyticsServiceName)
    : 'page';
}

function toMillis(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

let cachedClientGeo: RequestGeoInfo | null = null;
let clientGeoPromise: Promise<RequestGeoInfo | null> | null = null;

async function getClientGeo(): Promise<RequestGeoInfo | null> {
  if (cachedClientGeo) return cachedClientGeo;
  if (!clientGeoPromise) {
    clientGeoPromise = fetch('/api/analytics/geo-me')
      .then(async (resp) => {
        if (!resp.ok) return null;
        const data = (await resp.json()) as { geo?: RequestGeoInfo | null };
        cachedClientGeo = data.geo || null;
        return cachedClientGeo;
      })
      .catch(() => null);
  }
  return clientGeoPromise;
}

function buildFirestoreGeoFields(geo?: RequestGeoInfo | null): Record<string, string | number> {
  if (!geo) return {};
  const out: Record<string, string | number> = {};
  const country = String(geo.country || '').trim().slice(0, 80);
  const code = String(geo.countryCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 8);
  const region = String(geo.region || '').trim().slice(0, 80);
  const city = String(geo.city || '').trim().slice(0, 80);

  if (country) out.geoCountry = country;
  if (code.length >= 2) out.geoCountryCode = code;
  if (region) out.geoRegion = region;
  if (city) out.geoCity = city;
  if (typeof geo.latitude === 'number' && Number.isFinite(geo.latitude) && geo.latitude >= -90 && geo.latitude <= 90) {
    out.geoLat = Math.round(geo.latitude * 10000) / 10000;
  }
  if (typeof geo.longitude === 'number' && Number.isFinite(geo.longitude) && geo.longitude >= -180 && geo.longitude <= 180) {
    out.geoLon = Math.round(geo.longitude * 10000) / 10000;
  }
  return out;
}

export async function recordCloudUsageEvent(input: {
  serviceName: AnalyticsServiceName;
  endpoint: string;
  method: 'GET' | 'POST' | 'NAV';
  statusCode: number;
  durationMs: number;
  source?: 'web' | 'server_sync';
  geo?: RequestGeoInfo | null;
}): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;

  const serviceName = sanitizeServiceName(input.serviceName);
  const endpoint = sanitizeEndpoint(input.endpoint);
  const statusCode = Math.max(100, Math.min(599, Math.round(input.statusCode || 200)));
  const durationMs = Math.max(0, Math.min(600000, Math.round(input.durationMs || 0)));
  const method = input.method === 'GET' || input.method === 'POST' ? input.method : 'NAV';
  const source = input.source === 'server_sync' && isAdminUser(user) ? 'server_sync' : 'web';
  const sessionId = getSessionId().slice(0, 64);
  const eventId = sanitizeId(`evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`);
  const resolvedGeo = input.geo !== undefined ? input.geo : await getClientGeo();

  const eventPath = `api_events/${eventId}`;
  try {
    await setDoc(doc(db, 'api_events', eventId), {
      actorUid: user.uid,
      serviceName,
      endpoint,
      method,
      statusCode,
      durationMs,
      source,
      sessionId,
      createdAt: serverTimestamp(),
      ...buildFirestoreGeoFields(resolvedGeo),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, eventPath);
  }

  // Update aggregate service rollup when signed-in admin or initial stat exists
  const statPath = `service_stats/${serviceName}`;
  try {
    const statRef = doc(db, 'service_stats', serviceName);
    const isErr = statusCode >= 400 ? 1 : 0;
    if (isAdminUser(user)) {
      const snap = await getDoc(statRef);
      if (snap.exists()) {
        const prev = snap.data();
        await setDoc(
          statRef,
          {
            serviceName,
            totalCalls: Number(prev.totalCalls || 0) + 1,
            errorCalls: Number(prev.errorCalls || 0) + isErr,
            totalDurationMs: Number(prev.totalDurationMs || 0) + durationMs,
            lastActorUid: user.uid,
            updatedAt: serverTimestamp(),
          },
          { merge: false },
        );
      } else {
        await setDoc(statRef, {
          serviceName,
          totalCalls: 1,
          errorCalls: isErr,
          totalDurationMs: durationMs,
          lastActorUid: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Non-fatal rollup error; raw event is already safely persisted
  }

  return true;
}

export async function fetchCloudAnalytics(user: User): Promise<{
  events: AnalyticsEventRecord[];
  rollups: ServiceRollupRecord[];
  isAdmin: boolean;
}> {
  if (!user.emailVerified) {
    return { events: [], rollups: [], isAdmin: false };
  }
  const admin = isAdminUser(user);
  const events: AnalyticsEventRecord[] = [];
  const rollups: ServiceRollupRecord[] = [];

  try {
    const eventsQuery = admin
      ? query(collection(db, 'api_events'), orderBy('createdAt', 'desc'), limit(80))
      : query(
          collection(db, 'api_events'),
          where('actorUid', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(50),
        );
    const snap = await getDocs(eventsQuery);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const hasGeo = typeof d.geoCountryCode === 'string' || typeof d.geoCountry === 'string';
      const geo: RequestGeoInfo | undefined = hasGeo
        ? {
            country: String(d.geoCountry || 'Unknown'),
            countryCode: String(d.geoCountryCode || 'XX'),
            region: String(d.geoRegion || ''),
            city: String(d.geoCity || 'Unknown'),
            latitude: typeof d.geoLat === 'number' ? d.geoLat : null,
            longitude: typeof d.geoLon === 'number' ? d.geoLon : null,
            geoSource: String(d.geoCountryCode || '') === 'LOCAL' ? 'local' : 'ip_lookup',
          }
        : undefined;
      events.push({
        id: docSnap.id,
        actorUid: String(d.actorUid || ''),
        serviceName: sanitizeServiceName(String(d.serviceName || 'page')),
        endpoint: String(d.endpoint || '/'),
        method: (d.method === 'GET' || d.method === 'POST' ? d.method : 'NAV'),
        statusCode: Number(d.statusCode || 200),
        durationMs: Number(d.durationMs || 0),
        source: d.source === 'server_sync' ? 'server_sync' : 'web',
        sessionId: String(d.sessionId || ''),
        createdAtMs: toMillis(d.createdAt),
        geo,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'api_events');
  }

  if (admin) {
    try {
      const rollupsSnap = await getDocs(query(collection(db, 'service_stats'), limit(20)));
      rollupsSnap.forEach((docSnap) => {
        const d = docSnap.data();
        rollups.push({
          serviceName: sanitizeServiceName(String(d.serviceName || docSnap.id)),
          totalCalls: Number(d.totalCalls || 0),
          errorCalls: Number(d.errorCalls || 0),
          totalDurationMs: Number(d.totalDurationMs || 0),
          updatedAtMs: toMillis(d.updatedAt),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'service_stats');
    }
  }

  return { events, rollups, isAdmin: admin };
}

export async function syncServerEventsToCloud(
  user: User,
  serverEvents: AnalyticsEventRecord[],
  existingCloudIds: Set<string>,
): Promise<number> {
  if (!isAdminUser(user)) return 0;
  const toSync = serverEvents
    .filter((ev) => !existingCloudIds.has(sanitizeId(`srv_${ev.id}`)))
    .slice(0, 25);
  if (toSync.length === 0) return 0;

  const batch = writeBatch(db);
  for (const ev of toSync) {
    const docId = sanitizeId(`srv_${ev.id}`);
    batch.set(doc(db, 'api_events', docId), {
      actorUid: user.uid,
      serviceName: sanitizeServiceName(ev.serviceName),
      endpoint: sanitizeEndpoint(ev.endpoint),
      method: ev.method === 'GET' || ev.method === 'POST' ? ev.method : 'GET',
      statusCode: Math.max(100, Math.min(599, Math.round(ev.statusCode || 200))),
      durationMs: Math.max(0, Math.min(600000, Math.round(ev.durationMs || 0))),
      source: 'server_sync',
      sessionId: sanitizeId(ev.sessionId || 'server_req').slice(0, 64),
      createdAt: serverTimestamp(),
      ...buildFirestoreGeoFields(ev.geo),
    });
  }

  try {
    await batch.commit();
    return toSync.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'api_events');
  }
}
