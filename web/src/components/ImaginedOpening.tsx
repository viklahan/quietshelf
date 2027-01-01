import { Button, Icon, Stamp } from './DesignSystem';
import { CopyButton, Tooltip } from './SharedUi';
import { saveBlob } from '../make/saveBlob';
import type { StoryOpening } from '../types';

export function openingText(o: StoryOpening): string {
  return [o.title, 'Imagined on request', o.text].filter(Boolean).join('\n\n');
}

/** Under an imagined cast: the button that writes a first scene, then the scene. */
export function ImaginedOpening({
  opening,
  busy,
  locked,
  error,
  onWrite,
}: {
  opening?: StoryOpening;
  busy: boolean;
  locked: boolean;
  error: string;
  onWrite: () => void;
}) {
  const problem = error ? (
    <p className="qs-note" role="alert">
      <Icon name="circle-alert" size={16} />
      {error}
    </p>
  ) : null;
  if (!opening) {
    return (
      <>
        <div className="qs-actionrow qs-actionrow--center">
          <Button size="lg" icon="feather" onClick={onWrite} disabled={busy || locked}>
            {busy ? 'Writing…' : 'Write an opening with these people'}
          </Button>
          <Tooltip label="About the opening" text="Writes a first scene, about 300 to 500 words, with the cast as it stands on your board, your changes included. It is stamped Imagined, and it stops early on purpose: the rest is yours." />
        </div>
        {problem}
      </>
    );
  }
  return (
    <section className="qs-opening" aria-label="Imagined opening">
      <div className="qs-imagine__head">
        <h2 className="qs-opening__title">{opening.title || 'An opening'}</h2>
        <Stamp tone="ember">Imagined</Stamp>
      </div>
      {opening.older ? <p className="qs-quiethint">You’ve changed the cast since this was written.</p> : null}
      <div className="qs-opening__text">
        {opening.text.split(/\n\s*\n/).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      {problem}
      <div className="qs-actionrow">
        <CopyButton text={openingText(opening)} label="Copy the opening" />
        <button type="button" className="qs-copy" onClick={() => saveBlob('story-opening.txt', new Blob([openingText(opening)], { type: 'text/plain' }))}>
          <Icon name="download" size={13} />
          Download
        </button>
        <button type="button" className="qs-copy" disabled={busy || locked} onClick={onWrite}>
          <Icon name="rotate-ccw" size={13} />
          {busy ? 'Writing…' : 'Write a different one'}
        </button>
      </div>
    </section>
  );
}
