import { useRef } from "react";

const GUARD_MS = 450; // a double tap must not skip the result
const SWIPE_PX = 60;

/** Once judged, Next goes on, and so does a tap or a swipe anywhere on the card. */
export function useGoOn(on: boolean, onNext: () => void) {
  const judgedAt = useRef(0);
  const touch = useRef({ x: 0, y: 0 });
  const go = () => {
    if (performance.now() - judgedAt.current > GUARD_MS) onNext();
  };
  const loose = (e: React.SyntheticEvent) => on && !(e.target as HTMLElement).closest("button:not(.option), a, details");
  return {
    go,
    judged: () => {
      judgedAt.current = performance.now();
    },
    surface: {
      onPointerDown: (e: React.PointerEvent) => {
        touch.current = { x: e.clientX, y: e.clientY };
      },
      onTouchEnd: (e: React.TouchEvent) => {
        const { clientX, clientY } = e.changedTouches[0];
        const across = Math.abs(clientX - touch.current.x);
        if (across > SWIPE_PX && across > 2 * Math.abs(clientY - touch.current.y) && loose(e)) go();
      },
      onClick: (e: React.MouseEvent) => {
        if (loose(e)) go();
      },
    },
  };
}
