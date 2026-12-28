import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { stubServices } from './stubs';

const evidence = 'docs/planning/handoff-uiux-evidence/implemented';
const csv =
  'id,name,longitude,latitude\n001,Station A,-105,39.753\n002,Station B,-105.003,39.754\n003,Station C,-104.999,39.756';
async function upload(page: Page, text = csv) {
  await page.getByRole('button', { name: 'Upload File', exact: true }).click();
  await page
    .getByLabel('Choose Stop File')
    .setInputFiles({ name: 'stations.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
}
async function stations(page: Page) {
  await upload(page);
  await page.getByRole('button', { name: 'Import 3 Stops', exact: true }).click();
}
async function generate(page: Page) {
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await page.getByRole('button', { name: 'Create Walksheds', exact: true }).click();
  await expect(page.locator('.walkshed-status')).toContainText('Built 3');
}
test.beforeEach(async ({ page }) => {
  await stubServices(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.map-area')).toHaveAttribute('data-basemap-state', 'ready');
});
test('enables a sample preview from the analysis step', async ({ page }) => {
  await stations(page);
  await generate(page);
  await page.locator('.dev-settings summary').press('Enter');
  await page.getByLabel('Use Sample Index Values').uncheck();
  await page.locator('.dev-settings summary').press('Enter');
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  const run = page.getByRole('button', { name: 'Run Walkshed Index', exact: true });
  await expect(run).toBeDisabled();
  await page.getByRole('button', { name: 'Enable Sample Scores' }).press('Enter');
  await expect(run).toBeEnabled();
});

test('WF01 required controls, keyboard upload preview, invalid correction and atomic undo', async ({
  page,
}) => {
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await expect(page.getByRole('button', { name: 'Create Walksheds', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Time', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Distance', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await expect(
    page.getByRole('button', { name: 'Run Walkshed Index', exact: true }),
  ).toBeDisabled();
  await page.getByRole('tab', { name: '1 Stops' }).click();
  await page.screenshot({ path: `${evidence}/wf01.png`, fullPage: true });
  await page.getByRole('button', { name: 'Upload File', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Upload File', exact: true })).toBeFocused();
  await upload(page, `${csv}\n004,Invalid,105,39.7`);
  await expect(page.getByRole('status').filter({ hasText: 'need correction' })).toContainText(
    '3 valid · 1 need correction',
  );
  await expect(page.getByLabel('Include Record 5')).toBeDisabled();
  await page.screenshot({ path: `${evidence}/wf02-upload.png`, fullPage: true });
  await page.getByLabel('Longitude for Record 5').fill('-105.1');
  await page.getByLabel('Include Record 5').check();
  await page.getByRole('button', { name: 'Import 4 Stops', exact: true }).click();
  await expect(page.locator('.location-list li:visible')).toHaveCount(4);
  await page.locator('body').press('Control+z');
  await expect(page.locator('.location-list li:visible')).toHaveCount(0);
});
test('workflow bar labels each panel and preserves station edits and settings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1077, height: 650 });
  const tabs = page.getByRole('tablist', { name: 'Analysis steps' });
  const stationTab = tabs.getByRole('tab', { name: '1 Stops' });
  const walkshedTab = tabs.getByRole('tab', { name: '2 Walksheds' });
  const indexTab = tabs.getByRole('tab', { name: '3 Index Analysis' });
  await expect(stationTab).toHaveAttribute('aria-selected', 'true');
  await expect(tabs).toHaveCSS('display', 'flex');
  await expect(page.locator('#sidebar-content > [role="tabpanel"] h2')).toHaveCount(0);
  await expect(stationTab).toHaveCSS('border-bottom-color', 'rgb(52, 86, 109)');
  const activeNumber = stationTab.locator('.analysis-tab-number');
  await expect(activeNumber).toHaveCSS('border-radius', '50%');
  await expect(activeNumber).toHaveCSS('background-color', 'rgb(52, 86, 109)');
  await expect(activeNumber).toHaveCSS('color', 'rgb(255, 255, 255)');
  const entryButtons = page.locator('.station-tools button');
  await expect(entryButtons).toHaveText(['Add on Map', 'Upload File']);
  const rows = await entryButtons.evaluateAll((buttons) =>
    buttons.map((button) => button.getBoundingClientRect().top),
  );
  expect(new Set(rows).size).toBe(1);
  await expect(page.locator('.examples-footer summary')).toBeVisible();
  await page.screenshot({ path: `${evidence}/wf01-step-tabs.png`, fullPage: true });

  const records = Array.from(
    { length: 21 },
    (_, index) => `${index + 1},Station ${index + 1},-104.95,39.${7530 - index}`,
  );
  await upload(page, ['id,name,longitude,latitude', ...records].join('\n'));
  await page.getByRole('button', { name: 'Import 21 Stops', exact: true }).click();
  await expect(page.locator('.location-list > li')).toHaveCount(21);
  const handle = page.locator('.station-list-resize');
  const listHeight = () => page.locator('.location-list').evaluate((el) => el.clientHeight);
  const compact = await listHeight();
  await handle.press('ArrowDown');
  expect(await listHeight()).toBeGreaterThan(compact);
  await handle.press('Home');
  expect(await listHeight()).toBe(compact);
  await handle.click();
  expect(await listHeight()).toBeGreaterThan(compact);
  await handle.click();
  expect(await listHeight()).toBe(compact);

  await expect(page.getByRole('tabpanel', { name: '1 Stops', includeHidden: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Configure Walksheds' })).toHaveCount(0);
  await page.locator('.location-list li:visible').last().scrollIntoViewIfNeeded();
  await expect(tabs).toBeInViewport();
  await expect(page.locator('.workflow-footer:visible button')).toBeInViewport({ ratio: 1 });
  const searchPlaces = page.getByRole('combobox', { name: 'Search Places' });
  await expect(searchPlaces).toBeVisible();
  await stationTab.press('ArrowRight');
  await expect(searchPlaces).toBeVisible();
  await expect(walkshedTab).toBeFocused();
  await expect(walkshedTab).toHaveAttribute('aria-selected', 'true');
  await expect(walkshedTab).toHaveCSS('border-bottom-color', 'rgb(52, 86, 109)');
  await expect(page.getByLabel('Walk Time (min)')).toHaveValue('10');
  await expect(page.getByRole('slider', { name: 'Walking Time Slider' })).toHaveValue('10');
  await expect(
    page.locator('summary:visible').filter({ hasText: /^Optional Settings/ }),
  ).toBeVisible();
  await expect(page.getByRole('tabpanel', { name: '2 Walksheds' })).toBeVisible();
  await expect(page.getByRole('tabpanel', { name: '1 Stops', includeHidden: true })).toBeHidden();
  await page.getByLabel('Walk Time (min)').fill('17');
  await walkshedTab.press('End');
  await expect(searchPlaces).toBeVisible();
  await expect(indexTab).toBeFocused();
  await expect(indexTab).toHaveCSS('border-bottom-color', 'rgb(52, 86, 109)');
  await expect(page.getByRole('tabpanel', { name: '3 Index Analysis' })).toBeVisible();
  await indexTab.press('Home');
  await expect(searchPlaces).toBeVisible();
  await expect(stationTab).toBeFocused();

  const firstStation = page.locator('.location-list li:visible').first();
  await firstStation.locator('.location-row').click();
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await firstStation.getByRole('button', { name: 'Rename', exact: true }).click();
  await firstStation.getByRole('textbox', { name: 'Stop Name' }).fill('Updated station');
  await firstStation.getByRole('textbox', { name: 'Stop Name' }).press('Enter');
  await expect(firstStation).toContainText('Updated station');
  await expect(page.locator('.location-list > li')).toHaveCount(21);
  await walkshedTab.click();
  await expect(page.getByLabel('Walk Time (min)')).toHaveValue('17');
});

test('append, duplicate inclusion, replacement cancellation and shapefile upload', async ({
  page,
}) => {
  await stations(page);
  await upload(page);
  await expect(page.getByLabel('Include Record 2')).not.toBeChecked();
  await page.getByRole('radio', { name: 'Replace Existing Stops' }).check();
  await page.getByLabel('Include Record 2').check();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.location-list li:visible')).toHaveCount(3);
  const shp = await import('@mapbox/shp-write');
  const bytes = await shp.zip(
    {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { id: '004', name: 'Shapefile station' },
          geometry: { type: 'Point', coordinates: [-105.1, 39.8] },
        },
      ],
    },
    { outputType: 'uint8array', compression: 'STORE' },
  );
  await page.getByRole('button', { name: 'Upload File', exact: true }).click();
  await page.getByLabel('Choose Stop File').setInputFiles({
    name: 'station.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(bytes),
  });
  await expect(page.getByLabel('Name for Record 1')).toHaveValue('Shapefile station');
  await page.getByRole('radio', { name: 'Replace Existing Stops' }).check();
  await page.getByRole('button', { name: 'Replace 1 Stop', exact: true }).click();
  await expect(page.locator('.location-list li:visible')).toHaveCount(1);
  await expect(page.locator('.location-name')).toHaveText('Shapefile station');
});
test('switching Append and Replace updates default selections and keeps explicit choices', async ({
  page,
}) => {
  await stations(page);
  await upload(
    page,
    'id,name,longitude,latitude\n001,Updated Station A,-105,39.753\n004,New station,-105.02,39.76\n004,Repeated in file,-105.03,39.76',
  );
  const existing = page.getByLabel('Include Record 2');
  const newStation = page.getByLabel('Include Record 3');
  const repeated = page.getByLabel('Include Record 4');
  const append = page.getByRole('radio', { name: 'Append to 3 Stops' });
  const replace = page.getByRole('radio', { name: 'Replace Existing Stops' });
  await expect(newStation).toBeChecked();
  await expect(existing).not.toBeChecked();
  await newStation.uncheck();
  await replace.check();
  await expect(existing).toBeChecked();
  await expect(newStation).not.toBeChecked();
  await expect(repeated).not.toBeChecked();
  const commit = page.getByRole('button', { name: 'Replace 1 Stop', exact: true });
  await expect(commit).toBeEnabled();
  await append.check();
  await expect(existing).not.toBeChecked();
  await expect(page.getByRole('button', { name: /^Import.*Stops$/ })).toBeDisabled();
  await repeated.check();
  await replace.check();
  await expect(repeated).toBeChecked();
  await repeated.uncheck();
  await commit.click();
  await expect(page.locator('.location-name')).toHaveText(['Updated Station A']);
});

test('WF03 through WF09: modes, first runs, comparison, details, selected export and local project restore', async ({
  page,
}) => {
  await stations(page);
  await page.getByRole('button', { name: 'Continue to Walkshed Settings' }).press('Enter');
  await expect(page.getByRole('tab', { name: '2 Walksheds' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Continue to Index Analysis' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Distance', exact: true }).click();
  await page.getByLabel('Walking Distance (mi)', { exact: true }).fill('0.75');
  await expect(
    page.locator('summary:visible').filter({ hasText: /^Optional Settings/ }),
  ).toHaveCount(0);
  await expect(page.getByLabel('Walking Speed (mph)', { exact: true })).toBeHidden();
  await expect(page.getByLabel('Street Crossing Delay (sec)', { exact: true })).toBeHidden();
  await expect(page.getByLabel('Automatically Update Results')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reset Defaults' })).toHaveCount(0);
  await page.screenshot({ path: `${evidence}/wf03-distance.png`, fullPage: true });
  await page.getByRole('button', { name: 'Time', exact: true }).click();
  await expect(page.getByLabel('Automatically Update Results')).toHaveCount(0);
  await expect(
    page.locator('summary:visible').filter({ hasText: /^Optional Settings/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Create Walksheds', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  await page.screenshot({ path: `${evidence}/wf04.png`, fullPage: true });
  await expect(page.locator('.walkshed-status')).toContainText('Built 3');
  await expect(page.locator('.workspace-results')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export Walksheds', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue to Index Analysis' }).press('Enter');
  await expect(page.getByRole('tab', { name: '3 Index Analysis' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Run Walkshed Index', exact: true })).toBeEnabled();
  // A step shows a hint only to say why an action is unavailable.
  await expect(
    page.getByRole('button', { name: 'Run Walkshed Index', exact: true }),
  ).toHaveAccessibleDescription('');
  await expect(page.locator('#index-run-guidance')).toHaveCount(0);
  await expect(page.getByText(/coming soon/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Overall Index Score', exact: true })).toHaveCount(
    0,
  );
  await page.screenshot({ path: `${evidence}/wf05.png`, fullPage: true });
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cancel Index', exact: true })).toBeVisible();
  await expect(page.locator('.workspace-results')).toHaveCount(0);
  await page.screenshot({ path: `${evidence}/wf06.png`, fullPage: true });
  const comparison = page.getByRole('table', { name: 'Walkshed index comparison' });
  const results = page.getByRole('region', { name: 'Walkshed Index Results Table' });
  await expect(comparison).toBeVisible();
  await expect(comparison.locator('thead .column-heading')).toHaveText([
    'No.',
    'Stop',
    'Overall Rank',
    'Overall Index Score',
    'Population',
    'Transit Ridership',
    'Traffic Safety',
  ]);
  await expect(
    results.getByText(/Analysis Summary|Illustrative index results|0 selected/),
  ).toHaveCount(0);
  const scoreWidths = () =>
    comparison
      .getByRole('columnheader')
      .evaluateAll((headers) =>
        headers.slice(3).map((header) => header.getBoundingClientRect().width),
      );
  const desktopWidths = await scoreWidths();
  expect(Math.max(...desktopWidths) - Math.min(...desktopWidths)).toBeLessThan(1);
  const selectAll = comparison.getByRole('checkbox', { name: 'Select All Visible Stops' });
  await selectAll.press('Space');
  const expectCountAboveStation = async (count: number) => {
    const status = results.getByText(`${count} selected`, { exact: true });
    await expect(status).toBeVisible();
    const countBox = await status.boundingBox();
    const stationBox = await comparison
      .getByRole('button', { name: 'Stop', exact: true })
      .boundingBox();
    if (!countBox || !stationBox) throw new Error('Missing selection count or Station heading');
    const textLeft = await status.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().left;
    });
    expect(Math.abs(textLeft - stationBox.x)).toBeLessThan(3);
    expect(countBox.y + countBox.height).toBeLessThan(stationBox.y);
  };
  await expectCountAboveStation(3);
  await comparison.getByLabel('Select Station A', { exact: true }).uncheck();
  await results.getByRole('button', { name: 'Compare Selected' }).click();
  await expect(comparison.locator('tbody tr')).toHaveCount(2);
  await expect(comparison.getByText('Station A', { exact: true })).toHaveCount(0);
  await results.getByRole('button', { name: 'Show All' }).click();
  await expect(comparison.locator('tbody tr')).toHaveCount(3);
  await comparison.getByLabel('Select Station A', { exact: true }).check();
  await selectAll.press('Space');
  await expect(results.getByText(/\d selected/)).toHaveCount(0);
  const resultsSeparator = page.getByRole('separator', { name: 'Resize results panel' });
  const previousHeight = await resultsSeparator.getAttribute('aria-valuenow');
  const handle = await resultsSeparator.boundingBox();
  if (!handle || previousHeight === null) throw Error('Missing results resize handle');
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + Number(previousHeight) - 50, { steps: 6 });
  await page.mouse.up();
  const reopen = results.getByRole('button', { name: 'Walkshed Index Results Table' });
  await expect(reopen).toBeFocused();
  await expect(reopen).toHaveAttribute('aria-expanded', 'false');
  await reopen.press('Enter');
  await expect(resultsSeparator).toHaveAttribute('aria-valuenow', previousHeight ?? '');
  await resultsSeparator.press('ArrowUp');
  await resultsSeparator.press('Enter');
  await expect(resultsSeparator).toHaveAttribute('aria-valuenow', '220');
  for (let i = 0; i < 7; i++) await resultsSeparator.press('ArrowDown');
  await expect(resultsSeparator).toHaveAttribute('aria-valuenow', '150');
  const scores = page.locator('.comparison-table tbody td.score-overall');
  await scores.first().click();
  const firstRow = comparison.locator('tbody tr').first();
  await expect(firstRow).toHaveAttribute('data-selected', 'true');
  const nextRow = comparison.locator('tbody tr').nth(1);
  await nextRow.press('Enter');
  await expect(nextRow).toHaveAttribute('data-selected', 'true');
  await expect(firstRow).toHaveAttribute('data-selected', 'false');
  await expect(scores.first()).toHaveText('100');
  await expect(scores.last()).toHaveText('0');
  const originalScores = await scores.allTextContents();
  const overallHeading = comparison.getByRole('columnheader').filter({
    has: page.getByRole('button', { name: 'Overall Index Score', exact: true }),
  });
  const overallSort = comparison.getByRole('button', { name: 'Overall Index Score', exact: true });
  const triangleEdge = (edge: 'top' | 'bottom') =>
    overallSort.evaluate(
      (button, side) =>
        getComputedStyle(button, '::after').getPropertyValue(`border-${side}-width`),
      edge,
    );
  expect(await triangleEdge('top')).toBe('5px');
  await overallSort.press('Enter');
  await expect(overallHeading).toHaveAttribute('aria-sort', 'ascending');
  await expect(scores).toHaveText([...originalScores].reverse());
  expect(await triangleEdge('bottom')).toBe('5px');
  await overallHeading.click({ button: 'right' });
  const ascending = comparison.getByRole('button', { name: 'Sort Ascending', exact: true });
  await expect(ascending).toBeFocused();
  await page.keyboard.press('Tab');
  const descending = comparison.getByRole('button', { name: 'Sort Descending', exact: true });
  await expect(descending).toBeFocused();
  await descending.press('Enter');
  await expect(overallHeading).toHaveAttribute('aria-sort', 'descending');
  await expect(scores).toHaveText(originalScores);
  await expect(overallSort).toBeFocused();
  expect(await triangleEdge('top')).toBe('5px');
  const resultsToggle = results.getByRole('button', { name: 'Walkshed Index Results Table' });
  const expectCenteredToggle = async () => {
    const header = await results.locator('header').boundingBox();
    const button = await resultsToggle.boundingBox();
    if (!header || !button) throw new Error('Missing results title');
    expect(Math.abs(header.x + header.width / 2 - (button.x + button.width / 2))).toBeLessThan(1);
  };
  await expectCenteredToggle();
  await resultsToggle.press('Enter');
  await expect(comparison).toBeHidden();
  await expectCenteredToggle();
  await resultsToggle.press('Enter');
  await expect(comparison).toBeVisible();
  await expectCenteredToggle();
  await resultsSeparator.press('End');
  await page.getByLabel('Select Station A', { exact: true }).check();
  const scoreSelector = results.locator('header').getByLabel('Display Walksheds By');
  await expect(scoreSelector).toBeVisible();
  await scoreSelector.selectOption('component-1');
  await expect(page.locator('.workspace-legend')).toContainText(
    'Walkshed Index Score · Transit Ridership',
  );
  await expect(scores).toHaveText(originalScores);
  const scoreKey = page.locator('.score-ramp');
  await expect(scoreKey.locator('small')).toHaveText([
    '0\u201319',
    '20\u201339',
    '40\u201359',
    '60\u201379',
    '80\u2013100',
  ]);
  const aligned = await scoreKey.locator('div').evaluateAll((bands) =>
    bands.every((band) => {
      const swatch = band.querySelector('span')?.getBoundingClientRect();
      const label = band.querySelector('small')?.getBoundingClientRect();
      return (
        swatch && label && Math.abs(swatch.x + swatch.width / 2 - (label.x + label.width / 2)) < 1
      );
    }),
  );
  expect(aligned).toBe(true);
  await expect(
    page.getByText(/Lower to higher illustrative|Network walkshed \u00b7 unscored/),
  ).toHaveCount(0);
  await expect(page.locator('.score-ramp span').last()).toHaveCSS(
    'background-color',
    'rgb(166, 54, 3)',
  );
  await scoreSelector.selectOption('component-0');
  await expect(scoreKey.locator('span').last()).toHaveCSS('background-color', 'rgb(0, 109, 44)');
  await scoreSelector.selectOption('component-2');
  await expect(scoreKey.locator('span').last()).toHaveCSS('background-color', 'rgb(84, 39, 143)');
  await scoreSelector.selectOption('component-1');
  await expect(scores).toHaveText(originalScores);
  await page.screenshot({ path: `${evidence}/wf07.png`, fullPage: true });
  const stationB = page.locator('.comparison-table tbody tr').filter({ hasText: 'Station B' });
  const stationBScore = await stationB.locator('td.score-overall').textContent();
  const stationBName = stationB.locator('.table-station');
  await resultsSeparator.press('Home');
  await stationBName.press('Enter');
  const detail = page.getByRole('region', { name: 'Stop Detail', exact: true });
  await expect(detail).toContainText(`Overall Index Score ${stationBScore}`);
  const back = detail.getByRole('button', { name: 'Back to Comparison', exact: true });
  await expect(back).toBeFocused();
  await expect(detail.getByText('Sample metrics', { exact: true })).toBeVisible();
  const subIndices = detail.locator('details');
  const detailScrolls = () =>
    page.locator('#geometry-results').evaluate((panel) => panel.scrollHeight > panel.clientHeight);
  expect(await detailScrolls()).toBe(false);
  for (const [index, unit] of ['people', 'boardings/day', 'crashes'].entries()) {
    const group = subIndices.nth(index);
    await group.locator('summary').press('Enter');
    await expect(group.locator('dd').first()).toContainText(unit);
    await expect(group.locator('dd').last()).toHaveText(/^\d[\d,]* /);
  }
  expect(await detailScrolls()).toBe(false);
  await expect(detail.getByText(/Shared areas may overlap/)).toBeInViewport();
  const metrics = subIndices.first().locator('dl');
  const metricBox = await metrics.boundingBox();
  if (!metricBox) throw new Error('Missing sample metric rows');
  expect(metricBox.width).toBeLessThan(320);
  await page.screenshot({ path: `${evidence}/wf08.png`, fullPage: true });
  const expectHeightAfterBack = async () => {
    const before = await results.boundingBox();
    await back.press('Enter');
    await expect(stationBName).toBeFocused();
    const after = await results.boundingBox();
    if (!before || !after) throw new Error('Results panel was not visible');
    expect(Math.abs(before.height - after.height)).toBeLessThan(1);
  };
  await expectHeightAfterBack();
  await expect(comparison).toBeVisible();
  await expect(page.getByLabel('Select Station A', { exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Export Results', exact: true }).click();
  await page.getByRole('radio', { name: /Selected Stops Only/ }).check();
  await page.getByRole('checkbox', { name: 'CSV (.csv)', exact: true }).check();
  await page.getByRole('checkbox', { name: 'GeoJSON (.geojson)', exact: true }).check();
  await page.screenshot({ path: `${evidence}/wf09-index.png`, fullPage: true });
  const resultDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Download Results/ }).click();
  expect((await resultDownload).suggestedFilename()).toMatch(/^Untitled project_.*\.zip$/);
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  const projectName = page.getByRole('textbox', { name: 'Project Name' });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.focus();
  const projectDownload = page.waitForEvent('download');
  await save.press('Enter');
  await expect(page.getByText('Project download started', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const firstCopy = await projectDownload;
  await expect(save).toBeFocused();
  await expect(page.locator('.project-save-status')).toBeEmpty();
  await firstCopy.delete();
  const retryDownload = page.waitForEvent('download');
  await save.press('Enter');
  const file = await retryDownload;
  expect(file.suggestedFilename()).toBe('Untitled project.flm.json');
  const path = await file.path();
  if (!path) throw Error('Missing downloaded project');
  const bytes = await readFile(path);
  const saved = JSON.parse(bytes.toString());
  expect(saved.locations.locations[0].sourceId).toBe('001');
  expect(saved.index.rows[1].overall).toBe(Number(stationBScore));
  saved.view.columns = ['component-1'];
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Start over?' })
    .getByRole('button', { name: 'Start Over', exact: true })
    .click();
  await expect(page.getByRole('tab', { name: '1 Stops' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.location-list li')).toHaveCount(0);
  await expect(projectName).toHaveValue('');
  await expect(projectName).toHaveAttribute('placeholder', 'Untitled Project');
  await expect(page.locator('.location-list li:visible')).toHaveCount(0);
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByLabel('Choose project JSON').setInputFiles({
    name: 'saved.flm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await page.screenshot({ path: `${evidence}/var04-open.png`, fullPage: true });
  await page.getByRole('dialog').getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('.location-list li:visible')).toHaveCount(3);
  await expect(scores).toHaveText(originalScores);
  await expect(projectName).toHaveValue('Untitled project');
  await expect(page.locator('.project-save-status')).toBeEmpty();
  await expect(
    comparison.getByRole('button', { name: 'Traffic Safety', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Select Station A', { exact: true })).toBeChecked();
  const geometry = page.locator('.map-area');
  const geometryCount = (await geometry.getAttribute('data-walkshed-count')) ?? '0';
  expect(Number(geometryCount)).toBeGreaterThan(0);
  const clearStops = page.getByRole('button', { name: 'Clear All Stops', exact: true });
  await clearStops.click();
  await expect(geometry).toHaveAttribute('data-walkshed-count', '0');
  await expect(scores).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo: clear all stops', exact: true }).click();
  await expect(page.locator('.location-list li:visible')).toHaveCount(3);
  await expect(geometry).toHaveAttribute('data-walkshed-count', geometryCount);
  await expect(scores).toHaveText(originalScores);
  await expect(page.getByLabel('Select Station A', { exact: true })).toBeChecked();
  await page.keyboard.press('Control+y');
  await expect(geometry).toHaveAttribute('data-walkshed-count', '0');
  await page.keyboard.press('Control+z');
  await expect(geometry).toHaveAttribute('data-walkshed-count', geometryCount);
  await expect(scores).toHaveText(originalScores);

  await page.setViewportSize({ width: 390, height: 844 });
  await expectCenteredToggle();
  await expectCountAboveStation(1);
  await scoreSelector.press('Home');
  await expect(scoreSelector).toHaveValue('overall');
  await expect(page.locator('.workspace-legend')).toContainText('Walkshed Index Score');
  await expect(scores).toHaveText(originalScores);
  await scoreSelector.scrollIntoViewIfNeeded();
  const selectorBox = await scoreSelector.boundingBox();
  const exportBox = await results.getByRole('button', { name: 'Export Results' }).boundingBox();
  if (!selectorBox || !exportBox) throw new Error('Missing results header controls');
  expect(selectorBox.x + selectorBox.width).toBeLessThan(exportBox.x);
  expect(selectorBox.y).toBeLessThan(exportBox.y + exportBox.height);
  await page.screenshot({ path: `${evidence}/wf07-score-selector-narrow.png` });
  await comparison.scrollIntoViewIfNeeded();
  const narrowWidths = await scoreWidths();
  expect(Math.max(...narrowWidths) - Math.min(...narrowWidths)).toBeLessThan(1);
  const lastColumn = comparison.getByRole('button', {
    name: 'Traffic Safety',
    exact: true,
  });
  await lastColumn.scrollIntoViewIfNeeded();
  await expect(lastColumn).toBeInViewport();
  await lastColumn.click({ trial: true });
  const narrowTrigger = lastColumn;
  await narrowTrigger.click({ button: 'right' });
  await expect(comparison.getByRole('button', { name: 'Sort Ascending' })).toBeFocused();
  const triggerBox = await narrowTrigger.boundingBox();
  const menuBox = await comparison
    .getByRole('group', { name: 'Sort Traffic Safety' })
    .boundingBox();
  if (!triggerBox || !menuBox) throw new Error('Missing column sort menu');
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(390);
  expect(Math.abs(menuBox.y - (triggerBox.y + triggerBox.height))).toBeLessThan(8);
  await page.screenshot({ path: `${evidence}/wf07-sort-narrow.png` });
  await page.keyboard.press('Escape');
  await comparison.getByRole('button', { name: 'Stop', exact: true }).click({ trial: true });
  await page.screenshot({ path: `${evidence}/wf07-narrow.png` });
  await stationBName.press('Enter');
  await subIndices.first().locator('summary').press('Enter');
  await metrics.scrollIntoViewIfNeeded();
  await expect(metrics.getByText('Population', { exact: true })).toBeInViewport();
  await expect(metrics.getByText(/people/)).toBeInViewport();
  expect(await detailScrolls()).toBe(false);
  expect(await detail.evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true);
  await page.screenshot({ path: `${evidence}/wf08-narrow.png` });
  await expectHeightAfterBack();
});
test('automatic updates and invalid project protect current workspace', async ({ page }) => {
  await stations(page);
  await generate(page);
  await expect(
    page.locator('summary:visible').filter({ hasText: /^Optional Settings/ }),
  ).toBeVisible();
  await expect(page.getByLabel('Automatically Update Results')).toHaveCount(0);
  await page.getByLabel('Walk Time (min)', { exact: true }).fill('20');
  await expect(page.locator('.stale-banner')).toHaveCount(0);
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await page.screenshot({ path: `${evidence}/var04-unsaved.png`, fullPage: true });
  await page.getByRole('button', { name: 'Continue Without Saving', exact: true }).click();
  await page.getByLabel('Choose project JSON').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":999}'),
  });
  await expect(page.getByRole('dialog')).toContainText('incompatible');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('summary').getByText('Edit Stops', { exact: true }).press('Enter');
  await expect(page.locator('.location-list li:visible')).toHaveCount(3);
});
test('narrow layout and upload dialog remain usable without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${evidence}/narrow-initial.png`, fullPage: true });
  await upload(page);
  await page.screenshot({ path: `${evidence}/narrow-upload.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await stations(page);
  await generate(page);
  await page.screenshot({ path: `${evidence}/narrow-results.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('automatic updates run only initiated stages and initial index cancellation retains geometry', async ({
  page,
}) => {
  await stations(page);
  await generate(page);
  const warnings = await page.evaluateHandle(() => {
    const seen: string[] = [];
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node instanceof HTMLElement && node.classList.contains('stale-banner')) {
            seen.push(node.textContent ?? '');
          }
        }
      }
    });
    observer.observe(document.querySelector('.map-feedback') as HTMLElement, {
      childList: true,
    });
    return seen;
  });
  const summary = page.locator('.analysis-summary');
  const status = page.locator('.walkshed-status');
  await page.getByLabel('Walk Time (min)', { exact: true }).fill('20');
  await expect(page.locator('.network-load-status [role="progressbar"]')).toBeVisible();
  await expect(status).toContainText('Built 3');
  await page.getByRole('button', { name: 'Distance', exact: true }).click();
  await page.getByLabel('Walking Distance (mi)', { exact: true }).fill('0.75');
  await expect(page.locator('.network-load-status [role="progressbar"]')).toBeVisible();
  await expect(status).toContainText('Built 3');
  await expect(summary).toHaveCount(0);
  expect(await warnings.jsonValue()).toEqual([]);
  await warnings.dispose();
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await expect(page.getByRole('button', { name: 'Run Walkshed Index', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Overall Index Score', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel Index', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Overall Index Score', exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator('.map-area')).toHaveAttribute('data-walkshed-count', '3');
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  const scores = page.locator('.comparison-table tbody td.score-overall');
  await expect(scores.first()).toHaveText('100');
  await expect(summary).toHaveCount(0);
  const originalScores = await scores.allTextContents();
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await page.getByRole('button', { name: 'Time', exact: true }).click();
  await page.getByLabel('Walk Time (min)', { exact: true }).fill('25');
  const indexProgress = page
    .locator('.workspace-results header')
    .getByText('Running Walkshed Index…');
  await expect(indexProgress).toBeVisible();
  await expect(indexProgress).toBeHidden();
  await expect(page.locator('.stale-banner')).toHaveCount(0, { timeout: 5000 });
  await expect(scores).toHaveText(originalScores);
});

test('WF03 pairs all four discrete sliders with custom numeric values and keyboard steps', async ({
  page,
}) => {
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  const time = page.getByRole('slider', { name: 'Walking Time Slider', exact: true });
  await expect(time).toHaveValue('10');
  await time.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Walk Time (min)', { exact: true })).toHaveValue('15');
  await page.getByLabel('Walk Time (min)', { exact: true }).fill('17');
  await expect(time).toHaveValue('17');
  await expect(
    page.locator('summary:visible').filter({ hasText: /^Optional Settings/ }),
  ).toBeVisible();
  await expect(page.locator('.slider-bounds').first().locator('span')).toHaveText([
    '1 min',
    '15',
    '30',
    '45',
    '60',
  ]);
  const settings = page.locator('summary:visible').filter({ hasText: /^Optional Settings/ });
  await expect(settings.locator('..')).not.toHaveAttribute('open', '');
  await expect(page.getByLabel('Walking Speed (mph)', { exact: true })).toBeHidden();
  await settings.press('Space');
  const speed = page.getByRole('slider', { name: 'Walking Speed Slider', exact: true });
  await speed.focus();
  await page.keyboard.press('ArrowRight');
  const speedInput = page.getByLabel('Walking Speed (mph)', { exact: true });
  await expect(speedInput).toHaveValue('2.9');
  await page.keyboard.press('ArrowLeft');
  await expect(speedInput).toHaveValue('2.8');
  await page.keyboard.press('ArrowLeft');
  await expect(speedInput).toHaveValue('2.7');
  await page.getByLabel('Walking Speed (mph)', { exact: true }).fill('2.7');
  await expect(speed).toHaveValue('2.7');
  const crossing = page.getByRole('slider', { name: 'Street Crossing Delay Slider', exact: true });
  await crossing.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Street Crossing Delay (sec)', { exact: true })).toHaveValue('1');
  await speedInput.fill('invalid');
  await expect(speed).toHaveValue('2.7');
  await speedInput.fill('2.7');
  await page.getByRole('button', { name: 'Distance', exact: true }).click();
  await expect(speed).toHaveCount(0);
  await expect(crossing).toHaveCount(0);
  const distance = page.getByRole('slider', { name: 'Walking Distance Slider', exact: true });
  const distanceInput = page.getByLabel('Walking Distance (mi)', { exact: true });
  await distance.focus();
  await page.keyboard.press('ArrowRight');
  await expect(distanceInput).toHaveValue('0.75');
  await distanceInput.fill('0.6');
  await expect(distance).toHaveValue('0.6');
  await distance.press('End');
  await expect(distanceInput).toHaveValue('5');
  await distanceInput.fill('5.01');
  await expect(distanceInput).toHaveAccessibleDescription('Enter a distance from 0.25 to 5 miles.');
  await expect(distance).toHaveValue('5');
  await page.getByRole('button', { name: 'Time', exact: true }).click();
  await expect(speedInput).toHaveValue('2.7');
  await expect(page.getByLabel('Street Crossing Delay (sec)', { exact: true })).toHaveValue('1');
});

test('saves a separate inputs copy while keeping oversized results open', async ({ page }) => {
  await stations(page);
  await generate(page);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await page.locator('.optional-transit summary').press('Enter');
  const rows = Array.from({ length: 500 }, (_, i) => `stop-${i},1`);
  await page.getByLabel('Existing Ridership').setInputFiles({
    name: 'counts.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(['station_id,ridership', ...rows].join('\n')),
  });
  await expect(page.locator('.optional-transit')).toContainText('500 records');
  await page.locator('.optional-transit summary').press('Enter');
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  await expect(page.locator('.comparison-table tbody tr')).toHaveCount(3);
  await page.locator('.save-project').press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Save project inputs?' });
  await expect(dialog).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    await expect(dialog.getByRole('button', { name: 'Save Inputs' })).toBeInViewport();
  }
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save Inputs' }).press('Enter');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.inputs\.flm\.json$/);
  const saved = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(saved.locations.locations).toHaveLength(3);
  expect(saved.transit.existing.records).toHaveLength(500);
  expect(saved.run).toBeNull();
  expect(saved.index).toBeNull();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.save-project')).toBeEnabled();
  await expect(page.locator('.comparison-table tbody tr')).toHaveCount(3);
});

test('VAR02 optional transit files expose status, unmatched IDs, remove and templates', async ({
  page,
}) => {
  await stations(page);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  const indexPanel = page.getByRole('tabpanel', { name: '3 Index Analysis', exact: true });
  const advanced = indexPanel.locator('summary').filter({ hasText: 'Advanced Settings' });
  const runIndex = indexPanel.getByRole('button', { name: 'Run Walkshed Index' });
  const runBox = await runIndex.boundingBox();
  const advancedBox = await advanced.boundingBox();
  if (!runBox || !advancedBox) throw new Error('Missing Index Analysis controls');
  expect(advancedBox.y + advancedBox.height).toBeLessThan(runBox.y);
  await expect(indexPanel.getByLabel('Existing Ridership')).toBeHidden();
  await advanced.press('Enter');
  await expect(indexPanel.getByText('Optional Transit Data', { exact: true })).toBeVisible();
  await page.getByLabel('Existing Ridership', { exact: true }).setInputFiles({
    name: 'ridership.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('station_id,ridership\n001,120\n002,'),
  });
  await expect(page.locator('.optional-transit')).toContainText('ridership.csv · 2 records');
  await page.getByLabel('Forecasted Ridership', { exact: true }).setInputFiles({
    name: 'forecast.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('station_id,forecast\n999,50'),
  });
  await expect(page.locator('.optional-transit')).toContainText(
    'These stop IDs are not in this project: 999',
  );
  await expect(page.getByRole('link', { name: 'Download Input Template' })).toBeVisible();
  await page.screenshot({ path: `${evidence}/var02-transit.png`, fullPage: true });
  await page.getByRole('button', { name: 'Remove forecast', exact: true }).click();
  await expect(page.locator('.optional-transit')).not.toContainText(
    'These stop IDs are not in this project',
  );
  await expect(
    page.getByRole('button', { name: 'Run Walkshed Index', exact: true }),
  ).toBeDisabled();
});

test('clicking overlapping walksheds toggles the whole group without a dialog', async ({
  page,
}) => {
  await stations(page);
  await generate(page);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  await expect(page.locator('.comparison-table')).toBeVisible();
  for (const zoom of [15, 14]) {
    await page.getByRole('button', { name: 'Zoom Out', exact: true }).click();
    await expect
      .poll(async () => Number(await page.getByTestId('map').getAttribute('data-zoom')))
      .toBeLessThanOrEqual(zoom + 0.01);
  }
  const bounds = (await page.getByTestId('map').getAttribute('data-bounds'))
    ?.split(',')
    .map(Number);
  const box = await page.locator('.maplibregl-canvas').boundingBox();
  if (!bounds || !box) throw Error('Map bounds unavailable');
  const [west, south, east, north] = bounds;
  if (west === undefined || south === undefined || east === undefined || north === undefined)
    throw Error('Invalid bounds');
  const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const clickOverlap = () =>
    page.locator('.maplibregl-canvas').click({
      position: {
        x: ((-105.004 - west) / (east - west)) * box.width,
        y:
          ((mercator(north) - mercator(39.751)) / (mercator(north) - mercator(south))) * box.height,
      },
    });
  await clickOverlap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Stop Detail', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Select Station A', { exact: true })).toBeChecked();
  await expect(page.locator('.comparison-table tbody input:checked').nth(1)).toBeVisible();
  await clickOverlap();
  await expect(page.locator('.comparison-table tbody input:checked')).toHaveCount(0);
});

test('middle-button panning and wheel zoom preserve the active map tool', async ({ page }) => {
  await stations(page);
  const map = page.getByTestId('map');
  const tools = page.locator('.map-pointer-tools');
  const pan = tools.getByRole('button', { name: 'Pan', exact: true });
  const select = tools.getByRole('button', { name: 'Select Multiple' });
  const add = page.getByRole('button', { name: 'Add on Map', exact: true });
  const selectionBox = page.locator('.station-selection-box');
  const dragMap = async () => {
    const area = await map.boundingBox();
    if (!area) throw new Error('Missing map area');
    const x = area.x + area.width / 2;
    const y = area.y + area.height / 2;
    const before = await map.getAttribute('data-bounds');
    if (!before) throw new Error('Missing map bounds');
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(x + 45, y, { steps: 5 });
    await expect(map).not.toHaveAttribute('data-bounds', before);
    await expect(selectionBox.locator(':scope > div')).toHaveCount(0);
    await page.mouse.up({ button: 'middle' });
    const after = await map.getAttribute('data-bounds');
    if (!after) throw new Error('Missing map bounds after pan');
    expect(Number(after.split(',')[0])).toBeLessThan(Number(before.split(',')[0]));
    await page.mouse.move(x + 60, y);
    await expect(map).toHaveAttribute('data-bounds', after);
  };

  await expect(pan).toHaveAttribute('aria-pressed', 'true');
  await dragMap();
  await expect(pan).toHaveAttribute('aria-pressed', 'true');
  await add.click();
  await dragMap();
  await expect(page.getByRole('button', { name: 'Done Adding' })).toBeVisible();
  await expect(page.locator('.location-list li:visible')).toHaveCount(3);
  await page.keyboard.press('Escape');

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await select.press('Enter');
    await expect(select).toHaveAttribute('aria-pressed', 'true');
    await expect(selectionBox).toBeVisible();
    await dragMap();
    await expect(select).toHaveAttribute('aria-pressed', 'true');
    const zoom = Number(await map.getAttribute('data-zoom'));
    await page.mouse.wheel(0, -120);
    await expect
      .poll(async () => Number(await map.getAttribute('data-zoom')))
      .toBeGreaterThan(zoom);
    await expect(select).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.location-list li[data-checked="true"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(pan).toHaveAttribute('aria-pressed', 'true');
  }
});

test('box selection adds stations, returns to pan and clears comparison', async ({ page }) => {
  await stations(page);
  await generate(page);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  const select = page.getByRole('button', { name: 'Select Multiple' });
  const clear = page.getByRole('button', { name: 'Clear Selection' });
  const pan = page.getByRole('button', { name: 'Pan', exact: true });
  await expect(pan).toHaveAttribute('aria-pressed', 'true');
  await select.click();
  await expect(pan).toHaveAttribute('aria-pressed', 'false');
  await pan.click();
  await expect(pan).toHaveAttribute('aria-pressed', 'true');
  await select.press('Enter');
  await page.keyboard.press('Escape');
  await expect(select).toHaveAttribute('aria-pressed', 'false');
  await page.getByLabel('Select Station A', { exact: true }).check();
  await select.click();
  const area = await page.locator('.station-selection-box').boundingBox();
  if (!area) throw new Error('Missing box selection area');
  await page.mouse.move(area.x + area.width - 4, area.y + area.height - 4);
  await page.mouse.down();
  await page.mouse.move(area.x + 4, area.y + 4, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('tbody input:checked')).toHaveCount(3);
  await expect(select).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Compare Selected' }).click();
  await clear.click();
  await expect(page.locator('tbody input:checked')).toHaveCount(0);
  await expect(page.locator('.comparison-table tbody tr')).toHaveCount(3);
  await expect(clear).toBeHidden();
});

test('deletes a stop and its walkshed from Edit Stops', async ({ page }) => {
  await stations(page);
  const createTab = page.getByRole('tab', { name: '2 Walksheds' });
  await createTab.click();
  const editStops = page.locator('summary').getByText('Edit Stops', { exact: true });
  await editStops.press('Enter');
  const editor = page.getByRole('region', { name: 'Edit Stops' });
  const firstActions = editor.getByRole('button', { name: 'Actions for Station A' });
  const secondActions = editor.getByRole('button', { name: 'Actions for Station B' });
  const menu = editor.getByRole('group', { name: 'Stop actions' });
  const deleteAction = menu.getByRole('button', { name: 'Delete', exact: true });
  await firstActions.press('Enter');
  await deleteAction.press('Enter');
  await expect(firstActions).toHaveCount(0);
  await expect(secondActions).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(editor.locator('.location-list li')).toHaveCount(3);

  await generate(page);
  const map = page.locator('.map-area');
  await expect(map).toHaveAttribute('data-walkshed-count', '3');
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  const results = page.locator('.workspace-results');
  await expect(results.locator('tbody tr')).toHaveCount(3);

  await createTab.click();
  await editStops.press('Enter');
  for (const width of [859, 390]) {
    await page.setViewportSize({ width, height: 845 });
    await firstActions.scrollIntoViewIfNeeded();
    await firstActions.press('Enter');
    await expect(deleteAction).toBeInViewport();
    if (width === 859) {
      await deleteAction.press('Escape');
      await expect(menu).toHaveCount(0);
    } else {
      await deleteAction.press('Enter');
    }
  }
  await expect(secondActions).toBeFocused();
  await expect(firstActions).toHaveCount(0);
  await expect(editor.locator('.location-list li')).toHaveCount(2);
  await expect(map).toHaveAttribute('data-walkshed-count', '2');
  await expect(results.locator('tbody tr')).toHaveCount(2);
  await expect(results.getByText('Station A', { exact: true })).toHaveCount(0);

  // At phone width the project controls sit in the header menu.
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const project = page.getByRole('button', { name: 'Project', exact: true });
  const download = page.waitForEvent('download');
  await page.locator('.save-project').click();
  const path = await (await download).path();
  if (!path) throw new Error('Saved project download is missing');
  const data = await readFile(path);
  const saved = JSON.parse(data.toString());
  expect(saved.locations.locations.map((stop: { name: string }) => stop.name)).toEqual([
    'Station B',
    'Station C',
  ]);
  expect(saved.index.rows).toHaveLength(2);

  await project.click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  const unsaved = page.getByRole('dialog', { name: 'Unsaved changes' });
  if (await unsaved.isVisible()) {
    await unsaved.getByRole('button', { name: 'Continue Without Saving' }).click();
  }
  const open = page.getByRole('dialog', { name: 'Open' });
  await open.getByLabel('Choose project JSON').setInputFiles({
    name: 'two-stops.flm.json',
    mimeType: 'application/json',
    buffer: data,
  });
  await open.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(map).toHaveAttribute('data-walkshed-count', '2');
  await expect(page.locator('.location-list li:visible')).toHaveCount(2);
});

test('map tools and station selection carry through all analysis tabs', async ({ page }) => {
  await stations(page);
  const search = page.getByRole('combobox', { name: 'Search Places' });
  await expect(search).toBeVisible();
  const tools = page.locator('.map-pointer-tools');
  const select = tools.getByRole('button', { name: 'Select Multiple' });
  const zoomTools = page.getByRole('group', { name: 'Map zoom and extent' });
  const expectZoomAboveScale = async () => {
    const [fit, zoomIn, zoomOut, scale, legend] = await Promise.all([
      zoomTools.getByRole('button', { name: 'Fit Map to Stops' }).boundingBox(),
      zoomTools.getByRole('button', { name: 'Zoom In' }).boundingBox(),
      zoomTools.getByRole('button', { name: 'Zoom Out' }).boundingBox(),
      page.locator('.maplibregl-ctrl-scale').boundingBox(),
      page.locator('.workspace-map-controls').boundingBox(),
    ]);
    if (!zoomIn || !zoomOut || !fit || !scale || !legend) {
      throw new Error('Map zoom controls, scale, or legend missing');
    }
    expect(fit.x).toBeCloseTo(zoomIn.x, 0);
    expect(fit.x).toBeCloseTo(zoomOut.x, 0);
    expect(fit.y).toBeLessThan(zoomIn.y);
    expect(zoomIn.y).toBeLessThan(zoomOut.y);
    expect(zoomOut.y + zoomOut.height).toBeLessThan(scale.y);
    expect(zoomOut.x + zoomOut.width).toBeCloseTo(scale.x + scale.width, 0);
    expect(legend.y + legend.height < fit.y || legend.x + legend.width < fit.x).toBe(true);
  };
  await expect(tools.getByRole('button')).toHaveCount(2);
  await expect(zoomTools.getByRole('button').nth(0)).toHaveAccessibleName('Fit Map to Stops');
  await expect(zoomTools.getByRole('button').nth(1)).toHaveAccessibleName('Zoom In');
  await expect(zoomTools.getByRole('button').nth(2)).toHaveAccessibleName('Zoom Out');
  await expectZoomAboveScale();
  await select.click();
  const area = await page.locator('.station-selection-box').boundingBox();
  if (!area) throw new Error('Missing selection area');
  await page.mouse.move(area.x + area.width - 4, area.y + area.height - 4);
  await page.mouse.down();
  await page.mouse.move(area.x + 4, area.y + 4, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.location-list li[data-checked="true"]')).toHaveCount(3);
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await expect(search).toBeVisible();
  await expect(select).toBeVisible();
  await expect(tools.getByRole('button', { name: 'Pan', exact: true })).toBeVisible();
  await expectZoomAboveScale();
  await select.click();
  await tools.getByRole('button', { name: 'Pan', exact: true }).click();
  await generate(page);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await expect(search).toBeVisible();
  await expect(select).toBeVisible();
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  await expect(page.locator('tbody input:checked')).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 800 });
  await search.fill('Station A');
  await expect(page.getByRole('option').filter({ hasText: 'Station A' })).toBeVisible();
  await search.press('Escape');
  await expectZoomAboveScale();
});

test('edits an existing stop from Create Walksheds without enabling bulk import', async ({
  page,
}) => {
  await stations(page);
  await generate(page);
  const editSummary = page.locator('summary').getByText('Edit Stops', { exact: true });
  const editStops = page.getByRole('region', { name: 'Edit Stops', exact: true });
  await expect(editStops).toBeHidden();
  await editSummary.press('Enter');
  await expect(editStops.getByRole('button', { name: 'Upload File' })).toHaveCount(0);
  await expect(editStops.getByRole('button', { name: 'Actions for Station A' })).toBeVisible();
  await editStops.getByRole('button', { name: 'Actions for Station A' }).press('Enter');
  await editStops.getByRole('button', { name: 'Rename', exact: true }).press('Enter');
  await editStops.getByRole('textbox', { name: 'Stop Name' }).fill('Revised stop');
  await editStops.getByRole('textbox', { name: 'Stop Name' }).press('Enter');
  await expect(editStops.getByRole('button', { name: 'Revised stop', exact: true })).toBeVisible();
  await editStops.getByRole('button', { name: 'Actions for Revised stop' }).press('Enter');
  await editStops.getByRole('button', { name: 'Move', exact: true }).press('Enter');
  await page.locator('.maplibregl-canvas').click({ position: { x: 450, y: 300 } });
  await editStops.getByRole('button', { name: 'Cancel Move' }).press('Enter');
  await expect(editStops.getByRole('button', { name: 'Revised stop', exact: true })).toBeVisible();
});

test('aligns workflow actions beneath settings and exposes actions on unselected stops', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1043, height: 751 });
  await stations(page);
  const developer = page.locator('.dev-settings > summary');
  const position = async () => {
    const action = page.locator('.workflow-footer:visible button').first();
    await expect(action).toHaveCSS('border-radius', '8px');
    return action.evaluate((el) => el.getBoundingClientRect().top);
  };
  const stopAction = await position();
  const entry = page.locator('.station-tools button').first();
  const bounds = await entry.boundingBox();
  if (!bounds) throw Error('Missing stop tools');
  await page.locator('#panel').screenshot({ path: 'output/sidebar-stops.png' });
  await expect(page.locator('.examples-footer')).not.toHaveAttribute('open');
  const first = page.locator('#analysis-panel-stations .location-list li').first();
  await expect(first.locator('.location-row')).toHaveAttribute('aria-pressed', 'false');
  const rowHeight = (await first.boundingBox())?.height;
  await first.getByRole('button', { name: 'Actions for Station A' }).press('Enter');
  await expect(first.locator('[popover]')).toBeVisible();
  expect((await first.boundingBox())?.height).toBe(rowHeight);
  await expect(first.getByRole('group', { name: 'Stop actions' }).getByRole('button')).toHaveText([
    'Zoom To',
    'Rename',
    'Move',
    'Delete',
  ]);
  await first.getByRole('button', { name: 'Rename', exact: true }).press('Escape');
  await expect(first.getByRole('button', { name: 'Actions for Station A' })).toBeFocused();
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  const createAction = await position();
  const budget = await page.locator('.budget-mode').boundingBox();
  expect(budget?.height).toEqual(bounds.height);
  expect(budget?.y).toEqual(bounds.y);
  await page.locator('#panel').screenshot({ path: 'output/sidebar-walksheds.png' });
  expect(createAction).toBeLessThanOrEqual(stopAction + 1);
  await expect(page.getByRole('region', { name: 'Edit Stops' })).toBeHidden();
  const summaries = page.locator('#analysis-panel-walksheds summary:visible');
  await expect(summaries).toHaveText(['Optional Settings', 'Edit Stops']);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  expect(await position()).toBeCloseTo(createAction, 0);
  await page.setViewportSize({ width: 1043, height: 500 });
  await expect(page.locator('.workflow-footer:visible button')).toBeInViewport({ ratio: 1 });
  const advanced = page.locator('.optional-transit > summary');
  await expect(advanced).toHaveCSS(
    'font-weight',
    await developer.evaluate((el) => getComputedStyle(el).fontWeight),
  );
});

test('results show stop numbers, follow map selection, mark out-of-date rows and reopen by drag', async ({
  page,
}) => {
  await stations(page);
  await generate(page);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  const rows = page.locator('.comparison-table tbody tr');
  await expect(rows.locator('td.score-overall').first()).not.toHaveText('Pending');
  await expect(page.locator('.comparison-table thead th.frozen-number')).toContainText('No.');

  // Sorting by number restores the order the stops were added in.
  const numberHeading = page.getByRole('columnheader', { name: 'No.' });
  await numberHeading.getByRole('button', { name: 'No.', exact: true }).click();
  await expect(numberHeading).toHaveAttribute('aria-sort', 'ascending');
  await expect(rows.locator('td.frozen-number')).toHaveText(['1', '2', '3']);

  // Selecting a stop in the list opens its detail; back in the table its row stays selected.
  await page.getByRole('tab', { name: '1 Stops' }).click();
  await page.locator('#analysis-panel-stations .location-row').nth(2).click();
  await expect(page.getByRole('region', { name: 'Stop Detail' })).toContainText('Station C');
  await page.getByRole('button', { name: 'Back to Comparison', exact: true }).click();
  await expect(rows.nth(2)).toHaveAttribute('data-selected', 'true');
  await expect(rows.nth(2)).toBeInViewport();

  // Changing an input marks rows out of date until the results catch up.
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await page.getByLabel('Walk Time (min)', { exact: true }).fill('20');
  await expect(rows.first()).toHaveAttribute('data-outdated', 'true');
  await expect(rows.first()).not.toHaveAttribute('data-outdated', /.*/, { timeout: 15000 });

  // Dragging the closed drawer upward opens it again.
  const toggle = page.getByRole('button', { name: /Walkshed Index Results Table/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const handle = page.getByRole('separator', { name: 'Resize results panel' });
  const box = await handle.boundingBox();
  if (!box) throw Error('Missing results resize handle');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 220, { steps: 6 });
  await page.mouse.up();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
});

test('the Layers list opens in view with the results drawer open and offers simplified labels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 680 });
  await stations(page);
  await generate(page);
  await page.getByRole('tab', { name: '3 Index Analysis' }).click();
  await page.getByRole('button', { name: 'Run Walkshed Index', exact: true }).click();
  await expect(page.locator('.comparison-table tbody tr')).toHaveCount(3);
  await page.getByRole('button', { name: /^Layers/ }).click();
  const list = page.getByRole('group', { name: 'Map layers' });
  const labels = list.getByLabel('Simplified Basemap Labels');
  await expect(labels).toBeChecked();
  // Fully on screen and not clipped by the scrolling legend column.
  await expect(list).toBeInViewport({ ratio: 1 });
  await expect(labels).toBeVisible();
  const [listBox, triggerBox] = await Promise.all([
    list.boundingBox(),
    page.getByRole('button', { name: /^Layers/ }).boundingBox(),
  ]);
  if (!listBox || !triggerBox) throw Error('Missing Layers list or button');
  expect(Math.abs(listBox.x + listBox.width - (triggerBox.x + triggerBox.width))).toBeLessThan(2);
  expect(
    await labels.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element;
    }),
  ).toBe(true);
  await labels.uncheck();
  await expect(page).toHaveURL(/labels=original/);
  await labels.check();
  await expect(page).not.toHaveURL(/labels=/);
  await page.keyboard.press('Escape');
  // At laptop height, with the score legend open, the legend scrolls on its own and Layers
  // stays in view. (At 680px the column is too short for both and scrolls as a whole.)
  await page.setViewportSize({ width: 1366, height: 800 });
  await expect(page.getByRole('button', { name: 'Legend', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  expect(
    await page.locator('.workspace-map-controls').evaluate((column) => {
      const trigger = column.querySelector('button[aria-controls="workspace-layers"]');
      const bounds = column.getBoundingClientRect();
      const box = trigger?.getBoundingClientRect();
      return (
        !!box && column.scrollTop === 0 && box.top >= bounds.top && box.bottom <= bounds.bottom
      );
    }),
  ).toBe(true);
});
