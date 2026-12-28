import { expect, type Page, test } from '@playwright/test';
import { stubServices } from '../browser/stubs';

const input = (page: Page) => page.getByRole('combobox', { name: 'Search Places' });

test.beforeEach(async ({ page }) => {
  await stubServices(page);
  await page.route('**/GeocodeServer/**', (route) => {
    const url = new URL(route.request().url());
    const category = url.searchParams.get('category');
    const kind = category === 'Postal' ? 'Postal' : category === 'City' ? 'Locality' : 'StreetName';
    const labels = {
      Postal: '80455, Jamestown, CO, USA',
      Locality: 'Park City, CO, USA',
      StreetName: '16th St, Denver, CO, USA',
    };
    const number = url.hostname === 'gis.colorado.gov';
    const address = number ? '200 E Colfax Ave, Denver, CO, USA' : labels[kind];
    return route.fulfill({
      json: url.pathname.endsWith('/suggest')
        ? { suggestions: [{ text: address, magicKey: address, isCollection: false }] }
        : {
            candidates: [
              {
                address,
                location: { x: -105, y: 39.75 },
                attributes: {
                  Addr_type: number ? 'PointAddress' : kind,
                  AddNum: '200',
                  RegionAbbr: 'CO',
                },
              },
            ],
          },
    });
  });
});

test('shows remote result types alongside local results and adds stops only from addresses', async ({
  page,
}) => {
  await page.route('**/data/place-labels.geojson', (route) =>
    route.fulfill({
      json: {
        type: 'FeatureCollection',
        features: Array.from({ length: 8 }, (_, i) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-105.2 + i * 0.01, 39.75] },
          properties: { name: `Park ${i}`, tier: 2, kind: 'community' },
        })),
      },
    }),
  );
  const navigations: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  await page.goto('/');
  await expect(page.locator('.map-area')).toHaveAttribute('data-basemap-state', 'ready');
  const search = input(page);
  const results = page.getByRole('listbox', { name: 'Places' });
  const add = page.getByRole('button', { name: 'Add Stop Here', exact: true });
  await search.fill('Park');
  await expect(results.getByRole('option', { name: /Park 0 Community/ })).toBeVisible();
  await results.getByRole('option', { name: /Park City.* City$/ }).click();
  await expect(page.getByText(/Showing Park City/)).toBeVisible();
  await expect(page.getByTestId('map')).toHaveAttribute('data-zoom', '12.00');
  await expect(add).toHaveCount(0);
  await search.fill('16th St Denver');
  await results.getByRole('option', { name: /16th St.* Street$/ }).click();
  await expect(page.getByTestId('map')).toHaveAttribute('data-zoom', '14.00');
  await expect(add).toHaveCount(0);
  await search.fill('80455 Jamestown');
  const zip = results.getByRole('option', { name: /80455.* ZIP code$/ });
  await expect(zip).toBeVisible();
  await search.press('ArrowDown');
  await expect(zip).toHaveAttribute('aria-selected', 'true');
  await search.press('Enter');
  await expect(page.getByTestId('map')).toHaveAttribute('data-zoom', '12.00');
  await expect(add).toHaveCount(0);
  await search.fill('200 E Colfax Ave');
  await results.getByRole('option', { name: /200 E Colfax.* Address$/ }).click();
  await expect(add).toBeVisible();
  await add.click();
  await search.fill('Stop 1');
  await expect(results.getByRole('option', { name: /Stop 1 Your stop/ })).toBeVisible();
  expect(navigations).toEqual([page.url()]);
});

test('can retry loading local places while remote search is enabled', async ({ page }) => {
  let fail = true;
  await page.route('**/data/place-labels.geojson', (route) =>
    fail ? route.fulfill({ status: 503 }) : route.continue(),
  );
  await page.goto('/');
  await input(page).fill('Golden');
  const retry = page.getByRole('button', { name: 'Retry Search' });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.press('Enter');
  await expect(page.getByRole('option', { name: /Golden/ }).first()).toBeVisible();
  await expect(retry).toHaveCount(0);
});
