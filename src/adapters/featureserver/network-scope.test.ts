import type { Feature, Polygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import type { StreetCollection } from './layer';
import {
  clipNetwork,
  type NetworkScope,
  networkScope,
  scopeView,
  scopeViews,
} from './network-scope';

const ring = (x: number, y: number, size: number) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];
const scope: NetworkScope = { bounds: [0, 0, 10, 10], polygons: [[ring(0, 0, 10), ring(4, 4, 2)]] };
const streets = (coordinates: [number, number][]): StreetCollection => ({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { highway: 'path', name: 'Test', sidewalk: '', footway: '', wayId: 1, fsId: 7 },
      geometry: { type: 'LineString', coordinates },
    },
  ],
});

describe('walkshed network display boundary', () => {
  it('keeps joined paths for tile simplification and never bridges a clipped hole', () => {
    const input = streets([
      [1, 5],
      [2, 5],
      [5, 5],
      [8, 5],
      [9, 5],
    ]);
    expect(clipNetwork(input, scope).features[0]?.geometry.coordinates).toEqual([
      [
        [1, 5],
        [2, 5],
        [4, 5],
      ],
      [
        [6, 5],
        [8, 5],
        [9, 5],
      ],
    ]);
    expect(input.features[0]?.geometry.coordinates).toHaveLength(5);
  });

  it('combines connected local envelopes without changing the clipped display boundary', () => {
    const local: NetworkScope = {
      bounds: [0, 0, 20, 2],
      polygons: [[ring(0, 0, 2)], [ring(3, 0, 2)], [ring(1.5, 0, 2)], [ring(18, 0, 2)]],
    };
    expect(scopeViews([-1, -1, 21, 3], local)).toEqual([
      [0, 0, 5, 2],
      [18, 0, 20, 2],
    ]);
    expect(local.polygons).toHaveLength(4);
  });
  it('queries separate visible station areas without including the gap between them', () => {
    const separate: NetworkScope = {
      bounds: [0, 0, 10, 2],
      polygons: [[ring(0, 0, 2)], [ring(8, 0, 2)]],
    };
    expect(scopeViews([-1, -1, 11, 3], separate)).toEqual([
      [0, 0, 2, 2],
      [8, 0, 10, 2],
    ]);
    expect(scopeViews([1, 0, 9, 1], separate)).toEqual([
      [1, 0, 2, 1],
      [8, 0, 9, 1],
    ]);
    expect(scopeViews([3, 0, 7, 1], separate)).toEqual([]);
  });
  it('clips crossing segments at the actual boundary and preserves holes and attributes', () => {
    const result = clipNetwork(
      streets([
        [-2, 5],
        [12, 5],
      ]),
      scope,
    );
    expect(result.features[0]?.geometry.coordinates).toEqual([
      [
        [0, 5],
        [4, 5],
      ],
      [
        [6, 5],
        [10, 5],
      ],
    ]);
    expect(result.features[0]?.properties.fsId).toBe(7);
    expect(
      clipNetwork(
        streets([
          [-2, -2],
          [-1, -1],
        ]),
        scope,
      ).features,
    ).toEqual([]);
  });
  it('keeps separate station areas without drawing a connecting corridor', () => {
    const separate: NetworkScope = {
      bounds: [0, 0, 10, 2],
      polygons: [[ring(0, 0, 2)], [ring(8, 0, 2)]],
    };
    expect(
      clipNetwork(
        streets([
          [-1, 1],
          [11, 1],
        ]),
        separate,
      ).features[0]?.geometry.coordinates,
    ).toEqual([
      [
        [0, 1],
        [2, 1],
      ],
      [
        [8, 1],
        [10, 1],
      ],
    ]);
  });
  it('adds a 1,000-foot display margin without changing the source polygon', () => {
    const fill: Feature<Polygon> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [ring(-105, 40, 0.01)] },
    };
    const original = JSON.stringify(fill);
    const expanded = networkScope([fill]);
    if (!expanded) throw new Error('Expected a display scope');
    expect(networkScope([])).toBeNull();
    expect(expanded.bounds[0]).toBeCloseTo(-105.00358, 5);
    expect(expanded.bounds[1]).toBeCloseTo(39.99726, 5);
    expect(JSON.stringify(fill)).toBe(original);
    expect(
      clipNetwork(
        streets([
          [-105.003, 40.005],
          [-105.002, 40.005],
        ]),
        expanded,
      ).features,
    ).toHaveLength(1);
    expect(
      clipNetwork(
        streets([
          [-105.005, 40.005],
          [-105.004, 40.005],
        ]),
        expanded,
      ).features,
    ).toHaveLength(0);
  });
  it('restricts requests to overlapping view and scope bounds', () => {
    expect(scopeView([-5, -5, 5, 5], scope)).toEqual([0, 0, 5, 5]);
    expect(scopeView([20, 20, 30, 30], scope)).toBeNull();
  });
});
