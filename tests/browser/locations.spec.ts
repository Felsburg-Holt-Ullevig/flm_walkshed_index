import { expect, type Page, test } from '@playwright/test';
import { importStation } from './station-fixture';
import { stubServices } from './stubs';

const items = (page: Page) => page.locator('.location-list li');
const ready = (page: Page) =>
  expect(page.locator('.map-area')).toHaveAttribute('data-basemap-state', 'ready');

/** Adds a location by clicking the map in add mode, then leaves add mode. */
async function addOnMap(page: Page, x: number, y: number) {
  await page.getByRole('button', { name: 'Add on Map' }).click();
  await page.locator('.maplibregl-canvas').click({ position: { x, y } });
  await page.keyboard.press('Escape');
}

test.beforeEach(async ({ page }) => {
  await stubServices(page);
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ready(page);
});

test('adds stations on the map without automatic recovery after reload', async ({ page }) => {
  const add = page.getByRole('button', { name: 'Add on Map' });
  await add.click();
  await expect(page.getByRole('button', { name: 'Done adding' }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const bounds = await page.getByTestId('map').getAttribute('data-bounds');
  await expect(page.locator('.map-area').getByRole('status')).toContainText(
    'Click the map to add a stop',
  );
  const map = page.locator('.maplibregl-canvas');
  await map.click({ position: { x: 300, y: 300 } });
  await map.click({ position: { x: 500, y: 400 } });
  await page
    .locator('.stop-entry-actions, .station-entry-actions')
    .getByRole('button', { name: 'Done adding' })
    .click();
  await expect(page.getByTestId('map')).toHaveAttribute('data-bounds', bounds ?? '');
  await expect(add).toHaveAttribute('aria-pressed', 'false');
  await map.click({ position: { x: 700, y: 200 } });
  await expect(items(page)).toHaveCount(2);

  await addOnMap(page, 600, 250);
  await expect(items(page)).toHaveCount(3);
  await expect(page.locator('.station-count')).toContainText('3 stops');
  await page.screenshot({ path: 'data/staging/prototype/locations-desktop.png' });

  await page.reload();
  await ready(page);
  await expect(items(page)).toHaveCount(0);
  await expect(page.locator('.station-count')).toHaveCount(0);
  await expect(page.getByText('No stations yet.')).toHaveCount(0);
});

test('selects, drags, edits, deletes, undoes and redoes', async ({ page }) => {
  const canvas = await page.locator('.maplibregl-canvas').boundingBox();
  if (!canvas) throw Error('no map');
  await addOnMap(page, canvas.width / 2, canvas.height / 2);
  const row = items(page).first();
  await expect(row).toHaveAttribute('data-selected', 'true');
  await expect(row.locator('.location-number')).toHaveCSS(
    'box-shadow',
    'rgb(229, 114, 0) 0px 0px 0px 3px',
  );
  await expect(row.locator('.location-coords')).toHaveCount(0);
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  const coords = page.locator('.move-notice .location-coords');
  const start = await coords.textContent();
  // Drag the marker from where it was placed, the middle of the map.
  const cx = canvas.x + canvas.width / 2;
  const cy = canvas.y + canvas.height / 2;
  // The map draws a new marker a moment after it is added; the pointer shows a grab cursor over
  // it once it can be dragged.
  await expect(async () => {
    await page.mouse.move(cx + 3, cy);
    await page.mouse.move(cx, cy);
    expect(await page.locator('.maplibregl-canvas').evaluate((el) => el.style.cursor)).toBe('grab');
  }).toPass();
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy + 40, { steps: 5 });
  await page.mouse.up();
  await expect(coords).not.toHaveText(start ?? '');
  await page.getByRole('button', { name: 'Save move' }).click();
  await expect(items(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Undo: move Stop 1' })).toBeEnabled();
  await page.getByRole('button', { name: /^Undo/ }).click();
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(coords).toHaveText(start ?? '');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Redo/ }).click();
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(coords).not.toHaveText(start ?? '');
  await page.keyboard.press('Escape');

  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.getByLabel('Name', { exact: true }).fill('Union Station');
  await page.getByLabel('Latitude').fill('39.7530');
  await page.getByLabel('Longitude').fill('-105.0002');
  await page.keyboard.press('Enter');
  await expect(row).toContainText('Union Station');

  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Latitude')).toHaveValue('39.75300');
  await expect(page.getByLabel('Longitude')).toHaveValue('-105.00020');
  await page.getByLabel('Latitude').fill('51.5');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('in or near Colorado');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(items(page)).toHaveCount(0);
  await page.locator('body').press('Control+z');
  await expect(items(page)).toHaveCount(1);
  await page.locator('body').press('Control+Shift+z');
  await expect(items(page)).toHaveCount(0);
});

test('hides history controls on an empty list and supports keyboard undo after clearing', async ({
  page,
}) => {
  const history = page.locator('.station-history');
  await expect(history).toHaveCount(0);
  await addOnMap(page, 400, 300);
  await addOnMap(page, 700, 300);
  await expect(history).toBeVisible();
  await page
    .locator('.locations')
    .getByRole('button', { name: 'Clear All Stops', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Clear all stops', exact: true })
    .click();
  await expect(items(page)).toHaveCount(0);
  await expect(page.locator('.station-count')).toHaveCount(0);
  const status = page.locator('.clear-stops-status');
  await expect(status).toContainText('Cleared 2 stops.');
  await expect(status).toContainText('Press Ctrl+Z');
  await expect(history).toHaveCount(0);
  await page.locator('body').press('Control+z');
  await expect(items(page)).toHaveCount(2);
  await expect(page.locator('.station-count')).toHaveText('2 stops added');
});

test('works from the keyboard and at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Add Example Stops', exact: true }).press('Enter');
  await expect(items(page)).toHaveCount(8);
  const search = page.getByRole('combobox', { name: 'Search places' });
  await search.fill('Littleton');
  await expect(page.getByRole('listbox').getByRole('option').first()).toContainText('Littleton');
  await search.press('Enter');
  await expect(search).toHaveValue('Littleton');
  await expect(page.getByRole('button', { name: 'Add Stop Here' })).toHaveCount(0);
  await expect(items(page)).toHaveCount(8);
  await page.screenshot({ path: 'data/staging/prototype/search-narrow.png' });

  await items(page).first().getByRole('button').first().focus();
  await page.keyboard.press('Enter');
  await expect(items(page).first()).toHaveAttribute('data-selected', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'data/staging/prototype/locations-390.png', fullPage: true });
});

test('searches shipped place names and user locations', async ({ page }) => {
  const search = page.getByRole('combobox', { name: 'Search places' });
  await search.fill('golde');
  const options = page.getByRole('listbox').getByRole('option');
  await expect(options.first()).toContainText('Golden');
  await expect(search).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  const map = page.getByTestId('map');
  const previousBounds = await map.getAttribute('data-bounds');
  await page.keyboard.press('Enter');
  await expect(search).toHaveValue('Golden');
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  await expect(map).not.toHaveAttribute('data-bounds', previousBounds ?? '');
  await expect(page.getByText('Showing Golden.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Stop Here' })).toHaveCount(0);
  await expect(items(page)).toHaveCount(0);
  await page.screenshot({ path: 'data/staging/prototype/search-desktop.png' });

  await importStation(page, 'Golden Test Stop', '39.755', '-105.221');
  await search.fill('Golden Test Stop');
  await expect(options.first()).toContainText('Your location');
  await options.first().click();
  await expect(items(page).first()).toHaveAttribute('data-selected', 'true');

  await search.fill('zzzz');
  await expect(page.getByText('No matching places.')).toBeVisible();
});

test('public build loads all test examples and preserves custom stations', async ({ page }) => {
  await importStation(page, 'Custom station', '39.75', '-105');
  const examples = page.getByRole('combobox', {
    name: 'Use these example stop locations for app testing',
  });
  const load = page.getByRole('button', { name: 'Add Example Stops', exact: true });
  await expect(examples.locator('option')).toHaveCount(3);
  await load.focus();
  await page.keyboard.press('Space');
  await expect(items(page)).toHaveCount(9);
  await expect(load).toBeDisabled();
  await examples.selectOption('resort');
  await load.click();
  await expect(items(page)).toHaveCount(3);
  await expect(items(page).filter({ hasText: 'Custom station' })).toHaveCount(1);
  await expect(items(page).filter({ hasText: 'Steamboat Downtown' })).toHaveCount(1);
  await examples.selectOption('rural');
  await load.click();
  await expect(items(page)).toHaveCount(5);
  await expect(items(page).filter({ hasText: 'Custom station' })).toHaveCount(1);
  await page.getByRole('button', { name: /^Undo:/ }).click();
  await expect(items(page)).toHaveCount(3);
  await page.getByRole('button', { name: /^Redo:/ }).click();
  await expect(items(page)).toHaveCount(5);
  await page.screenshot({ path: 'output/test-examples-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await examples.scrollIntoViewIfNeeded();
  await expect(examples).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'output/test-examples-narrow.png', fullPage: true });
});
