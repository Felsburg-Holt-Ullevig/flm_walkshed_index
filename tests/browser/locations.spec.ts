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

test('adds stops on the map and keeps them, with their numbers, after reload', async ({ page }) => {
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

  await items(page)
    .nth(1)
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(items(page).locator('.location-number')).toHaveText(['1', '3']);

  await page.reload();
  await ready(page);
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).locator('.location-number')).toHaveText(['1', '3']);
  await expect(page.locator('.station-count')).toContainText('2 stops');
  // History does not survive a reload; the next stop continues the numbering.
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await addOnMap(page, 500, 300);
  await expect(items(page).locator('.location-number')).toHaveText(['1', '3', '4']);
});

test('selects, drags, renames, deletes, undoes and redoes', async ({ page }) => {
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
  await page.locator('body').press('Control+z');
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(coords).toHaveText(start ?? '');
  await page.keyboard.press('Escape');
  await page.locator('body').press('Control+y');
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
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  const name = page.getByRole('textbox', { name: 'Stop name' });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Stop 1');
  await name.fill('Union Station');
  await name.press('Enter');
  await expect(row).toContainText('Union Station');
  await expect(row.locator('.location-number')).toHaveText('1');
  await expect(row.getByRole('button', { name: /^Actions for / })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Undo: rename Stop 1' })).toBeEnabled();

  await row.getByRole('button', { name: /^Actions for / }).click();
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await name.fill('Abandoned name');
  await name.press('Escape');
  await expect(row).toContainText('Union Station');
  await row.getByRole('button', { name: /^Actions for / }).click();
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await name.fill(' ');
  await name.press('Enter');
  await expect(name).toBeFocused();
  await name.press('Escape');
  await expect(row).toContainText('Union Station');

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

test('undoes and redoes every stop change, including Clear All Stops', async ({ page }) => {
  const controls = page.locator('.stop-history');
  const clear = controls.getByRole('button', { name: 'Clear All Stops', exact: true });
  const undo = controls.getByRole('button', { name: /^Undo/ });
  const redo = controls.getByRole('button', { name: /^Redo/ });
  await expect(controls).toHaveCount(0);
  await addOnMap(page, 400, 300);
  await addOnMap(page, 700, 300);
  await expect(clear).toBeEnabled();
  await expect(undo).toHaveAccessibleName('Undo: add Stop 2');
  await expect(redo).toBeDisabled();
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const row = await controls.boundingBox();
    const button = await clear.boundingBox();
    if (!row || !button) throw new Error('Clear All Stops is not visible');
    // Clear All Stops sits at the end of the row, apart from Undo and Redo.
    expect(button.x + button.width).toBeCloseTo(row.x + row.width, 0);
    if (width === 1366) await controls.screenshot({ path: 'output/dec16-stop-clear-desktop.png' });
  }
  await clear.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(items(page)).toHaveCount(0);
  await expect(clear).toBeDisabled();
  await expect(page.getByRole('status').filter({ hasText: 'Cleared 2 stops' })).toBeVisible();
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleName('Undo: clear all stops');
  await page.screenshot({ path: 'output/dec16-stop-clear-narrow.png' });
  await page.keyboard.press('Enter');
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).locator('.location-number')).toHaveText(['1', '2']);
  await expect(redo).toHaveAccessibleName('Redo: clear all stops');
  await redo.click();
  await expect(items(page)).toHaveCount(0);
  // Clearing starts the numbering again.
  await page.setViewportSize({ width: 1366, height: 800 });
  await addOnMap(page, 500, 300);
  await expect(items(page).locator('.location-number')).toHaveText(['1']);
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
  await expect(options.first()).toContainText('Your stop');
  await options.first().click();
  await expect(items(page).first()).toHaveAttribute('data-selected', 'true');

  await search.fill('zzzz');
  await expect(page.getByText('No matching places.')).toBeVisible();
});

test('public build loads example walk times and preserves custom stops', async ({ page }) => {
  await importStation(page, 'Custom station', '39.75', '-105');
  const examples = page.getByRole('combobox', {
    name: 'Use these example stop locations for app testing',
  });
  const load = page.getByRole('button', { name: 'Add Example Stops', exact: true });
  const walkMinutes = page.getByLabel('Walk time (minutes)', { exact: true });
  await expect(walkMinutes).toHaveValue('10');
  await expect(examples.locator('option')).toHaveCount(3);
  await load.focus();
  await page.keyboard.press('Space');
  await expect(items(page)).toHaveCount(9);
  await expect(walkMinutes).toHaveValue('5');
  await expect(load).toBeDisabled();
  await examples.selectOption('resort');
  await load.click();
  await expect(items(page)).toHaveCount(3);
  await expect(items(page).filter({ hasText: 'Custom station' })).toHaveCount(1);
  await expect(items(page).filter({ hasText: 'Steamboat Downtown' })).toHaveCount(1);
  await expect(walkMinutes).toHaveValue('10');
  await page.getByRole('tab', { name: '2 Create Walksheds' }).click();
  await walkMinutes.fill('7');
  await page.getByRole('tab', { name: '1 Add Stops' }).click();
  await examples.selectOption('rural');
  await load.click();
  await expect(items(page)).toHaveCount(5);
  await expect(walkMinutes).toHaveValue('10');
  await expect(items(page).filter({ hasText: 'Custom station' })).toHaveCount(1);
  await page.locator('body').press('Control+z');
  await expect(items(page)).toHaveCount(3);
  await page.locator('body').press('Control+y');
  await expect(items(page)).toHaveCount(5);
  await page.screenshot({ path: 'output/test-examples-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await examples.scrollIntoViewIfNeeded();
  await expect(examples).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'output/test-examples-narrow.png', fullPage: true });
});
