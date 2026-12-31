// Swiping between holes on the score screens: left goes to the next hole, right to the one before.

const MIN_PX = 60; // shorter than this is a tap or a wobble
const EDGE_PX = 24; // the phone's own "go back" swipe starts at the edge of the screen

/** "next", "prev" or null for a finger that went from one point ({ x, y }) to another on a screen `width` wide. */
export function swipeDirection(from, to, width) {
  if (!from || !to) return null;
  if (from.x < EDGE_PX || from.x > width - EDGE_PX) return null;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) < MIN_PX || Math.abs(dx) < Math.abs(dy) * 2) return null; // too short, or really a scroll
  return dx < 0 ? "next" : "prev";
}
