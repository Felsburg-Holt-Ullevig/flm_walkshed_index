import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import type { BasemapStyle } from '../../adapters/basemaps/basemap';
import {
  BACKGROUND_LAYER_ID,
  composeStyle,
  mergeOverlays,
  NO_OVERLAYS,
  type OverlayStyle,
} from './compose-style';

const vectorBasemap: BasemapStyle = {
  sources: { 'basemap-v': { type: 'vector', tiles: ['https://x.test/{z}/{x}/{y}.pbf'] } },
  layers: [
    { id: 'basemap/water', type: 'fill', source: 'basemap-v', 'source-layer': 'w' },
    { id: 'basemap/roads', type: 'line', source: 'basemap-v', 'source-layer': 'r' },
    {
      id: 'basemap/labels',
      type: 'symbol',
      source: 'basemap-v',
      'source-layer': 'l',
      layout: { 'text-field': 'x' },
    },
    { id: 'basemap/later-fill', type: 'fill', source: 'basemap-v', 'source-layer': 'p' },
  ],
  sprite: 'https://x.test/sprite',
  glyphs: 'https://x.test/{fontstack}/{range}.pbf',
};

const emptySource: SourceSpecification = {
  type: 'geojson',
  data: { type: 'FeatureCollection', features: [] },
};
const overlays: OverlayStyle = {
  sources: { s: emptySource },
  belowLabels: [{ id: 'walkshed', type: 'fill', source: 's' }],
  onTop: [{ id: 'station', type: 'circle', source: 's' }],
};

describe('composeStyle', () => {
  it('places walksheds beneath the first basemap label and stations on top', () => {
    const style = composeStyle(vectorBasemap, overlays);
    expect(style.layers.map((layer) => layer.id)).toEqual([
      BACKGROUND_LAYER_ID,
      'basemap/water',
      'basemap/roads',
      'walkshed',
      'basemap/labels',
      'basemap/later-fill',
      'station',
    ]);
    expect(style.sprite).toBe(vectorBasemap.sprite);
    expect(style.glyphs).toBe(vectorBasemap.glyphs);
    expect(Object.keys(style.sources)).toEqual(['basemap-v', 's']);
  });

  it('keeps Walking roads light before and after network display without changing other basemaps', () => {
    const road: LayerSpecification = {
      id: 'basemap/local',
      type: 'line',
      source: 'basemap-v',
      'source-layer': 'Local Roads',
      paint: { 'line-width': 2 },
    };
    const base = { ...vectorBasemap, layers: [road] };
    for (const mode of ['walking', 'network'] as const) {
      expect(composeStyle(base, NO_OVERLAYS, mode).layers[1]).toEqual({
        ...road,
        paint: { 'line-width': 2, 'line-opacity': 0.35 },
      });
    }
    expect(composeStyle(base, NO_OVERLAYS).layers[1]).toEqual(road);
  });
  it('softens basemap trail lines while keeping other features and the original style', () => {
    const trail: LayerSpecification = {
      id: 'basemap/trail',
      type: 'line',
      source: 'basemap-v',
      'source-layer': 'COTREX',
      paint: { 'line-color': '#5faf70', 'line-width': 1.8 },
    };
    const basemap = { ...vectorBasemap, layers: [trail, ...vectorBasemap.layers] };
    const style = composeStyle(basemap, overlays, 'network');
    expect(style.layers[1]).toEqual({
      ...trail,
      paint: { 'line-color': '#81957b', 'line-width': 1.1, 'line-opacity': 0.66 },
    });
    expect(style.layers.find((layer) => layer.id === 'basemap/roads')).toBe(
      vectorBasemap.layers[1],
    );
    expect(composeStyle(basemap, NO_OVERLAYS, 'walking').layers[1]).toEqual(style.layers[1]);
    expect(composeStyle(basemap, overlays).layers[1]).toEqual(trail);
  });

  it('places all overlays above a basemap that has no labels', () => {
    const raster: BasemapStyle = {
      sources: { 'basemap-r': { type: 'raster', tiles: ['https://x.test/{z}'] } },
      layers: [{ id: 'basemap/r', type: 'raster', source: 'basemap-r' }],
    };
    const style = composeStyle(raster, overlays);
    expect(style.layers.map((layer) => layer.id)).toEqual([
      BACKGROUND_LAYER_ID,
      'basemap/r',
      'walkshed',
      'station',
    ]);
    expect(style.glyphs).toBeUndefined();
  });

  it('keeps every overlay when no basemap is available', () => {
    const style = composeStyle(null, overlays);
    expect(style.layers.map((layer) => layer.id)).toEqual([
      BACKGROUND_LAYER_ID,
      'walkshed',
      'station',
    ]);
    expect(Object.keys(style.sources)).toEqual(['s']);
  });

  it('keeps the same overlays across every basemap', () => {
    const ids = (basemap: BasemapStyle | null) =>
      composeStyle(basemap, overlays)
        .layers.map((layer) => layer.id)
        .filter((id) => !id.startsWith('basemap') && id !== BACKGROUND_LAYER_ID);
    expect(ids(vectorBasemap)).toEqual(ids(null));
    expect(ids(null)).toEqual(['walkshed', 'station']);
  });

  it('draws only the background and basemap when there are no overlays', () => {
    const style = composeStyle(vectorBasemap, NO_OVERLAYS);
    expect(style.layers.map((layer) => layer.id)).toEqual([
      BACKGROUND_LAYER_ID,
      ...vectorBasemap.layers.map((layer) => layer.id),
    ]);
  });

  it('uses overlay glyphs only when the basemap has none', () => {
    const withGlyphs = { ...overlays, glyphs: 'https://app.test/{fontstack}/{range}.pbf' };
    expect(composeStyle(null, withGlyphs).glyphs).toBe(withGlyphs.glyphs);
    expect(composeStyle(vectorBasemap, withGlyphs).glyphs).toBe(vectorBasemap.glyphs);
  });

  it('rejects overlay IDs reserved for the basemap', () => {
    expect(() =>
      composeStyle(null, {
        ...overlays,
        onTop: [{ id: 'basemap/x', type: 'circle', source: 's' }],
      }),
    ).toThrow('reserved');
    expect(() =>
      composeStyle(null, { ...overlays, sources: { 'basemap-x': emptySource } }),
    ).toThrow('reserved');
  });
});

describe('mergeOverlays', () => {
  const layer = (id: string): LayerSpecification => ({ id, type: 'fill', source: 's' });
  it('concatenates layers in argument order and keeps the first glyphs', () => {
    const a: OverlayStyle = {
      sources: { a: emptySource },
      belowLabels: [layer('a1')],
      onTop: [layer('a2')],
    };
    const b: OverlayStyle = {
      sources: { b: emptySource },
      belowLabels: [layer('b1')],
      onTop: [layer('b2')],
      glyphs: 'g1',
    };
    const c: OverlayStyle = { sources: {}, belowLabels: [], onTop: [], glyphs: 'g2' };
    const merged = mergeOverlays(a, b, c);
    expect(Object.keys(merged.sources)).toEqual(['a', 'b']);
    expect(merged.belowLabels.map((l) => l.id)).toEqual(['a1', 'b1']);
    expect(merged.onTop.map((l) => l.id)).toEqual(['a2', 'b2']);
    expect(merged.glyphs).toBe('g1');
  });
  it('rejects a duplicate source id', () => {
    const a: OverlayStyle = { sources: { s: emptySource }, belowLabels: [], onTop: [] };
    expect(() => mergeOverlays(a, a)).toThrow('Duplicate overlay source ID: s');
  });
  it('has no glyphs when none are given', () => {
    expect(mergeOverlays(NO_OVERLAYS).glyphs).toBeUndefined();
  });
});
