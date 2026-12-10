import { describe, expect, it } from 'vitest';
import { initialState, locationsReducer } from '../domain/locations';
import { possibleDuplicate, stationIssue } from '../domain/station-import';
import { parseStationCsv, parseStationGeoJson } from './station-file';

describe('station file input', () => {
  it('preserves text IDs, quoted names and invalid rows for review', () => {
    const rows = parseStationCsv(
      'id,name,longitude,latitude\r\n001,"A, North",-105,39.75\r\n002,B,,40\r\n003,C,-105,99\r\n',
    );
    expect(rows[0]).toMatchObject({ sourceId: '001', name: 'A, North', lng: -105, lat: 39.75 });
    if (!rows[0] || !rows[1] || !rows[2]) throw Error('Expected three source records');
    expect(stationIssue(rows[0])).toBeNull();
    expect(stationIssue(rows[1])).toContain('valid longitude');
    expect(stationIssue(rows[2])).toContain('outside');
  });
  it('rejects structural damage without repairing or dropping rows', () => {
    expect(() => parseStationCsv('name,x,y\n"bad,-105,40')).toThrow('Unclosed');
    expect(() => parseStationCsv('name,x,y\nbad,-105,40,extra')).toThrow('number of columns');
    expect(() => parseStationCsv('name,name,x,y\nA,B,-105,40')).toThrow('unique');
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
    expect(stationIssue(rows[1])).toContain('Point geometry');
    expect(possibleDuplicate(rows[0], [{ sourceId: '007', lng: -104, lat: 39 }])).toBe(true);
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
    expect(imported.present.locations[1]).toMatchObject({ name: 'Station 2', sourceId: '001' });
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
