import { useEffect, useRef, useState } from 'react';

const TRIGGER_PX = 70;

/**
 * Pull down at the top of the page to refresh (the installed app has no browser pull-to-refresh).
 * Returns how far the page is pulled (0..1) for an indicator. Touches inside a sheet are ignored.
 */
export function usePullToRefresh(onRefresh: () => void): number {
  const [pull, setPull] = useState(0);
  const cb = useRef(onRefresh);
  cb.current = onRefresh;
  useEffect(() => {
    let startY: number | null = null;
    let dist = 0;
    const start = (e: TouchEvent) => {
      const inSheet = (e.target as Element | null)?.closest?.('[role="dialog"]');
      startY = window.scrollY <= 0 && !inSheet && e.touches.length === 1 ? e.touches[0].clientY : null;
      dist = 0;
    };
    const move = (e: TouchEvent) => {
      if (startY === null) return;
      dist = Math.max(0, e.touches[0].clientY - startY);
      if (window.scrollY > 0) dist = 0;
      setPull(Math.min(1, dist / TRIGGER_PX));
    };
    const end = () => {
      if (startY !== null && dist >= TRIGGER_PX) cb.current();
      startY = null;
      dist = 0;
      setPull(0);
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, []);
  return pull;
}
