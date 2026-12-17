import type { OverlayStyle } from './compose-style';
import { MAP_COLORS } from './palette';

export const NETWORK_SOURCE_ID = 'app-visible-pedestrian-network';
export const NETWORK_LAYER_ID = 'app/visible-pedestrian-network';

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
    belowLabels: [
      {
        id: NETWORK_LAYER_ID,
        type: 'line',
        source: NETWORK_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': MAP_COLORS.network,
          'line-width': 1,
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0, 12, 0.12, 13, 0.35, 14, 1],
        },
      },
    ],
    onTop: [],
  };
}
