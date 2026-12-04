import { describe, expect, it } from 'vitest';
import type { FillFeature, LineFeature } from '../../application/walkshed/protocol';
import {
  bandColorExpression,
  WALKSHED_DOWNLOADED_LAYER_ID,
  WALKSHED_DOWNLOADED_SOURCE_ID,
  WALKSHED_FILL_LAYER_ID,
  WALKSHED_FILL_SOURCE_ID,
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
    expect(o.belowLabels.map((l) => l.id)).toEqual([WALKSHED_FILL_LAYER_ID]);
    expect(o.onTop).toEqual([]);
    const layer = o.belowLabels[0];
    expect(layer?.type === 'fill' && layer.paint?.['fill-opacity']).toBe(0.3);
  });

  it('adds reachable streets after the fill when requested', () => {
    const o = walkshedOverlay([fill], [street]);
    expect(Object.keys(o.sources)).toEqual([WALKSHED_FILL_SOURCE_ID, WALKSHED_STREETS_SOURCE_ID]);
    expect(o.belowLabels.map((l) => l.id)).toEqual([
      WALKSHED_FILL_LAYER_ID,
      WALKSHED_STREETS_LAYER_ID,
    ]);
    const lines = o.belowLabels[1];
    expect(lines?.type === 'line' && lines.paint).toEqual({
      'line-color': '#16a34a',
      'line-width': 1.5,
      'line-opacity': 0.85,
    });
  });

  it('draws downloaded streets beneath reachable ones and outlines the inspected street', () => {
    const o = walkshedOverlay([fill], [street], { downloaded: [street], selectedFsId: 7 });
    expect(o.belowLabels.map((l) => l.id)).toEqual([
      WALKSHED_FILL_LAYER_ID,
      WALKSHED_DOWNLOADED_LAYER_ID,
      WALKSHED_STREETS_LAYER_ID,
    ]);
    expect(o.onTop.map((l) => (l.type === 'line' ? [l.source, l.filter] : null))).toEqual([
      [WALKSHED_DOWNLOADED_SOURCE_ID, ['==', ['get', 'fsId'], 7]],
      [WALKSHED_STREETS_SOURCE_ID, ['==', ['get', 'fsId'], 7]],
    ]);
  });

  it('outlines nothing when no street layer is shown', () => {
    expect(walkshedOverlay([fill], null, { selectedFsId: 7 }).onTop).toEqual([]);
  });

  it('colours by band index', () => {
    expect(bandColorExpression()).toEqual([
      'match',
      ['get', 'bandIdx'],
      0,
      '#1e40af',
      1,
      '#3b82f6',
      '#93c5fd',
    ]);
  });
});
