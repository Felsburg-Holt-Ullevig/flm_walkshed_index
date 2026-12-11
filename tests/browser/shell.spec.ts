import { expect, type Page, test } from '@playwright/test';

import { stubServices, VECTOR_HOST } from './stubs';

const mapArea = (page: Page) => page.locator('.map-area');
const status = (page: Page) => page.locator('.map-area').getByRole('status');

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
  await page.getByRole('button', { name: 'Map Layers' }).click();
  await expect(page.getByRole('checkbox', { name: /Simplified Basemap Labels/ })).toBeChecked();
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(page.getByText(/^Build [0-9a-f]|^Build local$/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'oit-vector-walking');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  await expect(status(page)).toHaveText('Basemap style loaded: Walking focus.');
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('U.S. Census Bureau');
  expect(new Set(requested)).toEqual(new Set([VECTOR_HOST]));
  expect(errors).toEqual([]);

  const info = page.locator('.maplibregl-ctrl-attrib-button');
  const credits = page.locator('.maplibregl-ctrl-attrib-inner');
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(credits).toBeVisible();
    const scale = await page.locator('.maplibregl-ctrl-scale').boundingBox();
    const button = await info.boundingBox();
    const credit = await credits.boundingBox();
    if (!scale || !button || !credit) throw Error('Missing map footer controls');
    expect(button.x + button.width).toBeLessThan(scale.x);
    expect(button.y + button.height / 2).toBeCloseTo(scale.y + scale.height / 2, 0);
    expect(credit.y + credit.height).toBeLessThan(button.y);
  }
  await info.press('Enter');
  await expect(credits).toBeHidden();
  await expect(info).toBeFocused();
  await info.press('Enter');
  await expect(credits).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.screenshot({ path: 'data/staging/prototype/shell-desktop.png' });
});

test('shows the CDOT logo and no preview label', async ({ page }) => {
  await stubServices(page);
  await page.goto('/');
  await expect(
    page.getByRole('img', { name: 'Colorado Department of Transportation' }),
  ).toBeVisible();
  const header = page.locator('.app-header');
  await expect(header).not.toContainText(/preview/i);
  await expect(header).toHaveCSS('background-color', 'rgb(228, 235, 240)');
});

test('takes the basemap style from the address and records the label choice in it', async ({
  page,
}) => {
  await stubServices(page);
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  const canvas = page.locator('.maplibregl-canvas');
  const walking = await canvas.screenshot();

  await page.goto('/?basemap=dark');
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'oit-vector-dark');
  await expect(status(page)).toHaveText('Basemap style loaded: Dark.');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  await expect.poll(async () => (await canvas.screenshot()).equals(walking)).toBe(false);

  // An unrecognised style name falls back to the default.
  await page.goto('/?basemap=nonsense');
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'oit-vector-walking');

  await page.goto('/?basemap=dark');
  await page.getByRole('button', { name: 'Map Layers' }).click();
  await page.getByRole('checkbox', { name: /Simplified Basemap Labels/ }).uncheck();
  await expect(page).toHaveURL(/labels=original/);
  await expect(page).toHaveURL(/basemap=dark/);
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');

  // A shared link reopens the same choices.
  await page.reload();
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'oit-vector-dark');
  await page.getByRole('button', { name: 'Map Layers' }).click();
  await expect(page.getByRole('checkbox', { name: /Simplified Basemap Labels/ })).not.toBeChecked();
});

test('loads the map engine and its worker from a subdirectory', async ({ page }) => {
  await stubServices(page);
  await page.goto('/review/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
});

test('reports an unavailable basemap and still opens the other styles from the address', async ({
  page,
}) => {
  await stubServices(page, { style: 'unavailable' });
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'unavailable');
  await expect(status(page)).toContainText(
    'Basemap unavailable (fetch_failed: vector basemap style returned HTTP 503)',
  );

  await page.goto('/?basemap=none');
  await expect(mapArea(page)).toHaveAttribute('data-basemap', 'none');
  await expect(status(page)).toHaveText('No basemap selected.');

  await page.goto('/?basemap=images');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
});

test('reports basemap tiles that fail to load', async ({ page }) => {
  await stubServices(page, { tiles: 'failing' });
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'partial');
  await expect(status(page)).toContainText('did not load');
});

test('supports keyboard use of the panel and label option', async ({ page }) => {
  await stubServices(page);
  await page.goto('/');
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to Analysis Steps' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel')).toBeFocused();

  await expect(page.locator('.walk-time__ticks span')).toHaveText(['15', '30', '45', '60']);
  const walkTime = page.getByRole('slider', { name: 'Walk Time' });
  await walkTime.press('Home');
  await walkTime.press('ArrowRight');
  await expect(walkTime).toHaveValue('2');

  await page.getByRole('button', { name: 'Map Layers' }).click();
  await page.getByRole('checkbox', { name: /Simplified Basemap Labels/ }).focus();
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/labels=original/);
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
    await expect(page.getByRole('checkbox', { name: /Simplified Basemap Labels/ })).toBeHidden();
    const box = await mapArea(page).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThan(300);
    // The map follows the header, place search and Locations controls.
    expect(box?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(500);
    await page.getByRole('button', { name: 'Map Layers' }).click();
    await expect(page.getByRole('checkbox', { name: /Simplified Basemap Labels/ })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({ path: `data/staging/prototype/shell-${width}.png`, fullPage: true });
  }
});

test('opens Help and returns keyboard focus on Escape', async ({ page }) => {
  await stubServices(page);
  await page.goto('/');
  for (const label of ['Methodology', 'User Guide']) {
    const link = page.getByRole('link', { name: `${label} (opens in a new tab)` });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
  }
  const help = page.getByRole('button', { name: 'Help' });
  await help.click();
  await expect(page.getByRole('dialog', { name: 'Help' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
});

test('fits all saved points, supports zoom and toggles map layers', async ({ page }) => {
  await stubServices(page);
  await page.goto('/');
  const fit = page.getByRole('button', { name: 'Zoom to All Points' });
  await expect(fit).toBeDisabled();
  await page.getByRole('button', { name: 'Add by Coordinates' }).click();
  const form = page.locator('#add-by-coordinates');
  for (const longitude of ['-105.0', '-104.8', '-104.9']) {
    await form.getByLabel('Latitude').fill('39.75');
    await form.getByLabel('Longitude').fill(longitude);
    await form.getByRole('button', { name: 'Add', exact: true }).click();
  }
  await form.getByRole('button', { name: 'Cancel' }).click();
  const map = page.getByTestId('map');
  const inView = async () => {
    const [west, south, east, north] = ((await map.getAttribute('data-bounds')) ?? '')
      .split(',')
      .map(Number);
    return (
      west !== undefined &&
      south !== undefined &&
      east !== undefined &&
      north !== undefined &&
      west <= -105 &&
      east >= -104.8 &&
      south <= 39.75 &&
      north >= 39.75
    );
  };
  await page.getByLabel('Filter Points').fill('2');
  await expect(page.getByText('1 of 3 points')).toBeVisible();
  await fit.click();
  await expect.poll(inView).toBe(true);
  const zoom = Number(await map.getAttribute('data-zoom'));
  await page.getByRole('button', { name: 'Zoom In' }).click();
  await expect
    .poll(async () => Math.abs(Number(await map.getAttribute('data-zoom')) - zoom - 1))
    .toBeLessThan(0.05);
  await page.getByRole('button', { name: 'Zoom Out' }).click();
  await expect
    .poll(async () => Math.abs(Number(await map.getAttribute('data-zoom')) - zoom))
    .toBeLessThan(0.05);
  const layers = page.getByRole('button', { name: 'Map Layers' });
  await layers.click();
  const canvas = page.locator('.maplibregl-canvas');
  const before = await canvas.screenshot();
  await page.getByRole('checkbox', { name: 'Points', exact: true }).uncheck();
  await expect(mapArea(page)).toHaveAttribute('data-points-visible', 'false');
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
  await page.getByRole('checkbox', { name: 'Walksheds', exact: true }).uncheck();
  await expect(mapArea(page)).toHaveAttribute('data-walksheds-visible', 'false');
  await page.keyboard.press('Escape');
  await expect(layers).toBeFocused();
  await page.reload();
  await expect.poll(inView).toBe(true);
  await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
  await expect(mapArea(page).getByText(/^Showing (all .+ points|the saved point)\.$/)).toHaveCount(
    0,
  );
});

test('uses the desktop breakpoint at 768 and remembers notice dismissal on phone', async ({
  page,
}) => {
  await stubServices(page);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await expect(page.getByRole('button', { name: 'Help' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Methodology/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /User Guide/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Dismiss notice' }).click();
  await expect(menu).toBeFocused();
  await page.reload();
  await expect(page.getByRole('note')).toBeHidden();
});

test('captures desktop and stacked workspaces with three saved points', async ({ page }) => {
  await stubServices(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      'flm-walkshed-index:locations',
      JSON.stringify({
        version: 1,
        nextNumber: 4,
        locations: [
          { id: 'a', name: 'Point A', lat: 39.7533, lng: -105.0002 },
          { id: 'b', name: 'Point B', lat: 39.7439, lng: -104.9872 },
          { id: 'c', name: 'Point C', lat: 39.7315, lng: -104.999 },
        ],
      }),
    );
  });
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 844],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(mapArea(page)).toHaveAttribute('data-basemap-state', 'ready');
    if (width >= 1024) await page.getByRole('button', { name: 'Point B', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({
      path: `data/staging/prototype/workspace-${width}.png`,
      fullPage: width < 768,
    });
  }
});

test('keeps visible control borders in forced colors', async ({ page }) => {
  await stubServices(page);
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveCSS(
    'border-top-style',
    'solid',
  );
  await expect(page.getByRole('button', { name: 'Map Layers' })).toHaveCSS(
    'border-top-style',
    'solid',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('keeps the map onscreen and contains long point lists', async ({ page }) => {
  await stubServices(page);
  const longName = 'LongPointName'.repeat(8);
  await page.addInitScript((name) => {
    localStorage.setItem(
      'flm-walkshed-index:locations',
      JSON.stringify({
        version: 1,
        nextNumber: 31,
        locations: Array.from({ length: 30 }, (_, index) => ({
          id: String(index),
          name,
          lat: 39.75 + index / 1000,
          lng: -105,
        })),
      }),
    );
  }, longName);
  for (const width of [768, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const points = page.getByRole('button', { name: /^Points/ }).first();
    if ((await points.getAttribute('aria-expanded')) === 'false') await points.click();
    const panel = page.locator('.panel');
    const lastRow = page.locator('.point-row').last();
    await expect(page.locator('.point-row')).toHaveCount(30);
    await lastRow.getByRole('button', { name: `Actions for ${longName}` }).press('ArrowDown');
    await expect(lastRow.locator('.point-menu__details')).toContainText(longName);
    await expect(lastRow.getByRole('menuitem', { name: 'Edit' })).toBeFocused();
    await page.keyboard.press('Escape');
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(mapArea(page)).toBeInViewport({ ratio: 0.95 });
    expect(await page.evaluate(() => window.scrollY === 0)).toBe(width === 768);
  }
});
