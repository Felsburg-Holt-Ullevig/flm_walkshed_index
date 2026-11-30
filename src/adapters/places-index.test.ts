import { describe, expect, it } from 'vitest';
import { parsePlaceIndex } from './places-index';

const feature = (properties: object, coordinates: unknown = [-105, 39.7]) => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Point', coordinates },
});

describe('parsePlaceIndex', () => {
  it('keeps valid places and skips invalid ones', () => {
    const places = parsePlaceIndex({
      type: 'FeatureCollection',
      features: [
        feature({ name: 'Denver', kind: 'municipality', tier: 1 }),
        feature({ name: '', kind: 'municipality', tier: 1 }),
        feature({ name: 'X', kind: 'county', tier: 1 }),
        feature({ name: 'Y', kind: 'community', tier: 2 }, ['a', 1]),
      ],
    });
    expect(places).toEqual([
      { name: 'Denver', kind: 'municipality', tier: 1, lng: -105, lat: 39.7 },
    ]);
  });

  it('rejects a document that is not GeoJSON', () => {
    expect(() => parsePlaceIndex([])).toThrow('not GeoJSON');
  });
});
