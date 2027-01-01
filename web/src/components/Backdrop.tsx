import { safeHttpUrl } from '../safeUrl';
import type { FootageClip } from '../types';

/** A faint still behind a card, from footage chosen for its mood. Without any, a soft colour for the feeling.
    The card needs the class qs-backed. Decoration only: nothing is said here that isn't said in the card. */
export function Backdrop({ clip, feeling = '' }: { clip?: FootageClip; feeling?: string }) {
  const url = clip ? safeHttpUrl(clip.thumb_url) : null;
  return (
    <span className="qs-backdrop" data-feeling={feeling.toLowerCase().split(' ')[0]} aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
    </span>
  );
}
