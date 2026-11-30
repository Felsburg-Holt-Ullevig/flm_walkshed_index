import { describe, expect, it } from 'vitest';
import { normalize, type Place, searchPlaces, zoomFor } from './place-search';

const place = (name: string, kind: Place['kind'], tier: number): Place => ({
  name,
  kind,
  tier,
  lng: -105,
  lat: 39.7,
});
const PLACES = [
  place('Denver', 'municipality', 1),
  place('Denver Tech Center', 'community', 2),
  place('North Denver', 'neighborhood', 3),
  place('Cañon City', 'municipality', 2),
  place('Golden', 'municipality', 2),
  place('Goldfield', 'municipality', 3),
];
const names = (query: string, places = PLACES) => searchPlaces(places, query).map((p) => p.name);

describe('searchPlaces', () => {
  it('ranks exact, then prefix, then word, then substring matches', () => {
    expect(names('denver')).toEqual(['Denver', 'Denver Tech Center', 'North Denver']);
    expect(names('gold')).toEqual(['Golden', 'Goldfield']);
    expect(names('field')).toEqual(['Goldfield']);
  });

  it('ignores case, accents and punctuation', () => {
    expect(normalize('  Cañon-City ')).toBe('canon city');
    expect(names('canon c')).toEqual(['Cañon City']);
  });

  it('ranks user locations first and needs two characters', () => {
    const own = { ...place('Golden stop', 'location', 0), locationId: 'a' };
    expect(names('gold', [...PLACES, own])[0]).toBe('Golden stop');
    expect(names('g')).toEqual([]);
  });

  it('limits results and picks a zoom by kind', () => {
    const many = Array.from({ length: 20 }, (_, i) => place(`Place ${i}`, 'community', 3));
    expect(searchPlaces(many, 'place')).toHaveLength(8);
    expect(zoomFor(PLACES[0] as Place)).toBe(11);
    expect(zoomFor(PLACES[2] as Place)).toBe(14);
  });
});
