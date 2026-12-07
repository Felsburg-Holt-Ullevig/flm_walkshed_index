import { expect, it } from 'vitest';
import { pointsBounds } from './bounds';

it('throws without points', () => {
  expect(() => pointsBounds([])).toThrow();
});

it('returns identical corners for one point', () => {
  expect(pointsBounds([{ lng: -105, lat: 40 }])).toEqual([
    [-105, 40],
    [-105, 40],
  ]);
});

it('bounds multiple points independently of their order', () => {
  const points = [
    { lng: -104, lat: 39 },
    { lng: -105, lat: 40 },
    { lng: -106, lat: 38 },
  ];
  const expected = [
    [-106, 38],
    [-104, 40],
  ];
  expect(pointsBounds(points)).toEqual(expected);
  expect(pointsBounds(points.reverse())).toEqual(expected);
});
