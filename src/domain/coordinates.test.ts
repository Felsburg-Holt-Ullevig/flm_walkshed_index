import { expect, it } from 'vitest';
import { parseCoordinates } from './coordinates';

it.each([
  ['', '', { lat: 'Enter a latitude.', lng: 'Enter a longitude.' }],
  [
    '39,75',
    '105°',
    {
      lat: 'Enter latitude in decimal degrees, for example 39.75330.',
      lng: 'Enter longitude in decimal degrees, for example -104.99000.',
    },
  ],
  [
    '-105',
    '39',
    {
      lat: 'Latitude and longitude look swapped. Latitude comes first in Colorado, around 37 to 41.',
      lng: 'Longitude must be between -112.5 and -97.5 (in or near Colorado).',
    },
  ],
  ['39', '105.012', { lng: 'Longitude must be negative in Colorado. Did you mean -105.01200?' }],
  [
    '33',
    '-90',
    {
      lat: 'Latitude must be between 34.5 and 43.5 (in or near Colorado).',
      lng: 'Longitude must be between -112.5 and -97.5 (in or near Colorado).',
    },
  ],
] as const)('validates latitude %s and longitude %s', (lat, lng, errors) => {
  expect(parseCoordinates(lat, lng)).toEqual({ ok: false, errors });
});

it.each(['1e2', '--1', '39°'])('rejects non-decimal syntax %s', (value) => {
  expect(parseCoordinates(value, '-105')).toMatchObject({
    ok: false,
    errors: { lat: 'Enter latitude in decimal degrees, for example 39.75330.' },
  });
});

it.each([' -112.5 ', ' −112.5 '])('accepts inclusive bounds and minus signs in %s', (value) => {
  expect(parseCoordinates(' 34.5 ', value)).toEqual({ ok: true, lat: 34.5, lng: -112.5 });
  expect(parseCoordinates('43.5', '-97.5')).toEqual({ ok: true, lat: 43.5, lng: -97.5 });
});
