import React from 'react';
import { Icon, ScriptTextarea } from '../../components/DesignSystem';
import { GroundRow, mapFitsText, Tooltip } from '../../components/SharedUi';
import * as api from '../../api';
import { countWords, MAKE_MAX_WORDS, MAKE_MIN_WORDS, type Shape } from '../../make/flowState';
import { readTime } from '../../make/scenes';
import type { StoryMapData } from '../../types';
import { CLIP_LENGTHS } from '../../videoOptions';

const SHAPES: Array<{ id: Shape; label: string }> = [
  { id: 'horizontal', label: 'Wide 16:9' },
  { id: 'vertical', label: 'Tall 9:16' },
  { id: 'square', label: 'Square' },
];
const FILE_TYPES = ['docx', 'rtf', 'txt'];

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
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const [fileNote, setFileNote] = React.useState('');
  const [reading, setReading] = React.useState(false);
  const [over, setOver] = React.useState(false);
  const [askClear, setAskClear] = React.useState(false);
  const words = countWords(script);

  function readFile(f: File | undefined) {
    if (!f) return;
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!FILE_TYPES.includes(ext)) {
      setFileNote('I can only read Word (.docx), RTF, or plain text files. Try one of those?');
      return;
    }
    setFileNote('');
    setReading(true);
    api
      .promoteExtract(f)
      .then((res) => {
        onScript(res.text || '');
        if ((res.word_count || 0) < MAKE_MIN_WORDS) {
          setFileNote(`That file looks short — make sure it has at least ${MAKE_MIN_WORDS} words.`);
        }
      })
      .catch((err) => {
        setFileNote(err instanceof Error ? err.message : 'Could not read that file. Try copying the text directly.');
      })
      .finally(() => {
        setReading(false);
        if (fileRef.current) fileRef.current.value = '';
      });
  }

  return (
    <div className="qs-make__script">
      <div className="qs-make__scriptmain">
        <ScriptTextarea
          value={script}
          onChange={onScript}
          placeholder="Paste your script here — about 1,000 words."
          minHeight={320}
          ariaLabel="Your script"
        />
        <div className="qs-meter">
          <span className={words > MAKE_MAX_WORDS ? 'qs-make__over' : undefined}>
            <strong>{words.toLocaleString('en-US')}</strong> words{words > MAKE_MAX_WORDS ? ', keep it close to 1,000' : ''}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            ≈ <strong>{readTime(words)}</strong> read aloud
          </span>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".docx,.rtf,.txt"
          className="qs-make__file"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => readFile(e.target.files?.[0])}
        />
        <button
          type="button"
          className={`qs-drop qs-make__drop${over ? ' qs-drop--over' : ''}`}
          disabled={reading}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            readFile(e.dataTransfer.files?.[0]);
          }}
        >
          <Icon name="file-text" size={22} />
          <span className="qs-drop__line">{reading ? 'Reading your file…' : 'Or drop a file here'}</span>
          <span className="qs-drop__hint">Word, RTF, or text</span>
        </button>
        {fileNote ? (
          <p className="qs-note" role="status">
            <Icon name="circle-alert" size={16} />
            <span>{fileNote}</span>
          </p>
        ) : null}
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
                  setFileNote('');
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
