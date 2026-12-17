import { expect, it } from 'vitest';
import { illustrativeIndexRows } from './illustrative-index';

it('assigns the full range independently to each column and keeps interior samples varied', () => {
  const ids = Array.from({ length: 15 }, (_, index) => `station-${index}`);
  const rows = illustrativeIndexRows(ids, ids);
  const columns = [
    rows.map((row) => row.overall),
    ...[0, 1, 2].map((column) => rows.map((row) => row.components[column])),
  ];
  for (const scores of columns) {
    expect(scores.filter((score) => score === 0)).toHaveLength(1);
    expect(scores.filter((score) => score === 100)).toHaveLength(1);
    expect(
      scores.every(
        (score) =>
          typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100,
      ),
    ).toBe(true);
    expect(new Set(scores).size).toBeGreaterThan(8);
  }
  expect(columns[0]).not.toEqual(columns[1]);
  expect(illustrativeIndexRows([...ids].reverse(), ids)).toEqual([...rows].reverse());
});

it('uses 100 for a single eligible station and leaves missing scores empty', () => {
  expect(illustrativeIndexRows(['ready', 'missing'], ['ready'])).toEqual([
    { stationId: 'ready', overall: 100, components: [100, 100, 100] },
    { stationId: 'missing', overall: null, components: [null, null, null] },
  ]);
});
