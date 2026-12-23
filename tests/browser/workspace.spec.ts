import { expect, type Page, test } from '@playwright/test';
import { importStation } from './station-fixture';
import { stubServices } from './stubs';

async function addStation(page: Page, lat = '39.753', lng = '-105', name = 'Union') {
  await importStation(page, name, lat, lng);
  await page.locator('.location-row').last().click();
}
test.beforeEach(async ({ page }) => {
  await stubServices(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.map-area')).toHaveAttribute('data-basemap-state', 'ready');
});

test('opens statewide with separate unavailable index and keyboard-resizable panels', async ({
  page,
}) => {
  const select = page.getByRole('button', { name: 'Select Multiple' });
  await expect(select).toBeDisabled();
  await expect(select).toHaveAttribute('title', 'Add stops to select');
  await page.getByRole('button', { name: 'Zoom In', exact: true }).click();
  await page.getByRole('button', { name: 'Reset to Statewide View' }).press('Enter');
  const bounds = (await page.getByTestId('map').getAttribute('data-bounds'))
    ?.split(',')
    .map(Number);
  expect(bounds?.[0]).toBeLessThan(-109);
  expect(bounds?.[2]).toBeGreaterThan(-102);
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await expect(page.getByRole('button', { name: 'Create Walksheds' })).toBeDisabled();
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  const runIndex = page.getByRole('button', { name: 'Run Walkshed Index' });
  await expect(runIndex).toBeDisabled();
  await expect(runIndex).toHaveAccessibleDescription(
    'Create walksheds in Step 2 before running the index.',
  );
  await page.getByRole('tab', { name: '1 Stops' }).click();
  const sidebar = page.getByRole('separator', { name: 'Resize stop controls' });
  await sidebar.focus();
  const before = Number(await sidebar.getAttribute('aria-valuenow'));
  await page.keyboard.press('ArrowRight');
  await expect(sidebar).toHaveAttribute('aria-valuenow', String(before + 10));
  await sidebar.press('Enter');
  await expect(sidebar).toHaveAttribute('aria-valuenow', String(before));
  await expect(page.getByRole('button', { name: 'Walkshed Index Results Table' })).toHaveCount(0);
  await expect(page.getByRole('separator', { name: 'Resize results panel' })).toHaveCount(0);
  await expect(page.getByText('Analysis workspace', { exact: true })).toHaveCount(0);
  const collapse = page.getByRole('button', { name: 'Collapse Sidebar' });
  await expect(collapse).toHaveAttribute('title', 'Collapse Sidebar');
  await collapse.press('Enter');
  await expect(page.getByRole('button', { name: 'Add on Map' })).toBeHidden();
  const expand = page.getByRole('button', { name: 'Expand Sidebar' });
  await expect(expand).toHaveAttribute('title', 'Expand Sidebar');
  const walksheds = page.getByRole('tab', { name: '2 Walksheds' });
  await expect(walksheds).toBeInViewport();
  await walksheds.click();
  await expect(page.getByRole('tabpanel', { name: '2 Walksheds' })).toBeVisible();
  await page.getByRole('tab', { name: '1 Stops' }).click();
  await expect(page.getByRole('button', { name: 'Add on Map' })).toBeVisible();
});

test('renames with the keyboard and can undo clearing stops', async ({ page }) => {
  await addStation(page, '39.7', '-105', 'Station 1');
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Rename', exact: true }).press('Enter');
  const name = page.getByRole('textbox', { name: 'Stop Name' });
  await expect(name).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Union Station');
  await page.keyboard.press('Enter');
  await expect(page.locator('.location-name')).toHaveText('Union Station');
  await page.getByRole('button', { name: 'Clear All Stops', exact: true }).click();
  await expect(page.locator('.location-list li')).toHaveCount(0);
  const undo = page.getByRole('button', { name: 'Undo: clear all stops', exact: true });
  await expect(undo).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.location-list li')).toHaveCount(1);
  await expect(page.locator('.location-name')).toHaveText('Union Station');
});

test('a map move is a draft until saved and Escape restores the original position', async ({
  page,
}) => {
  await addStation(page);
  const coords = page.locator('.location-coords');
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  const original = await coords.textContent();
  await page.locator('.maplibregl-canvas').click({ position: { x: 400, y: 250 } });
  await expect(coords).not.toHaveText(original ?? '');
  await page.keyboard.press('Escape');
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(coords).toHaveText(original ?? '');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Save Move' })).toHaveCount(0);
  await page.locator('body').press('Control+z');
  await expect(page.locator('.location-list li')).toHaveCount(0);
});

test('layer controls and fit-to-all do not change analysis inputs or filter scope', async ({
  page,
}) => {
  await addStation(page);
  await addStation(page, '40.1', '-105.2', 'North');
  const filter = page.getByLabel('Search Stop Names');
  await expect(filter).toHaveAttribute('placeholder', 'Search stop name');
  await filter.fill('No matching station');
  await expect(page.getByText('No stop names match.')).toBeVisible();
  await filter.fill('Union');
  await expect(page.locator('.location-list li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Fit Map to Stops' }).click();
  await expect
    .poll(async () => {
      const bounds = (await page.getByTestId('map').getAttribute('data-bounds'))
        ?.split(',')
        .map(Number);
      return (
        !!bounds &&
        (bounds[0] ?? 0) <= -105.2 &&
        (bounds[2] ?? -180) >= -105 &&
        (bounds[1] ?? 90) <= 39.753 &&
        (bounds[3] ?? 0) >= 40.1
      );
    })
    .toBe(true);
  const legend = page.getByRole('region', { name: 'Legend' });
  const layers = page.getByRole('button', { name: 'Layers', exact: true });
  const [legendBeforeOpen, layersBeforeOpen] = await Promise.all([
    legend.boundingBox(),
    layers.boundingBox(),
  ]);
  if (!legendBeforeOpen || !layersBeforeOpen) throw new Error('Legend or Layers is missing');
  expect(legendBeforeOpen.y + legendBeforeOpen.height).toBeLessThan(layersBeforeOpen.y);
  await layers.press('Enter');
  const [legendAfterOpen, layerOptions] = await Promise.all([
    legend.boundingBox(),
    page.getByRole('group', { name: 'Map layers' }).boundingBox(),
  ]);
  if (!legendAfterOpen || !layerOptions) throw new Error('Legend or layer options are missing');
  expect(legendAfterOpen.y).toBeCloseTo(legendBeforeOpen.y, 0);
  expect(layersBeforeOpen.y + layersBeforeOpen.height).toBeLessThan(layerOptions.y);
  await page.getByRole('checkbox', { name: 'Stops', exact: true }).uncheck();
  await expect(page.locator('.map-area')).toHaveAttribute('data-stations-visible', 'false');
  await expect(filter).toHaveValue('Union');
  await expect(page.locator('.location-list li')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(layers).toBeFocused();

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 845 });
    await expect(layers).toBeInViewport({ ratio: 0.99 });
    const [narrowLegend, search] = await Promise.all([
      legend.boundingBox(),
      page.locator('.map-search').boundingBox(),
    ]);
    if (!narrowLegend || !search) throw new Error('Legend or map search is missing');
    expect(narrowLegend.y).toBeGreaterThanOrEqual(search.y + search.height);
    await layers.press('Enter');
    await expect(page.getByRole('group', { name: 'Map layers' })).toBeVisible();
    const narrowLegendOpen = await legend.boundingBox();
    if (!narrowLegendOpen) throw new Error('Legend is missing with Layers open');
    expect(narrowLegendOpen.y).toBeCloseTo(narrowLegend.y, 0);
    await page.keyboard.press('Escape');
    await expect(layers).toHaveAttribute('aria-expanded', 'false');
    await expect(layers).toBeFocused();
  }
});

test('the Project menu fits on a phone and closes with Escape or Tab', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Project', exact: true });
  const projectName = page.getByRole('textbox', { name: 'Project Name' });
  const brandBox = await page.locator('.app-brand').boundingBox();
  const controlsBox = await page.locator('.project-controls').boundingBox();
  const guidanceBox = await page.getByRole('navigation', { name: 'Guidance' }).boundingBox();
  if (!brandBox || !controlsBox || !guidanceBox) throw Error('Header controls are missing');
  expect(controlsBox.x).toBeGreaterThanOrEqual(brandBox.x + brandBox.width);
  expect(guidanceBox.x + guidanceBox.width).toBeGreaterThan(1400);
  await page.screenshot({ path: 'test-results/project-header-desktop.png' });
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(projectName).toBeHidden();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(projectName).toHaveValue('');
  await expect(projectName).toHaveAttribute('placeholder', 'Untitled Project');
  await expect(page.locator('.save-project')).toBeDisabled();
  await expect(page.locator('.project-save-status')).toBeEmpty();
  await projectName.fill('Downtown station comparison');
  const projectStatus = page.locator('.project-save-status');
  await expect(projectStatus).toHaveText('Unsaved changes');
  const nameBox = await projectName.boundingBox();
  const statusBox = await page.locator('.project-dirty-dot').boundingBox();
  const projectBox = await trigger.boundingBox();
  if (!nameBox || !statusBox || !projectBox) throw Error('Project controls have no visible bounds');
  expect(nameBox.x + nameBox.width).toBeLessThan(projectBox.x);
  expect(statusBox.x + statusBox.width).toBeLessThan(nameBox.x);
  expect(statusBox.y + statusBox.height / 2).toBeCloseTo(nameBox.y + nameBox.height / 2, 0);
  await expect(projectName).toHaveAccessibleDescription('Unsaved changes');
  await expect(projectStatus).toHaveCSS('clip-path', 'none');
  await page.screenshot({ path: 'test-results/project-header-narrow.png' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const actions = page.getByRole('group', { name: 'Project actions' });
  await expect(actions).toBeVisible();
  await expect(actions.getByRole('button')).toHaveCount(3);
  await expect(actions.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  const bounds = await actions.boundingBox();
  if (!bounds) throw Error('Project menu has no visible bounds');
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(actions).toHaveCount(0);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Rename', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('.save-project')).toBeFocused();
  await expect(actions).toHaveCount(0);

  await trigger.press('Enter');
  await actions.getByRole('button', { name: 'Open', exact: true }).press('Enter');
  const unsaved = page.getByRole('dialog', { name: 'Unsaved changes' });
  await expect(unsaved.getByRole('button', { name: /^Close/ })).toHaveCount(0);
  await expect(unsaved.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await unsaved.screenshot({ path: 'output/dec16-unsaved-changes.png' });
  await page.keyboard.press('Escape');
  await expect(unsaved).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(projectName).toHaveValue('Downtown station comparison');
});

test('Project Name stops at the length a project file accepts', async ({ page }) => {
  const projectName = page.getByRole('textbox', { name: 'Project Name' });
  await projectName.fill('x'.repeat(120));
  await expect(projectName).toHaveValue('x'.repeat(100));
});

test('Start Over protects unsaved work and returns to an empty Add Stops', async ({ page }) => {
  await addStation(page);
  const projectName = page.getByRole('textbox', { name: 'Project Name' });
  await projectName.fill('Review project');
  const indexTab = page.getByRole('tab', { name: '3 Index Analysis' });
  await indexTab.click();

  const project = page.getByRole('button', { name: 'Project', exact: true });
  const confirmation = page.getByRole('dialog', { name: 'Start over?' });
  const requestReset = async () => {
    await project.press('Enter');
    await page.getByRole('button', { name: 'New', exact: true }).press('Enter');
    await expect(confirmation).toContainText('You have unsaved changes.');
    await expect(confirmation.getByRole('button', { name: /^Close/ })).toHaveCount(0);
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
  };

  await requestReset();
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
  await expect(project).toBeFocused();
  await expect(projectName).toHaveValue('Review project');
  await expect(indexTab).toHaveAttribute('aria-selected', 'true');

  await requestReset();
  const download = page.waitForEvent('download');
  await confirmation.getByRole('button', { name: 'Save and Continue' }).press('Enter');
  expect((await download).suggestedFilename()).toBe('Review project.flm.json');
  const addStops = page.getByRole('tab', { name: '1 Stops' });
  await expect(addStops).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.location-list li')).toHaveCount(0);
  await expect(projectName).toHaveValue('');
  await expect(page.locator('.project-save-status')).toBeEmpty();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await projectName.fill('Discard example');
  await requestReset();
  const bounds = await confirmation.boundingBox();
  if (!bounds) throw Error('Start Over confirmation has no visible bounds');
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await confirmation.getByRole('button', { name: 'Continue Without Saving' }).press('Enter');
  await expect(confirmation).toHaveCount(0);
  await expect(projectName).toHaveValue('');
  await expect(addStops).toHaveAttribute('aria-selected', 'true');
});

test('a phone shows a header menu, a dismissible notice and a collapsed legend', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const projectName = page.getByRole('textbox', { name: 'Project Name' });
  const methodology = page.getByRole('link', { name: /^Methodology/ });
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(projectName).toBeHidden();
  await expect(methodology).toBeHidden();
  await menu.click();
  await expect(projectName).toBeVisible();
  await page.getByRole('button', { name: 'Help & Resources' }).click();
  await expect(methodology).toBeInViewport();
  await projectName.press('Escape');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await page.locator('.map-area').click({ position: { x: 200, y: 300 } });
  await expect(projectName).toBeHidden();

  const legendToggle = page.getByRole('button', { name: 'Legend', exact: true });
  await expect(legendToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#legend-items')).toBeHidden();
  await legendToggle.click();
  await expect(page.locator('#legend-items')).toBeVisible();

  const notice = page.getByRole('note');
  await expect(notice).toContainText('This tool is designed for larger screens.');
  await notice.getByRole('button', { name: 'Dismiss Notice' }).click();
  await expect(notice).toHaveCount(0);
  await expect(menu).toBeFocused();
  await page.reload();
  await expect(page.locator('.map-area')).toHaveAttribute('data-basemap-state', 'ready');
  await expect(page.getByRole('note')).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(menu).toBeHidden();
  await expect(projectName).toBeVisible();
});

test('Help returns focus and the workspace reflows at zoom-equivalent widths', async ({ page }) => {
  await page.getByRole('button', { name: 'Help & Resources', exact: true }).click();
  await page.getByRole('button', { name: 'About This Tool' }).click();
  await expect(page.getByRole('dialog', { name: 'About This Tool' })).toContainText(
    'Street requests send analysis-area rectangles',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Help & Resources', exact: true })).toBeFocused();
  for (const width of [1280, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await expect(page.getByRole('button', { name: 'Zoom In' })).toBeVisible();
    const tabs = page.getByRole('tablist', { name: 'Analysis steps' }).getByRole('tab');
    for (const tab of await tabs.all()) {
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(tab).toBeInViewport();
      const labelFits = await tab.evaluate((button) => {
        const label = button.lastElementChild;
        return (
          !!label && label.getBoundingClientRect().right <= button.getBoundingClientRect().right
        );
      });
      expect(labelFits).toBe(true);
      await expect(page.getByRole('tabpanel')).toBeInViewport();
    }
  }
});

test('selecting an offscreen station pans to it without changing the zoom', async ({ page }) => {
  await addStation(page);
  await addStation(page, '40.1', '-105.2', 'North');
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Zoom To', exact: true }).click();
  await expect
    .poll(async () => {
      const bounds = (await page.getByTestId('map').getAttribute('data-bounds'))
        ?.split(',')
        .map(Number);
      return !!bounds && (bounds[1] ?? 90) <= 40.1 && (bounds[3] ?? 0) >= 40.1;
    })
    .toBe(true);
  await expect
    .poll(async () => Number(await page.getByTestId('map').getAttribute('data-zoom')))
    .toBeGreaterThanOrEqual(15);
  const zoom = Number(await page.getByTestId('map').getAttribute('data-zoom'));
  await page.locator('.location-row').filter({ hasText: 'Union' }).click();
  await expect
    .poll(async () => {
      const bounds = (await page.getByTestId('map').getAttribute('data-bounds'))
        ?.split(',')
        .map(Number);
      return (
        !!bounds &&
        (bounds[0] ?? 0) <= -105 &&
        (bounds[2] ?? -180) >= -105 &&
        (bounds[1] ?? 90) <= 39.753 &&
        (bounds[3] ?? 0) >= 39.753
      );
    })
    .toBe(true);
  expect(Number(await page.getByTestId('map').getAttribute('data-zoom'))).toBe(zoom);
});

test('hidden stations are temporarily revealed for inspection without changing layer preferences', async ({
  page,
}) => {
  await addStation(page);
  const legend = page.getByRole('region', { name: 'Legend' });
  const layers = page.getByRole('button', { name: 'Layers', exact: true });
  const [legendBeforeOpen, layersBeforeOpen] = await Promise.all([
    legend.boundingBox(),
    layers.boundingBox(),
  ]);
  if (!legendBeforeOpen || !layersBeforeOpen) throw new Error('Legend or Layers is missing');
  expect(legendBeforeOpen.y + legendBeforeOpen.height).toBeLessThan(layersBeforeOpen.y);
  await layers.press('Enter');
  const [legendAfterOpen, layerOptions] = await Promise.all([
    legend.boundingBox(),
    page.getByRole('group', { name: 'Map layers' }).boundingBox(),
  ]);
  if (!legendAfterOpen || !layerOptions) throw new Error('Legend or layer options are missing');
  expect(legendAfterOpen.y).toBeCloseTo(legendBeforeOpen.y, 0);
  expect(layersBeforeOpen.y + layersBeforeOpen.height).toBeLessThan(layerOptions.y);
  await page.getByRole('checkbox', { name: 'Stops', exact: true }).uncheck();
  await page.keyboard.press('Escape');
  await page.locator('.location-row').click();
  await expect(page.locator('.location-row')).toHaveAttribute('aria-pressed', 'false');
  const hidden = await page.locator('.maplibregl-canvas').screenshot();
  await page.locator('.location-row').click();
  await expect(page.locator('.location-row')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => (await page.locator('.maplibregl-canvas').screenshot()).equals(hidden))
    .toBe(false);
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Stops', exact: true })).not.toBeChecked();
  await page.screenshot({
    path: 'docs/planning/handoff-uiux-evidence/concept-pass/04-hidden-station-inspection.png',
  });
});
