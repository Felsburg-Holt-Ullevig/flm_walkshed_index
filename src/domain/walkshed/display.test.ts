import { area } from '@turf/area';
import { featureCollection } from '@turf/helpers';
import { union } from '@turf/union';
import { describe, expect, it } from 'vitest';
import { type DisplayEntry, fillFeatures, foldUnion, ringFeatures } from './display';
import type { PolygonFeature } from './shape';

// Squares in degrees near Denver; sizes chosen so areas are far apart.
function square(west: number, south: number, size: number): PolygonFeature {
  const e = west + size;
  const n = south + size;
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [e, south],
          [e, n],
          [west, n],
          [west, south],
        ],
      ],
    },
  };
}

const small = square(-105, 39.75, 0.005);
const large = square(-105.002, 39.748, 0.01); // contains `small`

describe('foldUnion', () => {
  it('returns null for an empty list', () => {
    expect(foldUnion([])).toBeNull();
  });

  it('returns the only polygon unchanged', () => {
    expect(foldUnion([small])).toBe(small);
  });

  it('unions overlapping polygons', () => {
    const a = square(-105, 39.75, 0.01);
    const b = square(-104.995, 39.75, 0.01);
    const merged = foldUnion([a, b]);
    const expected = union(featureCollection([a, b]));
    expect(merged).not.toBeNull();
    expect(
      Math.abs(area(merged as PolygonFeature) - area(expected as PolygonFeature)),
    ).toBeLessThan(1);
    expect(area(merged as PolygonFeature)).toBeLessThan(area(a) + area(b));
  });
});

describe('ringFeatures', () => {
  it('emits the larger band first as a ring around the smaller one', () => {
    const entries: DisplayEntry[] = [
      {
        locationId: 'loc-1',
        bands: [
          { minutes: 15, polygon: small },
          { minutes: 30, polygon: large },
        ],
      },
    ];
    const out = ringFeatures(entries);
    expect(out.length).toBe(2);
    expect(out[0]?.properties).toEqual({ locationId: 'loc-1', minutes: 30, bandIdx: 1 });
    expect(out[1]?.properties).toEqual({ locationId: 'loc-1', minutes: 15, bandIdx: 0 });
    const ringArea = area(out[0] as PolygonFeature);
    const expected = area(large) - area(small);
    expect(Math.abs(ringArea - expected) / expected).toBeLessThan(0.001);
    expect(area(out[1] as PolygonFeature)).toBeCloseTo(area(small), 3);
  });

  it('skips null bands and keeps an un-differenced band when the smaller one is null', () => {
    const out = ringFeatures([
      {
        locationId: 'a',
        bands: [
          { minutes: 15, polygon: null },
          { minutes: 30, polygon: large },
        ],
      },
    ]);
    expect(out.length).toBe(1);
    expect(area(out[0] as PolygonFeature)).toBeCloseTo(area(large), 3);
  });
});

describe('fillFeatures', () => {
  const a = square(-105, 39.75, 0.01);
  const b = square(-104.995, 39.75, 0.01);
  const entries: DisplayEntry[] = [
    { locationId: 'a', bands: [{ minutes: 15, polygon: a }] },
    { locationId: 'b', bands: [{ minutes: 15, polygon: b }] },
  ];

  it('flattening merges equal minutes into one feature with no location', () => {
    const out = fillFeatures(entries, true);
    expect(out.length).toBe(1);
    expect(out[0]?.properties).toEqual({ locationId: null, minutes: 15, bandIdx: 0 });
    const expected = area(union(featureCollection([a, b])) as PolygonFeature);
    expect(Math.abs(area(out[0] as PolygonFeature) - expected) / expected).toBeLessThan(0.001);
  });

  it('without flattening keeps one feature per location', () => {
    const out = fillFeatures(entries, false);
    expect(out.map((f) => f.properties.locationId)).toEqual(['a', 'b']);
  });

  it('flattened tiers subtract every smaller minutes value', () => {
    const out = fillFeatures(
      [
        { locationId: 'a', bands: [{ minutes: 15, polygon: small }] },
        { locationId: 'b', bands: [{ minutes: 30, polygon: large }] },
      ],
      true,
    );
    expect(out.map((f) => f.properties.bandIdx)).toEqual([0, 1]);
    const expected = area(large) - area(small);
    expect(Math.abs(area(out[1] as PolygonFeature) - expected) / expected).toBeLessThan(0.001);
  });
});
