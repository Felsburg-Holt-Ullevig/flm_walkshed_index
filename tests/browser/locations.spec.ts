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

test('the map message offers no Undo while a stop is being moved', async ({ page }) => {
  await addOnMap(page, 400, 300);
  const message = page.locator('.map-status');
  await expect(message.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await page
    .locator('.location-list li:visible')
    .first()
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.locator('.move-notice')).toBeVisible();
  await expect(message.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
});

test('adds stops on the map and keeps them, with their numbers, after reload', async ({ page }) => {
  const add = page.getByRole('button', { name: 'Add on Map' });
  await add.click();
  await expect(page.getByRole('button', { name: 'Done Adding' }).first()).toHaveAttribute(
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
    .getByRole('button', { name: 'Done Adding' })
    .click();
  await expect(page.getByTestId('map')).toHaveAttribute('data-bounds', bounds ?? '');
  await expect(add).toHaveAttribute('aria-pressed', 'false');
  await map.click({ position: { x: 700, y: 200 } });
  await expect(items(page)).toHaveCount(2);

  await addOnMap(page, 600, 250);
  await expect(items(page)).toHaveCount(3);
  await expect(page.locator('.location-list > li')).toHaveCount(3);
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
  await expect(page.locator('.location-list > li')).toHaveCount(2);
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
  await page.getByRole('button', { name: 'Save Move' }).click();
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
  const name = page.getByRole('textbox', { name: 'Stop Name' });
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
  await page.locator('.examples-footer summary').press('Enter');
  await page.getByRole('button', { name: 'Add Example Stops', exact: true }).press('Enter');
  await expect(items(page)).toHaveCount(8);
  const search = page.getByRole('combobox', { name: 'Search Places' });
  await search.fill('Littleton');
  await expect(page.getByRole('listbox').getByRole('option').first()).toContainText('Littleton');
  await search.press('Enter');
  await expect(search).toHaveValue('Littleton');
  await expect(page.getByRole('button', { name: 'Add Stop Here' })).toBeVisible();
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
  const search = page.getByRole('combobox', { name: 'Search Places' });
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
  // A place that is not a stop can become one from its message.
  const message = page.locator('.map-status');
  await expect(message).toContainText('Showing Golden.');
  await expect(items(page)).toHaveCount(0);
  await page.screenshot({ path: 'data/staging/prototype/search-desktop.png' });
  await message.getByRole('button', { name: 'Add Stop Here' }).click();
  await expect(items(page)).toHaveCount(1);
  await expect(message).toContainText('Added Stop 1.');
  await message.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(items(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Stop Here' })).toHaveCount(0);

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
  await page.locator('.examples-footer summary').press('Enter');
  const examples = page.getByRole('combobox', { name: 'Example Stops', exact: true });
  const load = page.getByRole('button', { name: 'Add Example Stops', exact: true });
  const walkMinutes = page.getByLabel('Walk Time (min)', { exact: true });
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
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await walkMinutes.fill('7');
  await page.getByRole('tab', { name: '1 Stops' }).click();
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

test('confirms stop changes on the map, with Undo for the change it names', async ({ page }) => {
  const message = page.locator('.map-status');
  const undo = message.getByRole('button', { name: 'Undo', exact: true });
  await addOnMap(page, 400, 300);
  await addOnMap(page, 600, 300);
  await addOnMap(page, 700, 400);
  await expect(message).toContainText('Added Stop 3.');
  await expect(undo).toBeVisible();

  // Deleting moves focus to the next stop.
  await items(page)
    .first()
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(message).toContainText('Deleted Stop 1.');
  await expect(page.getByRole('button', { name: 'Actions for Stop 2' })).toBeFocused();
  await undo.click();
  await expect(items(page).locator('.location-number')).toHaveText(['1', '2', '3']);
  await expect(message).not.toContainText('Deleted');

  // A later change clears the message, so its Undo never reverses something else.
  await items(page)
    .nth(2)
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(message).toContainText('Deleted Stop 3.');
  await expect(page.getByRole('button', { name: 'Actions for Stop 2' })).toBeFocused();
  await items(page)
    .first()
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await page.getByLabel('Stop Name', { exact: true }).fill('Union');
  await page.keyboard.press('Enter');
  await expect(message).not.toContainText('Deleted Stop 3.');
  await expect(undo).toHaveCount(0);

  // Filtering keeps the search field in place. Adding a hidden stop clears the filter.
  const filter = page.getByLabel('Search Stop Names');
  const top = () => filter.evaluate((input) => input.getBoundingClientRect().top);
  const initialTop = await top();
  await filter.fill('Union');
  expect(await top()).toBe(initialTop);
  await filter.clear();
  expect(await top()).toBe(initialTop);
  await filter.fill('Union');
  await expect(items(page)).toHaveCount(1);
  await addOnMap(page, 500, 450);
  await expect(filter).toHaveValue('');
  await expect(items(page)).toHaveCount(3);

  await page.locator('.stop-history').getByRole('button', { name: 'Clear All Stops' }).click();
  await expect(message).toContainText('Cleared 3 stops.');
  await undo.click();
  await expect(items(page)).toHaveCount(3);
});

test('explains why Create Walksheds is unavailable and names the project in the tab', async ({
  page,
}) => {
  await expect(page).toHaveTitle('First/Last Mile Walkshed Index');
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  const create = page.getByRole('button', { name: 'Create Walksheds', exact: true });
  await expect(create).toBeDisabled();
  await expect(create).toHaveAccessibleDescription('Add at least one stop in Step 1.');
  await page.getByRole('tab', { name: '1 Stops' }).click();
  await addOnMap(page, 400, 300);
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await expect(page.getByText('Add at least one stop in Step 1.')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Project Name' }).fill('Colfax corridor');
  await expect(page).toHaveTitle('Colfax corridor – First/Last Mile Walkshed Index');
});

test('accepts coordinates typed by hand in the upload preview', async ({ page }) => {
  await page.getByRole('button', { name: 'Upload File', exact: true }).click();
  await page.getByLabel('Choose Stop File').setInputFiles({
    name: 'stations.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('name,longitude,latitude\nTyped,,39.75\n'),
  });
  const longitude = page.getByLabel('Longitude for Record 2');
  const latitude = page.getByLabel('Latitude for Record 2');
  // Partial entries such as "-" and "39." stay as typed.
  await longitude.pressSequentially('-104.99');
  await expect(longitude).toHaveValue('-104.99');
  await latitude.fill('');
  await latitude.pressSequentially('39.70');
  await expect(latitude).toHaveValue('39.70');
  await page.getByRole('button', { name: 'Import 1 Stop', exact: true }).click();
  await expect(items(page)).toHaveCount(1);
  await expect(page.locator('.map-status')).toContainText('Added 1 stop from stations.csv.');
});

test('map messages fit their text, and sit clear of the map controls on a phone', async ({
  page,
}) => {
  const message = page.locator('.map-status');
  await addOnMap(page, 500, 400);
  await expect(message).toContainText('Added Stop 1.');
  // As wide as the text, Undo and dismiss button; one compact line.
  const desktop = await message.boundingBox();
  expect(desktop?.width).toBeLessThan(260);
  expect(desktop?.height).toBeLessThan(44);

  await page.setViewportSize({ width: 390, height: 844 });
  const notice = page.getByRole('button', { name: 'Dismiss Notice' });
  if (await notice.isVisible()) await notice.click();
  const phone = await message.boundingBox();
  const layers = await page.getByRole('button', { name: 'Layers', exact: true }).boundingBox();
  if (!phone || !layers) throw new Error('Message or Layers is missing');
  // Not squeezed beside the Legend and Layers column, and below it.
  expect(phone.width).toBeGreaterThan(180);
  expect(phone.y).toBeGreaterThan(layers.y + layers.height);
  await page.locator('.map-area').screenshot({ path: 'output/map-message-390.png' });
});
