import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './styles.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').then(async () => {
    // The first visit loads files before the worker is ready, so save them now.
    const cache = await caches.open('krikbuzz-v1');
    const files = performance.getEntriesByType('resource').map((r) => r.name).filter((name) => name.includes('/assets/'));
    await cache.addAll([...new Set(files)]);
  }).catch(() => {});
}
