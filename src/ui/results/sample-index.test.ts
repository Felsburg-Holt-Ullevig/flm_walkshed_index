import { expect, it } from 'vitest';
import { sampleIndexRows } from './sample-index';

it('produces stable sample integers from 0 to 100 regardless of point order', () => {
  const points = Array.from({ length: 120 }, (_, number) => `point-${number}`);
  const rows = sampleIndexRows(points, points);
  expect(sampleIndexRows(points, points)).toEqual(rows);
  expect(sampleIndexRows([...points].reverse(), points)).toEqual([...rows].reverse());
  for (const { overall, subIndices } of rows) {
    for (const value of [overall, ...subIndices]) expect(value).toBeOneOf(sampleIntegers);
  }
});

const sampleIntegers = Array.from({ length: 101 }, (_, value) => value);

it('gives a single eligible point 100 in every column and leaves other points blank', () => {
  expect(sampleIndexRows(['eligible', 'skipped'], ['eligible', 'absent'])).toEqual([
    { pointId: 'eligible', overall: 100, subIndices: [100, 100, 100] },
    { pointId: 'skipped', overall: null, subIndices: [null, null, null] },
  ]);
});
