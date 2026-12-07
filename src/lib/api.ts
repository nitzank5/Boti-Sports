import { useCallback, useEffect, useRef, useState } from 'react';

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** true while showing the copy stored in the browser (before fresh data arrives). */
  stored: boolean;
  reload: () => void;
}

// Last good response per URL, kept in the browser so the app opens instantly
// with the previous data while fresh data loads.
const STORE_PREFIX = 'api:';
function readStored<T>(url: string): T | null {
  try {
    const v = localStorage.getItem(STORE_PREFIX + url);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function writeStored(url: string, data: unknown) {
  try {
    localStorage.setItem(STORE_PREFIX + url, JSON.stringify(data));
  } catch {
    /* quota or private mode: ignore */
  }
}

/**
 * Fetch JSON from our API. Shows the stored copy immediately, then the fresh one.
 * Keeps the last good data if a refresh fails. Pass url=null to skip loading.
 */
export function useApi<T>(url: string | null, refreshMs: number | null = null): ApiState<T> {
  const [data, setData] = useState<T | null>(() => (url ? readStored<T>(url) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);
  const [stored, setStored] = useState(() => !!url && readStored(url) !== null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!url) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as T;
      if (id === seq.current) {
        setData(json);
        setStored(false);
        setError(null);
        writeStored(url, json);
      }
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e.message : 'שגיאה');
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    const saved = url ? readStored<T>(url) : null;
    setData(saved);
    setStored(saved !== null);
    setError(null);
    void load();
  }, [load, url]);

  useEffect(() => {
    if (!refreshMs || !url) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, refreshMs);
    return () => clearInterval(t);
  }, [load, refreshMs, url]);

  // Coming back to the app (e.g. reopening the installed app): refresh.
  useEffect(() => {
    if (!url) return;
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load, url]);

  return { data, error, loading, stored, reload: load };
}

/** Re-render every `ms` (for "updated X min ago"). */
export function useNow(ms = 30000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** useState persisted in localStorage. */
export function useStored<T extends string>(key: string, initial: T, allowed: readonly T[]): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    const s = localStorage.getItem(key) as T | null;
    return s && allowed.includes(s) ? s : initial;
  });
  return [v, (nv: T) => { localStorage.setItem(key, nv); setV(nv); }];
}

/** Fetch URLs in the background and keep them as stored copies, so the first
 *  switch to another tab shows data at once (that screen still refreshes itself). */
export function prefetch(urls: string[]) {
  if (!navigator.onLine) return;
  for (const url of urls) {
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && writeStored(url, j))
      .catch(() => {});
  }
}
