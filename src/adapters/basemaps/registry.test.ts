import { describe, expect, it } from 'vitest';
import { basemapFromAddress, basemapParam, DEFAULT_BASEMAP_ID } from './registry';

describe('basemapFromAddress', () => {
  it('opens Walking focus when the address names no style', () => {
    expect(DEFAULT_BASEMAP_ID).toBe('oit-vector-walking');
    expect(basemapFromAddress('')).toBe('oit-vector-walking');
    expect(basemapFromAddress('?labels=original')).toBe('oit-vector-walking');
  });

  it('still selects any style by name', () => {
    expect(basemapFromAddress('?basemap=muted')).toBe('oit-vector-muted');
    expect(basemapFromAddress('?basemap=dark')).toBe('oit-vector-dark');
    expect(basemapFromAddress('?basemap=images')).toBe('oit-raster');
    expect(basemapFromAddress('?basemap=none')).toBe('none');
    expect(basemapFromAddress('?basemap=walking')).toBe('oit-vector-walking');
  });

  it('falls back to the default for an unrecognised name', () => {
    expect(basemapFromAddress('?basemap=nonsense')).toBe('oit-vector-walking');
    expect(basemapFromAddress('?basemap=toString')).toBe('oit-vector-walking');
    expect(basemapFromAddress('?basemap=')).toBe('oit-vector-walking');
  });

  it('round-trips names', () => {
    expect(basemapParam('oit-vector-tinted')).toBe('tinted');
    expect(basemapFromAddress(`?basemap=${basemapParam('oit-vector-contrast')}`)).toBe(
      'oit-vector-contrast',
    );
  });
});
