import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CACHED_BASEMAP_HOST, COUNTED_BASEMAP_HOSTS } from './adapters/basemaps/registry';
import { startBasemapUsage } from './adapters/basemaps/usage';
import { App } from './ui/App';
import './ui/styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application root element is missing.');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Caches basemap responses between visits (see public/sw.js). Development builds skip it so
// edits and network stubs are never hidden behind cached responses.
// The same service worker counts basemap traffic for Developer Settings.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const query = new URLSearchParams({
    host: CACHED_BASEMAP_HOST,
    count: COUNTED_BASEMAP_HOSTS.join(','),
  });
  const registered = navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js?${query}`, {
    scope: import.meta.env.BASE_URL,
  });
  registered.catch((error: unknown) => console.warn('Basemap cache unavailable', error));
  startBasemapUsage(registered);
} else {
  startBasemapUsage(null);
}
