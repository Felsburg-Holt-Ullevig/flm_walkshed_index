import { describe, expect, it } from 'vitest';
import { initialState, locationsReducer } from '../domain/locations';
import { possibleDuplicate, stationIssue } from '../domain/station-import';
import {
  MAX_STATION_FILE_BYTES,
  parseStationCsv,
  parseStationGeoJson,
  readStationFile,
} from './station-file';

describe('station file input', () => {
  it('preserves text IDs, quoted names and invalid rows for review', () => {
    const rows = parseStationCsv(
      'id,name,longitude,latitude\r\n001,"A, North",-105,39.75\r\n002,B,,40\r\n003,C,-105,99\r\n',
    );
    expect(rows[0]).toMatchObject({ sourceId: '001', name: 'A, North', lng: -105, lat: 39.75 });
    if (!rows[0] || !rows[1] || !rows[2]) throw Error('Expected three source records');
    expect(stationIssue(rows[0])).toBeNull();
    expect(stationIssue(rows[1])).toBe('Enter numeric latitude and longitude.');
    expect(stationIssue(rows[2])).toBe('Enter coordinates within the supported map area.');
  });
  it('rejects structural damage without repairing or dropping rows', () => {
    expect(() => parseStationCsv('name,x,y\n"bad,-105,40')).toThrow('Unclosed');
    expect(() => parseStationCsv('name,x,y\nbad,-105,40,extra')).toThrow('number of columns');
    expect(() => parseStationCsv('name,name,x,y\nA,B,-105,40')).toThrow(
      'Give each column a different heading',
    );
    expect(() =>
      parseStationGeoJson({ type: 'FeatureCollection', crs: { name: 'EPSG:3857' }, features: [] }),
    ).toThrow('WGS 84');
  });
  it('rejects non-point features per record rather than losing the valid points', () => {
    const rows = parseStationGeoJson({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: '007',
          properties: { NAME: 'A' },
          geometry: { type: 'Point', coordinates: [-105, 40] },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [-105, 40],
              [-105, 41],
            ],
          },
        },
      ],
    });
    expect(rows[0]).toMatchObject({ sourceId: '007', name: 'A' });
    if (!rows[0] || !rows[1]) throw Error('Expected both source records');
    expect(stationIssue(rows[1])).toBe('Use one point for each stop.');
    expect(possibleDuplicate(rows[0], [{ sourceId: '007', lng: -104, lat: 39 }])).toBe(true);
  });
  it('numbers CSV records by the physical line a user sees, and accepts padding after quotes', () => {
    const text =
      '\r\nname,lat,lng\r\n\r\n"Union\r\nStation" \t,39.75,-105\n\nCivic Center,39.76,-105';
    expect(parseStationCsv(text)).toMatchObject([
      { record: 4, key: '4', name: 'Union\r\nStation' },
      { record: 7, name: 'Civic Center' },
    ]);
    expect(() => parseStationCsv(`${text}\r\n\r\nShort,39.75`)).toThrow('CSV row 9');
    expect(() => parseStationCsv(`${text}\r\n"Bad" text,39.75,-105`)).toThrow(
      'Unexpected text after a CSV quote in row 8',
    );
  });
  it('accepts a named WGS 84 CRS and rejects projected or falsely labelled definitions', () => {
    const point = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: [-105, 39.75] },
    };
    const withCrs = (name: string) => ({
      type: 'FeatureCollection',
      features: [point],
      crs: { type: 'name', properties: { name } },
    });
    expect(parseStationGeoJson(withCrs('urn:ogc:def:crs:OGC:1.3:CRS84'))).toHaveLength(1);
    expect(() => parseStationGeoJson(withCrs('EPSG:3857'))).toThrow('WGS 84');
    expect(() => parseStationGeoJson(withCrs('EPSG:43260'))).toThrow('WGS 84');
    expect(() => parseStationGeoJson(point)).toThrow(
      'Choose a GeoJSON file that contains point locations.',
    );
  });
  it('enforces 2,000 records per file', () => {
    const csv = (count: number) => `lat,lng\n${'39.75,-105\n'.repeat(count)}`;
    expect(parseStationCsv(csv(2000))).toHaveLength(2000);
    expect(() => parseStationCsv(csv(2001))).toThrow('Files can contain at most 2,000 records.');
  });
  it('flags a record within about 1 m of an earlier stop as a possible duplicate', () => {
    const [row] = parseStationCsv('lat,lng\n39.750001,-105.000001');
    if (!row) throw Error('Expected one record');
    expect(possibleDuplicate(row, [{ lng: -105, lat: 39.75 }])).toBe(true);
    expect(possibleDuplicate(row, [{ lng: -105.0001, lat: 39.75 }])).toBe(false);
  });
  it('rejects oversized, empty, unreadable or unsupported files', async () => {
    await expect(
      readStationFile(new File([new Uint8Array(MAX_STATION_FILE_BYTES + 1)], 'large.csv')),
    ).rejects.toThrow('Files must be 5 MB or smaller.');
    await expect(readStationFile(new File(['lat,lng\n'], 'empty.csv'))).rejects.toThrow(
      'This file contains no stops.',
    );
    await expect(readStationFile(new File(['oops'], 'damaged.geojson'))).rejects.toThrow(
      'Invalid JSON.',
    );
    await expect(readStationFile(new File([''], 'stops.xlsx'))).rejects.toThrow(
      'Choose a CSV, GeoJSON, KML, or ZIP file containing a stop shapefile.',
    );
  });
  it('commits the entire import atomically and can undo a replacement', () => {
    const start = locationsReducer(initialState(), {
      type: 'add',
      id: 'old',
      name: 'Station 1',
      lng: -105,
      lat: 40,
    });
    const imported = locationsReducer(start, {
      type: 'import',
      mode: 'append',
      locations: [{ id: 'new', sourceId: '001', name: '', lng: -104.9, lat: 40 }],
    });
    expect(imported.present.locations[1]).toMatchObject({ name: 'Stop 2', sourceId: '001' });
    const replaced = locationsReducer(imported, {
      type: 'import',
      mode: 'replace',
      locations: [{ id: 'other', name: '', lng: -105, lat: 39 }],
    });
    expect(replaced.present.locations).toHaveLength(1);
    expect(locationsReducer(replaced, { type: 'undo' }).present).toEqual(imported.present);
    expect(
      locationsReducer(imported, {
        type: 'import',
        mode: 'replace',
        locations: [{ id: 'bad', name: '', lng: 999, lat: 40 }],
      }),
    ).toBe(imported);
  });
});
