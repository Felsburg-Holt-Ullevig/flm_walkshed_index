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
const A: Seed = { id: 'loc-a', name: 'Point A', lng: -104.9993, lat: 40.0007 };
const B: Seed = { id: 'loc-b', name: 'Point B', lng: -108.4995, lat: 39.0605 };
const R: Seed = { id: 'loc-r', name: 'Point R', lng: -104.99, lat: 40.01 };

const mapArea = (page: Page) => page.locator('.map-area');
const status = (page: Page) => page.locator('.walkshed-status');
const build = (page: Page) => page.getByRole('button', { name: /^(Generate|Update) Walksheds$/ });
const debug = (page: Page) => page.locator('.dev-settings');
const drawer = (page: Page) => page.locator('.drawer');
const resultsToggle = (page: Page) =>
  drawer(page).getByRole('button', { name: 'Results', exact: true });
const resultsRegion = (page: Page) => drawer(page).getByRole('region', { name: 'Results table' });
const resultsTable = (page: Page) =>
  resultsRegion(page).getByRole('table', { name: 'Walkshed results by point' });
const pointRows = (page: Page) => resultsTable(page).locator('tbody tr');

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
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready', { timeout: 15_000 });
  await expect(page.locator('.location-list li')).toHaveCount(seeds.length);
}

async function openDebug(page: Page) {
  await debug(page).locator('summary').click();
}

test('saves only the street layer address when a token is entered', async ({ page }) => {
  const layer = 'https://streets.example.test/arcgis/rest/services/test/FeatureServer/0';
  const token = 'synthetic-test-token';
  await open(page, [], null, { width: 390, height: 800 });
  await openDebug(page);
  await page.getByRole('button', { name: 'Set Street Source…' }).click();
  await page.getByLabel('Street Layer Address').fill(layer);
  const field = page.getByLabel('ArcGIS Access Token (optional)');
  await field.fill(token);
  await field.press('Enter');
  await expect(field).toHaveCount(0);
  const saved = await page.evaluate(
    (key) => ({
      source: localStorage.getItem(key),
      local: JSON.stringify(localStorage),
      session: JSON.stringify(sessionStorage),
    }),
    SOURCE_KEY,
  );
  expect(saved.source).toBe(JSON.stringify({ version: 1, url: layer }));
  expect(saved.local).not.toContain(token);
  expect(saved.session).not.toContain(token);
  await page.reload();
  await openDebug(page);
  await page.getByRole('button', { name: 'Set Street Source…' }).click();
  await expect(page.getByLabel('Street Layer Address')).toHaveValue(layer);
  await expect(field).toHaveValue('');
  await page.screenshot({ path: 'data/staging/prototype/street-source-390.png', fullPage: true });
});

const showStreets = (page: Page) => page.getByLabel('Show Reachable Streets');

async function builtOne(page: Page) {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
}

test('builds a walkshed for one location', async ({ page }) => {
  await builtOne(page);
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
  await expect(status(page)).toHaveText('Generated 1 walkshed.');
  await openDebug(page);
  await expect(debug(page).locator('.dev-timing')).toHaveText(/^Last run: \d+\.\d s/);
  await page.screenshot({ path: 'data/staging/prototype/walkshed-desktop.png' });
});

test('reports rejected locations and why', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A, B, R], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(status(page)).toContainText('1 point rejected');
  await openDebug(page);
  const row = debug(page).locator('tbody tr', { hasText: R.name });
  await expect(row).toContainText('No walkable street within 500 ft');
  const results = debug(page).getByRole('table', { name: 'Point Results' });
  await expect(results.getByRole('rowheader', { name: A.name })).toBeVisible();
  await results.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'data/staging/prototype/dev-results-desktop.png' });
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

test('shows snap connections only for current off-network points with reachable streets visible', async ({
  page,
}) => {
  server = await startFeatureServer();
  const onNode = { id: 'loc-node', name: 'On node', lng: -105, lat: 40 };
  const offNetwork = { ...A, lng: -105.0013 };
  await open(page, [offNetwork, onNode, R], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2');
  await openDebug(page);
  const toggle = page.getByRole('checkbox', { name: 'Show Snap Connections' });
  const count = 'data-walkshed-snap-connections';
  await expect(toggle).toBeDisabled();
  await expect(toggle).not.toBeChecked();
  await showStreets(page).check();
  await expect(mapArea(page)).toHaveAttribute(count, '0');
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(mapArea(page)).toHaveAttribute(count, '1');
  await showStreets(page).uncheck();
  await expect(toggle).toBeDisabled();
  await expect(mapArea(page)).toHaveAttribute(count, '0');
  await showStreets(page).check();
  await expect(toggle).toBeChecked();
  await expect(mapArea(page)).toHaveAttribute(count, '1');
  await page.screenshot({ path: 'data/staging/prototype/snap-connections-desktop.png' });

  await page.getByRole('button', { name: 'Actions for Point A' }).click();
  await page.getByRole('menuitem', { name: 'Edit Coordinates' }).click();
  await page.getByLabel('Latitude').fill(String(A.lat + 0.00005));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute(count, '0');
  await mapArea(page).getByRole('button', { name: 'Update Walksheds' }).click();
  await expect(mapArea(page)).toHaveAttribute(count, '1');

  await page.setViewportSize({ width: 390, height: 800 });
  await toggle.scrollIntoViewIfNeeded();
  await expect(toggle).toBeInViewport();
  await expect(mapArea(page)).toHaveAttribute(count, '1');
  await page.screenshot({ path: 'data/staging/prototype/snap-connections-narrow.png' });
});

test('a second build without changes reuses the loaded streets', async ({ page }) => {
  await builtOne(page);
  await build(page).click();
  await expect(debug(page).locator('.dev-timing')).toContainText('Streets already loaded');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
});

test('editing, deleting and undoing a location updates the results', async ({ page }) => {
  await builtOne(page);
  await page
    .getByRole('button', { name: /^Actions for/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Edit Coordinates', exact: true }).click();
  const lat = page.getByLabel('Latitude');
  await lat.fill(String(A.lat + 0.0001));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const notice = mapArea(page).getByText('Walksheds need updating.');
  await expect(notice).toBeVisible();
  const step = page.getByRole('button', { name: /Create Walksheds/ });
  await step.click();
  await expect(step).toContainText('15 min · 2.8 mph');
  await expect(step).not.toContainText('Out of Date');
  const layers = page.getByRole('button', { name: 'Map Layers' });
  await layers.click();
  const walksheds = page.getByRole('checkbox', { name: 'Walksheds', exact: true });
  await walksheds.uncheck();
  await expect(notice).toHaveCount(0);
  await walksheds.check();
  await expect(notice).toBeVisible();
  await layers.click();
  const update = mapArea(page).getByRole('button', { name: 'Update Walksheds', exact: true });
  const desktop = page.viewportSize();
  if (!desktop) throw new Error('Expected a desktop viewport');
  await page.setViewportSize({ width: 390, height: desktop.height });
  await expect(update).toBeInViewport();
  await page.setViewportSize(desktop);
  await update.press('Enter');
  await expect(notice).toHaveCount(0);

  await page
    .getByRole('button', { name: /^Actions for/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Delete Point', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
  await mapArea(page).getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('restoring walk time and speed makes the last walksheds current again', async ({ page }) => {
  await builtOne(page);
  await resultsToggle(page).click();
  const notice = mapArea(page).getByText('Walksheds need updating.');
  const advanced = page.getByRole('button', { name: 'Show Advanced Settings' });
  await advanced.press('Enter');
  const hideAdvanced = page.getByRole('button', { name: 'Hide Advanced Settings' });
  await expect(hideAdvanced).toBeFocused();
  await expect(hideAdvanced).toHaveAttribute('aria-expanded', 'true');

  for (const [field, changed, restored] of [
    [page.getByRole('textbox', { name: 'Walk Time' }), '20', '15'],
    [page.getByRole('textbox', { name: 'Walking Speed (mph)' }), '3.1', '2.80'],
  ] as const) {
    await field.fill(changed);
    await expect(notice).toBeVisible();
    await expect(pointRows(page).first()).toContainText('Out of date');
    await field.fill(restored);
    await expect(notice).toHaveCount(0);
    await expect(pointRows(page).first()).toContainText('Generated');
  }
  await hideAdvanced.press('Space');
  await expect(advanced).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('textbox', { name: 'Walking Speed (mph)' })).toBeHidden();
});

test('reports an unreachable street server', async ({ page }) => {
  server = await startFeatureServer();
  const unreachableUrl = server.layerUrl;
  // Stop before opening the app so background prefetch cannot cache the fixture.
  await server.stop();
  server = null;
  await open(page, [A], unreachableUrl);
  await build(page).click();
  await expect(status(page)).toContainText('could not reach');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'error');
});

test('reports an HTTP failure from the street server', async ({ page }) => {
  server = await startFeatureServer();
  await page.route('**/FeatureServer/0/query?**', (route) =>
    route.fulfill({ status: 500, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' }),
  );
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await expect(status(page)).toContainText('returned HTTP 500');
});

test('cancels a slow build', async ({ page }) => {
  server = await startFeatureServer({ extraArgs: ['--delay-ms', '3000'] });
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page)).toHaveText('Walkshed generation cancelled.');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
});

test('background prefetch makes the next build use downloaded squares', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await openDebug(page);
  const squares = debug(page).locator('.dev-squares');
  await expect(squares).toContainText('0 queued', { timeout: 60000 });
  await expect(squares).not.toContainText('0 squares ready');
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  const timing = await debug(page).locator('.dev-timing').textContent();
  const match = /(\d+) of (\d+) squares already downloaded/.exec(timing ?? '');
  expect(match, timing ?? undefined).not.toBeNull();
  expect(Number(match?.[1])).toBe(Number(match?.[2]));
  expect(Number(match?.[2])).toBeGreaterThan(0);
  // Every square came from the background, so the session line counts them.
  await expect(debug(page).locator('.dev-usage')).toContainText(
    /^Street source this session: \d+ requests?, [\d.]+ (B|KB|MB) received \(uncompressed\), /,
  );
  await expect(debug(page).locator('.dev-source-details')).toContainText(
    'This run: 0 B received (uncompressed)',
  );
});

test('rejects invalid inputs without saving them', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  const walkTime = page.getByRole('textbox', { name: 'Walk Time' });
  await walkTime.fill('');
  await walkTime.pressSequentially('159');
  await expect(walkTime).toHaveValue('15');
  await walkTime.fill('0');
  await expect(page.locator('.walkshed .field-error')).toBeVisible();
  await expect(build(page)).toBeDisabled();

  await debug(page).locator('summary').click();
  await page.getByRole('button', { name: /Set Street Source/ }).click();
  await page.getByLabel('Street Layer Address').fill('http://x/foo');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(LAYER_ADDRESS_ERROR)).toBeVisible();
  await expect(page.getByLabel('Street Layer Address')).toBeFocused();
  await expect(page.getByLabel('Street Layer Address')).toHaveAttribute('aria-invalid', 'true');
  await page.screenshot({ path: 'data/staging/prototype/street-source-desktop.png' });
  const saved = await page.evaluate((key) => localStorage.getItem(key), SOURCE_KEY);
  expect(JSON.parse(saved ?? '{}').url).toBe(server.layerUrl);
});

test('fits a 390 px wide screen', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl, { width: 390, height: 800 });
  await page.getByRole('button', { name: /Create Walksheds/ }).click();
  await expect(page.getByRole('button', { name: /Create Walksheds/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await build(page).scrollIntoViewIfNeeded();
  await expect(build(page)).toBeVisible();
  await build(page).click();
  await expect(status(page)).toHaveText('Generated 1 walkshed.');
  await debug(page).locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(debug(page).getByRole('table', { name: 'Point Results' })).toBeVisible();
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
  await expect(async () => {
    // A missed click clears the selection, which hides Zoom to, so select again each time.
    await page.locator('.location-row').first().click();
    await page
      .getByRole('button', { name: /^Actions for/ })
      .first()
      .click();
    await page.getByRole('menuitem', { name: 'Zoom To' }).click();
    await page.waitForTimeout(1200);
    const zoom = Number(await page.getByTestId('map').getAttribute('data-zoom'));
    if (zoom > 15.5) {
      await page.getByRole('button', { name: 'Zoom Out' }).click();
      await expect(page.getByTestId('map')).toHaveAttribute('data-zoom', '15.00');
    }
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
  // The disconnected footway A snaps to, running east from (-104.9995, 40.0005).
  await clickStreet(page, 24, 10);
  const card = inspector(page);
  await expect(card.getByRole('heading', { level: 2 })).toContainText('Street');
  await expect(card.locator('tr[data-reach="partly"]')).toContainText(
    'The point snapped onto this street.',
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
  await page.getByLabel('Show Downloaded Streets').check();
  await expect
    .poll(async () => Number(await mapArea(page).getAttribute('data-walkshed-downloaded')))
    .toBeGreaterThan(0);
  // The separate diagonal street from (-104.997, 40.000) to (-104.995, 40.002).
  await clickStreet(page, 154, -18);
  await expect(inspector(page).locator('tr[data-reach="not-connected"]')).toContainText(A.name);
});

test('a street can be inspected by object id from the keyboard', async ({ page }) => {
  await builtOne(page);
  await openDebug(page);
  const field = page.getByLabel('Street Object ID');
  await field.fill('999999');
  await field.press('Enter');
  await expect(inspector(page)).toContainText('No street with object id 999999');
  await field.fill('1');
  await field.press('Enter');
  await expect(inspector(page)).toBeFocused();
  await expect(inspector(page).getByRole('heading', { level: 2 })).toContainText('Street 1');
  await page.keyboard.press('Escape');
  await expect(inspector(page)).toHaveCount(0);
});

test('captures the laptop workspace with stale walksheds and open controls', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A, { ...B, lng: -104.997, lat: 40.0008 }, R], server.layerUrl, {
    width: 1280,
    height: 800,
  });
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await page.getByRole('textbox', { name: 'Walk Time' }).fill('16');
  await expect(mapArea(page).getByText('Walksheds need updating.')).toBeVisible();
  await page.getByRole('button', { name: 'Coordinates', exact: true }).click();
  const form = page.locator('#add-by-coordinates');
  await form.getByLabel('Latitude').fill('39.75');
  await form.getByLabel('Longitude').fill('105.012');
  await form.getByRole('button', { name: 'Add Point', exact: true }).click();
  await expect(form.getByLabel('Longitude')).toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Map Layers' }).click();
  await page.screenshot({ path: 'data/staging/prototype/workspace-1280.png' });
});

test("results drawer lists each point's walkshed status", async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A, R], server.layerUrl);
  await expect(drawer(page).getByRole('heading', { name: 'Results' })).toBeVisible();
  await expect(drawer(page)).toContainText('Appear here after you generate walksheds.');
  await expect(resultsToggle(page)).toHaveCount(0);

  await build(page).click();
  await expect(status(page)).toContainText('1 point rejected; see Results.');
  await expect(resultsToggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(resultsTable(page)).toBeHidden();
  await resultsToggle(page).click();
  await expect(pointRows(page)).toHaveCount(2);
  await expect(pointRows(page).filter({ hasText: A.name })).toContainText('Generated');
  await expect(pointRows(page).filter({ hasText: R.name })).toContainText(
    'Rejected: No walkable street within 500 ft',
  );
});

test('results table selection follows the map and list', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A, R], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await resultsToggle(page).click();
  const tableA = resultsTable(page).getByRole('button', { name: A.name });
  const tableR = resultsTable(page).getByRole('button', { name: R.name });
  const list = page.locator('.location-list');
  await tableA.click();
  await expect(list.getByRole('button', { name: A.name, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(tableA).toHaveAttribute('aria-pressed', 'true');
  await list.getByRole('button', { name: R.name, exact: true }).click();
  await expect(tableR).toHaveAttribute('aria-pressed', 'true');
  await expect(tableA).toHaveAttribute('aria-pressed', 'false');
  await tableR.click();
  await expect(tableR).toHaveAttribute('aria-pressed', 'false');
  await expect(list.getByRole('button', { name: R.name, exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('results table sorts from the keyboard', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [R, A], server.layerUrl);
  await build(page).click();
  const toggle = resultsToggle(page);
  await toggle.press('Enter');
  const table = resultsTable(page);
  const point = table.getByRole('columnheader', { name: 'Point' });
  const number = table.getByRole('columnheader', { name: 'No.' });
  await expect(number).toHaveAttribute('aria-sort', 'ascending');
  await expect(pointRows(page).getByRole('button')).toHaveText([R.name, A.name]);
  await page.keyboard.press('Tab');
  await expect(resultsRegion(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(number.getByRole('button')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(point.getByRole('button')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(point).toHaveAttribute('aria-sort', 'ascending');
  await expect(number).toHaveAttribute('aria-sort', 'none');
  await expect(pointRows(page).getByRole('button')).toHaveText([A.name, R.name]);
  await page.keyboard.press('Enter');
  await expect(point).toHaveAttribute('aria-sort', 'descending');
  await expect(pointRows(page).getByRole('button')).toHaveText([R.name, A.name]);
  const walkshed = table.getByRole('columnheader', { name: 'Walkshed' });
  await walkshed.getByRole('button').click();
  await expect(walkshed).toHaveAttribute('aria-sort', 'ascending');
  await expect(pointRows(page).getByRole('button')).toHaveText([A.name, R.name]);
});

test('moving a point marks its row out of date', async ({ page }) => {
  await builtOne(page);
  await resultsToggle(page).click();
  await expect(pointRows(page)).toContainText('Generated');
  await page.getByRole('button', { name: 'Actions for Point A' }).click();
  await page.getByRole('menuitem', { name: 'Edit Coordinates', exact: true }).click();
  await page.getByLabel('Latitude').fill(String(A.lat + 0.0001));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(pointRows(page)).toContainText('Out of date');
  await page.getByRole('button', { name: 'Coordinates', exact: true }).click();
  await page.getByLabel('Latitude').fill('40.1');
  await page.getByLabel('Longitude').fill('-105.1');
  await page.getByRole('button', { name: 'Add Point', exact: true }).click();
  await expect(pointRows(page)).toHaveCount(2);
  await expect(pointRows(page).last()).toContainText('Not generated');
});

test('drags the desktop Results drawer from closed and resets to six rows', async ({ page }) => {
  server = await startFeatureServer();
  const locations = Array.from({ length: 8 }, (_, index) => ({
    ...A,
    id: `point-${index}`,
    name: `Point ${index + 1}`,
    lng: A.lng + index * 0.00001,
  }));
  await open(page, locations, server.layerUrl, { width: 1440, height: 900 });
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');

  const toggle = resultsToggle(page);
  const bar = page.getByRole('separator', { name: 'Resize Results drawer' });
  const panel = page.locator('#drawer-panel');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(bar).toHaveAttribute('aria-valuenow', '0');
  const bounds = await bar.boundingBox();
  if (!bounds) throw new Error('Results resize bar is missing');
  expect(bounds.width).toBe((await drawer(page).boundingBox())?.width);
  const x = bounds.x + 24;
  const y = bounds.y + bounds.height - 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 30);
  await expect(panel).toHaveCSS('height', '30px');
  await page.mouse.move(x, y - 180);
  await expect(panel).toHaveCSS('height', '180px');
  await page.mouse.move(x, y);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.mouse.move(x, y - 180);
  await page.mouse.up();
  await expect(panel).toHaveCSS('height', '180px');
  await expect(bar).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(panel).toHaveCSS('height', '170px');
  await page.keyboard.press('Home');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowUp');
  await expect(panel).toHaveCSS('height', '10px');
  await page.keyboard.press('End');
  const max = await bar.getAttribute('aria-valuemax');
  await expect(panel).toHaveCSS('height', `${max}px`);

  await bar.dblclick();
  await expect(drawer(page)).not.toHaveAttribute('data-resized');
  const preview = resultsRegion(page);
  const sixRowHeight = await resultsTable(page).evaluate((table: HTMLTableElement) => {
    const header = table.tHead?.getBoundingClientRect().height ?? 0;
    return Array.from(table.tBodies[0]?.rows ?? [])
      .slice(0, 6)
      .reduce((height, row) => height + row.getBoundingClientRect().height, header);
  });
  await expect(preview).toHaveCSS('height', `${Math.ceil(sixRowHeight)}px`);
  await expect(pointRows(page)).toHaveCount(8);
  await preview.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect.poll(() => preview.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await toggle.click();
  await expect(bar).toBeVisible();
  await toggle.click();
  await expect(preview).toHaveCSS('height', `${Math.ceil(sixRowHeight)}px`);
  await expect.poll(() => preview.evaluate((element) => element.scrollTop)).toBe(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(bar).toBeHidden();
  await expect(preview).toBeVisible();
});

test('results drawer follows the sidebar and contains narrow table overflow', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A, R], server.layerUrl, { width: 390, height: 844 });
  await page.getByRole('button', { name: /^Create Walksheds/ }).click();
  await build(page).click();
  await resultsToggle(page).click();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const drawerBounds = await drawer(page).boundingBox();
    const sidebarBounds = await page.locator('.panel').boundingBox();
    expect(drawerBounds?.y ?? 0).toBeGreaterThanOrEqual(
      (sidebarBounds?.y ?? 0) + (sidebarBounds?.height ?? 0) - 1,
    );
    const region = resultsRegion(page);
    await region.focus();
    expect(await region.evaluate((element) => element.scrollWidth)).toBeGreaterThan(
      await region.evaluate((element) => element.clientWidth),
    );
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

const indexStep = (page: Page) => page.locator('.step[aria-labelledby="step-index-heading"]');
const sampleCheckbox = (page: Page) =>
  page.getByRole('checkbox', { name: 'Use Sample Index Values' });
const runIndex = (page: Page) =>
  indexStep(page).getByRole('button', { name: /^(Run|Update) Index$/ });
const indexTable = (page: Page) =>
  resultsRegion(page).getByRole('table', { name: /^Walkshed and sample index results by point/ });

async function enableSampleIndex(page: Page) {
  await openDebug(page);
  await sampleCheckbox(page).check();
}

test('index step is inactive until sample values are enabled', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [R], server.layerUrl);
  await expect(indexStep(page).getByRole('heading')).toHaveText(
    'Run Index Analysis (not yet available)',
  );
  await expect(runIndex(page)).toHaveCount(0);
  await enableSampleIndex(page);
  await expect(runIndex(page)).toBeDisabled();
  await expect(runIndex(page)).toHaveAccessibleDescription('Generate walksheds first.');
  await build(page).click();
  await expect(runIndex(page)).toHaveAccessibleDescription('No point has a walkshed.');
  await expect(runIndex(page)).toBeDisabled();
  await resultsToggle(page).click();
  await expect(resultsTable(page).getByRole('columnheader')).toHaveCount(3);
});

test('runs the sample index after walksheds and fills the table', async ({ page }) => {
  server = await startFeatureServer();
  const onNode = { id: 'loc-node', name: 'On node', lng: -105, lat: 40 };
  await open(page, [A, onNode, R], server.layerUrl);
  await enableSampleIndex(page);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(resultsToggle(page)).toHaveAttribute('aria-expanded', 'false');
  await runIndex(page).click();
  await expect(resultsToggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(indexStep(page).getByRole('status')).toHaveText(
    'Sample index values calculated for 2 points.',
  );
  const table = indexTable(page);
  await expect(table.getByRole('columnheader')).toHaveText([
    'No. ▲',
    'Point',
    'Walkshed',
    'Rank',
    'Overall (Sample)',
    'Sub-index 1 (Sample)',
    'Sub-index 2 (Sample)',
    'Sub-index 3 (Sample)',
  ]);
  const rows = table.locator('tbody tr');
  const values = await rows.allTextContents();
  expect(values).toHaveLength(3);
  for (const row of await rows.all()) {
    for (const cell of (await row.getByRole('cell').all()).slice(4)) {
      await expect(cell).toHaveText(/^(?:100|[1-9]?[0-9]|—)$/);
    }
  }
  const overall = table.getByRole('columnheader', { name: 'Overall (Sample)' });
  await overall.getByRole('button').click();
  await expect(overall).toHaveAttribute('aria-sort', 'descending');
  await expect(rows.first().getByRole('cell').nth(3)).toHaveText('1');
  await expect(rows.first().getByRole('cell').nth(4)).toHaveText('100');
  await expect(rows.last().getByRole('cell').nth(4)).toHaveText('—');
  await overall.getByRole('button').click();
  await expect(rows.first().getByRole('cell').nth(4)).toHaveText('0');
  await expect(rows.last().getByRole('cell').nth(4)).toHaveText('—');
  await expect(drawer(page)).toContainText('Sample index values shown; not a scoring method.');

  await page.reload();
  await openDebug(page);
  await expect(sampleCheckbox(page)).not.toBeChecked();
  await expect(runIndex(page)).toHaveCount(0);
  await sampleCheckbox(page).check();
  await build(page).click();
  await runIndex(page).click();
  expect(await rows.allTextContents()).toEqual(values);
});

test('moving a point makes the index out of date until the index is updated', async ({ page }) => {
  await builtOne(page);
  await enableSampleIndex(page);
  await runIndex(page).click();
  await page.getByRole('button', { name: 'Actions for Point A' }).click();
  await page.getByRole('menuitem', { name: 'Edit Coordinates', exact: true }).click();
  await page.getByLabel('Latitude').fill(String(A.lat + 0.0001));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(indexStep(page).getByText('Out of Date', { exact: true })).toBeVisible();
  await expect(runIndex(page)).toHaveText('Update Index');
  await expect(runIndex(page)).toBeDisabled();
  await expect(runIndex(page)).toHaveAccessibleDescription('Update walksheds first.');
  await expect(indexTable(page).locator('caption')).toContainText('(out of date)');
  const cell = indexTable(page).getByRole('cell').nth(4);
  const muted = await cell.evaluate((element) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-text-muted)';
    element.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  await expect(cell).toHaveCSS('color', muted);
  await expect(drawer(page)).toContainText('Sample index values are out of date.');
  await page
    .getByRole('complementary', { name: 'Analysis Steps' })
    .getByRole('button', { name: 'Update Walksheds' })
    .click();
  await expect(runIndex(page)).toBeEnabled();
  await expect(runIndex(page)).toHaveText('Update Index');
  await runIndex(page).click();
  await expect(indexTable(page).locator('caption')).not.toContainText('(out of date)');
  await expect(drawer(page)).toContainText('Sample index values shown; not a scoring method.');
});

test('Clear All removes points and both sets of results and Undo restores points only', async ({
  page,
}) => {
  await builtOne(page);
  await enableSampleIndex(page);
  await runIndex(page).click();
  await expect(indexTable(page)).toBeVisible();
  const clear = page.getByRole('button', { name: 'Clear All', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Clear All?' });
  await clear.click();
  await expect(dialog).toContainText('all points, walksheds, and index results');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(indexTable(page)).toBeVisible();

  await clear.click();
  await dialog.getByRole('button', { name: 'Clear All', exact: true }).click();
  await expect(page.locator('.point-row')).toHaveCount(0);
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
  await expect(indexTable(page)).toHaveCount(0);
  await expect(resultsToggle(page)).toHaveCount(0);
  await expect(drawer(page)).toContainText('Appear here after you generate walksheds.');

  await mapArea(page).getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.point-row')).toHaveCount(1);
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
  await expect(indexTable(page)).toHaveCount(0);
  await build(page).click();
  await expect(resultsToggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(runIndex(page)).toBeEnabled();
  await expect(drawer(page)).not.toContainText('Sample index');
});

test('turning sample values off restores the inactive step', async ({ page }) => {
  await builtOne(page);
  await enableSampleIndex(page);
  await runIndex(page).click();
  await sampleCheckbox(page).uncheck();
  await expect(indexStep(page).getByRole('heading')).toHaveText(
    'Run Index Analysis (not yet available)',
  );
  await expect(resultsTable(page).getByRole('columnheader')).toHaveCount(3);
  await expect(drawer(page)).not.toContainText('Sample index');
  await sampleCheckbox(page).check();
  await expect(runIndex(page)).toBeEnabled();
  await expect(indexTable(page)).toHaveCount(0);
});

test('enables and runs the sample index by keyboard', async ({ page }) => {
  await builtOne(page);
  await debug(page).locator('summary').focus();
  await page.keyboard.press('Enter');
  const checkbox = sampleCheckbox(page);
  for (let step = 0; step < 12; step++) {
    await page.keyboard.press('Tab');
    if (await checkbox.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(checkbox).toBeFocused();
  await page.keyboard.press('Space');
  await expect(checkbox).toBeChecked();
  const run = runIndex(page);
  for (let step = 0; step < 12; step++) {
    await page.keyboard.press('Shift+Tab');
    if (await run.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(run).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(indexTable(page)).toBeVisible();
  await expect(run).toBeFocused();
  await expect(
    page.getByRole('status').filter({ hasText: 'Sample index values calculated' }),
  ).toHaveText('Sample index values calculated for 1 point.');
});
