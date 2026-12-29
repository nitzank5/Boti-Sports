import { useEffect, useRef } from 'react';

const MIN_PX = 60;

/**
 * Horizontal swipe on an element: a clear sideways move (not a scroll), not started inside
 * something that scrolls sideways itself (the day strip, the "my teams" cards).
 * The page is RTL: content to the left comes later, so a swipe to the right (finger moving right,
 * the page moving right) means "next" and a swipe to the left means "previous".
 */
export function useSwipe<T extends HTMLElement>(onNext: () => void, onPrev: () => void) {
  const ref = useRef<T>(null);
  const cb = useRef({ onNext, onPrev });
  cb.current = { onNext, onPrev };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { x: number; y: number } | null = null;
    const down = (e: TouchEvent) => {
      const t = e.target as Element;
      const scroller = t.closest?.('.overflow-x-auto');
      start = e.touches.length === 1 && !scroller ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    };
    const up = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.x;
      const dy = e.changedTouches[0].clientY - start.y;
      start = null;
      if (Math.abs(dx) < MIN_PX || Math.abs(dx) < 2 * Math.abs(dy)) return;
      if (dx > 0) cb.current.onNext();
      else cb.current.onPrev();
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchend', up);
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchend', up);
    };
  }, []);
  return ref;
}
