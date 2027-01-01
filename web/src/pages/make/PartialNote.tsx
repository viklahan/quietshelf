import React from 'react';
import type { FlowAction } from '../../make/flowState';

/** Voice and Video: one line when the scenes cover only part of the script (reading it all again lives on Scenes). */
export function PartialNote({ partial, dispatch }: { partial: boolean; dispatch: React.Dispatch<FlowAction> }) {
  if (!partial) return null;
  return (
    <p className="qs-make__ask" role="status">
      <span>These scenes cover only part of your script, and so will your video.</span>
      <button type="button" className="qs-payoff__again" onClick={() => dispatch({ type: 'step', step: 'scenes' })}>
        Back to Scenes
      </button>
    </p>
  );
}
