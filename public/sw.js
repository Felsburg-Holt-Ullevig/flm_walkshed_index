/*
 * Basemap cache. The state tile service marks every response `max-age=0, must-revalidate`, so
 * without this a return visit waits on a round trip for the style, sprites and every tile. Basemap
 * responses are answered from this cache at once and refreshed from the network in the
 * background (stale-while-revalidate); the next visit sees the refreshed copy.
 *
 * Only GET requests to the basemap host given at registration (`?host=`) are cached. Requests to
 * other basemap hosts (`?count=`, comma-separated) pass straight to the network and are only
 * counted. Everything else, including the application's own files, goes to the network as usual.
 *
 * Traffic counts: every basemap request is counted as answered from the cache or from the network,
 * with the bytes received (the body as delivered to the page, after decompression) and, when the
 * server sends Timing-Allow-Origin, the compressed bytes transferred. Increments are posted to every
 * open window of the app at most every POST_MS as { type: 'basemap-usage', delta }; each page adds
 * up what it receives after it loads. Tiles are requested from map worker threads, which a service
 * worker cannot tie to a tab, so with several tabs open each one receives the increments of all.
 */
const CACHE_PREFIX = 'basemap-';
const CACHE_NAME = `${CACHE_PREFIX}v1`;
// Roughly 10-30 MB of vector tiles; the oldest entries are removed beyond this.
const MAX_ENTRIES = 3000;
// Entries older than this are not served; they are fetched again as on a first visit.
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const STORED_AT = 'x-basemap-cached-at';
const POST_MS = 500;

const params = new URL(self.location.href).searchParams;
const basemapHost = params.get('host');
const countedHosts = new Set(
  [basemapHost, ...(params.get('count') ?? '').split(',')].filter((h) => h),
);

// Increments not yet posted. `transferBytes` counts only entries the server reported sizes for.
let delta = emptyDelta();
let postTimer = null;

function emptyDelta() {
  return {
    requests: 0,
    fromCache: 0,
    bytes: 0,
    refreshBytes: 0,
    transferBytes: 0,
    reported: false,
  };
}

function schedulePost() {
  if (postTimer !== null) return;
  postTimer = setTimeout(async () => {
    postTimer = null;
    const message = { type: 'basemap-usage', delta };
    delta = emptyDelta();
    for (const client of await self.clients.matchAll({ type: 'window' }))
      client.postMessage(message);
  }, POST_MS);
}

function countRequest(fromCache) {
  delta.requests++;
  if (fromCache) delta.fromCache++;
  schedulePost();
}

function countBytes(size, refresh) {
  delta.bytes += size;
  if (refresh) delta.refreshBytes += size;
  schedulePost();
}

// The service worker's own fetches appear in its resource timing.
if (typeof PerformanceObserver !== 'undefined') {
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.initiatorType !== 'fetch') continue;
        let host;
        try {
          host = new URL(entry.name).host;
        } catch {
          continue;
        }
        if (!countedHosts.has(host)) continue;
        if (entry.transferSize > 0 || entry.encodedBodySize > 0) delta.reported = true;
        delta.transferBytes += entry.transferSize;
        schedulePost();
      }
    }).observe({ type: 'resource' });
  } catch {
    // No timing: transfer sizes are reported as unavailable.
  }
}

// Opaque responses have no readable size and count as 0 bytes.
async function sizeOf(response) {
  if (response.type === 'opaque') return 0;
  try {
    return (await response.blob()).size;
  } catch {
    return 0;
  }
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

async function store(cache, request, response) {
  if (response.status !== 200 || response.type === 'opaque') return;
  const headers = new Headers(response.headers);
  headers.set(STORED_AT, String(Date.now()));
  const body = await response.blob();
  await cache.delete(request);
  await cache.put(request, new Response(body, { status: 200, headers }));
}

async function trim(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await cache.delete(key);
}

async function refresh(cache, request, background) {
  const response = await fetch(request);
  sizeOf(response.clone()).then((size) => countBytes(size, background));
  await store(cache, request, response.clone());
  await trim(cache);
  return response;
}

async function respond(event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(event.request);
  const fresh = cached && Date.now() - Number(cached.headers.get(STORED_AT)) < MAX_AGE_MS;
  if (fresh) {
    countRequest(true);
    event.waitUntil(refresh(cache, event.request, true).catch(() => {}));
    return cached;
  }
  try {
    const response = await refresh(cache, event.request, false);
    countRequest(false);
    return response;
  } catch (error) {
    // Offline or the service failed: an expired copy is better than no basemap.
    if (cached) {
      countRequest(true);
      return cached;
    }
    throw error;
  }
}

async function passThrough(request) {
  const response = await fetch(request);
  countRequest(false);
  sizeOf(response.clone()).then((size) => countBytes(size, false));
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !basemapHost || request.cache === 'no-store') return;
  const host = new URL(request.url).host;
  if (host === basemapHost) event.respondWith(respond(event));
  else if (countedHosts.has(host)) event.respondWith(passThrough(request));
});
