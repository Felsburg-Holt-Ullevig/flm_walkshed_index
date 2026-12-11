import type { Location } from '../../domain/locations';
import type { OverlayStyle } from '../map/compose-style';

export const LOCATIONS_SOURCE_ID = 'app-locations';
export const LOCATION_MARKER_LAYER_ID = 'app/location-marker';
export const LOCATION_NUMBER_LAYER_ID = 'app/location-number';
const MARKER_NAVY = '#001970'; // --color-navy
const MARKER_FONT = 'Noto Sans Bold';

export function locationsGeoJSON(locations: readonly Location[], selectedId: string | null) {
  return {
    type: 'FeatureCollection' as const,
    features: locations.map((location) => ({
      type: 'Feature' as const,
      properties: {
        id: location.id,
        number: location.number,
        selected: location.id === selectedId,
      },
      geometry: { type: 'Point' as const, coordinates: [location.lng, location.lat] },
    })),
  };
}

/** Numbered markers drawn above basemap labels. Selection is shown by size and outline. */
export function locationsOverlay(
  locations: readonly Location[],
  selectedId: string | null,
  glyphs: string,
  { visible = true }: { visible?: boolean } = {},
): OverlayStyle {
  return {
    sources: {
      [LOCATIONS_SOURCE_ID]: { type: 'geojson', data: locationsGeoJSON(locations, selectedId) },
    },
    belowLabels: [],
    onTop: [
      {
        id: 'app/location-selection-ring',
        type: 'circle',
        source: LOCATIONS_SOURCE_ID,
        layout: { visibility: visible ? 'visible' : 'none' },
        filter: ['==', ['get', 'selected'], true],
        paint: {
          'circle-color': 'transparent',
          'circle-radius': 16,
          'circle-stroke-color': '#e57200', // --color-orange
          'circle-stroke-width': 2,
        },
      },
      {
        id: LOCATION_MARKER_LAYER_ID,
        type: 'circle',
        layout: { visibility: visible ? 'visible' : 'none' },
        source: LOCATIONS_SOURCE_ID,
        paint: {
          'circle-color': '#ffffff',
          'circle-radius': ['case', ['get', 'selected'], 14, 11],
          'circle-stroke-color': MARKER_NAVY,
          'circle-stroke-width': 2,
        },
      },
      {
        id: LOCATION_NUMBER_LAYER_ID,
        type: 'symbol',
        source: LOCATIONS_SOURCE_ID,
        layout: {
          visibility: visible ? 'visible' : 'none',
          'text-field': ['to-string', ['get', 'number']],
          'text-font': [MARKER_FONT],
          'text-size': 11,
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: { 'text-color': MARKER_NAVY },
      },
    ],
    glyphs,
  };
}
