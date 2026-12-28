import { expect, type Page, type Request, test } from '@playwright/test';
import { type FeatureServer, startFeatureServer } from './featureserver-server';
import { importStation } from './station-fixture';
import { stubServices } from './stubs';

let server: FeatureServer | null = null;
const area = (page: Page) => page.locator('.map-area');
async function generate(page: Page) {
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
  await page.getByRole('button', { name: 'Create Walksheds', exact: true }).click();
}
// Project files store polygons, so reopening exercises the display-only retrieval path.
async function reopenGenerated(page: Page) {
  await generate(page);
  await expect(area(page)).toHaveAttribute('data-walkshed-state', 'done');
  const download = page.waitForEvent('download');
  await page.locator('.save-project').click();
  const path = await (await download).path();
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByLabel('Choose project JSON').setInputFiles(path);
  await page.getByRole('dialog').getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByRole('tab', { name: '2 Walksheds' }).click();
}
function isDisplayQuery(request: Request): boolean {
  const url = new URL(request.url());
  if (!url.pathname.endsWith('/FeatureServer/0/query')) return false;
  const bounds = url.searchParams.get('geometry')?.split(',').map(Number);
  // Analysis downloads fixed 0.01-degree squares. Display requests the padded viewport.
  return !!bounds && Math.abs((bounds[2] ?? 0) - (bounds[0] ?? 0) - 0.01) > 0.000005;
}
async function addAtFixture(page: Page) {
  await importStation(page, 'Station 1', '40.0007', '-104.9993');
}
test.beforeEach(async ({ page }) => {
  server = await startFeatureServer();
  await stubServices(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(
    (source) =>
      localStorage.setItem(
        'flm-walkshed-index:walkshed-source',
        JSON.stringify({ version: 1, url: source }),
      ),
    server.layerUrl,
  );
});
test.afterEach(async () => {
  await server?.stop();
  server = null;
});

test('starts a solid status bar with generation and shows no numeric worker progress', async ({
  page,
}) => {
  let releaseAnalysis: (() => void) | undefined;
  let releaseDisplay: (() => void) | undefined;
  const analysis = new Promise<void>((resolve) => {
    releaseAnalysis = resolve;
  });
  const display = new Promise<void>((resolve) => {
    releaseDisplay = resolve;
  });
  let analysisQueries = 0;
  let displayQueries = 0;
  await page.route(
    (url) => url.pathname.endsWith('/FeatureServer/0/query'),
    async (route) => {
      if (isDisplayQuery(route.request())) {
        displayQueries++;
        await display;
      } else {
        analysisQueries++;
        await analysis;
      }
      await route.continue().catch(() => {});
    },
  );
  try {
    await page.goto('/');
    await addAtFixture(page);
    await page.getByRole('tab', { name: '2 Walksheds' }).click();
    const editStops = page
      .locator('#analysis-panel-walksheds summary')
      .filter({ hasText: /^Edit Stops$/ });
    const panel = page.locator('#analysis-panel-walksheds .workflow-body');
    const editStopsOffset = async () => {
      const [edit, body] = await Promise.all([editStops.boundingBox(), panel.boundingBox()]);
      if (!edit || !body) throw new Error('Edit Stops or workflow panel is missing');
      return edit.y - body.y + (await panel.evaluate((element) => element.scrollTop));
    };
    const desktopOffset = await editStopsOffset();
    await expect(page.getByRole('button', { name: 'Clear Walksheds' })).toHaveCount(0);
    await generate(page);
    const status = page.locator('#analysis-panel-walksheds .network-load-status');
    const progress = status.getByRole('progressbar', { name: 'Preparing the pedestrian network…' });
    await expect(progress).toBeVisible();
    await expect.poll(() => analysisQueries).toBeGreaterThan(0);
    await expect(area(page)).toHaveAttribute('data-walkshed-count', '0');
    await expect(status).toHaveText('Preparing the pedestrian network…');
    await expect(
      page.locator('#analysis-panel-walksheds .walkshed-status[data-kind="running"]'),
    ).toHaveCount(0);
    await expect(progress.locator('span')).toHaveCSS('background-image', 'none');
    await expect(progress.locator('span')).toHaveCSS('background-color', 'rgb(65, 105, 132)');
    expect(await editStopsOffset()).toBeCloseTo(desktopOffset, 0);
    await page.screenshot({ path: 'output/generation-progress-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await progress.scrollIntoViewIfNeeded();
    await expect(progress).toBeVisible();
    await page.screenshot({ path: 'output/generation-progress-narrow.png', fullPage: true });
    const narrowOffset = await editStopsOffset();
    releaseAnalysis?.();
    await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
    await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
    expect(displayQueries).toBe(0);
    const next = page.getByRole('button', { name: 'Continue to Index Analysis' });
    await expect(status).toHaveCount(0);
    await expect(next).toBeVisible();
    await expect(progress).toHaveCount(0);
    expect(await editStopsOffset()).toBeCloseTo(narrowOffset, 0);
    const [button, edit] = await Promise.all([next.boundingBox(), editStops.boundingBox()]);
    if (!button || !edit) throw new Error('Next Step or Edit Stops is missing');
    expect(edit.y + edit.height).toBeLessThan(button.y);
  } finally {
    releaseAnalysis?.();
    releaseDisplay?.();
  }
});

test('shows network only after generation with an independent keyboard layer toggle', async ({
  page,
}) => {
  let queries = 0;
  page.on('request', (request) => {
    if (isDisplayQuery(request)) queries++;
  });
  await page.goto('/');
  await expect(area(page)).toHaveAttribute('data-network-state', 'walkshed');
  // Keep the empty concept workspace quiet; layer state still records the prerequisite.
  await expect(page.locator('.network-display-status')).toHaveCount(0);
  expect(queries).toBe(0);
  await addAtFixture(page);
  await expect(area(page)).toHaveAttribute('data-network-state', 'walkshed');
  expect(queries).toBe(0);
  await generate(page);
  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  await expect
    .poll(async () => Number(await area(page).getAttribute('data-network-count')))
    .toBeGreaterThan(0);
  await expect(area(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const toggle = page.getByRole('checkbox', { name: 'Pedestrian Network', exact: true });
  await expect(toggle).toBeChecked();
  const before = await page.locator('.maplibregl-canvas').screenshot();
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(area(page)).toHaveAttribute('data-network-state', 'off');
  await expect(area(page)).toHaveAttribute('data-network-count', '0');
  await expect
    .poll(async () => (await page.locator('.maplibregl-canvas').screenshot()).equals(before))
    .toBe(false);
  const count = queries;
  await page.keyboard.press('Space');
  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  expect(queries).toBe(count);
  await expect(page.getByLabel('Stop inputs').locator('.location-list > li')).toHaveCount(1);
  await page.screenshot({ path: 'data/staging/prototype/network-layer-desktop.png' });
  await page.getByRole('button', { name: 'Clear Walksheds', exact: true }).click();
  await expect(area(page)).toHaveAttribute('data-network-state', 'walkshed');
  await expect(area(page)).toHaveAttribute('data-network-count', '0');
});

test('retains analytical geometry while navigating and toggling the display', async ({ page }) => {
  const boxes = new Set<string>();
  page.on('request', (request) => {
    if (isDisplayQuery(request))
      boxes.add(new URL(request.url()).searchParams.get('geometry') ?? '');
  });
  await page.goto('/');
  await addAtFixture(page);
  await generate(page);
  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  expect(boxes.size).toBe(0);
  await page.getByRole('button', { name: 'Zoom Out', exact: true }).click();

  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  await expect(area(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Pedestrian Network', exact: true }).uncheck();
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
  await expect(area(page)).toHaveAttribute('data-walkshed-state', 'done');
});

test('keeps streets visible while panning and while a wider display request is pending', async ({
  page,
}) => {
  await page.goto('/');
  await addAtFixture(page);
  const zoomIn = page.getByRole('button', { name: 'Zoom In', exact: true });
  const zoomOut = page.getByRole('button', { name: 'Zoom Out', exact: true });
  const zoom = () => page.getByTestId('map').getAttribute('data-zoom');
  for (const target of ['17.00', '18.00']) {
    await zoomIn.click();
    await expect.poll(zoom).toBe(target);
  }
  await reopenGenerated(page);
  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  const count = Number(await area(page).getAttribute('data-network-count'));
  expect(count).toBeGreaterThan(0);
  const repeatedProgress = await page.evaluateHandle(() => {
    const messages: string[] = [];
    new MutationObserver(() => {
      if (document.querySelector('.network-load-status [role="progressbar"]'))
        messages.push('reappeared');
    }).observe(document.body, { childList: true, subtree: true });
    return messages;
  });
  const disappeared = await area(page).evaluateHandle((element) => {
    const counts: string[] = [];
    new MutationObserver(() => {
      if (element.getAttribute('data-network-count') === '0') counts.push('hidden');
    }).observe(element, { attributes: true, attributeFilter: ['data-network-count'] });
    return counts;
  });

  let heldRequests = 0;
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname.endsWith('/FeatureServer/0/query'),
    async (route) => {
      if (isDisplayQuery(route.request())) {
        heldRequests++;
        await held;
      }
      await route.continue().catch(() => {});
    },
  );
  try {
    const canvas = page.locator('.maplibregl-canvas');
    await canvas.focus();
    const before = await page.getByTestId('map').getAttribute('data-bounds');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('map')).not.toHaveAttribute('data-bounds', before ?? '');
    for (const target of ['17.00', '16.00']) {
      await zoomOut.click();
      await expect.poll(zoom).toBe(target);
    }
    await expect.poll(() => heldRequests).toBeGreaterThan(0);
    await expect(area(page)).toHaveAttribute('data-network-count', String(count));
    await expect(page.getByText('Loading pedestrian network…')).toHaveCount(0);
    await expect(page.locator('.network-load-status')).toHaveCount(0);
    await expect(
      page.getByRole('progressbar', { name: 'Preparing the pedestrian network…' }),
    ).toHaveCount(0);
  } finally {
    release?.();
  }
  await expect
    .poll(async () => Number(await area(page).getAttribute('data-network-count')))
    .toBeGreaterThanOrEqual(count);
  expect(await disappeared.jsonValue()).toEqual([]);
  expect(await repeatedProgress.jsonValue()).toEqual([]);
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
});

for (const action of ['Zoom In', 'Zoom Out', 'keyboard pan', 'drag pan']) {
  test(`dismisses initial progress on ${action} while analysis streets are loading`, async ({
    page,
  }) => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let queries = 0;
    await page.route(
      (url) => url.pathname.endsWith('/FeatureServer/0/query'),
      async (route) => {
        if (!isDisplayQuery(route.request())) {
          queries++;
          await held;
        }
        await route.continue().catch(() => {});
      },
    );
    try {
      await page.goto('/');
      await addAtFixture(page);
      await generate(page);
      const progress = page.getByRole('progressbar', { name: 'Preparing the pedestrian network…' });
      await expect(progress).toBeVisible();
      if (action.startsWith('Zoom')) {
        await page.getByRole('button', { name: action, exact: true }).click();
      } else if (action === 'keyboard pan') {
        await page.locator('.maplibregl-canvas').focus();
        await page.keyboard.press('ArrowRight');
      } else {
        const box = await page.locator('.maplibregl-canvas').boundingBox();
        if (!box) throw Error('Missing map');
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 45, box.y + box.height / 2 - 30, {
          steps: 5,
        });
        await page.mouse.up();
      }
      await expect(progress).toHaveCount(0);
      await expect(
        page.getByText('Walkshed pedestrian network ready', { exact: true }),
      ).toHaveCount(0);
      const reappeared = await page.evaluateHandle(() => {
        const appearances: string[] = [];
        new MutationObserver(() => {
          if (document.querySelector('.network-load-status [role="progressbar"]'))
            appearances.push('shown');
        }).observe(document.body, { subtree: true, childList: true });
        return appearances;
      });
      await page.getByRole('button', { name: 'Zoom Out', exact: true }).click();
      await expect.poll(() => queries).toBeGreaterThan(0);
      await expect(progress).toHaveCount(0);
      release?.();
      await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
      await expect(page.locator('.network-load-status')).toHaveCount(0);
      expect(await reappeared.jsonValue()).toEqual([]);
      if (action === 'Zoom In') {
        await page.getByRole('button', { name: 'Clear Walksheds', exact: true }).click();
        await generate(page);
        await expect(progress).toBeVisible();
        await expect(page.locator('.network-load-status')).toHaveCount(0);
      }
    } finally {
      release?.();
    }
  });
}

test('display retrieval failure does not block walkshed generation and has a working retry', async ({
  page,
}) => {
  let failDisplay = true;
  await page.route(
    (url) => url.pathname.endsWith('/FeatureServer/0/query'),
    (route) =>
      failDisplay && isDisplayQuery(route.request())
        ? route.fulfill({ status: 503, body: 'Display unavailable' })
        : route.continue(),
  );
  await page.goto('/');
  await addAtFixture(page);
  await reopenGenerated(page);
  await expect(area(page)).toHaveAttribute('data-walkshed-state', 'done');
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
  await expect(area(page)).toHaveAttribute('data-network-state', 'error');
  await expect(page.locator('.network-display-status')).toContainText(
    'Pedestrian streets could not be loaded for this view. Your walksheds are still available.',
  );
  await expect(page.getByRole('button', { name: 'Retry Loading Streets' })).toBeVisible();
  await page.getByRole('button', { name: /^Dismiss Message: Pedestrian streets/ }).press('Enter');
  await expect(page.locator('.network-display-status')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zoom In', exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Retry Loading Streets' })).toBeVisible();
  failDisplay = false;
  await page.getByRole('button', { name: 'Retry Loading Streets' }).click();
  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('keeps a limited preview for dense restored projects and restores detail on a new view', async ({
  page,
}) => {
  await page.route(
    (url) => url.pathname.endsWith('/FeatureServer/0/query'),
    (route) => {
      if (!isDisplayQuery(route.request())) return route.continue();
      if (!dense) return route.continue();
      const id = Number(new URL(route.request().url()).searchParams.get('resultOffset')) + 1;
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: {
          type: 'FeatureCollection',
          exceededTransferLimit: true,
          features: [
            {
              type: 'Feature',
              properties: { fid: id, highway: 'residential' },
              geometry: {
                type: 'LineString',
                coordinates: [
                  [-105, 40],
                  [-104.99, 40],
                ],
              },
            },
          ],
        },
      });
    },
  );
  let dense = true;
  await page.goto('/');
  await addAtFixture(page);
  await reopenGenerated(page);
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
  await expect(area(page)).toHaveAttribute('data-network-state', 'limited');
  await expect(area(page)).toHaveAttribute('data-network-count', '16');
  await expect(page.locator('.network-display-status')).toHaveCount(0);
  await expect(page.getByText('Pedestrian Network (partial coverage)')).toBeVisible();
  dense = false;
  await page.getByRole('button', { name: 'Zoom In', exact: true }).press('Enter');
  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
});

test('a delayed response cannot restore a layer that was turned off', async ({ page }) => {
  let release: (() => void) | undefined;
  let started: (() => void) | undefined;
  let finished: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pending = new Promise<void>((resolve) => {
    started = resolve;
  });
  const done = new Promise<void>((resolve) => {
    finished = resolve;
  });
  await page.route(
    (url) => url.pathname.endsWith('/FeatureServer/0/query'),
    async (route) => {
      if (!isDisplayQuery(route.request())) return route.continue();
      started?.();
      await held;
      await route
        .fulfill({
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({ type: 'FeatureCollection', features: [] }),
        })
        .catch(() => {});
      finished?.();
    },
  );
  await page.goto('/');
  await addAtFixture(page);
  await reopenGenerated(page);
  await pending;
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Pedestrian Network', exact: true }).uncheck();
  release?.();
  await done;
  await expect(area(page)).toHaveAttribute('data-network-state', 'off');
  await expect(area(page)).toHaveAttribute('data-network-count', '0');
  await expect(page.locator('.network-load-status')).toHaveCount(0);
});

test('shows one developing status with a rightward looping bar until ready, without extra details', async ({
  page,
}) => {
  let releaseFirst: (() => void) | undefined;
  let releaseSecond: (() => void) | undefined;
  const first = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const second = new Promise<void>((resolve) => {
    releaseSecond = resolve;
  });
  await page.route(
    (url) => url.pathname.endsWith('/FeatureServer/0/query'),
    async (route) => {
      if (!isDisplayQuery(route.request())) return route.continue();
      const offset = new URL(route.request().url()).searchParams.get('resultOffset');
      if (offset === '0') {
        await first;
        const response = await route.fetch();
        const body = await response.json();
        await route.fulfill({
          response,
          json: { ...body, features: body.features.slice(0, 1), exceededTransferLimit: true },
        });
      } else {
        await second;
        await route.continue().catch(() => {});
      }
    },
  );
  try {
    await page.goto('/');
    await addAtFixture(page);
    const stages = await page.evaluateHandle(() => {
      const stages: string[] = [];
      new MutationObserver(() => {
        const text = document.querySelector('.network-load-status p')?.textContent;
        if (text && stages.at(-1) !== text) stages.push(text);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
      return stages;
    });
    await reopenGenerated(page);
    const status = page.locator('.network-load-status');
    const progress = page.getByRole('progressbar', { name: 'Preparing the pedestrian network…' });
    await expect(progress).toBeVisible();
    await expect(progress).not.toHaveAttribute('aria-valuenow');
    await expect(status).toHaveText('Preparing the pedestrian network…');
    const indicator = progress.locator('.network-progress-indicator');
    const positions = await indicator.evaluate((element) => {
      const animation = element.getAnimations()[0];
      if (!animation) throw Error('Missing developing animation');
      animation.pause();
      const positions = [0, 900, 1799, 1800].map((time) => {
        animation.currentTime = time;
        const rect = element.getBoundingClientRect();
        return { x: rect.x, right: rect.right };
      });
      const track = element.parentElement?.getBoundingClientRect();
      animation.play();
      return { positions, left: track?.left ?? Infinity, right: track?.right ?? -Infinity };
    });
    expect(positions.positions[0]?.right).toBeLessThanOrEqual(positions.left + 1);
    expect(positions.positions[1]?.x).toBeGreaterThan(positions.positions[0]?.x ?? Infinity);
    expect(positions.positions[2]?.x).toBeGreaterThanOrEqual(positions.right - 2);
    expect(positions.positions[3]?.right).toBeLessThanOrEqual(positions.left + 1);
    const button = await page.locator('#analysis-panel-walksheds .workflow-footer').boundingBox();
    const box = await status.boundingBox();
    expect(box?.y).toBeLessThan(button?.y ?? 0);
    releaseFirst?.();
    await expect(status).toHaveText('Preparing the pedestrian network…');
    await expect(status.locator('p')).toHaveCount(1);
    await page.screenshot({ path: 'output/network-loading-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await progress.scrollIntoViewIfNeeded();
    await expect(progress).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: 'output/network-loading-narrow.png', fullPage: true });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(indicator).toHaveCSS('animation-name', 'none');
    releaseSecond?.();
    await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
    await expect(status).toHaveCount(0);
    await expect(status.getByRole('progressbar')).toHaveCount(0);
    await expect(progress).toHaveCount(0);
    expect(await stages.jsonValue()).toEqual(['Preparing the pedestrian network…']);
    // Cached streets can finish generation before Playwright observes the transient progress bar.
    await page.getByRole('button', { name: 'Clear Walksheds', exact: true }).click();
    await expect(area(page)).toHaveAttribute('data-walkshed-count', '0');
    await generate(page);
    await expect(area(page)).toHaveAttribute('data-walkshed-count', '1');
    await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
    await expect(status).toHaveCount(0);
    await expect(progress).toHaveCount(0);
  } finally {
    releaseFirst?.();
    releaseSecond?.();
  }
});

test('shows both station areas at the fitted station extent below zoom 13 without querying their gap', async ({
  page,
}) => {
  const queries: number[][] = [];
  page.on('request', (request) => {
    if (isDisplayQuery(request))
      queries.push(
        new URL(request.url()).searchParams.get('geometry')?.split(',').map(Number) ?? [],
      );
  });
  await page.goto('/');
  await addAtFixture(page);
  await importStation(page, 'Station 1', '39.0605', '-108.4995');
  await page.getByRole('button', { name: 'Fit Map to Stops', exact: true }).click();
  const zoom = Number(await page.getByTestId('map').getAttribute('data-zoom'));
  expect(zoom).toBeLessThan(13);
  await generate(page);
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  await expect
    .poll(async () => Number(await area(page).getAttribute('data-network-count')))
    .toBeGreaterThan(1);
  expect(queries).toHaveLength(0);
  await expect(page.locator('.network-load-status')).toHaveCount(0);
  await page.screenshot({ path: 'output/network-fitted-extent.png' });
});

test('retains streets for both walksheds and returns to loaded areas without display requests', async ({
  page,
}) => {
  let queries = 0;
  page.on('request', (request) => {
    if (isDisplayQuery(request)) queries++;
  });
  await page.goto('/');
  await addAtFixture(page);
  await importStation(page, 'Far station', '39.0605', '-108.4995');
  const first = page.locator('.location-row').first();
  await first.click();
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Zoom To', exact: true }).click();
  await reopenGenerated(page);
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '2');
  await expect(area(page)).toHaveAttribute('data-network-state', 'ready');
  const firstCount = Number(await area(page).getAttribute('data-network-count'));
  expect(firstCount).toBeGreaterThan(0);
  await page.getByRole('tab', { name: '1 Stops' }).click();
  const far = page.locator('.location-row').filter({ hasText: 'Far station' });
  await far.click();
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Zoom To', exact: true }).click();
  await expect
    .poll(async () => Number(await area(page).getAttribute('data-network-count')))
    .toBeGreaterThan(firstCount);
  const combined = await area(page).getAttribute('data-network-count');
  const loadedQueries = queries;
  await first.click();
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Zoom To', exact: true }).click();
  // Let the documented viewport debounce expire; returning must not issue a request.
  await page.waitForTimeout(650);
  await expect(area(page)).toHaveAttribute('data-network-count', combined ?? '');
  expect(queries).toBe(loadedQueries);
  await far.click();
  await page
    .locator('.location-list li[data-selected=true]:visible')
    .getByRole('button', { name: /^Actions for / })
    .click();
  await page.getByRole('button', { name: 'Zoom To', exact: true }).click();
  await page.waitForTimeout(650);
  expect(queries).toBe(loadedQueries);
  await expect(area(page)).toHaveAttribute('data-walkshed-count', '2');
});
