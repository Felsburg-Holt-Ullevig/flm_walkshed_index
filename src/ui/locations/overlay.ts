import { LOCAL_FONT_BOLD, LOCAL_FONT_REGULAR } from '../../adapters/basemaps/oit-vector';
import type { Location } from '../../domain/locations';
import type { OverlayStyle } from '../map/compose-style';
import { MAP_COLORS } from '../map/palette';

export const LOCATIONS_SOURCE_ID = 'app-locations';
export const LOCATION_MARKER_LAYER_ID = 'app/location-marker';
export const LOCATION_HIT_LAYER_ID = 'app/location-hit';

export function locationsGeoJSON(
  locations: readonly Location[],
  selectedId: string | null,
  checkedIds: readonly string[] = [],
) {
  const checked = new Set(checkedIds);
  return {
    type: 'FeatureCollection' as const,
    features: locations.map((location) => ({
      type: 'Feature' as const,
      properties: {
        id: location.id,
        name: location.name,
        selected: location.id === selectedId,
        highlighted: location.id === selectedId || checked.has(location.id),
      },
      geometry: { type: 'Point' as const, coordinates: [location.lng, location.lat] },
    })),
  };
}

/** Station dots drawn above basemap labels. Selection is shown by size and outline. */
export function locationsOverlay(
  locations: readonly Location[],
  selectedId: string | null,
  glyphs: string,
  checkedIds: readonly string[] = [],
): OverlayStyle {
  return {
    sources: {
      [LOCATIONS_SOURCE_ID]: {
        type: 'geojson',
        data: locationsGeoJSON(locations, selectedId, checkedIds),
      },
    },
    belowLabels: [],
    onTop: [
      {
        id: LOCATION_HIT_LAYER_ID,
        type: 'circle',
        source: LOCATIONS_SOURCE_ID,
        paint: { 'circle-radius': 14, 'circle-color': 'rgba(0, 0, 0, 0)' },
      },
      {
        id: LOCATION_MARKER_LAYER_ID,
        type: 'circle',
        source: LOCATIONS_SOURCE_ID,
        layout: { 'circle-sort-key': ['case', ['get', 'highlighted'], 1, 0] },
        paint: {
          'circle-color': MAP_COLORS.stop,
          'circle-radius': 6,
          'circle-stroke-color': [
            'case',
            ['get', 'highlighted'],
            MAP_COLORS.highlight,
            MAP_COLORS.stopRing,
          ],
          'circle-stroke-width': ['case', ['get', 'highlighted'], 3, 2],
        },
      },
      {
        id: 'app/location-label',
        type: 'symbol',
        source: LOCATIONS_SOURCE_ID,
        minzoom: 13,
        filter: ['==', ['get', 'selected'], false],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': [LOCAL_FONT_REGULAR],
          'text-max-width': 256,
          'text-size': 12,
          'text-anchor': 'left',
          'text-offset': [1, 0],
        },
        paint: {
          'text-color': MAP_COLORS.label,
          'text-halo-color': MAP_COLORS.labelHalo,
          'text-halo-width': 2,
        },
      },
      {
        id: 'app/location-selected-label',
        type: 'symbol',
        source: LOCATIONS_SOURCE_ID,
        filter: ['==', ['get', 'selected'], true],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': [LOCAL_FONT_BOLD],
          'text-max-width': 256,
          'text-size': 12,
          'text-anchor': 'left',
          'text-offset': [1, 0],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': MAP_COLORS.label,
          'text-halo-color': MAP_COLORS.labelHalo,
          'text-halo-width': 2,
        },
      },
    ],
    glyphs,
  };
}
