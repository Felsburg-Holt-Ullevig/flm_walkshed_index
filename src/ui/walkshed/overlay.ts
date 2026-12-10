import type { Feature, LineString } from 'geojson';
import type { FillFeature, LineFeature } from '../../application/walkshed/protocol';
import { BAND_COLORS, FILL_OPACITY, STREETS_COLOR } from '../../domain/walkshed/settings';
import type { OverlayStyle } from '../map/compose-style';

export const WALKSHED_FILL_SOURCE_ID = 'app-walkshed-fill';
export const WALKSHED_FILL_LAYER_ID = 'app/walkshed-fill';
export const WALKSHED_OUTLINE_LAYER_ID = 'app/walkshed-outline';
export const WALKSHED_STREETS_SOURCE_ID = 'app-walkshed-streets';
export const WALKSHED_STREETS_LAYER_ID = 'app/walkshed-streets';
export const WALKSHED_DOWNLOADED_SOURCE_ID = 'app-walkshed-downloaded';
export const WALKSHED_DOWNLOADED_LAYER_ID = 'app/walkshed-downloaded';
export const WALKSHED_SNAP_SOURCE_ID = 'app-walkshed-snap';
export const WALKSHED_SNAP_LAYER_ID = 'app/walkshed-snap';
export const WALKSHED_SELECTED_LAYER_PREFIX = 'app/walkshed-selected';
/** Clickable street layers, most specific first. */
export const WALKSHED_INSPECT_LAYER_IDS = [WALKSHED_STREETS_LAYER_ID, WALKSHED_DOWNLOADED_LAYER_ID];
const DOWNLOADED_COLOR = '#7c3aed';
const CASING_COLOR = '#ffffff';
const SELECTED_COLOR = '#c2410c';

export interface StreetOverlayOptions {
  fillVisible?: boolean;
  /** Every loaded street, drawn faintly beneath the reachable ones. */
  downloaded?: readonly LineFeature[] | null;
  /** Object id of the street being inspected. */
  selectedFsId?: number | null;
  snapConnections?: readonly Feature<LineString, { locationId: string }>[] | null;
}

/** Fill colour by band index; the last colour also covers any index beyond the list. */
export function bandColorExpression(): unknown[] {
  const cases: unknown[] = [];
  BAND_COLORS.forEach((color, index) => {
    if (index < BAND_COLORS.length - 1) cases.push(index, color);
  });
  return ['match', ['get', 'bandIdx'], ...cases, BAND_COLORS[BAND_COLORS.length - 1]];
}

/**
 * Walkshed fills beneath basemap labels, and downloaded and reachable streets when requested
 * above the whole basemap, each with a white casing for contrast. The fill source is always
 * present so a later build only swaps its data. The inspected street is outlined in every street
 * layer that is shown.
 */
export function walkshedOverlay(
  fill: readonly FillFeature[],
  streets: readonly LineFeature[] | null,
  options: StreetOverlayOptions = {},
): OverlayStyle {
  const downloaded = options.downloaded ?? null;
  const visibility = options.fillVisible === false ? 'none' : 'visible';
  const selected = options.selectedFsId ?? null;
  const overlay: OverlayStyle = {
    sources: {
      [WALKSHED_FILL_SOURCE_ID]: {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [...fill] },
      },
    },
    belowLabels: [
      {
        id: WALKSHED_FILL_LAYER_ID,
        type: 'fill',
        layout: { visibility },
        source: WALKSHED_FILL_SOURCE_ID,
        paint: {
          // MapLibre's expression typing cannot express a match built at run time.
          'fill-color': bandColorExpression() as unknown as string,
          'fill-opacity': FILL_OPACITY,
        },
      },
      {
        id: WALKSHED_OUTLINE_LAYER_ID,
        type: 'line',
        source: WALKSHED_FILL_SOURCE_ID,
        layout: { 'line-join': 'round', visibility },
        paint: {
          'line-color': bandColorExpression() as unknown as string,
          'line-width': 1.5,
          'line-opacity': 1,
        },
      },
    ],
    onTop: [],
  };
  // Street layers draw above the whole basemap. Basemaps interleave road lines with early
  // label layers, so lines inserted beneath the first label were partly painted over.
  const lines = (id: string, source: string, color: string, width: number) => {
    overlay.onTop.push(
      {
        id: `${id}-casing`,
        type: 'line',
        source,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': CASING_COLOR, 'line-width': width + 2, 'line-opacity': 0.9 },
      },
      {
        id,
        type: 'line',
        source,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color, 'line-width': width, 'line-opacity': 1 },
      },
    );
  };
  if (downloaded !== null) {
    overlay.sources[WALKSHED_DOWNLOADED_SOURCE_ID] = {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [...downloaded] },
    };
    lines(WALKSHED_DOWNLOADED_LAYER_ID, WALKSHED_DOWNLOADED_SOURCE_ID, DOWNLOADED_COLOR, 1.5);
  }
  if (streets !== null) {
    overlay.sources[WALKSHED_STREETS_SOURCE_ID] = {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [...streets] },
    };
    lines(WALKSHED_STREETS_LAYER_ID, WALKSHED_STREETS_SOURCE_ID, STREETS_COLOR, 2);
  }
  if (streets !== null && options.snapConnections?.length) {
    overlay.sources[WALKSHED_SNAP_SOURCE_ID] = {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [...options.snapConnections] },
    };
    overlay.onTop.push({
      id: WALKSHED_SNAP_LAYER_ID,
      type: 'line',
      source: WALKSHED_SNAP_SOURCE_ID,
      paint: { 'line-color': '#2563eb', 'line-width': 3, 'line-dasharray': [2, 2] },
    });
  }
  if (selected !== null) {
    const shown: [string, boolean][] = [
      [WALKSHED_DOWNLOADED_SOURCE_ID, downloaded !== null],
      [WALKSHED_STREETS_SOURCE_ID, streets !== null],
    ];
    for (const [source, on] of shown) {
      if (!on) continue;
      overlay.onTop.push({
        id: `${WALKSHED_SELECTED_LAYER_PREFIX}/${source}`,
        type: 'line',
        source,
        filter: ['==', ['get', 'fsId'], selected],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': SELECTED_COLOR, 'line-width': 5, 'line-opacity': 0.9 },
      });
    }
  }
  return overlay;
}
