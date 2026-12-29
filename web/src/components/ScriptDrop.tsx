import React from 'react';
import * as api from '../api';
import { Icon } from './DesignSystem';

const FILE_TYPES = ['docx', 'rtf', 'txt'];

/** "Or drop a file here": reads a Word, RTF or text script and hands over its words. */
export function ScriptDrop({ onText, disabled = false }: {
  onText: (text: string, words: number, fileName: string) => string | void; // a note to show, if any
  disabled?: boolean;
}) {
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const [note, setNote] = React.useState('');
  const [reading, setReading] = React.useState(false);
  const [over, setOver] = React.useState(false);
  const latest = React.useRef(onText);
  latest.current = onText;

  function readFile(f: File | undefined) {
    if (!f || disabled || reading) return;
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!FILE_TYPES.includes(ext)) {
      setNote('I can only read Word (.docx), RTF, or plain text files. Try one of those?');
      return;
    }
    setNote('');
    setReading(true);
    api
      .promoteExtract(f)
      .then((res) => setNote(latest.current(res.text || '', res.word_count || 0, f.name) || ''))
      .catch((err) => {
        setNote(err instanceof Error ? err.message : 'Could not read that file. Try copying the text directly.');
      })
      .finally(() => {
        setReading(false);
        if (fileRef.current) fileRef.current.value = '';
      });
  }

  return (
    <>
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
        disabled={reading || disabled}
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
      {note ? (
        <p className="qs-note" role="status">
          <Icon name="circle-alert" size={16} />
          <span>{note}</span>
        </p>
      ) : null}
    </>
  );
}
