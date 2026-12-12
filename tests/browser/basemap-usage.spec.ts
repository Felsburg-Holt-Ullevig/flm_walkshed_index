import { expect, test } from '@playwright/test';
import { VECTOR_HOST } from './stubs';

// The production preview registers public/sw.js, which counts basemap traffic.
test.use({ serviceWorkers: 'allow' });

const STYLE = {
  version: 8,
  sources: { esri: { type: 'vector', url: '../../', minzoom: 0, maxzoom: 19 } },
  layers: [
    {
      id: 'Water',
      type: 'fill',
      source: 'esri',
      'source-layer': 'Water',
      paint: { 'fill-color': '#9cf' },
    },
  ],
};

test('Developer Settings reports basemap traffic counted by the service worker', async ({
  page,
  context,
}) => {
  // Context routes also see the service worker's own requests.
  await context.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === VECTOR_HOST && url.pathname.endsWith('/resources/styles/root.json'))
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify(STYLE) });
      if (url.hostname === VECTOR_HOST && url.pathname.endsWith('.pbf'))
        return route.fulfill({ contentType: 'application/x-protobuf', body: Buffer.alloc(0) });
      return route.abort();
    },
  );
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Requests made before the service worker took control are not counted; reload under it.
  await page.reload();
  await expect(page.locator('.map-area')).toHaveAttribute('data-basemap-state', 'ready', {
    timeout: 15_000,
  });
  await page.locator('.dev-settings summary').click();
  const line = page.locator('.dev-settings .dev-basemap-usage');
  await expect(line).toContainText(
    /^Basemap this session: [1-9][\d,]* requests?, [\d,]+ from cache; [\d.]+ (B|KB|MB) received \(uncompressed\), /,
    { timeout: 10_000 },
  );
  await expect(line).not.toContainText('Basemap this session: 0 requests');
});
