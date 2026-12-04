import { describe, expect, it } from 'vitest';
import {
  loadWalkshedSource,
  parseStoredSource,
  saveWalkshedSource,
  WALKSHED_SOURCE_FORMAT_VERSION,
  WALKSHED_SOURCE_STORAGE_KEY,
} from './walkshed-source-store';

const LAYER =
  'http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0';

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

describe('walkshed source store', () => {
  it('round-trips a layer address', () => {
    const storage = memoryStorage();
    expect(saveWalkshedSource(LAYER, storage)).toBe(true);
    expect(loadWalkshedSource(storage)).toBe(LAYER);
  });

  it('stores the address without a trailing slash', () => {
    const storage = memoryStorage();
    expect(saveWalkshedSource(`${LAYER}/`, storage)).toBe(true);
    expect(storage.getItem(WALKSHED_SOURCE_STORAGE_KEY)).toBe(
      JSON.stringify({ version: WALKSHED_SOURCE_FORMAT_VERSION, url: LAYER }),
    );
    expect(loadWalkshedSource(storage)).toBe(LAYER);
  });

  it('writes under a versioned key', () => {
    expect(WALKSHED_SOURCE_STORAGE_KEY).toBe('flm-walkshed-index:walkshed-source');
    expect(WALKSHED_SOURCE_FORMAT_VERSION).toBe(1);
  });

  it('returns null for missing text, invalid JSON and another format version', () => {
    expect(parseStoredSource(null)).toBeNull();
    expect(parseStoredSource('{')).toBeNull();
    expect(parseStoredSource(JSON.stringify({ version: 2, url: LAYER }))).toBeNull();
  });

  it('returns null for an address that is not a valid layer address', () => {
    for (const url of [
      'ftp://x/FeatureServer/0',
      'http://x/FeatureServer/0?f=json',
      'http://x/FeatureServer',
      '',
      3,
    ]) {
      expect(parseStoredSource(JSON.stringify({ version: 1, url }))).toBeNull();
    }
  });

  it('returns the base without a trailing slash when reading', () => {
    expect(parseStoredSource(JSON.stringify({ version: 1, url: `${LAYER}/` }))).toBe(LAYER);
  });

  it('does not write an invalid address', () => {
    const storage = memoryStorage();
    expect(saveWalkshedSource('http://x/FeatureServer', storage)).toBe(false);
    expect(storage.getItem(WALKSHED_SOURCE_STORAGE_KEY)).toBeNull();
  });

  it('removes the entry when saving null', () => {
    const storage = memoryStorage();
    saveWalkshedSource(LAYER, storage);
    expect(saveWalkshedSource(null, storage)).toBe(true);
    expect(storage.getItem(WALKSHED_SOURCE_STORAGE_KEY)).toBeNull();
    expect(loadWalkshedSource(storage)).toBeNull();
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
    expect(saveWalkshedSource(LAYER, broken)).toBe(false);
    expect(loadWalkshedSource(broken)).toBeNull();
  });
});
