import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { type FeatureServer, startFeatureServer } from './featureserver-server';
import { stubServices } from './stubs';

const title = 'First/Last Mile Walkshed Index';
const menu = (page: Page) => page.getByRole('button', { name: 'Project', exact: true });
const items = (page: Page) => page.locator('.location-list li');
const map = (page: Page) => page.locator('.map-area');
const minutes = (page: Page) => page.getByRole('textbox', { name: 'Walk Time' });
const speed = (page: Page) => page.getByRole('textbox', { name: 'Walking Speed (mph)' });
const save = (page: Page) => page.getByRole('dialog', { name: 'Save Project' });
const confirm = (page: Page) => page.getByRole('dialog', { name: 'Replace Unsaved Project?' });

let fixture: FeatureServer | null = null;
test.afterEach(async () => {
  await fixture?.stop();
  fixture = null;
});

async function openApp(page: Page, width = 1366, source?: string) {
  await stubServices(page);
  await page.setViewportSize({ width, height: 844 });
  if (source) {
    await page.addInitScript((url) => {
      localStorage.setItem(
        'flm-walkshed-index:walkshed-source',
        JSON.stringify({ version: 1, url }),
      );
    }, source);
  }
  await page.goto('/');
  await expect(map(page)).toHaveAttribute('data-basemap-state', 'ready');
}

async function choose(page: Page, action: 'New Project' | 'Open Project…' | 'Save Project') {
  await menu(page).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

async function addPoint(page: Page, lat = '40.0007', lng = '-104.9993') {
  const trigger = page.getByRole('button', { name: 'Add by Coordinates' });
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
  const form = page.locator('#add-by-coordinates');
  await form.getByLabel('Latitude').fill(lat);
  await form.getByLabel('Longitude').fill(lng);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
}

async function downloadProject(page: Page, name: string) {
  await save(page).getByLabel('Project Name').fill(name);
  const download = page.waitForEvent('download');
  await save(page).getByRole('button', { name: 'Save Project' }).click();
  return download;
}

async function openDownload(page: Page, path: string) {
  const picker = page.waitForEvent('filechooser');
  await choose(page, 'Open Project…');
  await (await picker).setFiles(path);
}

test('saves and reopens a project', async ({ page }) => {
  fixture = await startFeatureServer();
  await openApp(page, 1366, fixture.layerUrl);
  await addPoint(page);
  await addPoint(page, '40', '-105');
  await minutes(page).fill('20');
  await page.getByRole('button', { name: /Advanced Settings/ }).click();
  await speed(page).fill('3.1');
  await page.locator('.dev-settings summary').click();
  await page.getByRole('checkbox', { name: 'Use Sample Index Values' }).check();
  await page.getByRole('button', { name: 'Generate Walksheds' }).click();
  await expect(map(page)).toHaveAttribute('data-walkshed-count', '2');
  await page.getByRole('button', { name: 'Run Index' }).click();
  await expect(page.getByRole('table', { name: /sample index results/ })).toBeVisible();

  await choose(page, 'Save Project');
  await expect(save(page).getByLabel('Project Name')).toHaveValue('Untitled Project');
  await save(page).getByLabel('Project Name').fill(' '.repeat(3));
  await save(page).getByRole('button', { name: 'Save Project' }).click();
  await expect(save(page).getByLabel('Project Name')).toHaveAccessibleDescription(
    'Enter a project name of 100 characters or fewer.',
  );
  const download = await downloadProject(page, 'Test Project');
  expect(download.suggestedFilename()).toBe('Test Project.flm.json');
  const path = await download.path();
  const file = JSON.parse(await readFile(path, 'utf-8'));
  expect(Object.keys(file).sort()).toEqual([
    'appCommit',
    'format',
    'name',
    'points',
    'savedAt',
    'version',
    'walkshed',
  ]);
  expect(file.walkshed).toEqual({ visibleMinutes: 20, walkSpeedMph: 3.1 });
  expect(file.points.nextNumber).toBe(3);
  expect(file.points.locations.map(({ number }: { number: number }) => number)).toEqual([1, 2]);
  await expect(page).toHaveTitle(`Test Project – ${title}`);
  await expect(menu(page)).toBeFocused();

  await page.getByRole('searchbox', { name: 'Filter Points' }).fill('nothing matches');
  await openDownload(page, path);
  await expect(items(page)).toHaveCount(2);
  await expect(map(page)).toHaveAttribute('data-walkshed-count', '0');
  await expect(page.getByRole('table', { name: /sample index results/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clear Index' })).toHaveCount(0);
  await expect(page.locator('.walkshed-source')).toHaveText(fixture.layerUrl);
  await expect(
    page.getByText('Opened Test Project: 2 points. Generate walksheds to see results.'),
  ).toBeVisible();

  await choose(page, 'New Project');
  await expect(page).toHaveTitle(title);
  await expect(items(page)).toHaveCount(0);
  await expect(minutes(page)).toHaveValue('20');
  await expect(speed(page)).toHaveValue('3.1');
  await minutes(page).fill('25');
  await speed(page).fill('2.6');
  await openDownload(page, path);
  await expect(confirm(page)).toHaveCount(0);
  await expect(page).toHaveTitle(`Test Project – ${title}`);
  await expect(items(page).locator('.location-number')).toHaveText(['1', '2']);
  const pointButtons = items(page).getByRole('button', { name: /^Point [12]$/ });
  await expect(pointButtons.nth(0)).toHaveAccessibleName('Point 1');
  await expect(pointButtons.nth(1)).toHaveAccessibleName('Point 2');
  await expect(minutes(page)).toHaveValue('20');
  await expect(speed(page)).toHaveValue('3.1');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('asks before discarding unsaved changes', async ({ page }) => {
  await openApp(page);
  await addPoint(page);
  await page.reload();
  await expect(map(page)).toHaveAttribute('data-basemap-state', 'ready');
  await choose(page, 'New Project');
  await expect(confirm(page)).toContainText('Untitled Project has unsaved changes.');
  await confirm(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(items(page)).toHaveCount(1);
  await expect(menu(page)).toBeFocused();

  await choose(page, 'New Project');
  await confirm(page).getByRole('button', { name: 'Discard Changes' }).click();
  await expect(items(page)).toHaveCount(0);

  await addPoint(page);
  await choose(page, 'Open Project…');
  await expect(confirm(page)).toBeVisible();
  await confirm(page).getByRole('button', { name: 'Save First' }).click();
  const pendingPicker = page.waitForEvent('filechooser');
  const download = await downloadProject(page, 'Saved First');
  const path = await download.path();
  await expect(items(page)).toHaveCount(1);
  const file = JSON.parse(await readFile(path, 'utf-8'));
  const chooser = await pendingPicker;
  await chooser.setFiles({
    name: 'Incoming.flm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ ...file, name: 'Incoming', points: { locations: [], nextNumber: 1 } }),
    ),
  });
  await expect(page).toHaveTitle(`Incoming – ${title}`);
  await expect(items(page)).toHaveCount(0);
});

test('rejects a damaged project without changing the workspace', async ({ page }) => {
  await openApp(page);
  await addPoint(page);
  await minutes(page).fill('21');
  await choose(page, 'Open Project…');
  const pendingPicker = page.waitForEvent('filechooser');
  await confirm(page).getByRole('button', { name: 'Discard Changes' }).click();
  await (await pendingPicker).setFiles({
    name: 'damaged.flm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      '{"format":"flm-walkshed-project","version":1,"savedAt":"2026-12-11T10:00:00Z","appCommit":"local","name":"Damaged","points":[]}',
    ),
  });
  const error = page.getByRole('dialog', { name: 'Could Not Open Project' });
  await expect(error).toContainText('This project file is damaged: points is invalid.');
  await expect(error.getByRole('button', { name: 'OK' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(error).toBeHidden();
  await expect(menu(page)).toBeFocused();
  await expect(items(page)).toHaveCount(1);
  await expect(minutes(page)).toHaveValue('21');
  await expect(page).toHaveTitle(title);
  await expect(page.getByRole('button', { name: 'Undo', exact: true }).last()).toBeEnabled();
});

test('opening another project fits its points in the narrow map', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'flm-walkshed-index:locations',
      JSON.stringify({
        version: 2,
        nextNumber: 2,
        locations: [{ id: 'east', number: 1, name: 'East', lng: -105, lat: 39.75 }],
      }),
    );
  });
  await openApp(page, 390);
  const mapView = page.getByTestId('map');
  await expect(mapView).toHaveAttribute('data-bounds', /^-105/);
  const fitsNewPoints = async () => {
    const value = await mapView.getAttribute('data-bounds');
    if (!value) return false;
    const [west = 0, south = 0, east = 0, north = 0] = value.split(',').map(Number);
    return west <= -108.56 && south <= 39.06 && east >= -108.52 && north >= 39.08;
  };
  expect(await fitsNewPoints()).toBe(false);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await choose(page, 'Open Project…');
  const picker = page.waitForEvent('filechooser');
  await confirm(page).getByRole('button', { name: 'Discard Changes' }).click();
  await (await picker).setFiles({
    name: 'west.flm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'flm-walkshed-project',
        version: 1,
        savedAt: '2026-12-11T10:00:00.000Z',
        appCommit: 'local',
        name: 'Western points',
        points: {
          nextNumber: 6,
          locations: [
            { id: 'west-1', number: 2, name: 'West 1', lng: -108.56, lat: 39.06 },
            { id: 'west-2', number: 5, name: 'West 2', lng: -108.52, lat: 39.08 },
          ],
        },
        walkshed: { visibleMinutes: 15, walkSpeedMph: 2.8 },
      }),
    ),
  });
  await expect(page).toHaveTitle(`Western points – ${title}`);
  await expect.poll(fitsNewPoints).toBe(true);
});

for (const width of [1366, 390]) {
  test(`project menu and save dialog work from the keyboard at ${width}px`, async ({ page }) => {
    await openApp(page, width);
    const narrowMenu = page.getByRole('button', { name: 'Menu', exact: true });
    if (width < 768) {
      await narrowMenu.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await expect(menu(page)).toBeFocused();
    } else {
      await menu(page).focus();
    }
    await page.keyboard.press('Enter');
    const options = page.getByRole('menu', { name: 'Project' }).getByRole('menuitem');
    await expect(options.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeFocused();
    await expect(options).toHaveCount(0);
    await page.keyboard.press('ArrowUp');
    await expect(options.nth(2)).toBeFocused();
    const bounds = await page.getByRole('menu', { name: 'Project' }).boundingBox();
    expect(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width).toBe(true);
    await page.keyboard.press('Home');
    await expect(options.nth(0)).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(save(page).getByLabel('Project Name')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(save(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(save(page).getByRole('button', { name: 'Save Project' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(save(page)).toBeHidden();
    await expect(menu(page)).toBeFocused();
    if (width < 768) {
      await page.keyboard.press('Escape');
      await expect(narrowMenu).toBeFocused();
    }
  });
}
