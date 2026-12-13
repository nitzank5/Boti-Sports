// "New since your last visit" for the news tab. Read once when the tab opens; the stored
// time moves to now, so the next visit compares against this one.
const KEY = 'news-seen';

/** The previous visit (ms), or null on the first visit ever. Records this visit. */
export function startNewsVisit(now = Date.now()): number | null {
  const prev = Number(localStorage.getItem(KEY)) || null;
  localStorage.setItem(KEY, String(now));
  return prev;
}
