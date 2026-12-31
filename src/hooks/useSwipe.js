import { useRef } from "react";
import { swipeDirection } from "../lib/swipe";

/** Touch handlers to spread on an element: calls onSwipe("next" | "prev") after a one-finger sideways swipe. */
export function useSwipe(onSwipe) {
  const from = useRef(null);
  const point = (t) => ({ x: t.clientX, y: t.clientY });
  return {
    onTouchStart: (e) => {
      from.current = e.touches.length === 1 ? point(e.touches[0]) : null; // two fingers is a zoom
    },
    onTouchEnd: (e) => {
      const dir = swipeDirection(from.current, point(e.changedTouches[0]), window.innerWidth);
      from.current = null;
      if (!dir) return;
      if (e.cancelable) e.preventDefault(); // a swipe that starts on a button must not also press it
      onSwipe(dir);
    },
    onTouchCancel: () => {
      from.current = null;
    },
  };
}
