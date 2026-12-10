import { describe, expect, it } from 'vitest';
import { parseCoordinates } from './coordinates';

describe('typed station coordinates', () => {
  it('accepts decimal degrees and both minus signs within the existing inclusive envelope', () => {
    expect(parseCoordinates(' 39.753 ', ' −105.000 ')).toEqual({
      ok: true,
      lat: 39.753,
      lng: -105,
    });
    expect(parseCoordinates('34.5', '-112.5').ok).toBe(true);
    expect(parseCoordinates('43.5', '-97.5').ok).toBe(true);
  });
  it('rejects ambiguous formats, missing fields, swapped axes and out-of-envelope values', () => {
    for (const [lat, lng] of [
      ['', '-105'],
      ['39,75', '-105'],
      ['39°', '-105'],
      ['4e1', '-105'],
      ['-105', '39'],
      ['39', '105'],
      ['90', '-105'],
      ['39', 'Infinity'],
    ]) {
      expect(parseCoordinates(lat ?? '', lng ?? '').ok).toBe(false);
    }
  });
});
