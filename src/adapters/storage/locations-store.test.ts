import { describe, expect, it } from 'vitest';
import {
  LOCATIONS_STORAGE_KEY,
  loadLocations,
  parseStoredLocations,
  saveLocations,
  serializeLocations,
} from './locations-store';

const SET = {
  locations: [{ id: 'a', number: 1, name: 'Union', lng: -105, lat: 39.75 }],
  nextNumber: 2,
};

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size;
    },
  };
}

describe('locations store', () => {
  it('round-trips a location set', () => {
    const storage = memoryStorage();
    expect(saveLocations(SET, storage)).toBe(true);
    expect(loadLocations(storage)).toEqual(SET);
  });

  it('preserves legacy names and keeps unambiguous numbers below the saved counter', () => {
    const locations = ['Union', 'Point 2', 'Point 4', 'Point 4', 'Point 99'].map((name, i) => ({
      id: String(i),
      name,
      lng: -105,
      lat: 39.75,
    }));
    const migrated = parseStoredLocations(JSON.stringify({ version: 1, locations, nextNumber: 8 }));
    expect(migrated).toEqual({
      locations: locations.map((point, index) => ({ ...point, number: [8, 2, 9, 10, 11][index] })),
      nextNumber: 12,
    });
    if (!migrated) throw Error('Legacy migration failed');
    expect(parseStoredLocations(serializeLocations(migrated))).toEqual(migrated);
  });

  it('keeps source IDs from uploaded files and rejects malformed ones', () => {
    const withSource = {
      ...SET,
      locations: [{ id: 'a', number: 1, name: 'Union', lng: -105, lat: 39.75, sourceId: '001' }],
    };
    expect(parseStoredLocations(serializeLocations(withSource))).toEqual(withSource);
    expect(
      parseStoredLocations(
        JSON.stringify({ version: 2, ...SET, locations: [{ ...SET.locations[0], sourceId: 7 }] }),
      ),
    ).toBeNull();
  });

  const bad: [string, unknown][] = [
    ['another version', { ...SET, version: 3 }],
    ['a bad next number', { version: 2, ...SET, nextNumber: 0 }],
    ['duplicate IDs', { version: 2, ...SET, locations: [SET.locations[0], SET.locations[0]] }],
    [
      'a missing number',
      { version: 2, ...SET, locations: [{ ...SET.locations[0], number: undefined }] },
    ],
    [
      'a number at the counter',
      { version: 2, ...SET, locations: [{ ...SET.locations[0], number: 2 }] },
    ],
    [
      'duplicate numbers',
      { version: 2, ...SET, locations: [SET.locations[0], { ...SET.locations[0], id: 'b' }] },
    ],
    ['a blank name', { version: 2, ...SET, locations: [{ ...SET.locations[0], name: ' ' }] }],
    [
      'a position outside the map area',
      { version: 2, ...SET, locations: [{ ...SET.locations[0], lng: 0 }] },
    ],
    [
      'too many locations',
      {
        version: 2,
        ...SET,
        locations: Array.from({ length: 101 }, (_, i) => ({ ...SET.locations[0], id: `${i}` })),
      },
    ],
  ];
  for (const [name, doc] of bad)
    it(`rejects ${name}`, () => expect(parseStoredLocations(JSON.stringify(doc))).toBeNull());

  it('rejects text that is not JSON and treats a missing entry as empty', () => {
    expect(parseStoredLocations('{')).toBeNull();
    expect(parseStoredLocations(null)).toBeNull();
  });

  it('reports unavailable storage instead of throwing', () => {
    const broken = {
      ...memoryStorage(),
      setItem: () => {
        throw new Error('quota');
      },
      getItem: () => {
        throw new Error('denied');
      },
    };
    expect(saveLocations(SET, broken)).toBe(false);
    expect(loadLocations(broken)).toBeNull();
  });

  it('writes under a versioned key', () => {
    const storage = memoryStorage();
    saveLocations(SET, storage);
    expect(storage.getItem(LOCATIONS_STORAGE_KEY)).toBe(serializeLocations(SET));
  });
});
