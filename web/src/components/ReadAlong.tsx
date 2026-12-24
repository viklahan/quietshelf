import React from 'react';
import { wordAt, type TimedWord } from '../readAlong';

// The read-along highlight, shared by Narrate (old Promote page) and the
// Voice step of #make: one word lit as the voice speaks it.

/** Which word is lit, and follow(el, offset) to track a playing <audio> every frame. */
export function useReadAlong(timeline: TimedWord[]) {
  const [active, setActive] = React.useState(-1);
  const rafRef = React.useRef(0);
  const timelineRef = React.useRef(timeline);
  timelineRef.current = timeline;

  React.useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // 'timeupdate' fires only ~4x a second, too coarse to land on a word.
  const follow = React.useCallback((el: HTMLAudioElement, offset: number) => {
    cancelAnimationFrame(rafRef.current);
    const tick = () => {
      setActive(wordAt(timelineRef.current, el.currentTime + offset));
      if (!el.paused && !el.ended) rafRef.current = requestAnimationFrame(tick);
    };
    tick();
  }, []);

  return { active, setActive, follow };
}

/** One scene's words, the active one lit and kept in view. */
export function ReadAlongSegment({
  index,
  timeline,
  active,
}: {
  index: number;
  timeline: TimedWord[];
  active: number;
}) {
  const els = React.useRef<Record<number, HTMLSpanElement | null>>({});
  const words = timeline.map((w, i) => ({ w, i })).filter(({ w }) => w.segment === index);

  React.useEffect(() => {
    if (active >= 0) els.current[active]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);

  if (!words.length) return null;
  return (
    <p className="qs-readalong__seg">
      <span className="qs-readalong__num">{String(index).padStart(2, '0')}</span>
      {words.map(({ w, i }) => (
        <React.Fragment key={i}>
          <span
            ref={(el) => {
              els.current[i] = el;
            }}
            className={`qs-readalong__w${i === active ? ' qs-readalong__w--on' : ''}`}
          >
            {w.word}
          </span>{' '}
        </React.Fragment>
      ))}
    </p>
  );
}
