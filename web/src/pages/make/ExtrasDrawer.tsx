import React from 'react';
import { Icon } from '../../components/DesignSystem';
import { loadVoice, scenesNeedingVoice } from '../../make/audioStore';
import { clipLinks, fileBase, shotListText } from '../../make/extras';
import { saveBlob } from '../../make/saveBlob';
import { sceneVoiceKey } from '../../make/flowState';
import { floatToWavBlob, stitch } from '../../narration';
import type { ShotListCard } from '../../types';

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** "Other ways to use this": the shot list, the voice on its own, the clips' pages, a thumbnail. Closed by default. */
export function ExtrasDrawer({
  scenes,
  title,
  voice,
  locked,
  onThumbnail,
}: {
  scenes: ShotListCard[];
  title: string;
  voice: string;
  locked: boolean; // an MP4 is being made: the thumbnail tool would replace the page and end it
  onThumbnail: () => void;
}) {
  const [note, setNote] = React.useState('');
  const have = scenes.length > 0;
  const base = fileBase(title, 'shot-list');
  const links = clipLinks(scenes);

  function exportMd() {
    const body = scenes
      .map((c) => `## ${String(c.index).padStart(2, '0')} · ${c.startTime}–${c.endTime} · ${c.mood}\n${c.excerpt}\nSearch: ${c.terms.join(' / ')}\n${c.clip ? `Clip: ${c.clip.url}\n` : ''}`)
      .join('\n');
    saveBlob(`${base}.md`, new Blob([(title ? `# ${title}\n\n` : '') + body], { type: 'text/markdown' }));
  }

  function exportCsv() {
    const rows = [['#', 'Start', 'End', 'Excerpt', 'Mood', 'Search terms', 'Clip']].concat(
      scenes.map((c) => [String(c.index), c.startTime, c.endTime, c.excerpt, c.mood, c.terms.join(' / '), c.clip?.url || ''])
    );
    saveBlob(`${base}.csv`, new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }));
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(shotListText(scenes, title));
      setNote('Shot list copied.');
    } catch {
      setNote("Couldn't copy — this browser blocked it. The .md file has the same text.");
    }
  }

  async function voiceWav() {
    setNote('');
    const n = await loadVoice(sceneVoiceKey(scenes, voice));
    if (!n || !n.segments.length) {
      setNote('Record the voice first (step 3), then it can be downloaded on its own.');
      return;
    }
    saveBlob(`${fileBase(title, 'quiet-shelf')}-voice.wav`, floatToWavBlob(stitch(n).audio, n.sampleRate));
    const rest = scenesNeedingVoice(scenes, n).length;
    if (rest) setNote(`Saved, but ${rest} ${rest === 1 ? 'scene has' : 'scenes have'} no voice yet, so ${rest === 1 ? 'it isn’t' : 'they aren’t'} in it.`);
  }

  return (
    <details className="qs-make__drawer">
      <summary>Other ways to use this</summary>
      <div className="qs-make__drawerbody">
        <button type="button" className="qs-payoff__again" disabled={!have} onClick={() => void copyText()}>
          <Icon name="copy" size={13} />
          Copy the shot list
        </button>
        <button type="button" className="qs-payoff__again" disabled={!have} onClick={exportMd}>
          <Icon name="file-text" size={13} />
          Shot list for Notion (.md)
        </button>
        <button type="button" className="qs-payoff__again" disabled={!have} onClick={exportCsv}>
          <Icon name="table" size={13} />
          Shot list spreadsheet (.csv)
        </button>
        <button type="button" className="qs-payoff__again" disabled={!have} onClick={() => void voiceWav()}>
          <Icon name="mic" size={13} />
          The voice on its own (.wav)
        </button>
        <button type="button" className="qs-payoff__again" disabled={!have || locked} title={locked ? 'Making your video — Cancel to change anything' : undefined} onClick={onThumbnail}>
          <Icon name="image" size={13} />
          Make a thumbnail
        </button>
      </div>
      {note ? (
        <p className="qs-quiethint" role="status">
          {note}
        </p>
      ) : null}
      {links.length ? (
        <ul className="qs-make__cliplinks" aria-label="Picked clips on Pexels">
          {links.map((l) => (
            <li key={l.index}>
              <a className="qs-casting__link" href={l.url} target="_blank" rel="noreferrer">
                Scene {l.index}&apos;s clip on Pexels ↗
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </details>
  );
}
