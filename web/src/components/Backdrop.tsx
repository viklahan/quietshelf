import React from 'react';
import { safeHttpUrl } from '../safeUrl';
import { sceneFor } from '../scenes';
import type { FootageClip } from '../types';

/** A faint picture behind a card: a still from footage chosen for it, else our own scene for the feeling.
    The card needs the class qs-backed. Decoration only: nothing is said here that isn't said in the card. */
export function Backdrop({ clip, feeling = '' }: { clip?: FootageClip; feeling?: string }) {
  const still = clip ? safeHttpUrl(clip.thumb_url) : null;
  const [broken, setBroken] = React.useState<string | null>(null);
  return (
    <span className="qs-backdrop" aria-hidden="true">
      {still && still !== broken
        ? <img src={still} alt="" loading="lazy" onError={() => setBroken(still)} />
        : <i className={`qs-scene--${sceneFor(feeling)}`} />}
    </span>
  );
}
