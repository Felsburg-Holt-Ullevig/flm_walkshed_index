import { area } from '@turf/area';
import { featureCollection } from '@turf/helpers';
import { intersect } from '@turf/intersect';
import type { Position } from 'geojson';
import { describe, expect, it } from 'vitest';
import {
  contour,
  fillHoles,
  type PolygonFeature,
  refine,
  scaledGridKm,
  selfIntersects,
} from './shape';

function polygon(...rings: Position[][]): PolygonFeature {
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: rings } };
}

function box(x0: number, y0: number, x1: number, y1: number): Position[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ];
}

describe('scaledGridKm', () => {
  it('keeps the grid for ratios at or below one and invalid ratios', () => {
    expect(scaledGridKm(0.024384, 1)).toBe(0.024384);
    expect(scaledGridKm(0.024384, 0.5)).toBe(0.024384);
    expect(scaledGridKm(0.024384, 0)).toBe(0.024384);
  });

  it('grows with the square root of the ratio', () => {
    expect(scaledGridKm(0.024384, 4)).toBe(0.048768);
  });
});

describe('selfIntersects', () => {
  it('is false for a unit square', () => {
    expect(selfIntersects(polygon(box(0, 0, 1, 1)))).toBe(false);
  });

  it('is true for a bow-tie', () => {
    const bowTie: Position[] = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
      [0, 0],
    ];
    expect(selfIntersects(polygon(bowTie))).toBe(true);
  });

  it('is false for null', () => {
    expect(selfIntersects(null)).toBe(false);
  });
});

describe('fillHoles', () => {
  // About 1 km square with a hole of about 100 m by 100 m at 39.75 degrees north.
  const dLat = 0.00905;
  const dLng = 0.0118;
  const x = -104.99;
  const y = 39.75;
  const holeRing = box(
    x + 0.4 * dLng,
    y + 0.4 * dLat,
    x + 0.4 * dLng + 0.1 * dLng,
    y + 0.4 * dLat + 0.1 * dLat,
  );
  const withHole = polygon(box(x, y, x + dLng, y + dLat), holeRing);

  it('has a hole of roughly 2.5 acres', () => {
    const acres = area(polygon(holeRing)) / 4046.86;
    expect(acres).toBeGreaterThan(2);
    expect(acres).toBeLessThan(3);
  });

  it('drops a hole smaller than the limit', () => {
    const out = fillHoles(withHole, 10);
    expect(out.geometry.type === 'Polygon' && out.geometry.coordinates.length).toBe(1);
  });

  it('keeps a hole at or above the limit', () => {
    const out = fillHoles(withHole, 1);
    expect(out.geometry.type === 'Polygon' && out.geometry.coordinates.length).toBe(2);
  });

  it('keeps every hole when the limit is zero', () => {
    const out = fillHoles(withHole, 0);
    expect(out.geometry.type === 'Polygon' && out.geometry.coordinates.length).toBe(2);
  });

  it('does not mutate its input', () => {
    fillHoles(withHole, 10);
    expect(withHole.geometry.type === 'Polygon' && withHole.geometry.coordinates.length).toBe(2);
  });
});

describe('refine', () => {
  it('never returns null for a valid square', () => {
    const square = polygon(box(-104.99, 39.75, -104.98, 39.76));
    for (const roundKm of [0, 0.03, 0.1]) {
      const out = refine(square, { holeAcres: 10, roundKm });
      expect(out).not.toBeNull();
      expect(area(out)).toBeGreaterThan(0);
    }
  });
});

describe('contour', () => {
  const opts = { gridKm: 0.025, offStreetKm: 0.1, costPerKm: 1, holeAcres: 10, roundKm: 0.03 };

  it('returns a null band for each budget when there are no samples', () => {
    const out = contour([], [1], opts);
    expect(out.bands).toEqual([null]);
    expect(out.gridKmUsed).toBe(0.025);
    expect(out.gridKmPlanned).toBe(0.025);
  });

  it('builds nested bands along a straight line', () => {
    const lat = 39.75;
    const kmPerLng = 111.32 * Math.cos((lat * Math.PI) / 180);
    const samples: [number, number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const km = i * 0.025;
      samples.push([-104.99 + km / kmPerLng, lat, km]);
    }
    const out = contour(samples, [0.5, 1], opts);
    const [inner, outer] = out.bands;
    expect(inner).not.toBeNull();
    expect(outer).not.toBeNull();
    if (!inner || !outer) return;
    expect(area(inner)).toBeLessThan(area(outer));
    const clipped = intersect(featureCollection([inner, outer]));
    expect(clipped).not.toBeNull();
    if (clipped) expect(area(clipped)).toBeGreaterThanOrEqual(0.999 * area(inner));
  });
});
