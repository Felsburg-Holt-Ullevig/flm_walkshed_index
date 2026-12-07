import type { Feature, LineString } from 'geojson';
import { describe, expect, it } from 'vitest';
import type { FillFeature, LineFeature } from '../../application/walkshed/protocol';
import {
  bandColorExpression,
  WALKSHED_DOWNLOADED_LAYER_ID,
  WALKSHED_DOWNLOADED_SOURCE_ID,
  WALKSHED_FILL_LAYER_ID,
  WALKSHED_FILL_SOURCE_ID,
  WALKSHED_OUTLINE_LAYER_ID,
  WALKSHED_SNAP_LAYER_ID,
  WALKSHED_SNAP_SOURCE_ID,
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

it('hides the fill and outline together and keeps the band expression', () => {
  const overlay = walkshedOverlay([fill], null, { fillVisible: false });
  expect(overlay.belowLabels.map((layer) => layer.layout?.visibility)).toEqual(['none', 'none']);
  expect(overlay.belowLabels[1]).toMatchObject({
    type: 'line',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': bandColorExpression(), 'line-width': 1.5, 'line-opacity': 1 },
  });
});

it('draws a separate dashed snap layer only with reachable streets', () => {
  const connection: Feature<LineString, { locationId: string }> = {
    type: 'Feature',
    properties: { locationId: 'a' },
    geometry: {
      type: 'LineString',
      coordinates: [
        [0, 0.001],
        [0, 0],
      ],
    },
  };
  const options = { snapConnections: [connection] };
  const overlay = walkshedOverlay([], [street], options);
  expect(overlay.sources[WALKSHED_SNAP_SOURCE_ID]).toMatchObject({
    data: { type: 'FeatureCollection', features: [connection] },
  });
  expect(overlay.onTop.at(-1)).toMatchObject({
    id: WALKSHED_SNAP_LAYER_ID,
    paint: { 'line-color': '#2563eb', 'line-dasharray': [2, 2] },
  });
  expect(walkshedOverlay([], null, options).sources[WALKSHED_SNAP_SOURCE_ID]).toBeUndefined();
});
