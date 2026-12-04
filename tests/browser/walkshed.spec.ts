import { expect, type Page, test } from '@playwright/test';
import { LAYER_ADDRESS_ERROR } from '../../src/adapters/featureserver/layer';
import { type FeatureServer, startFeatureServer } from './featureserver-server';
import { stubServices } from './stubs';

const LOCATIONS_KEY = 'flm-walkshed-index:locations';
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
const build = (page: Page) => page.getByRole('button', { name: 'Build walksheds' });
const debug = (page: Page) => page.locator('.walkshed-debug');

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
    ([locationsKey, sourceKey, locations, url]) => {
      localStorage.clear();
      localStorage.setItem(
        locationsKey,
        JSON.stringify({ version: 1, locations, nextNumber: locations.length + 1 }),
      );
      if (url) localStorage.setItem(sourceKey, JSON.stringify({ version: 1, url }));
    },
    [LOCATIONS_KEY, SOURCE_KEY, seeds, source] as const,
  );
  await page.reload();
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  await expect(page.locator('.location-list li')).toHaveCount(seeds.length);
}

async function openDebug(page: Page) {
  await debug(page).locator('summary').click();
}

const showStreets = (page: Page) => page.getByLabel('Show reachable streets');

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

  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expect(showStreets(page)).toBeChecked();
});

test('a second build without changes reuses the loaded streets', async ({ page }) => {
  await builtOne(page);
  await build(page).click();
  await expect(debug(page).locator('p').nth(0)).toContainText('streets already loaded');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
});

test('editing, deleting and undoing a location updates the results', async ({ page }) => {
  await builtOne(page);
  await page.locator('.location-row').first().click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const lat = page.getByLabel('Latitude');
  await lat.fill(String(A.lat + 0.0001));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Out of date — build again.')).toBeVisible();

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('clear removes the walksheds', async ({ page }) => {
  await builtOne(page);
  await page.locator('.walkshed').getByRole('button', { name: 'Clear', exact: true }).click();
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
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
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
  await expect(page.locator('.walkshed .field-error')).toBeVisible();
  await expect(build(page)).toBeDisabled();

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
  await page.locator('.walkshed-section > summary').click();
  await expect(page.locator('.walkshed-section')).toHaveAttribute('open', '');
  await build(page).scrollIntoViewIfNeeded();
  await expect(build(page)).toBeVisible();
  await debug(page).scrollIntoViewIfNeeded();
  const overflow = await page
    .locator('.panel')
    .evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(overflow.scroll).toBeLessThanOrEqual(overflow.client);
  await page.screenshot({ path: 'data/staging/prototype/walkshed-narrow.png', fullPage: true });
});
