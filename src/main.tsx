import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { startSync } from './lib/account';
import { countVisit } from './lib/install';
import { refreshPush } from './lib/push';
import { openArticle, openMatch } from './lib/sheets';
import type { NewsResponse } from '../shared/types';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

countVisit();

// Preferences sync (no-op until the server has a database).
startSync();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').then(() => refreshPush()));
}

// Opened from a notification: /?match=123#today opens that match.
const fromPush = Number(new URLSearchParams(location.search).get('match'));
if (fromPush > 0) {
  history.replaceState(null, '', `/${location.hash || '#today'}`);
  setTimeout(() => openMatch(fromPush), 0);
}
// Opened from a news notification: /?news=<id>#news opens that article's preview.
const newsId = new URLSearchParams(location.search).get('news');
if (newsId) {
  history.replaceState(null, '', '/#news');
  fetch('/api/news?league=all')
    .then((r) => (r.ok ? (r.json() as Promise<NewsResponse>) : null))
    .then((d) => {
      const item = d?.items.find((i) => i.id === newsId);
      if (item) openArticle(item);
    })
    .catch(() => {});
}
