import { expect, it } from 'vitest';
import { addressMatches, intersectionMatches, localQuery } from './local-search';

it('matches street names in either order and ignores malformed points', () => {
  const rows = [
    ['East 8th Avenue', 'North Colorado Boulevard', -104.94, 39.73],
    ['East 8th Avenue', 'North Colorado Boulevard', 0, 0],
    null,
  ];
  expect(intersectionMatches(rows, 'Colorado Blvd', '8th Ave')).toHaveLength(1);
  expect(intersectionMatches(rows, '8th', 'Colorado')[0]?.kind).toBe('intersection');
  expect(localQuery('Colorado Blvd & 8th Ave')).toEqual({
    first: 'Colorado Blvd',
    second: '8th Ave',
  });
  expect(localQuery('Denver')).toBeNull();
});
it('returns only matching local addresses within the map envelope', () => {
  expect(
    addressMatches(
      [
        ['123 Sample Street', -105, 40],
        ['123 Sample Street', 0, 0],
        ['456 Demo', -104, 39],
      ],
      '123 Sample St',
    ),
  ).toEqual([{ name: '123 Sample Street', kind: 'address', lng: -105, lat: 40, tier: 0 }]);
});
