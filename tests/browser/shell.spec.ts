import { expect, type Page, test } from '@playwright/test';

import { stubServices, VECTOR_HOST } from './stubs';

const mapArea = (page: Page) => page.locator('.map-area');
const status = (page: Page) => page.locator('.map-area').getByRole('status');

test('walking legend identifies green trails and follows basemap visibility', async ({ page }) => {
  await stubServices(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      'flm-walkshed-index:walkshed-source',
      JSON.stringify({
        version: 1,
        url: 'http://127.0.0.1:8086/arcgis/rest/services/fixture/FeatureServer/0',
      }),
    ),
  );
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  const legend = page.locator('.workspace-legend');
  await expect(legend.getByRole('heading', { name: 'Legend' })).toBeVisible();
  const layers = page.getByRole('button', { name: 'Layers', exact: true });
  const before = await legend.boundingBox();
  expect(before?.width).toBe((await layers.boundingBox())?.width);
  await layers.click();
  await expect(layers).toHaveAttribute('aria-expanded', 'true');
  // The legend stays in place above Layers; the layer options open below the button.
  expect((await legend.boundingBox())?.y).toBeCloseTo(before?.y ?? Number.NaN, 0);
  await layers.click();
  await expect(legend.locator(':scope > div > p')).toHaveText([
    'Stop',
    'Walkshed',
    'Pedestrian Network',
    'Trails',
  ]);
  await expect(legend.getByText('Selected station', { exact: true })).toHaveCount(0);
  await legend.screenshot({ path: 'output/legend-order-desktop.png' });
  await expect(legend.getByText('Trails', { exact: true })).toBeVisible();
  await expect(legend.locator('.legend-trail')).toHaveCSS('background-color', 'rgb(129, 149, 123)');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(legend.getByText('Trails', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const basemap = page.getByRole('checkbox', { name: 'Basemap', exact: true });
  await basemap.uncheck();
  await expect(legend.locator('.legend-trail')).toHaveCount(0);
  await basemap.check();
  await expect(legend.getByText('Trails', { exact: true })).toBeVisible();
});

test('shows the shell with the Walking focus basemap and no style switcher', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requested = await stubServices(page);
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'First/Last Mile Walkshed Index',
  );
  await expect(page.getByRole('group', { name: 'Basemap style' })).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /Walkshed labels/ })).toHaveCount(0);
  const logo = page.getByRole('img', { name: 'Colorado Department of Transportation' });
  await expect(logo).toBeVisible();
  await expect
    .poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(3044);
  await expect(
    page.locator('#sidebar-content').getByText(/Developer Settings|^Build /),
  ).toHaveCount(0);
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'oit-vector-walking');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  await expect(status(page)).toHaveText('Walking focus background map loaded.');
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
  // Local place-label credits appear when those scale-dependent layers are visible.
  await page.getByRole('combobox', { name: 'Search Places' }).fill('Golden');
  await expect(page.getByRole('listbox').getByRole('option').first()).toContainText('Golden');
  await page.getByRole('listbox').getByRole('option').first().click();
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('U.S. Census Bureau');
  expect(new Set(requested)).toEqual(new Set([VECTOR_HOST]));
  expect(errors).toEqual([]);

  // The scale bar sits on the bottom edge of the map with the attribution immediately left of it.
  const scale = await page.locator('.maplibregl-ctrl-scale').boundingBox();
  const credit = await page.locator('.maplibregl-ctrl-attrib').boundingBox();
  const map = await page.getByTestId('map').boundingBox();
  expect(scale && credit && map).toBeTruthy();
  if (scale && credit && map) {
    expect(map.y + map.height - (scale.y + scale.height)).toBeLessThan(4);
    expect(credit.x + credit.width).toBeLessThanOrEqual(scale.x);
    expect(scale.x - (credit.x + credit.width)).toBeLessThan(12);
  }
  await page.screenshot({ path: 'data/staging/prototype/shell-desktop.png' });
});

test('retains basemap and label choices from shared addresses', async ({ page }) => {
  await stubServices(page);
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  const canvas = page.locator('.maplibregl-canvas');
  const walking = await canvas.screenshot();

  await page.goto('/?basemap=dark');
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'oit-vector-dark');
  await expect(status(page)).toHaveText('Dark background map loaded.');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  await expect.poll(async () => (await canvas.screenshot()).equals(walking)).toBe(false);

  // An unrecognised style name falls back to the default.
  await page.goto('/?basemap=nonsense');
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'oit-vector-walking');

  await page.goto('/?basemap=dark');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.goto('/?basemap=dark&labels=original');
  await expect(page).toHaveURL(/labels=original/);
  await expect(page).toHaveURL(/basemap=dark/);
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');

  // A shared link reopens the same choices.
  await page.reload();
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'oit-vector-dark');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /Walkshed labels/ })).toHaveCount(0);
});

test('loads the map engine and its worker from a subdirectory', async ({ page }) => {
  await stubServices(page);
  await page.goto('/review/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
});

test('retries the background map and place search without resetting the workspace', async ({
  page,
}) => {
  const services = { style: 'unavailable' as 'unavailable' | 'ok' };
  await stubServices(page, services);
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'unavailable');
  services.style = 'ok';
  await page.getByRole('button', { name: 'Retry Map' }).press('Enter');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  let releaseStyle!: () => void;
  const heldStyle = new Promise<void>((resolve) => {
    releaseStyle = resolve;
  });
  await page.route('**/resources/styles/root.json', async (route) => {
    await heldStyle;
    await route.fallback();
  });
  try {
    const styleRequest = page.waitForRequest('**/resources/styles/root.json');
    await page.getByRole('button', { name: 'Layers', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Simplified Basemap Labels' }).press('Space');
    await styleRequest;
    await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'loading');
    await expect(
      page.locator('.maplibregl-ctrl-attrib').getByRole('link', { name: /State of Colorado/ }),
    ).toBeVisible();
  } finally {
    releaseStyle();
  }
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  let unavailable = true;
  await page.route('**/data/place-labels.geojson', (route) =>
    unavailable ? route.fulfill({ status: 503 }) : route.continue(),
  );
  const input = page.getByRole('combobox', { name: 'Search Places' });
  await input.fill('Golden');
  const retry = page.getByRole('button', { name: 'Retry Search' });
  await expect(retry).toBeVisible();
  unavailable = false;
  await retry.press('Enter');
  await expect(input).toHaveValue('Golden');
  await expect(page.getByRole('option').filter({ hasText: 'Golden' }).first()).toBeVisible();
});

test('reports an unavailable basemap and still opens the other styles from the address', async ({
  page,
}) => {
  await stubServices(page, { style: 'unavailable' });
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'unavailable');
  await expect(status(page)).toContainText(
    'The background map did not load. You can still view your stops and walksheds.',
  );
  const dismiss = page.getByRole('button', {
    name: /^Dismiss Message: The background map did not load/,
  });
  await dismiss.click();
  await expect(status(page)).not.toBeInViewport();
  await expect(dismiss).toHaveCount(0);

  await page.goto('/?basemap=none');
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'none');
  await expect(status(page)).toHaveText('No basemap selected.');

  await page.goto('/?basemap=images');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
});

test('reports basemap tiles that fail to load', async ({ page }) => {
  const services = { tiles: 'failing' as 'failing' | 'ok' };
  await stubServices(page, services);
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'partial');
  await expect(status(page)).toContainText('did not load');
  services.tiles = 'ok';
  await page.getByRole('button', { name: 'Retry Map' }).press('Enter');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
});

test('supports keyboard use of the panel and station layer', async ({ page }) => {
  await stubServices(page);
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to Analysis Controls' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel')).toBeFocused();

  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Stops', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('checkbox', { name: 'Stops', exact: true })).not.toBeChecked();
});

test('reflows without horizontal scrolling at narrow widths', async ({ page }) => {
  await stubServices(page);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    // The options start collapsed on narrow screens so the map is visible without scrolling.
    await expect(page.getByRole('checkbox', { name: 'Stops', exact: true })).toBeHidden();
    const box = await mapArea(page).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThan(300);
    const legend = await page.locator('.workspace-legend').boundingBox();
    const attribution = await page.locator('.maplibregl-ctrl-attrib').boundingBox();
    if (!legend || !attribution) throw new Error('Missing legend or attribution');
    expect(legend.y + legend.height).toBeLessThan(attribution.y);
    // The map follows the header, place search and Locations controls.
    expect(box?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(500);
    await page.getByRole('button', { name: 'Layers', exact: true }).click();
    await expect(page.getByRole('checkbox', { name: 'Stops', exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({ path: `data/staging/prototype/shell-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Layers', exact: true }).click();
    await page.getByRole('combobox', { name: 'Search Places' }).fill('Golden');
    await page
      .getByRole('option', { name: /Golden/ })
      .first()
      .click();
    await expect(page.getByRole('button', { name: 'Add Stop Here' })).toBeVisible();
  }
});
