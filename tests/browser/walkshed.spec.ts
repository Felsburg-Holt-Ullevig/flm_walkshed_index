import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { LAYER_ADDRESS_ERROR } from '../../src/adapters/featureserver/layer';
import { type FeatureServer, startFeatureServer } from './featureserver-server';
import { importStation } from './station-fixture';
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
    .locator('#analysis-panel-walksheds')
    .getByRole('button', { name: /Create Walksheds|Update Walksheds/ });
const debug = (page: Page) => page.locator('.dev-settings');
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
  await page.getByRole('checkbox', { name: 'Pedestrian Network', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  for (const seed of seeds) {
    await importStation(page, seed.name, String(seed.lat), String(seed.lng));
  }

  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await expect(
    page.locator('summary:visible').filter({ hasText: /^Optional Settings/ }),
  ).toBeVisible();
  await expect(page.getByLabel('Automatically Update Results')).toHaveCount(0);
  await expect(
    page.locator('summary:visible').filter({ hasText: /^Optional Settings/ }),
  ).toBeVisible();
  await expect(page.locator('#analysis-panel-stations .location-list li')).toHaveCount(
    seeds.length,
  );
}

async function openDeveloperSettings(page: Page) {
  if (!(await debug(page).evaluate((el) => el.hasAttribute('open'))))
    await debug(page).locator('summary').click();
}

async function openDebug(page: Page) {
  await openDeveloperSettings(page);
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
  await expect(status(page)).toHaveText('Built 1 walkshed.');
  await openDebug(page);
  await expect(debug(page).locator('.dev-timing')).toHaveText(/^Last run: \d+\.\d s/);
  await page.screenshot({ path: 'data/staging/prototype/walkshed-desktop.png' });
});

test('invalid drafts preserve the last valid slider, results and geometry export', async ({
  page,
}) => {
  await builtOne(page);
  await page.getByLabel('Walk Time (min)').fill('99');
  await expect(page.getByRole('slider', { name: 'Walking Time Slider' })).toHaveValue('10');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
  await expect(page.locator('.stale-banner')).toHaveCount(0);
  await expect(build(page)).toBeDisabled();
  await page.getByLabel('Walk Time (min)').fill('10');
  await expect(
    page.locator('summary:visible').filter({ hasText: /^Optional Settings/ }),
  ).toBeVisible();
  await page
    .locator('summary:visible')
    .filter({ hasText: /^Optional Settings/ })
    .click();
  await page.getByLabel('Walking Speed (mph)').fill('bad');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
  await expect(page.locator('.stale-banner')).toHaveCount(0);
  await expect(build(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Reset Defaults', exact: true }).click();
  await expect(page.getByLabel('Walking Speed (mph)')).toHaveValue('2.8');
  await expect(page.getByLabel('Walk Time (min)')).toHaveValue('10');
  await expect(page.getByRole('button', { name: 'Continue to Index Analysis' })).toBeEnabled();
});

test('canceling a rerun restores calculated walking settings and eligible geometry', async ({
  page,
}) => {
  await builtOne(page);
  await page.getByLabel('Walk Time (min)').fill('60');
  await build(page).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page)).toHaveText('Walkshed creation canceled.');
  await expect(page.locator('.network-load-status [role="progressbar"]')).toHaveCount(0);
  await expect(page.getByLabel('Walk Time (min)')).toHaveValue('10');
  await expect(page.getByRole('slider', { name: 'Walking Time Slider' })).toHaveValue('10');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
  await expect(page.locator('.stale-banner')).toHaveCount(0);
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('Cancel holds an automatic update until stops or settings change again', async ({ page }) => {
  server = await startFeatureServer({ extraArgs: ['--delay-ms', '1500'] });
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done', { timeout: 15_000 });
  await page.getByRole('tab', { name: '1 Stops' }).click();
  await importStation(page, B.name, String(B.lat), String(B.lng));
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page)).toHaveText('Walkshed creation canceled.');
  // Longer than the automatic-update delay: the cancelled update must not restart.
  await page.waitForTimeout(1500);
  await expect(status(page)).toHaveText('Walkshed creation canceled.');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
  // A later settings change resumes automatic updates.
  await page.getByLabel('Walk Time (min)').fill('12');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2', { timeout: 15_000 });
});

test('initial processing shows status without opening a results panel', async ({ page }) => {
  server = await startFeatureServer({ extraArgs: ['--delay-ms', '1500'] });
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await expect(
    page.getByRole('progressbar', { name: 'Preparing the pedestrian network…' }),
  ).toBeVisible();
  await expect(page.locator('#geometry-results')).toHaveCount(0);
  await expect(exportWalksheds(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page)).toHaveText('Walkshed creation canceled.');
  await expect(page.locator('.network-load-status [role="progressbar"]')).toHaveCount(0);
  await expect(page.getByLabel('Walk Time (min)')).toHaveValue('10');
});

test('adding a station automatically updates the walksheds', async ({ page }) => {
  await builtOne(page);
  await page.getByRole('tab', { name: '1 Stops' }).click();
  await importStation(page, 'New station', '40.001', '-104.999');
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(exportWalksheds(page)).toHaveCount(0);
});

test('map notices stay clear of the legend while panels and viewport shrink', async ({ page }) => {
  await builtOne(page);
  await page.getByLabel('Walk Time (min)').fill('10');
  await page.getByRole('tab', { name: '1 Stops' }).click();
  await page.getByRole('combobox', { name: 'Search Places' }).fill('Boulder');
  await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible();
  await page.getByRole('listbox').getByRole('option').first().click();
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  for (const [width, height] of [
    [1280, 800],
    [1024, 768],
    [390, 844],
    [320, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    // Beside the legend on wider maps; below the legend and Layers column at phone width,
    // where the column leaves too little room beside it.
    await expect
      .poll(async () => {
        const feedback = await page.locator('.map-feedback').boundingBox();
        const legend = await page.locator('.workspace-legend').boundingBox();
        const layers = await page
          .getByRole('button', { name: 'Layers', exact: true })
          .boundingBox();
        return (
          !!feedback &&
          !!legend &&
          !!layers &&
          feedback.height > 0 &&
          (width > 768
            ? feedback.x + feedback.width <= legend.x
            : feedback.y >= layers.y + layers.height)
        );
      })
      .toBe(true);
  }
});

test('reports rejected stops and why', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A, B, R], server.layerUrl);
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(status(page)).toContainText('Check the stops listed below.');
  await openDebug(page);
  const row = debug(page).locator('tbody tr', { hasText: R.name });
  await expect(row).toContainText('No walkable street within 500 ft');
});

test('shows compact warnings and buffer actions for rejected stops', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [R], server.layerUrl);
  await build(page).click();
  const warning = status(page);
  await expect(warning).toContainText('No walksheds were created');
  const rejected = page.getByRole('list', { name: 'Stops without walksheds' });
  await expect(rejected.getByRole('listitem')).toHaveText(/No walkable street within 500 ft/);
  await expect(rejected).toHaveCSS('list-style-type', '""');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const [clear, message] = await Promise.all([
      page.getByRole('button', { name: 'Clear Walksheds', exact: true }).boundingBox(),
      warning.boundingBox(),
    ]);
    if (!clear || !message) throw new Error('Clear Walksheds or its warning is missing');
    expect(message.y + message.height).toBeLessThanOrEqual(clear.y);
    await page.locator('.walkshed.panel-content').screenshot({
      path: `output/dec16-rejected-stop-${width}.png`,
    });
  }
  await rejected.getByRole('button', { name: 'Generate Circular Buffer' }).press('Enter');
  await expect(page.getByRole('dialog', { name: 'Generate Circular Buffer' })).toBeVisible();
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
  await page.getByRole('button', { name: 'Generate Illustrative Buffer', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(page.locator('.workspace-legend')).toContainText(
    'Dashed: illustrative circular buffer',
  );
  const startZoom = Number(await page.getByTestId('map').getAttribute('data-zoom'));
  for (const zoom of [startZoom - 1, startZoom - 2]) {
    await page.getByRole('button', { name: 'Zoom Out', exact: true }).click();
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
  const snap = page.getByRole('checkbox', { name: 'Show Snap Connections' });
  await expect(snap).toBeDisabled();
  await showStreets(page).check();
  await expect(snap).toBeEnabled();
  await expect
    .poll(async () => Number(await mapArea(page).getAttribute('data-walkshed-streets')))
    .toBeGreaterThan(0);
  await showStreets(page).uncheck();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-streets', '0');
  await showStreets(page).check();
  await expect
    .poll(async () => Number(await mapArea(page).getAttribute('data-walkshed-streets')))
    .toBeGreaterThan(0);

  await debug(page).locator('summary').click();
  await page.getByRole('button', { name: 'Clear Walksheds' }).click();
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await openDebug(page);
  await expect(showStreets(page)).toBeChecked();
});

test('a second build without changes reuses the loaded streets', async ({ page }) => {
  await builtOne(page);
  await page.getByRole('button', { name: 'Clear Walksheds' }).click();
  await build(page).click();
  await openDebug(page);
  await expect(debug(page).locator('.dev-timing')).toContainText('Streets already loaded');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
});

test('deleting and undoing a stop updates the results', async ({ page }) => {
  await builtOne(page);
  await page.getByRole('tab', { name: '1 Stops' }).click();
  await page.locator('.location-row').first().click();

  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
  await page.locator('body').press('Control+z');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('clear removes the walksheds', async ({ page }) => {
  await builtOne(page);
  await page.getByRole('button', { name: 'Clear Walksheds', exact: true }).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
  await expect(status(page)).toHaveText('Walksheds cleared.');
});

test('reports an unreachable street server', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await server.stop();
  server = null;
  await build(page).click();
  await expect(status(page)).toContainText('The street service is unavailable.');
  await page.getByRole('button', { name: 'Retry Walksheds' }).press('Enter');
  await expect(page.getByRole('link', { name: /report it to the project team/ })).toBeVisible();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'error');
});

test('explains a failed walkshed request in user-facing terms', async ({ page }) => {
  server = await startFeatureServer({
    extraArgs: ['--fail-on-request', '1', '--fail-mode', 'http500'],
  });
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await expect(status(page)).toContainText(
    'The street service is unavailable. Your stops and previous results are still available.',
  );
  await page.getByRole('button', { name: 'Retry Walksheds' }).press('Enter');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('cancels a slow build', async ({ page }) => {
  server = await startFeatureServer({ extraArgs: ['--delay-ms', '3000'] });
  await open(page, [A], server.layerUrl);
  await build(page).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(status(page)).toHaveText('Walkshed creation canceled.');
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-count', '0');
});

test('background prefetch makes the next build use downloaded squares', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await openDebug(page);
  const squares = debug(page).locator('.dev-squares');
  await expect(squares).toContainText('0 queued', { timeout: 60000 });
  await expect(squares).not.toContainText('0 squares ready');
  await debug(page).locator('summary').click();
  await build(page).click();
  await expect(mapArea(page)).toHaveAttribute('data-walkshed-state', 'done');
  await openDebug(page);
  const timing = await debug(page).locator('.dev-timing').textContent();
  const match = /(\d+) of (\d+) squares already downloaded/.exec(timing ?? '');
  expect(match, timing ?? undefined).not.toBeNull();
  expect(Number(match?.[1])).toBe(Number(match?.[2]));
  expect(Number(match?.[2])).toBeGreaterThan(0);
});

test('rejects invalid inputs without saving them', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl);
  await page.getByLabel('Walk Time (min)').fill('0');
  await expect(page.locator('.walkshed-section .field-error')).toBeVisible();
  await expect(build(page)).toBeDisabled();

  await openDeveloperSettings(page);
  await page.getByRole('button', { name: /Set Street Source/ }).click();
  await page.getByLabel('Street Layer Address').fill('http://x/foo');
  await page
    .locator('form.walkshed-source-form')
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.getByText(LAYER_ADDRESS_ERROR)).toBeVisible();
  const saved = await page.evaluate((key) => localStorage.getItem(key), SOURCE_KEY);
  expect(JSON.parse(saved ?? '{}').url).toBe(server.layerUrl);
});

test('fits a 390 px wide screen', async ({ page }) => {
  server = await startFeatureServer();
  await open(page, [A], server.layerUrl, { width: 390, height: 800 });
  await expect(page.getByRole('tab', { name: '2 Walksheds' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await build(page).scrollIntoViewIfNeeded();
  await expect(build(page)).toBeVisible();
  await expect(page.locator('#panel .dev-settings')).toHaveCount(1);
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
  await page.getByRole('tab', { name: '1 Stops' }).click();
  if (Number(await page.getByTestId('map').getAttribute('data-zoom')) === 16) {
    await page.getByRole('button', { name: 'Zoom Out', exact: true }).click();
    await expect(page.getByTestId('map')).toHaveAttribute('data-zoom', '15.00');
  }
  await expect(async () => {
    // A missed click clears the selection, which hides Zoom to, so select again each time.
    await page.locator('.location-row').first().click();
    await page
      .locator('.location-list li[data-selected=true]:visible')
      .getByRole('button', { name: /^Actions for / })
      .click();
    await page.getByRole('button', { name: 'Zoom To' }).click();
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
  await debug(page).locator('summary').click();
  // The disconnected footway A snaps to, running east from (-104.9995, 40.0005).
  await clickStreet(page, 24, 10);
  const card = inspector(page);
  await expect(card.getByRole('heading', { level: 2 })).toContainText('Street');
  await expect(card.locator('tr[data-reach="partly"]')).toContainText(
    'The stop snapped onto this street.',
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
  await debug(page).locator('summary').click();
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

test('available walkshed geometry can be downloaded from Export Results', async ({ page }) => {
  await builtOne(page);
  await expect(exportWalksheds(page)).toHaveCount(0);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  const button = page.getByRole('button', { name: 'Export Results', exact: true });
  await expect(button).toBeEnabled();
  await button.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Export Results' });
  const pdf = dialog.getByRole('checkbox', { name: 'PDF (.pdf)', exact: true });
  await expect(pdf).toBeDisabled();
  await expect(pdf).toHaveAccessibleDescription('PDF export is unavailable.');
  await dialog.getByRole('checkbox', { name: 'Excel (.xlsx)' }).uncheck();
  await dialog.getByRole('checkbox', { name: 'GeoJSON (.geojson)' }).check();
  const pending = page.waitForEvent('download');
  await dialog.getByRole('button', { name: /^Download Results/ }).click();
  const file = await (await pending).path();
  if (!file) throw new Error('No geometry download');
  const geometry = JSON.parse(await readFile(file, 'utf8'));
  expect(geometry.type).toBe('FeatureCollection');
  expect(
    geometry.features.some(
      (feature: { geometry: { type: string }; properties: { name: string } }) =>
        /Polygon/.test(feature.geometry.type) && feature.properties.name === A.name,
    ),
  ).toBe(true);
});
