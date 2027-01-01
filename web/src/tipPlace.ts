/** Where a tooltip goes: above its "?" when there is room under the menu, else below, and always on screen. */
export interface Box { left: number; top: number; width: number; height: number }

const GAP = 7;
const EDGE = 8;

export function tipPlace(mark: Box, tip: { width: number; height: number }, screen: { width: number; height: number }, menuBottom: number) {
  const above = mark.top - GAP - tip.height;
  const below = mark.top + mark.height + GAP;
  const top = above >= menuBottom + 4 ? above : Math.min(below, screen.height - EDGE - tip.height);
  const middle = mark.left + mark.width / 2 - tip.width / 2;
  return {
    top: Math.max(EDGE, top),
    left: Math.max(EDGE, Math.min(middle, screen.width - EDGE - tip.width)),
  };
}
