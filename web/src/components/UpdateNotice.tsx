import React from 'react';
import { createPortal } from 'react-dom';
import { isBusy } from '../busyTitle';
import { clearDownloads, isNewer, runningScript, servedBuild } from '../update';
import type { Build } from '../update';
import { Button } from './DesignSystem';

const EVERY = 30 * 60_000;
const AT_MOST = 5 * 60_000; // coming back to the app checks again, but not on every glance

/** "Check for updates" at the foot of the page, and a bar when there is one.
 *  Never reloads by itself: someone may be in the middle of typing. */
export function UpdateNotice({ label }: { label: string }) {
  const [served, setServed] = React.useState<Build | null>(null); // set only when newer
  const [later, setLater] = React.useState('');
  const [busy, setBusy] = React.useState<'' | 'checking' | 'updating'>('');
  const [note, setNote] = React.useState('');
  const running = React.useRef<Build>({ script: '', label: '' });
  const last = React.useRef(Date.now()); // the page just loaded, so it is current
  running.current = { script: runningScript(), label };

  const look = React.useCallback(async () => {
    last.current = Date.now();
    const now = await servedBuild();
    const newer = isNewer(running.current, now);
    setServed(newer ? now : null);
    return newer;
  }, []);

  React.useEffect(() => {
    const quietly = () => {
      if (!document.hidden && Date.now() - last.current > AT_MOST) look().catch(() => {});
    };
    const id = window.setInterval(quietly, EVERY);
    document.addEventListener('visibilitychange', quietly);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', quietly);
    };
  }, [look]);

  async function check() {
    setBusy('checking');
    setNote('');
    setLater('');
    try {
      await clearDownloads();
      if (!(await look())) setNote('You have the latest version.');
    } catch {
      setNote("Couldn't reach Quiet Shelf. Check your connection and try again.");
    }
    setBusy('');
  }

  async function update() {
    if (isBusy()) {
      setNote('Something is still being made. Update when it finishes.');
      return;
    }
    setBusy('updating');
    setNote('');
    try {
      await clearDownloads();
      await servedBuild(); // still there? A reload while offline would leave an error page.
      window.location.reload();
      // Still here a while later: the browser asked about unfinished work and they stayed.
      window.setTimeout(() => setBusy(''), 5_000);
    } catch {
      setNote("Couldn't reach Quiet Shelf. Check your connection and try again.");
      setBusy('');
    }
  }

  const id = served ? `${served.script} ${served.label}` : '';
  const showBar = !!served && later !== id;
  return (
    <>
      <button type="button" className="qs-foot__link" disabled={!!busy} onClick={() => void check()}>
        {busy === 'checking' ? 'Checking…' : 'Check for updates'}
      </button>
      <p className="qs-foot__note" role="status">{showBar ? '' : note}</p>
      {showBar && createPortal(
        <div className="qs-update" role="status">
          <p className="qs-update__text">
            <b>A new version is ready.</b> {note || 'Updating reloads the page, so finish what you are typing first.'}
          </p>
          <div className="qs-update__acts">
            <Button size="sm" icon="refresh-cw" disabled={!!busy} onClick={() => void update()}>
              {busy === 'updating' ? 'Updating…' : 'Update'}
            </Button>
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => { setLater(id); setNote(''); }}>Later</Button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
