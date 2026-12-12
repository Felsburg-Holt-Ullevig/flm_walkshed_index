import { expect, it } from 'vitest';
import {
  MAX_POINT_FILE_BYTES,
  parsePointCsv,
  parsePointGeoJson,
  readPointFile,
} from './point-file';

const collection = (features: unknown[]) => ({ type: 'FeatureCollection', features });
const point = (properties: Record<string, unknown>) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [-105, 39.75] },
  properties,
});

it('reads a BOM, CRLF, embedded newlines, commas, and escaped quotes', () => {
  expect(
    parsePointCsv('\uFEFFname,latitude,longitude\r\n"Denver, ""Union""\r\nStation",39.75,-105\r\n'),
  ).toEqual([
    { record: 2, name: 'Denver, "Union"\r\nStation', lng: -105, lat: 39.75, issue: null },
  ]);
});

it('reports physical CSV lines and accepts padding after a quoted field', () => {
  const csv = '\r\nname,lat,lng\r\n\r\n"Union\r\nStation" \t,39.75,-105\n\nCivic Center,39.76,-105';
  expect(parsePointCsv(csv)).toMatchObject([
    { record: 4, name: 'Union\r\nStation' },
    { record: 7, name: 'Civic Center' },
  ]);
  expect(() => parsePointCsv(`${csv}\r\n\r\nShort,39.75`)).toThrow('CSV row 9');
  expect(() => parsePointCsv(`${csv}\r\n"Bad" text,39.75,-105`)).toThrow(
    'Unexpected text after a CSV quote in row 8',
  );
});

it.each([
  ['name,lat,lng\n"unclosed,0,0', 'Unclosed CSV quote'],
  ['name,lat,lng\nUnion,39.75', 'wrong number of columns'],
  ['name,Lat,lat,lng\nUnion,39.75,39.75,-105', 'unique column headings'],
  ['name,lat\nUnion,39.75', 'CSV needs latitude and longitude columns in WGS 84 decimal degrees.'],
])('rejects structural CSV damage: %s', (csv, message) => {
  expect(() => parsePointCsv(csv)).toThrow(message);
});

it('uses the first nonempty name or id alias and allows an automatic name', () => {
  const rows = parsePointCsv(
    'stop_id,name,station_name,lat,lng\n7,, Union ,39.75,-105\n8,,,39.76,-105\n,,,39.78,-105',
  );
  expect(rows.map(({ name }) => name)).toEqual(['Union', '8', '']);
  expect(parsePointGeoJson(collection([point({ name: '', stop_id: 55 })]))[0]?.name).toBe('55');
});

it('accepts a WGS 84 CRS and rejects projected or falsely labelled definitions', () => {
  const fc = collection([point({})]);
  const withCrs = (name: string) => ({ ...fc, crs: { type: 'name', properties: { name } } });
  expect(parsePointGeoJson(withCrs('urn:ogc:def:crs:OGC:1.3:CRS84'))).toHaveLength(1);
  expect(() => parsePointGeoJson(withCrs('EPSG:3857'))).toThrow('WGS 84');
  expect(() => parsePointGeoJson({ ...withCrs('EPSG:3857'), crs: { name: 'EPSG:4326' } })).toThrow(
    'WGS 84',
  );
});

it('requires a collection and reports unusable geometry at record level', () => {
  expect(() => parsePointGeoJson(point({}))).toThrow(
    'Choose a GeoJSON FeatureCollection of points.',
  );
  const line = { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } };
  expect(parsePointGeoJson(collection([line]))[0]).toMatchObject({
    record: 1,
    lng: null,
    lat: null,
    issue: 'One point per record is required.',
  });
});

it('enforces 2,000 records in CSV and GeoJSON', () => {
  const csv = (count: number) => `lat,lng\n${'39.75,-105\n'.repeat(count)}`;
  expect(parsePointCsv(csv(2000))).toHaveLength(2000);
  expect(() => parsePointCsv(csv(2001))).toThrow('Files can contain at most 2,000 records.');
  expect(() => parsePointGeoJson(collection(Array(2001).fill(point({}))))).toThrow(
    'Files can contain at most 2,000 records.',
  );
});

it('rejects oversized, empty, unreadable or unsupported files', async () => {
  await expect(
    readPointFile(new File([new Uint8Array(MAX_POINT_FILE_BYTES + 1)], 'large.csv')),
  ).rejects.toThrow('Files must be 5 MB or smaller.');
  await expect(readPointFile(new File(['lat,lng\n'], 'empty.csv'))).rejects.toThrow(
    'No point records were found in this file.',
  );
  await expect(readPointFile(new File(['oops'], 'damaged.geojson'))).rejects.toThrow(
    'Invalid JSON.',
  );
  await expect(readPointFile(new File([''], 'points.zip'))).rejects.toThrow(
    'Choose a CSV, GeoJSON or KML file.',
  );
});
