import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { LAYER_ADDRESS_ERROR } from '../../src/adapters/featureserver/layer';
import { type FeatureServer, startFeatureServer } from './featureserver-server';
import { stubServices } from './stubs';

const SOURCE_KEY = 'flm-walkshed-index:walkshed-source';

interface Seed {
  id: string;
  name: string;
  lng: number;
  lat: number;
}
const A: Seed = { id: 'loc-a', name: 'Location A', lng: -104.9993, lat: 40.0007 };
const B: Seed = { id: 'loc-b', name: 'Location B', lng: -108.4995, lat: 39.0605 };
const R: Seed = { id: 'loc-r', name: 'Location R', lng: -104.99, lat: 40.01 };

const mapArea = (page: Page) => page.locator('.map-area');
const status = (page: Page) => page.locator('.walkshed-status');
const build = (page: Page) =>
  page
    .locator('.walkshed-section')
    .getByRole('button', { name: /Generate Walksheds|Update Walksheds/ });
const debug = (page: Page) => page.locator('.walkshed-debug');
const exportWalksheds = (page: Page) =>
  page.getByRole('button', { name: 'Export Walksheds', exact: true });

let server: FeatureServer | null = null;

test.afterEach(async () => {
  await server?.stop();
  server = null;
});

/** Opens the app with the given locations and street source saved, as a returning user has. */
async function open(
  page: Page,
  seeds: Seed[],
  source: string | null,
  size = { width: 1366, height: 800 },
) {
  await stubServices(page);
  await page.setViewportSize(size);
  await page.goto('/');
  await page.evaluate(
    ([key, url]) => {
      if (url) localStorage.setItem(key, JSON.stringify({ version: 1, url }));
    },
    [SOURCE_KEY, source] as const,
  );
  await page.reload();
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  // Keep analytical failure-injection checks independent of viewport display requests.
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Pedestrian network', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  for (const seed of seeds) {
    await page.getByRole('button', { name: 'Add by Coordinates' }).click();
    await page.getByLabel('Name (optional)').fill(seed.name);
    await page.getByLabel('Latitude', { exact: true }).fill(String(seed.lat));
    await page.getByLabel('Longitude', { exact: true }).fill(String(seed.lng));
    await page.getByRole('button', { name: 'Add station', exact: true }).click();
  }
  if (seeds.length) await page.locator('.location-row[aria-pressed="true"]').click();

  await page.getByRole('tab', { name: '2 Create Walksheds' }).click();
  await page.locator('.advanced-settings > summary').click();
  await page.getByLabel('Automatically Update Results').uncheck();
  await page.locator('.advanced-settings > summary').click();
  await expect(page.locator('.location-list li')).toHaveCount(seeds.length);
}

async function openDeveloperSettings(page: Page) {
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.locator('.developer-settings > summary').click();
}

async function openDebug(page: Page) {
  await openDeveloperSettings(page);
  await debug(page).locator('summary').click();
}

const showStreets = (page: Page) => page.getByLabel('Show reachable streets');

async function expectGeometryExport(page: Page, enabled: boolean) {
  if (enabled) {
    await exportWalksheds(page).click();
    await expect(page.getByRole('button', { name: 'Download Walksheds' })).toBeEnabled();
    await page.keyboard.press('Escape');
  } else {
    await expect(exportWalksheds(page)).toBeDisabled();
  }
}

async function builtOne(page: Page) {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
}

test('builds a walkshed for one location', async ({ page }) => {
  await builtOne(page);
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
  await expect(status(page)).toHaveText('Built 1 walkshed(s).');
  await openDebug(page);
  await expect(debug(page).locator('p').nth(0)).toHaveText(/^Last build: \d+\.\d s/);
  await page.screenshot({ path: 'data/staging/prototype/walkshed-desktop.png' });
});

test('invalid drafts preserve the last valid slider, results and geometry export', async ({
  page,
}) => {
  await builtOne(page);
  await page.getByLabel('Walk time (minutes)').fill('99');
  await expect(page.getByRole('slider', { name: 'Walking time slider' })).toHaveValue('10');
  await expectGeometryExport(page, true);
  await expect(page.locator('.stale-banner')).toHaveCount(0);
  await expect(build(page)).toBeDisabled();
  await page.getByLabel('Walk time (minutes)').fill('10');
  await page.locator('.advanced-settings > summary').click();
  await page.getByLabel('Walking speed (mph)').fill('bad');
  await expectGeometryExport(page, true);
  await expect(page.locator('.stale-banner')).toHaveCount(0);
  await expect(build(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Reset defaults', exact: true }).click();
  await expect(page.getByLabel('Walking speed (mph)')).toHaveValue('2.8');
  await expect(page.getByLabel('Walk time (minutes)')).toHaveValue('10');
  await expect(build(page)).toBeEnabled();
});

test('canceling a rerun restores calculated walking settings and eligible geometry', async ({
  page,
}) => {
  await builtOne(page);
  await page.getByLabel('Walk time (minutes)').fill('60');
  await build(page).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page)).toHaveText('Build cancelled.');
  await expect(page.locator('.network-load-status [role="progressbar"]')).toHaveCount(0);
  await expect(page.getByLabel('Walk time (minutes)')).toHaveValue('10');
  await expect(page.getByRole('slider', { name: 'Walking time slider' })).toHaveValue('10');
  await expectGeometryExport(page, true);
  await expect(page.locator('.stale-banner')).toHaveCount(0);
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('initial processing shows status without opening a results panel', async ({ page }) => {
  server = await startFeatureServer({ extraArgs: ['--delay-ms', '1500'] });
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await expect(
    page.getByRole('progressbar', { name: 'Developing pedestrian network' }),
  ).toBeVisible();
  await expect(page.locator('#geometry-results')).toHaveCount(0);
  await expect(exportWalksheds(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page)).toHaveText('Build cancelled.');
  await expect(page.locator('.network-load-status [role="progressbar"]')).toHaveCount(0);
  await expect(page.getByLabel('Walk time (minutes)')).toHaveValue('10');
});

test('adding a station keeps the existing walkshed eligible for export', async ({ page }) => {
  await builtOne(page);
  await page.getByRole('tab', { name: '1 Add Stations' }).click();
  await page.getByRole('button', { name: 'Add by Coordinates' }).click();
  await page.getByLabel('Name (optional)').fill('New station');
  await page.getByLabel('Latitude', { exact: true }).fill('40.001');
  await page.getByLabel('Longitude', { exact: true }).fill('-104.999');
  await page.getByRole('button', { name: 'Add station', exact: true }).click();
  await page.getByRole('tab', { name: '2 Create Walksheds' }).click();
  await exportWalksheds(page).click();
  await expect(page.getByRole('dialog', { name: 'Export Walksheds' })).toContainText(
    'Exporting walksheds for 1 of 2 stations.',
  );
  await expect(page.getByRole('button', { name: 'Download Walksheds' })).toBeEnabled();
});

test('map notices stay above the legend while panels and viewport shrink', async ({ page }) => {
  await builtOne(page);
  await page.getByLabel('Walk time (minutes)').fill('10');
  await page.getByRole('tab', { name: '1 Add Stations' }).click();
  await page.getByRole('combobox', { name: 'Search places' }).fill('Boulder');
  await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible();
  await page.getByRole('listbox').getByRole('option').first().click();
  await page.getByRole('tab', { name: '2 Create Walksheds' }).click();
  for (const [width, height] of [
    [1280, 800],
    [1024, 768],
    [390, 844],
    [320, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => {
        const feedback = await page.locator('.map-feedback').boundingBox();
        const legend = await page.locator('.workspace-legend').boundingBox();
        return (
          !!feedback && !!legend && feedback.height > 0 && feedback.y + feedback.height <= legend.y
        );
      })
      .toBe(true);
  }
});

test('reports rejected locations and why', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A, B, R], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(status(page)).toContainText('1 location(s) rejected');
  await openDebug(page);
  const row = debug(page).locator('tbody tr', { hasText: R.name });
  await expect(row).toContainText('No walkable street within 500 ft');
});

test('offers an explicit illustrative buffer only for established no-network coverage', async ({
  page,
}) => {
  server = await startFeatureServer();
  await open(page, [A, R], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
  await page.getByRole('button', { name: 'Generate Circular Buffer', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
  await page.getByRole('button', { name: 'Generate Circular Buffer', exact: true }).click();
  await page.getByRole('button', { name: 'Generate illustrative buffer', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(page.locator('.workspace-legend')).toContainText(
    'Dashed: illustrative circular buffer',
  );
  for (const zoom of [14, 13]) {
    await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
    await expect
      .poll(async () => Number(await page.getByTestId('map').getAttribute('data-zoom')))
      .toBeLessThanOrEqual(zoom + 0.01);
  }
  await page.screenshot({
    path: 'docs/planning/handoff-uiux-evidence/implemented/var03-buffer.png',
    fullPage: true,
  });
});

test('shows and hides reachable streets, and keeps the choice across builds', async ({ page }) => {
  await builtOne(page);
  await openDebug(page);
  await showStreets(page).check();
  await expect
    .poll(async () => Number(await mapArea(page).getAttribute('data-walkshed-streets')))
    .toBeGreaterThan(0);
  await showStreets(page).uncheck();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-streets', '0');
  await showStreets(page).check();
  await expect
    .poll(async () => Number(await mapArea(page).getAttribute('data-walkshed-streets')))
    .toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Close Help' }).click();
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await openDebug(page);
  await expect(showStreets(page)).toBeChecked();
});

test('a second build without changes reuses the loaded streets', async ({ page }) => {
  await builtOne(page);
  await build(page).click();
  await openDebug(page);
  await expect(debug(page).locator('p').nth(0)).toContainText('streets already loaded');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
});

test('editing, deleting and undoing a location updates the results', async ({ page }) => {
  await builtOne(page);
  await page.getByRole('tab', { name: '1 Add Stations' }).click();
  await page.locator('.location-row').first().click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const lat = page.getByLabel('Latitude');
  await lat.fill(String(A.lat + 0.0001));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.stale-banner')).toContainText('Walksheds are out of date.');

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('clear removes the walksheds', async ({ page }) => {
  await builtOne(page);
  await page.getByRole('button', { name: 'Clear walksheds', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
  await expect(status(page)).toHaveText('Walksheds cleared.');
});

test('reports an unreachable street server', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await server.stop();
  server = null;
  await build(page).click();
  await expect(status(page)).toContainText('could not reach');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'error');
});

test('reports an HTTP failure from the street server', async ({ page }) => {
  server = await startFeatureServer({
    extraArgs: ['--fail-on-request', '1', '--fail-mode', 'http500'],
  });
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await expect(status(page)).toContainText('returned HTTP 500');
});

test('cancels a slow build', async ({ page }) => {
  server = await startFeatureServer({ extraArgs: ['--delay-ms', '3000'] });
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page)).toHaveText('Build cancelled.');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
});

test('background prefetch makes the next build use downloaded squares', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await openDebug(page);
  const squares = debug(page).locator('p').nth(1);
  await expect(squares).toContainText('0 queued', { timeout: 60000 });
  await expect(squares).not.toContainText('0 squares ready');
  await page.getByRole('button', { name: 'Close Help' }).click();
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await openDebug(page);
  const timing = await debug(page).locator('p').nth(0).textContent();
  const match = /\((\d+) of (\d+) squares already downloaded\)/.exec(timing ?? '');
  expect(match, timing ?? undefined).not.toBeNull();
  expect(Number(match?.[1])).toBe(Number(match?.[2]));
  expect(Number(match?.[2])).toBeGreaterThan(0);
});

test('rejects invalid inputs without saving them', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await page.getByLabel('Walk time (minutes)').fill('0');
  await expect(page.locator('.walkshed-section .field-error')).toBeVisible();
  await expect(build(page)).toBeDisabled();

  await openDeveloperSettings(page);
  await page.getByRole('button', { name: /Set street source/ }).click();
  await page.getByLabel('Street layer address').fill('http://x/foo');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(LAYER_ADDRESS_ERROR)).toBeVisible();
  const saved = await page.evaluate((key) => localStorage.getItem(key), SOURCE_KEY);
  expect(JSON.parse(saved ?? '{}').url).toBe(server.layerUrl);
});

test('fits a 390 px wide screen', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl, { width: 390, height: 800 });
  await expect(page.getByRole('tab', { name: '2 Create Walksheds' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await build(page).scrollIntoViewIfNeeded();
  await expect(build(page)).toBeVisible();
  await expect(page.locator('#sidebar-content .developer-settings')).toHaveCount(0);
  const overflow = await page
    .locator('.panel')
    .evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(overflow.scroll).toBeLessThanOrEqual(overflow.client);
  await page.screenshot({ path: 'data/staging/prototype/walkshed-narrow.png', fullPage: true });
});

const inspector = (page: Page) => page.locator('.street-inspector');

/**
 * Centres the map on location A at zoom 15 (0.001° is about 45 px east-west) and clicks an
 * offset from the centre until a street card opens. A click during the flight stops it short
 * of the centre and the map exposes no flight-end signal, so each attempt re-centres and waits
 * out the animation.
 */
async function clickStreet(page: Page, dx: number, dy: number) {
  await page.getByRole('tab', { name: '1 Add Stations' }).click();
  await expect(async () => {
    // A missed click clears the selection, which hides Zoom to, so select again each time.
    await page.locator('.location-row').first().click();
    await page.getByRole('button', { name: 'Zoom to' }).click();
    await page.waitForTimeout(3500);
    const box = await page.getByTestId('map').boundingBox();
    if (!box) throw new Error('no map');
    await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
    await expect(inspector(page)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30000 });
}

test('clicking a reachable street shows its details, which stay open for copying', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await builtOne(page);
  await openDebug(page);
  await showStreets(page).check();
  await expect
    .poll(async () => Number(await mapArea(page).getAttribute('data-walkshed-streets')))
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Close Help' }).click();
  // The disconnected footway A snaps to, running east from (-104.9995, 40.0005).
  await clickStreet(page, 24, 10);
  const card = inspector(page);
  await expect(card.getByRole('heading', { level: 2 })).toContainText('Street');
  await expect(card.locator('tr[data-reach="partly"]')).toContainText(
    'The location snapped onto this street.',
  );
  await expect(card.getByRole('row', { name: 'highway footway' })).toBeVisible();
  await expect(card.getByRole('row', { name: 'name (null)' })).toBeVisible();

  // A click on empty map leaves the card in place.
  const map = await page.getByTestId('map').boundingBox();
  if (!map) throw new Error('no map');
  await page.mouse.click(map.x + map.width - 40, map.y + map.height - 60);
  await expect(card).toBeVisible();

  await card.getByRole('button', { name: 'Copy as JSON' }).click();
  await expect(card.getByRole('status')).toHaveText('Details copied.');
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(String(copied.street.objectId)).toBe(await card.getAttribute('data-fsid'));
  expect(copied.walksheds[0]).toMatchObject({ location: A.name, reach: 'partly', snapped: true });
  expect(copied.street.fields.highway).toBe('footway');

  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
});

test('downloaded streets explain why a street was not reached', async ({ page }) => {
  await builtOne(page);
  await openDebug(page);
  await page.getByLabel('Show downloaded streets').check();
  await expect
    .poll(async () => Number(await mapArea(page).getAttribute('data-walkshed-downloaded')))
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Close Help' }).click();
  // The separate diagonal street from (-104.997, 40.000) to (-104.995, 40.002).
  await clickStreet(page, 154, -18);
  await expect(inspector(page).locator('tr[data-reach="not-connected"]')).toContainText(A.name);
});

test('a street can be inspected by object id from the keyboard', async ({ page }) => {
  await builtOne(page);
  await openDebug(page);
  const field = page.getByLabel('Street object id');
  await field.fill('999999');
  await field.press('Enter');
  await expect(inspector(page)).toContainText('No street with object id 999999');
  await openDebug(page);
  await field.fill('1');
  await field.press('Enter');
  await expect(inspector(page)).toBeFocused();
  await expect(inspector(page).getByRole('heading', { level: 2 })).toContainText('Street 1');
  await page.keyboard.press('Escape');
  await expect(inspector(page)).toHaveCount(0);
});

test('geometry review blocks stale exports until the manual warning action updates walksheds', async ({
  page,
}) => {
  await builtOne(page);
  await expect(page.locator('#geometry-results')).toHaveCount(0);
  await exportWalksheds(page).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Export Walksheds' });
  const download = dialog.getByRole('button', { name: 'Download Walksheds' });
  const pending = page.waitForEvent('download');
  await download.click();
  const file = await (await pending).path();
  if (!file) throw new Error('No geometry download');
  const geometry = JSON.parse(await readFile(file, 'utf8'));
  expect(geometry.type).toBe('FeatureCollection');
  expect(geometry.features.length).toBeGreaterThan(0);
  expect(geometry.features[0].properties.name).toBe(A.name);
  expect(
    geometry.features.some((feature: { geometry: { type: string } }) =>
      /Polygon/.test(feature.geometry.type),
    ),
  ).toBe(true);
  await page.keyboard.press('Escape');
  await expect(exportWalksheds(page)).toBeFocused();
  await page.getByLabel('Walk time (minutes)').fill('20');
  await expectGeometryExport(page, false);
  await page.getByRole('tab', { name: '1 Add Stations' }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  const banner = page.locator('.stale-banner');
  await expect(banner).toContainText(
    'Walksheds are out of date. Click Update Walksheds to see new results.',
  );
  const update = banner.getByRole('button', { name: 'Update Walksheds', exact: true });
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(banner).toHaveClass(/stale-banner-above-map/);
  await update.click({ trial: true });
  await page.setViewportSize({ width: 1366, height: 800 });
  await expect(banner).not.toHaveClass(/stale-banner-above-map/);
  await update.press('Enter');
  await expect(page.getByRole('tab', { name: '2 Create Walksheds' })).toBeFocused();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expectGeometryExport(page, true);
  await expect(page.locator('.stale-banner')).toHaveCount(0);
});
