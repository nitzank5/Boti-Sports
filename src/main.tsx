import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { startSync } from './lib/account';
import { refreshPush } from './lib/push';
import { openMatch } from './lib/sheets';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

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
