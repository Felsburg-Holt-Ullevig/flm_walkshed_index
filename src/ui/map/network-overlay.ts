import type { OverlayStyle } from './compose-style';

export const NETWORK_SOURCE_ID = 'app-visible-pedestrian-network';
export const NETWORK_LAYER_ID = 'app/visible-pedestrian-network';
export const NETWORK_COLOR = '#484848';

/** Source network clipped to generated walksheds and their display margin, separate from reachable/downloaded analysis diagnostics. */
export function networkOverlay(): OverlayStyle {
  return {
    sources: {
      [NETWORK_SOURCE_ID]: {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        attribution: 'Street network: configured source',
      },
    },
    belowLabels: [],
    onTop: [
      {
        id: `${NETWORK_LAYER_ID}-casing`,
        type: 'line',
        source: NETWORK_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.5, 14, 2.9],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.25, 14, 0.9],
        },
      },
      {
        id: NETWORK_LAYER_ID,
        type: 'line',
        source: NETWORK_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': NETWORK_COLOR,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.95, 14, 1.35],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.6, 14, 1],
        },
      },
    ],
  };
}
