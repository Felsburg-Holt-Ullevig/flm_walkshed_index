import { describe, expect, it } from 'vitest';
import type { FillFeature, LineFeature } from '../../application/walkshed/protocol';
import { SCORE_COLORS } from '../map/palette';
import {
  bandColorExpression,
  scoreColor,
  scorePalette,
  WALKSHED_DOWNLOADED_LAYER_ID,
  WALKSHED_DOWNLOADED_SOURCE_ID,
  WALKSHED_FILL_LAYER_ID,
  WALKSHED_FILL_SOURCE_ID,
  WALKSHED_OUTLINE_LAYER_ID,
  WALKSHED_STREETS_LAYER_ID,
  WALKSHED_STREETS_SOURCE_ID,
  walkshedOverlay,
} from './overlay';

const fill: FillFeature = {
  type: 'Feature',
  properties: { locationId: 'a', minutes: 15, bandIdx: 0 },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ],
  },
};
const street: LineFeature = {
  type: 'Feature',
  properties: { fsId: 7 },
  geometry: {
    type: 'LineString',
    coordinates: [
      [0, 0],
      [1, 1],
    ],
  },
};

describe('walkshedOverlay', () => {
  it('always has the fill source and layer beneath labels', () => {
    const o = walkshedOverlay([], null);
    expect(Object.keys(o.sources)).toEqual([WALKSHED_FILL_SOURCE_ID]);
    expect(o.belowLabels.map((l) => l.id)).toEqual([
      WALKSHED_FILL_LAYER_ID,
      WALKSHED_OUTLINE_LAYER_ID,
    ]);
    expect(o.onTop).toEqual([]);
    const layer = o.belowLabels[0];
    expect(layer?.type === 'fill' && layer.paint?.['fill-opacity']).toBe(0.18);
  });

  it('uses more visible fills only for stations with a score', () => {
    const layer = walkshedOverlay([fill], null, {
      scoreColors: [{ id: 'a', color: SCORE_COLORS[0] ?? '' }],
    }).belowLabels[0];
    expect(layer?.type === 'fill' && layer.paint?.['fill-opacity']).toEqual([
      'match',
      ['get', 'locationId'],
      ['a'],
      0.62,
      0.18,
    ]);
  });

  it('uses five score ranges and distinguishes zero from missing', () => {
    expect([0, 20, 40, 60, 80].map((score) => scoreColor(score))).toEqual(SCORE_COLORS);
    expect([19, 39, 59, 79, 99].map((score) => scoreColor(score))).toEqual(SCORE_COLORS);
    expect(scoreColor(100)).toBe(SCORE_COLORS.at(-1));
    expect(scoreColor(null)).toBeUndefined();
    expect(scoreColor(undefined)).toBeUndefined();
  });

  it('uses ascending five-class ColorBrewer palettes for the individual sub-indices', () => {
    const names = ['component-0', 'component-1', 'component-2'];
    expect(new Set(names.map((name) => scorePalette(name).at(-1))).size).toBe(3);
    for (const name of names) {
      const palette = scorePalette(name);
      expect([0, 20, 40, 60, 100].map((score) => scoreColor(score, palette))).toEqual(palette);
      expect(palette).toHaveLength(5);
    }
    expect(scorePalette('overall')).toEqual(SCORE_COLORS);
  });

  it('draws cased street layers above the basemap and outlines the inspected street', () => {
    const o = walkshedOverlay([fill], [street], { downloaded: [street], selectedFsId: 7 });
    expect(Object.keys(o.sources)).toEqual([
      WALKSHED_FILL_SOURCE_ID,
      WALKSHED_DOWNLOADED_SOURCE_ID,
      WALKSHED_STREETS_SOURCE_ID,
    ]);
    expect(o.belowLabels.map((l) => l.id)).toEqual([
      WALKSHED_FILL_LAYER_ID,
      WALKSHED_OUTLINE_LAYER_ID,
    ]);
    expect(o.onTop.map((l) => l.id)).toEqual([
      `${WALKSHED_DOWNLOADED_LAYER_ID}-casing`,
      WALKSHED_DOWNLOADED_LAYER_ID,
      `${WALKSHED_STREETS_LAYER_ID}-casing`,
      WALKSHED_STREETS_LAYER_ID,
      'app/walkshed-selected/app-walkshed-downloaded',
      'app/walkshed-selected/app-walkshed-streets',
    ]);
    const reachable = o.onTop[3];
    expect(reachable?.type === 'line' && reachable.paint?.['line-color']).toBe('#16a34a');
    const selected = o.onTop[5];
    expect(selected?.type === 'line' && selected.filter).toEqual(['==', ['get', 'fsId'], 7]);
  });

  it('outlines nothing when no street layer is shown', () => {
    expect(walkshedOverlay([fill], null, { selectedFsId: 7 }).onTop).toEqual([]);
  });

  it('hides fill and outline together without changing diagnostic street layers', () => {
    const overlay = walkshedOverlay([fill], [street], { visible: false });
    expect(overlay.belowLabels.map((layer) => layer.layout?.visibility)).toEqual(['none', 'none']);
    expect(overlay.onTop.map((layer) => layer.id)).toContain(WALKSHED_STREETS_LAYER_ID);
  });

  it('colours by band index', () => {
    expect(bandColorExpression()).toEqual([
      'match',
      ['get', 'bandIdx'],
      0,
      '#475569',
      1,
      '#64748b',
      '#94a3b8',
    ]);
  });
});
