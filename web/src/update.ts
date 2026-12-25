// Is the page someone has open still the one the site is serving? An installed
// app can stay open for days and has no reload button of its own.

export interface Build {
  script: string; // the page's script file; every build renames it
  label: string; // "1.21.0+abc1234", or '' when the server didn't say
}

export function scriptIn(html: string): string {
  const tag = html.match(/<script\b[^>]*\btype="module"[^>]*>/g)?.find((t) => /\bsrc="/.test(t));
  return tag?.match(/\bsrc="([^"]+)"/)?.[1] ?? '';
}

/** Something we couldn't read never counts as a difference. */
export function isNewer(running: Build, served: Build): boolean {
  const differs = (a: string, b: string) => !!a && !!b && a !== b;
  return differs(running.script, served.script) || differs(running.label, served.label);
}

export function runningScript(): string {
  return document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '';
}

/** What the site is serving now, straight from the server. */
export async function servedBuild(): Promise<Build> {
  const resp = await fetch('/', { cache: 'reload', signal: AbortSignal.timeout(15_000) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return { script: scriptIn(await resp.text()), label: resp.headers.get('X-QS-Version') ?? '' };
}

/** Throw away downloaded files only. Drafts, scripts and recordings live in
 *  localStorage and IndexedDB, which nothing here touches. */
export async function clearDownloads(): Promise<void> {
  const jobs: Promise<unknown>[] = [
    // The server's answer tells the browser to drop its cache for this site.
    fetch('/api/clear-cache', { cache: 'no-store', signal: AbortSignal.timeout(8_000) }),
  ];
  if ('caches' in window) jobs.push(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  if ('serviceWorker' in navigator) {
    jobs.push(navigator.serviceWorker.getRegistrations().then((all) => Promise.all(all.map((r) => r.unregister()))));
  }
  await Promise.allSettled(jobs); // a browser that can't do one of these still updates
}
