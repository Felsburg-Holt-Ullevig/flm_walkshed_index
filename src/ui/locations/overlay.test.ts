import { expect, it } from 'vitest';
import { locationsGeoJSON } from './overlay';

it('uses the stored point number after other points are removed', () => {
  const point = { id: 'b', number: 4, name: 'Union Station', lng: -105, lat: 39.75 };
  expect(locationsGeoJSON([point], 'b').features[0]?.properties).toEqual({
    id: 'b',
    number: 4,
    selected: true,
  });
});
