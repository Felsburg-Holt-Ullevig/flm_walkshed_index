import { describe, expect, it } from 'vitest';
import type { BasemapStyle, LayerSpecification } from './basemap';
import { INTERSTATE_SPRITE, WALKING_INTERSTATE_SPRITE } from './interstate-shield';
import { type BasemapVariant, styleVariant } from './variants';

// A small style using the state basemap's data layer names.
function stateStyle(): BasemapStyle {
  const layer = (id: string, type: string, sourceLayer: string, paint: object, layout?: object) =>
    ({
      id: `basemap/${id}`,
      type,
      source: 'basemap-oit-vector',
      'source-layer': sourceLayer,
      paint,
      ...(sourceLayer === 'COTREX' && type === 'line' ? { minzoom: 13.5894 } : {}),
      ...(layout ? { layout } : {}),
    }) as unknown as LayerSpecification;
  return {
    sources: {},
    layers: [
      layer('forest', 'fill', 'National Forests', { 'fill-color': 'rgba(204,255,204,0.4)' }),
      layer('park', 'fill', 'Denver Parks', { 'fill-color': 'rgba(215,234,183,0.7)' }),
      layer('lake', 'fill', 'NHD Waterbodies', { 'fill-color': '#1462C3' }),
      {
        ...layer('trail', 'line', 'COTREX', {
          'line-color': '#806A59',
          'line-width': 1,
          'line-dasharray': [2, 2],
        }),
        minzoom: 13.5894,
      },
      layer(
        'trail-label',
        'symbol',
        'COTREX/label',
        { 'text-color': '#000000', 'text-halo-color': '#FFFFFF' },
        { 'text-field': '{_name}' },
      ),
      layer('trail-stops', 'line', 'COTREX', {
        'line-color': '#806A59',
        'line-width': {
          stops: [
            [14, 1],
            [18, 2],
          ],
        },
      }),
      layer('NHD Waterbodies/Dam, Weir, Lock, or Spillway', 'fill', 'NHD Waterbodies', {
        'fill-color': '#D9E3E6',
        'fill-outline-color': '#A6B0B3',
      }),
      layer('stream', 'line', 'NHD Flowlines', { 'line-color': '#1464C3', 'line-width': 1.6 }),
      layer(
        'water-label',
        'symbol',
        'NHD Waterbodies/label',
        { 'text-color': '#004DA8', 'text-halo-color': '#FFFFFF' },
        { 'text-field': '{_name}' },
      ),
      { ...layer('road', 'line', 'Local Roads', { 'line-color': '#B09881' }), minzoom: 13.8524 },
      layer('city', 'fill', 'Municipal Boundaries', {
        'fill-color': 'rgba(178,178,178,0.2)',
        'fill-outline-color': 'rgba(204,204,204,0.5)',
      }),
      layer('state-park', 'fill', 'State Parks', {
        'fill-color': 'rgba(148,192,212,0.8)',
        'fill-opacity': 0.7,
        'fill-outline-color': '#779BAB',
      }),
      { ...layer('intermediate-road', 'line', 'Major Roads', {}), minzoom: 10.53 },
      layer('rail', 'line', 'Rail Lines', { 'line-color': '#686868', 'line-width': 1.06667 }),
      layer(
        'rail-ties',
        'symbol',
        'Rail Lines',
        { 'icon-color': '#000000' },
        { 'icon-image': 'ties' },
      ),
      {
        ...layer('buildings', 'fill', 'OpenStreetMap Building Footprints', {
          'fill-color': 'rgba(204,204,204,0.4)',
        }),
        minzoom: 15.8524,
      },
      layer(
        'road-label',
        'symbol',
        'Local Roads/label',
        { 'text-color': '#000000', 'text-halo-color': '#FFFFFF' },
        { 'text-field': '{_name}' },
      ),
      layer(
        'shield',
        'symbol',
        'Highway - Labels/label',
        { 'text-color': '#FFFFFF' },
        {
          'text-field': '{_name}',
          'icon-image': INTERSTATE_SPRITE,
          'symbol-placement': 'line',
          'symbol-spacing': 550,
        },
      ),
    ],
  };
}

type Painted = { id: string; type: string; paint: Record<string, unknown> };
const byId = (style: BasemapStyle, id: string) =>
  (style.layers as unknown as Painted[]).find((layer) => layer.id === `basemap/${id}`);
const ids = (style: BasemapStyle) => style.layers.map((layer) => layer.id.replace('basemap/', ''));

const VARIANTS: BasemapVariant[] = ['dark', 'contrast', 'minimal', 'walking', 'tinted'];

describe('styleVariant', () => {
  it('walking shows local roads with trails while preserving earlier road visibility and other variants', () => {
    const original = stateStyle();
    expect(byId(styleVariant(original, 'walking'), 'road')).toMatchObject({ minzoom: 13.5894 });
    expect(byId(styleVariant(original, 'walking'), 'trail')).toMatchObject({ minzoom: 13.5894 });
    expect(byId(styleVariant(original, 'tinted'), 'road')).toMatchObject({ minzoom: 13.8524 });
    expect(byId(original, 'road')).toMatchObject({ minzoom: 13.8524 });
    const road = original.layers.find((layer) => layer.id === 'basemap/road');
    if (!road) throw Error('Missing road fixture');
    road.minzoom = 12;
    expect(byId(styleVariant(original, 'walking'), 'road')).toMatchObject({ minzoom: 12 });
  });

  it.each(VARIANTS)('%s keeps highway shield labels and leaves the input unchanged', (variant) => {
    const input = stateStyle();
    const result = styleVariant(input, variant);
    expect(byId(result, 'shield')?.paint['text-color']).toBe('rgb(255, 255, 255)');
    expect(byId(input, 'road')?.paint['line-color']).toBe('#B09881');
  });

  it('dark puts a dark background first and draws labels light on dark halos', () => {
    const result = styleVariant(stateStyle(), 'dark');
    expect(result.layers[0]).toMatchObject({
      type: 'background',
      paint: { 'background-color': '#1d2026' },
    });
    expect(byId(result, 'road-label')?.paint).toEqual({
      'text-color': 'rgb(232, 232, 232)',
      'text-halo-color': 'rgb(29, 32, 38)',
    });
  });

  it('contrast removes land fills, keeps water and uses black labels with wide halos', () => {
    const result = styleVariant(stateStyle(), 'contrast');
    expect(ids(result)).not.toContain('forest');
    expect(ids(result)).not.toContain('park');
    expect(ids(result)).toContain('lake');
    expect(byId(result, 'road-label')?.paint['text-halo-width']).toBe(2);
    expect(byId(result, 'road-label')?.paint['text-color']).toBe('rgb(0, 0, 0)');
  });

  it('minimal hides public lands, trails and buildings but keeps parks, water and streets', () => {
    expect(ids(styleVariant(stateStyle(), 'minimal'))).toEqual([
      'park',
      'lake',
      'NHD Waterbodies/Dam, Weir, Lock, or Spillway',
      'stream',
      'water-label',
      'road',
      'state-park',
      'intermediate-road',
      'road-label',
      'shield',
    ]);
  });

  it('walking uses a #F0F0F0 background and one flat green for every park', () => {
    const result = styleVariant(stateStyle(), 'walking');
    expect(result.layers[0]).toMatchObject({
      type: 'background',
      paint: { 'background-color': '#F0F0F0' },
    });
    for (const id of ['park', 'state-park']) {
      const paint = byId(result, id)?.paint ?? {};
      expect(paint['fill-color']).toBe('rgb(195, 236, 178)'); // #C3ECB2
      expect(paint['fill-opacity']).toBeUndefined();
    }
    // The city fill would tint the background and parks; its outline stays.
    expect(byId(result, 'city')?.paint['fill-color']).toBe('rgba(0, 0, 0, 0)');
    expect(byId(result, 'city')?.paint['fill-outline-color']).toMatch(/^rgba\(/);
    expect(byId(result, 'state-park')?.paint['fill-outline-color']).toBe('rgb(156, 189, 142)');
  });

  it('walking draws building footprints from zoom 14 without changing other variants', () => {
    const original = stateStyle();
    expect(byId(styleVariant(original, 'walking'), 'buildings')).toMatchObject({
      minzoom: 14,
    });
    expect(byId(styleVariant(original, 'tinted'), 'buildings')).toMatchObject({ minzoom: 15.8524 });
    expect(byId(original, 'buildings')).toMatchObject({ minzoom: 15.8524 });
  });

  it('walking draws trails solid and green, wide at overview zooms and easing off when close', () => {
    const result = styleVariant(stateStyle(), 'walking');
    expect(byId(result, 'trail')?.paint).toEqual({
      'line-color': [
        'interpolate',
        ['linear'],
        ['zoom'],
        15,
        'rgb(95, 175, 112)',
        17,
        'rgb(143, 199, 155)',
      ],
      'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1.8, 17, 1.2],
    });
    // Trail names are dark green with a light halo, not a green halo.
    expect(byId(result, 'trail-label')?.paint).toEqual({
      'text-color': 'rgb(20, 90, 45)',
      'text-halo-color': 'rgb(255, 255, 255)',
    });
    // A width already written as zoom stops is scaled without easing.
    expect(byId(result, 'trail-stops')?.paint['line-width']).toEqual({
      stops: [
        [14, 1.8],
        [18, 3.6],
      ],
    });
    expect(byId(result, 'road')?.paint['line-color']).toMatch(/^rgb\((\d+), \1, \1\)$/);
  });

  it('walking draws water fills and lines #AADAFF and keeps water labels readable', () => {
    const result = styleVariant(stateStyle(), 'walking');
    expect(byId(result, 'lake')?.paint['fill-color']).toBe('rgb(170, 218, 255)'); // #AADAFF
    // Dams and spillways stay pale grey (their layer ID, not their tile layer, identifies them).
    const dam = byId(result, 'NHD Waterbodies/Dam, Weir, Lock, or Spillway');
    expect(dam?.paint['fill-color']).toBe('rgb(230, 237, 239)'); // #D9E3E6 eased 35% towards white
    expect(byId(result, 'stream')?.paint['line-color']).toBe('rgb(170, 218, 255)');
    expect(byId(result, 'water-label')?.paint).toEqual({
      'text-color': 'rgb(0, 77, 168)',
      'text-halo-color': 'rgb(255, 255, 255)',
    });
  });

  it('walking draws pale rail lines, faint far out and firmer close in, without rail ties', () => {
    const result = styleVariant(stateStyle(), 'walking');
    const grey = (id: string) =>
      Number(String(byId(result, id)?.paint['line-color']).match(/\d+/)?.[0]);
    expect(grey('rail')).toBeGreaterThan(grey('road'));
    expect(byId(result, 'rail-ties')).toBeUndefined();
    expect(byId(result, 'rail')?.paint['line-opacity']).toEqual([
      'interpolate',
      ['linear'],
      ['zoom'],
      14.1,
      0.35,
      16,
      0.85,
    ]);
    expect(byId(result, 'rail')).toMatchObject({ minzoom: 10.53 });
    // Other styles keep rail ties (minimal hides all rail).
    expect(byId(styleVariant(stateStyle(), 'minimal'), 'rail-ties')).toBeUndefined();
    expect(byId(styleVariant(stateStyle(), 'tinted'), 'rail-ties')).toBeDefined();
    expect(
      byId(styleVariant(stateStyle(), 'tinted'), 'rail')?.paint['line-opacity'],
    ).toBeUndefined();
  });

  it('walking quiets Interstate shields and spaces them further apart below zoom 11', () => {
    const input = stateStyle();
    expect(byId(styleVariant(input, 'walking'), 'shield')).toMatchObject({
      layout: {
        'icon-image': WALKING_INTERSTATE_SPRITE,
        'text-field': '{_name}',
        'symbol-spacing': ['step', ['zoom'], 850, 11, 550],
      },
      paint: { 'text-color': 'rgb(255, 255, 255)' },
    });
    expect(byId(input, 'shield')).toMatchObject({
      layout: { 'icon-image': INTERSTATE_SPRITE, 'symbol-spacing': 550 },
    });
    expect(byId(styleVariant(input, 'dark'), 'shield')).toMatchObject({
      layout: { 'icon-image': INTERSTATE_SPRITE, 'symbol-spacing': 550 },
    });
  });

  it('tinted shifts greys towards blue', () => {
    const road = byId(styleVariant(stateStyle(), 'tinted'), 'road')?.paint['line-color'];
    const [r, , b] = String(road).match(/\d+/g)?.map(Number) ?? [];
    expect(b).toBeGreaterThan(r ?? 255);
  });
});

it('removes only city dots while retaining labels and other circles in Walking focus', () => {
  const style = stateStyle();
  style.layers.push(
    {
      id: 'dot',
      type: 'circle',
      source: 'basemap-oit-vector',
      'source-layer': 'Colorado City Point Locations',
    },
    {
      id: 'city',
      type: 'symbol',
      source: 'basemap-oit-vector',
      'source-layer': 'Colorado City Point Locations',
    },
    { id: 'other', type: 'circle', source: 'basemap-oit-vector', 'source-layer': 'Other' },
  );
  const ids = styleVariant(style, 'walking').layers.map((layer) => layer.id);
  expect(ids).not.toContain('dot');
  expect(ids).toContain('city');
  expect(ids).toContain('other');
});
