import type { Page } from '@playwright/test';
export async function importStation(
  page: Page,
  name: string,
  lat: number | string,
  lng: number | string,
) {
  await page.getByRole('button', { name: 'Upload File', exact: true }).click();
  await page.getByLabel('Choose station file').setInputFiles({
    name: 'stations.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(['name,longitude,latitude', [name, lng, lat].join(',')].join('\n')),
  });
  await page.getByRole('button', { name: /^Import 1 station/ }).click();
}
