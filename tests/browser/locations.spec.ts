import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { stubServices } from './stubs';

const items = (page: Page) => page.locator('.location-list li');
const ready = (page: Page) =>
  expect(page.locator('.map-area')).toHaveAttribute('data-basemap-state', 'ready');

/** Adds a location by clicking the map in add mode, then leaves add mode. */
async function addOnMap(page: Page, x: number, y: number) {
  await page.getByRole('button', { name: 'Add on Map', exact: true }).click();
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

test('adds locations on the map and keeps them after reload', async ({ page }) => {
  const canvas = page.locator('.maplibregl-canvas');
  await expect(canvas).toHaveCSS('cursor', 'default');
  const add = page.getByRole('button', { name: 'Add on Map', exact: true });
  await add.click();
  await expect(add).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas).toHaveCSS('cursor', 'crosshair');
  await expect(page.locator('.map-area').getByRole('status')).toContainText(
    'Click the map to add a point',
  );
  const map = page.locator('.maplibregl-canvas');
  await map.click({ position: { x: 300, y: 300 } });
  await map.click({ position: { x: 500, y: 400 } });
  await page.keyboard.press('Escape');
  await expect(add).toHaveAttribute('aria-pressed', 'false');
  await map.click({ position: { x: 700, y: 200 } });
  await expect(items(page)).toHaveCount(2);

  await addOnMap(page, 600, 250);
  await expect(items(page)).toHaveCount(3);
  await expect(page.getByRole('heading', { name: /^Add Points/ })).toBeVisible();
  await page.screenshot({ path: 'data/staging/prototype/locations-desktop.png' });

  await page.reload();
  await ready(page);
  await expect(items(page)).toHaveCount(3);
  await expect(items(page).nth(2)).toContainText('Point 3');
});

test('selects, drags, edits, deletes, undoes and redoes', async ({ page }) => {
  const canvas = await page.locator('.maplibregl-canvas').boundingBox();
  if (!canvas) throw Error('no map');
  await addOnMap(page, canvas.width / 2, canvas.height / 2);
  const row = items(page).first();
  await expect(row).toHaveAttribute('data-selected', 'true');
  await expect(row.locator('.location-number')).not.toHaveCSS('box-shadow', /rgb\(229, 114, 0\)/);
  const actions = row.getByRole('button', { name: /^Actions for/ });
  const openCoordinates = async () => {
    await actions.press('ArrowDown');
    await row.getByRole('menuitem', { name: 'Edit Coordinates' }).click();
  };
  const editor = page.getByRole('form', { name: /^Edit / });
  const latitude = editor.getByLabel('Latitude');
  const longitude = editor.getByLabel('Longitude');
  await openCoordinates();
  const start = await longitude.inputValue();
  await longitude.focus();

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
  await expect(latitude).not.toBeFocused();
  await expect(longitude).not.toHaveValue(start);
  const moved = await longitude.inputValue();
  await editor.getByRole('button', { name: 'Save' }).click();
  await openCoordinates();
  await expect(longitude).toHaveValue(moved);
  await page.keyboard.press('Escape');
  await expect(items(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Undo: move Point 1' })).toBeEnabled();
  await page.locator('.points-panel').getByRole('button', { name: /^Undo/ }).click();
  await openCoordinates();
  await expect(longitude).toHaveValue(start);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Redo/ }).click();
  await openCoordinates();
  await expect(longitude).not.toHaveValue(start);
  await page.keyboard.press('Escape');

  await actions.press('ArrowDown');
  await row.getByRole('menuitem', { name: 'Rename' }).press('Enter');
  await expect(row.getByRole('menu')).toHaveCount(0);
  const name = row.locator('.point-row__main').getByRole('textbox', { name: 'Point name' });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Point 1');
  await name.fill('Discard this');
  await name.press('Escape');
  await expect(actions).toBeFocused();
  await expect(row).toContainText('Point 1');
  await actions.press('ArrowDown');
  await row.getByRole('menuitem', { name: 'Rename' }).press('Enter');
  await name.fill('Union Station');
  await actions.focus();
  await expect(name).toHaveValue('Union Station');
  await name.press('Enter');
  await expect(row).toContainText('Union Station');
  await expect(row.getByRole('button', { name: 'Actions for Union Station' })).toBeFocused();

  await openCoordinates();
  const beforeEdit = await longitude.inputValue();
  expect(beforeEdit).not.toBe(start);
  await expect(latitude).toBeFocused();
  await latitude.fill('39.7530');
  await longitude.fill('-105.0002');
  await page.keyboard.press('Enter');
  await openCoordinates();
  await expect(latitude).toHaveValue('39.75300');
  await expect(longitude).toHaveValue('-105.00020');
  await page.keyboard.press('Escape');

  await page
    .getByRole('button', { name: /^Actions for/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Edit Coordinates', exact: true }).click();
  await page.getByLabel('Latitude').fill('51.5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(editor.locator('.field-error')).toContainText('in or near Colorado');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page
    .getByRole('button', { name: /^Actions for/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(items(page)).toHaveCount(0);
  await page.locator('body').press('Control+z');
  await expect(items(page)).toHaveCount(1);
  await page.locator('body').press('Control+Shift+z');
  await expect(items(page)).toHaveCount(0);
});

test('clears all locations with an undo offer', async ({ page }) => {
  await addOnMap(page, 400, 300);
  await addOnMap(page, 700, 300);
  const clear = page.getByRole('button', { name: 'Clear All', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Clear All?' });
  await clear.press('Enter');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(clear).toBeFocused();
  await expect(items(page)).toHaveCount(2);
  await clear.press('Enter');
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(items(page)).toHaveCount(2);
  await clear.press('Enter');
  await dialog.getByRole('button', { name: 'Clear All', exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Add on Map' })).toBeFocused();
  await expect(items(page)).toHaveCount(0);
  const status = page.locator('.map-area').getByRole('status');
  await expect(status).toContainText('Cleared 2 points.');
  await status.getByRole('button', { name: 'Undo' }).click();
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).first()).toHaveCSS('border-bottom-width', '0px');
  await expect(items(page).last()).toHaveCSS('border-top-width', '0px');
  await page.locator('body').press('Control+Shift+z');
  await expect(items(page)).toHaveCount(0);
  await page.reload();
  await ready(page);
  await addOnMap(page, 400, 300);
  await expect(items(page).first()).toContainText('Point 1');
});

test('dismisses map notices without ending add mode', async ({ page }) => {
  const add = page.getByRole('button', { name: 'Add on Map', exact: true });
  const map = page.locator('.map-area');
  const status = map.getByRole('status');
  await add.click();
  await status.getByRole('button', { name: /^Dismiss message: Click the map/ }).press('Enter');
  await expect(add).toHaveAttribute('aria-pressed', 'true');
  await expect(map).toBeFocused();
  await expect(status).not.toContainText('Click the map to add a point');

  await page.locator('.maplibregl-canvas').click({ position: { x: 400, y: 300 } });
  await expect(items(page)).toHaveCount(1);
  await expect(status).not.toContainText('Click the map to add a point');
  await page.keyboard.press('Escape');
  await expect(add).toHaveAttribute('aria-pressed', 'false');
  await add.click();
  await expect(status).toContainText('Click the map to add a point');
  await add.press('Enter');
  await expect(add).toHaveAttribute('aria-pressed', 'false');
  const panel = page.locator('.points-panel');
  const clear = panel.getByRole('button', { name: 'Clear All', exact: true });
  await clear.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Clear All', exact: true }).click();
  const dismiss = status.getByRole('button', { name: 'Dismiss message: Cleared 1 point.' });
  await dismiss.press('Enter');
  await expect(dismiss).toHaveCount(0);
  await expect(items(page)).toHaveCount(0);
  await panel.getByRole('button', { name: 'Undo: clear all points', exact: true }).click();
  await expect(items(page)).toHaveCount(1);
  await clear.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Clear All', exact: true }).click();
  await expect(dismiss).toBeVisible();
});

test('works from the keyboard and at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.reload();
  await ready(page);
  // Without a pointer, a location is added by finding a place and accepting the offer to add one.
  const search = page.getByRole('combobox', { name: 'Search places' });
  const offer = page
    .locator('.map-area')
    .getByRole('status')
    .getByRole('button', { name: 'Add Point Here' });
  for (let count = 1; count <= 2; count++) {
    await search.fill('golde');
    // Place names load on first focus, so wait for a result before choosing it.
    await expect(page.getByRole('option').first()).toContainText('Golden');
    await page.keyboard.press('Enter');
    await offer.focus();
    await page.keyboard.press('Enter');
    await expect(items(page)).toHaveCount(count);
  }
  await items(page).first().getByRole('button').first().focus();
  await expect(items(page).last()).toHaveCSS('border-top-width', '0px');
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
  const options = page.getByRole('option');
  await expect(options.first()).toContainText('Golden');
  await expect(search).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  const status = page.locator('.map-area').getByRole('status');
  await expect(status).toContainText('Showing Golden.');
  await status.getByRole('button', { name: 'Add Point Here' }).click();
  await expect(items(page)).toHaveCount(1);

  await search.fill('point 1');
  await expect(options.first()).toContainText('Your point');
  await options.first().click();
  await expect(items(page).first()).toHaveAttribute('data-selected', 'true');

  await search.fill('zzzz');
  await expect(page.getByText('No matching places.')).toBeAttached();
  await page.screenshot({ path: 'data/staging/prototype/search-desktop.png' });
});

test('adds a named point by typed coordinates and returns focus on Escape', async ({ page }) => {
  await stubServices(page);
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Coordinates', exact: true });
  await trigger.click();
  const form = page.locator('#add-by-coordinates');
  await form.getByLabel('Name').fill('Transit Center');
  await form.getByLabel('Latitude').fill('39.75330');
  await form.getByLabel('Longitude').fill('104.99000');
  await form.getByRole('button', { name: 'Add Point', exact: true }).click();
  await expect(form.getByLabel('Longitude')).toBeFocused();
  await expect(form.getByLabel('Longitude')).toHaveAttribute('aria-invalid', 'true');
  await expect(form).toContainText(
    'Longitude must be negative in Colorado. Did you mean -104.99000?',
  );
  await form.getByLabel('Longitude').fill('-104.99000');
  await form.getByRole('button', { name: 'Add Point', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Points' })).toContainText('Transit Center');
  await expect(form.getByLabel('Name')).toHaveValue('');
  await expect(form.getByRole('heading', { name: 'New Point' })).toBeVisible();
  const filter = page.getByRole('searchbox', { name: 'Filter Points' });
  await filter.fill('Transit Center');
  await form.getByLabel('Name').fill('Park Entrance');
  await form.getByLabel('Latitude').fill('39.75330');
  await form.getByLabel('Longitude').fill('-104.98000');
  await form.getByRole('button', { name: 'Add Point', exact: true }).click();
  await expect(filter).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Park Entrance', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('uses the point actions by keyboard and restores the deleted point', async ({ page }) => {
  await page.getByRole('button', { name: 'Coordinates', exact: true }).click();
  const form = page.locator('#add-by-coordinates');
  for (const lng of ['-105', '-104.99']) {
    await form.getByLabel('Latitude').fill('39.75');
    await form.getByLabel('Longitude').fill(lng);
    await form.getByRole('button', { name: 'Add Point', exact: true }).click();
  }
  await page.keyboard.press('Escape');
  const actions = page.getByRole('button', { name: 'Actions for Point 1' });
  await actions.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Zoom To' })).toBeFocused();
  await page.keyboard.press('Enter');
  await actions.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  const notice = page.locator('.map-messages');
  await expect(notice).toContainText('Deleted Point 1.');
  await expect(page.getByRole('button', { name: 'Point 2', exact: true })).toBeFocused();
  await notice.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(items(page)).toHaveCount(2);
});

test('focuses each invalid coordinate and associates the exact validation message', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Coordinates', exact: true }).click();
  const form = page.locator('#add-by-coordinates');
  const cases = [
    ['', '-105', 'Latitude', 'Enter a latitude.'],
    ['39.75', '', 'Longitude', 'Enter a longitude.'],
    ['39,75', '-105', 'Latitude', 'Enter latitude in decimal degrees, for example 39.75330.'],
    ['39.75', '105°', 'Longitude', 'Enter longitude in decimal degrees, for example -104.99000.'],
    [
      '-105',
      '39.75',
      'Latitude',
      'Latitude and longitude look swapped. Latitude comes first in Colorado, around 37 to 41.',
    ],
    [
      '39.75',
      '105.012',
      'Longitude',
      'Longitude must be negative in Colorado. Did you mean -105.01200?',
    ],
    ['33', '-105', 'Latitude', 'Latitude must be between 34.5 and 43.5 (in or near Colorado).'],
    [
      '39.75',
      '-95',
      'Longitude',
      'Longitude must be between -112.5 and -97.5 (in or near Colorado).',
    ],
  ] as const;
  for (const [lat, lng, field, message] of cases) {
    await form.getByLabel('Latitude').fill(lat);
    await form.getByLabel('Longitude').fill(lng);
    await form.getByRole('button', { name: 'Add Point', exact: true }).click();
    const input = form.getByLabel(field);
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription(message);
  }
  await expect(items(page)).toHaveCount(0);
});

test('retains badge numbers across legacy migration, deletion, undo and reload', async ({
  page,
}) => {
  await page.evaluate(() => {
    localStorage.setItem(
      'flm-walkshed-index:locations',
      JSON.stringify({
        version: 1,
        nextNumber: 6,
        locations: [
          { id: 'a', name: 'Point 2', lng: -105, lat: 39.75 },
          { id: 'b', name: 'Union Station', lng: -105, lat: 39.76 },
          { id: 'c', name: 'Point 5', lng: -105, lat: 39.77 },
        ],
      }),
    );
  });
  await page.reload();
  await ready(page);
  const badges = page.locator('.point-row .point-badge');
  await expect(badges).toHaveText(['2', '6', '5']);
  await page.getByRole('button', { name: 'Actions for Union Station' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const notice = page.locator('.map-messages');
  await expect(notice).toContainText('Deleted Union Station (Point 6).');
  await expect(badges).toHaveText(['2', '5']);
  await notice.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(badges).toHaveText(['2', '6', '5']);
  await page.reload();
  await ready(page);
  await expect(badges).toHaveText(['2', '6', '5']);
  await page.getByRole('button', { name: 'Coordinates', exact: true }).click();
  const form = page.locator('#add-by-coordinates');
  await form.getByLabel('Latitude').fill('39.78');
  await form.getByLabel('Longitude').fill('-105');
  await form.getByRole('button', { name: 'Add Point', exact: true }).click();
  await expect(badges).toHaveText(['2', '6', '5', '7']);
  await expect(notice).toContainText('Added Point 7.');
});

const uploadButton = (page: Page) => page.getByRole('button', { name: 'Upload File' });
const uploadModal = (page: Page) => page.getByRole('dialog', { name: 'Upload File' });
const fileInput = (page: Page) => uploadModal(page).getByLabel('Point File');
const mapUndo = (page: Page) =>
  page.locator('.map-area').getByRole('button', { name: 'Undo', exact: true });

async function loadFixture(page: Page, extension: string) {
  await uploadButton(page).click();
  await fileInput(page).setInputFiles(`tests/browser/fixtures/upload-points.${extension}`);
}

async function expectPreview(page: Page, extension: string) {
  const dialog = uploadModal(page);
  await expect(dialog.getByRole('status')).toHaveText(
    `upload-points.${extension}: 5 records · 3 ready · 1 possible duplicate · 1 blocked`,
  );
  await expect(dialog.getByRole('row')).toHaveCount(6);
  const offset = extension === 'csv' ? 1 : 0;
  await expect(
    dialog.getByRole('checkbox', { name: `Include record ${4 + offset}` }),
  ).not.toBeChecked();
  await expect(
    dialog.getByRole('checkbox', { name: `Include record ${5 + offset}` }),
  ).toBeDisabled();
  await expect(dialog.getByText('Outside the supported map area.')).toBeVisible();
  await expect(dialog.getByText('39.75270').first()).toBeVisible();
  await expect(dialog.getByText('Automatic')).toBeVisible();
  await expect(dialog.getByText('Possible duplicate · check Include to import')).toBeVisible();
}

test('shows format examples and imports the downloaded CSV template', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await uploadButton(page).click();
  const dialog = uploadModal(page);
  await expect(fileInput(page)).toHaveAccessibleDescription(/WGS 84.*100 points/);
  const examples = dialog.getByText('File format examples', { exact: true });
  const downloadLink = dialog.getByRole('link', { name: 'Download CSV template' });
  await expect(downloadLink).toBeHidden();
  await examples.press('Enter');
  await expect(dialog.getByRole('heading', { name: 'GeoJSON', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'KML', exact: true })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), downloadLink.click()]);
  expect(download.suggestedFilename()).toBe('point-upload-template.csv');
  await fileInput(page).setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'text/csv',
    buffer: await readFile(await download.path()),
  });
  await expect(dialog.getByRole('row').nth(1)).toContainText('Transit Center');
  await dialog.getByRole('button', { name: 'Add 1 Point', exact: true }).click();
  await expect(items(page).first()).toContainText('Transit Center');
});

test('uploads a CSV and adds the ready records with one undo', async ({ page }) => {
  await loadFixture(page, 'csv');
  await expectPreview(page, 'csv');
  await uploadModal(page).getByRole('button', { name: 'Add 3 Points' }).click();
  await expect(items(page).locator('.location-number')).toHaveText(['1', '2', '3']);
  await expect(items(page).locator('.location-name')).toHaveText([
    'Union Station',
    'Civic Center',
    'Point 3',
  ]);
  await expect(
    page.getByText('Added 3 points from upload-points.csv.', { exact: true }),
  ).toBeVisible();
  await mapUndo(page).click();
  await expect(items(page)).toHaveCount(0);
});

test('selects a valid CSV point after a blocked row at the same coordinates', async ({ page }) => {
  await uploadButton(page).click();
  const dialog = uploadModal(page);
  await fileInput(page).setInputFiles({
    name: 'blocked-first.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`name,lat,lng\n${'x'.repeat(201)},39.75,-105\n\n"Union" ,39.75,-105`),
  });
  await expect(dialog.getByRole('status')).toHaveText(
    'blocked-first.csv: 2 records · 1 ready · 1 blocked',
  );
  await expect(dialog.getByRole('checkbox', { name: 'Include record 2' })).toBeDisabled();
  await expect(dialog.getByRole('checkbox', { name: 'Include record 4' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Add 1 Point' }).click();
  await expect(items(page).locator('.location-name')).toHaveText(['Union']);
});

test('replaces current points from a GeoJSON file', async ({ page }) => {
  const canvas = await page.locator('.maplibregl-canvas').boundingBox();
  if (!canvas) throw Error('no map');
  await addOnMap(page, canvas.width / 2, canvas.height / 2);
  await addOnMap(page, canvas.width / 2 + 25, canvas.height / 2);
  await items(page)
    .first()
    .getByRole('button', { name: /^Actions for/ })
    .press('ArrowDown');
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(items(page).locator('.location-number')).toHaveText(['2']);
  await loadFixture(page, 'geojson');
  const dialog = uploadModal(page);
  await expect(dialog.getByRole('radio', { name: 'Add to Current Points (1)' })).toBeChecked();
  await dialog.getByRole('radio', { name: 'Replace Current Points' }).check();
  await expectPreview(page, 'geojson');
  await dialog.getByRole('button', { name: 'Replace with 3 Points' }).click();
  await expect(items(page).locator('.location-number')).toHaveText(['1', '2', '3']);
  await mapUndo(page).click();
  await expect(items(page).locator('.location-number')).toHaveText(['2']);
  await expect(items(page).locator('.location-name')).toHaveText(['Point 2']);
});

test('reads a KML file', async ({ page }) => {
  await loadFixture(page, 'kml');
  await expectPreview(page, 'kml');
  await uploadModal(page).getByRole('button', { name: 'Add 3 Points' }).click();
  await expect(items(page).locator('.location-name')).toHaveText([
    'Union Station',
    'Civic Center',
    'Point 3',
  ]);
});

test('reports an unreadable file without changing points', async ({ page }) => {
  await addOnMap(page, 300, 250);
  await uploadButton(page).click();
  const dialog = uploadModal(page);
  await fileInput(page).setInputFiles({
    name: 'damaged.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('name,lat\nUnion Station,39.7'),
  });
  const error = 'CSV needs latitude and longitude columns in WGS 84 decimal degrees.';
  await expect(dialog.getByRole('alert')).toHaveText(error);
  await expect(fileInput(page)).toHaveAccessibleDescription(new RegExp(error.replace('.', '\\.')));
  await expect(fileInput(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('button', { name: 'Add 0 Points' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(items(page).locator('.location-name')).toHaveText(['Point 1']);
});

test('upload dialog works from the keyboard and returns focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Coordinates', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(uploadButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(fileInput(page)).toBeFocused();
  await fileInput(page).setInputFiles('tests/browser/fixtures/upload-points.csv');
  const dialog = uploadModal(page);
  await expect(dialog.getByRole('status')).toContainText('3 ready');
  await page.keyboard.press('Tab');
  await expect(dialog.getByText('File format examples', { exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('region', { name: 'File records' })).toBeFocused();
  for (const record of [2, 3, 4, 5]) {
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('checkbox', { name: `Include record ${record}` })).toBeFocused();
  }
  await page.keyboard.press('Space');
  await expect(dialog.getByRole('button', { name: 'Add 4 Points' })).toBeEnabled();
  await expect(dialog.getByText('Possible duplicate · included')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Add 4 Points' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(uploadButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('table')).toHaveCount(0);
  await fileInput(page).setInputFiles('tests/browser/fixtures/upload-points.csv');
  await expect(dialog.getByRole('button', { name: 'Add 3 Points' })).toBeEnabled();
});

test('keeps explicit choices across modes and allows replacement at capacity', async ({ page }) => {
  await page.evaluate(() => {
    const locations = Array.from({ length: 100 }, (_, i) => ({
      id: String(i),
      number: i + 1,
      name: `Existing ${i + 1}`,
      lng: -105.0002,
      lat: 39.7527,
    }));
    localStorage.setItem(
      'flm-walkshed-index:locations',
      JSON.stringify({ version: 2, nextNumber: 101, locations }),
    );
  });
  await page.reload();
  await expect(items(page)).toHaveCount(100);
  await loadFixture(page, 'csv');
  const dialog = uploadModal(page);
  const existingDuplicate = dialog.getByRole('checkbox', { name: 'Include record 2' });
  await expect(existingDuplicate).not.toBeChecked();
  const readyPoint = dialog.getByRole('checkbox', { name: 'Include record 3' });
  await readyPoint.uncheck();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Select at most 0 records. The limit is 100 points.',
  );
  await expect(dialog.getByRole('button', { name: 'Add 1 Point' })).toBeDisabled();
  await dialog.getByRole('radio', { name: 'Replace Current Points' }).check();
  await expect(existingDuplicate).toBeChecked();
  await expect(readyPoint).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Replace with 2 Points' }).click();
  await expect(items(page)).toHaveCount(2);
});

test('wraps point actions without shrinking touch targets at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const layout = await page.locator('.point-actions button').evaluateAll((buttons) =>
    buttons.map((button) => {
      const { y, height } = button.getBoundingClientRect();
      return { y, height, fits: button.scrollWidth <= button.clientWidth };
    }),
  );
  expect(layout).toHaveLength(3);
  expect(new Set(layout.map(({ y }) => y)).size).toBeGreaterThan(1);
  for (const button of layout) {
    expect(button.height).toBeGreaterThanOrEqual(40);
    expect(button.fits).toBe(true);
  }
});
