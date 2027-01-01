import React from 'react';
import { Icon, ScriptTextarea } from '../../components/DesignSystem';
import { CopyButton, GroundRow, mapFitsText, Tooltip } from '../../components/SharedUi';
import { ScriptDrop } from '../../components/ScriptDrop';
import { countWords, MAKE_MAX_WORDS, MAKE_MIN_WORDS, type Shape } from '../../make/flowState';
import { fileBase } from '../../make/extras';
import { saveBlob } from '../../make/saveBlob';
import { readTime } from '../../make/scenes';
import type { StoryMapData } from '../../types';
import { CLIP_LENGTHS } from '../../videoOptions';

const SHAPES: Array<{ id: Shape; label: string }> = [
  { id: 'horizontal', label: 'Wide 16:9' },
  { id: 'vertical', label: 'Tall 9:16' },
  { id: 'square', label: 'Square' },
];

/** Step 1: the script, its shape, and the Story Map opt-in. */
export function ScriptStep({
  script,
  onScript,
  shape,
  onShape,
  maxClip,
  onMaxClip,
  grounded,
  onGrounded,
  storyMap,
  onNewPiece,
}: {
  script: string;
  onScript: (text: string) => void; // MakePage guards edits once scenes exist
  shape: Shape;
  onShape: (s: Shape) => void;
  maxClip: number;
  onMaxClip: (seconds: number) => void;
  grounded: boolean;
  onGrounded: (on: boolean) => void;
  storyMap: StoryMapData | null;
  onNewPiece: () => void;
}) {
  const [piece, setPiece] = React.useState(0); // a new piece forgets the last file's note
  const [askClear, setAskClear] = React.useState(false);
  const words = countWords(script);

  return (
    <div className="qs-make__script">
      <div className="qs-make__scriptmain">
        <ScriptTextarea
          value={script}
          onChange={onScript}
          placeholder="Paste your script here — about 1,000 words."
          minHeight={320}
          ariaLabel="Your script"
          className="qs-scene qs-scene--screening"
        />
        <div className="qs-meter">
          <span className={words > MAKE_MAX_WORDS ? 'qs-make__over' : undefined}>
            <strong>{words.toLocaleString('en-US')}</strong> words{words > MAKE_MAX_WORDS ? ', keep it close to 1,000' : ''}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            ≈ <strong>{readTime(words)}</strong> read aloud
          </span>
          {script.trim() ? (
            <>
              <CopyButton text={script} ariaLabel="Copy the script" />
              <button
                type="button"
                className="qs-copy"
                onClick={() => saveBlob(`${fileBase(script.trim().split('\n')[0], 'script')}.txt`, new Blob([script], { type: 'text/plain' }))}
              >
                <Icon name="download" size={13} />
                Download
              </button>
              <Tooltip text="Your script stays in this browser on its own. Download saves it as a text file." />
            </>
          ) : null}
        </div>
        <ScriptDrop
          key={piece}
          onText={(text, count) => {
            onScript(text);
            return count < MAKE_MIN_WORDS ? `That file looks short — make sure it has at least ${MAKE_MIN_WORDS} words.` : '';
          }}
        />
      </div>

      <aside className="qs-make__side" aria-label="Video settings">
        <p className="qs-make__label">Shape <Tooltip text="Wide suits YouTube, tall suits Shorts and Reels, square suits feeds. Clips are searched for in the same shape." /></p>
        <div className="qs-groundrow" role="radiogroup" aria-label="Video shape">
          {SHAPES.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={shape === o.id}
              className={`qs-pill${shape === o.id ? ' qs-pill--on' : ''}`}
              onClick={() => onShape(o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="qs-make__label">Clip length <Tooltip text="The longest clip to offer. A clip shorter than its scene repeats to fill it, so very short clips repeat often." /></p>
        <div className="qs-groundrow" role="radiogroup" aria-label="Clip length">
          {CLIP_LENGTHS.map((l) => (
            <button
              key={l.s}
              type="button"
              role="radio"
              aria-checked={maxClip === l.s}
              className={`qs-pill${maxClip === l.s ? ' qs-pill--on' : ''}`}
              onClick={() => onMaxClip(l.s)}
            >
              {l.label}
            </button>
          ))}
        </div>
        {storyMap && mapFitsText(storyMap, script) ? (
          <>
            <p className="qs-make__label">Story Map</p>
            <GroundRow map={storyMap} use={grounded} onChange={onGrounded} />
          </>
        ) : null}
        <div className="qs-make__newpiece">
          {askClear ? (
            <p className="qs-make__ask" role="group" aria-label="Clear everything?">
              <span>Clear everything?</span>
              <button
                type="button"
                className="qs-payoff__again"
                onClick={() => {
                  setAskClear(false);
                  setPiece((n) => n + 1);
                  onNewPiece();
                }}
              >
                Yes
              </button>
              <button type="button" className="qs-payoff__again" onClick={() => setAskClear(false)}>
                Keep
              </button>
            </p>
          ) : (
            <button
              type="button"
              className="qs-payoff__again"
              disabled={!script}
              onClick={() => setAskClear(true)}
            >
              <Icon name="rotate-ccw" size={13} />
              New piece
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
