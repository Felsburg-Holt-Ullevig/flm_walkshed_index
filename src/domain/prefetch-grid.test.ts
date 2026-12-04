import { describe, expect, it } from 'vitest';
import {
  coverRect,
  orderByDistance,
  reachBox,
  squareRect,
  squaresForBox,
  squaresForBoxes,
  squaresToFetch,
} from './prefetch-grid';

const SIZE = 0.01;
const keysOf = (squares: { key: string }[]) => squares.map((s) => s.key);

describe('reachBox', () => {
  it('returns the recorded box for a 1.2789 km reach', () => {
    expect(reachBox(-104.99, 39.75, 1.2789)).toEqual([
      -105.00494260735783, 39.738433989907215, -104.97505739264216, 39.761566010092785,
    ]);
  });

  it('returns null for non-finite input or a negative distance', () => {
    expect(reachBox(0, 0, -1)).toBeNull();
    expect(reachBox(Number.NaN, 0, 1)).toBeNull();
    expect(reachBox(0, Number.POSITIVE_INFINITY, 1)).toBeNull();
  });

  it('uses the whole longitude range near a pole', () => {
    const box = reachBox(10, 89.999999999, 5);
    expect(box?.[0]).toBe(-180);
    expect(box?.[2]).toBe(180);
  });
});

describe('squaresForBox', () => {
  it('lists a 2x2 block in row order, then column order', () => {
    expect(keysOf(squaresForBox([-105.0, 39.74, -104.98, 39.76], SIZE))).toEqual([
      '7500_12974',
      '7501_12974',
      '7500_12975',
      '7501_12975',
    ]);
  });

  it('lets an upper edge exactly on a grid line claim only the square below it', () => {
    expect(squaresForBox([-105.0, 39.74, -104.99, 39.75], SIZE)).toEqual([
      { col: 7500, row: 12974, key: '7500_12974' },
    ]);
  });

  it('returns one square for a point box', () => {
    expect(keysOf(squaresForBox([-104.995, 39.745, -104.995, 39.745], SIZE))).toEqual([
      '7500_12974',
    ]);
  });

  it('returns an empty list for a null box', () => {
    expect(squaresForBox(null, SIZE)).toEqual([]);
  });

  it('returns an empty list for a box whose west edge is east of its east edge', () => {
    expect(squaresForBox([1, 0, 0, 1], SIZE)).toEqual([]);
  });

  it('returns an empty list for a box outside the globe', () => {
    expect(squaresForBox([-181, 0, 0, 1], SIZE)).toEqual([]);
  });

  it('throws for a size that is not positive', () => {
    expect(() => squaresForBox([0, 0, 1, 1], 0)).toThrow('Invalid square size');
    expect(() => squaresForBox([0, 0, 1, 1], -0.01)).toThrow('Invalid square size');
    expect(() => squaresForBox([0, 0, 1, 1], Number.NaN)).toThrow('Invalid square size');
  });

  it('throws for a size below the grid resolution', () => {
    expect(() => squaresForBox([0, 0, 1, 1], 1e-9)).toThrow('Invalid square size');
  });
});

describe('squaresForBoxes', () => {
  it('merges overlapping boxes without duplicates, in row then column order', () => {
    expect(
      keysOf(
        squaresForBoxes(
          [
            [-105.0, 39.74, -104.995, 39.745],
            [-104.996, 39.744, -104.985, 39.746],
          ],
          SIZE,
        ),
      ),
    ).toEqual(['7500_12974', '7501_12974']);
  });

  it('returns an empty list when the input is not an array', () => {
    expect(squaresForBoxes('x', SIZE)).toEqual([]);
  });

  it('checks the size before the list, so a bad size throws for an empty list', () => {
    expect(() => squaresForBoxes([], 0)).toThrow('Invalid square size');
  });
});

describe('squareRect', () => {
  it('returns the recorded bounds of one square', () => {
    expect(squareRect(7500, 12974, SIZE)).toEqual([-105, 39.74000000000001, -104.99, 39.75]);
  });
});

describe('orderByDistance', () => {
  it('orders the 16 squares around a reach box by distance from the point', () => {
    const squares = squaresForBox(reachBox(-104.99, 39.75, 1.2789), SIZE);
    const ordered = orderByDistance(squares, -104.99, 39.75, SIZE);
    expect(keysOf(ordered)).toEqual([
      '7501_12974',
      '7501_12975',
      '7500_12974',
      '7500_12975',
      '7499_12974',
      '7499_12975',
      '7502_12974',
      '7502_12975',
      '7501_12973',
      '7501_12976',
      '7500_12973',
      '7500_12976',
      '7499_12973',
      '7499_12976',
      '7502_12973',
      '7502_12976',
    ]);
  });

  it('does not change the input array', () => {
    const squares = squaresForBox([-105.0, 39.74, -104.98, 39.76], SIZE);
    const before = keysOf(squares);
    orderByDistance(squares, -104.99, 39.75, SIZE);
    expect(keysOf(squares)).toEqual(before);
  });
});

describe('squaresToFetch', () => {
  const list = [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }];

  it('skips ready and bad squares and keeps the first max of the rest', () => {
    expect(squaresToFetch(list, { a: true }, { c: true, d: false }, 1)).toEqual([{ key: 'b' }]);
  });

  it('returns every item when the max is not a positive integer', () => {
    expect(squaresToFetch(list, null, null, 0)).toEqual(list);
    expect(squaresToFetch(list, null, null, 1.5)).toEqual(list);
  });
});

describe('coverRect', () => {
  it('returns the rounded rectangle covering a reach box', () => {
    expect(coverRect(reachBox(-104.99, 39.75, 1.2789), SIZE)).toEqual([
      -105.01, 39.73, -104.97, 39.77,
    ]);
  });

  it('returns null for an invalid box', () => {
    expect(coverRect(null, SIZE)).toBeNull();
  });
});
