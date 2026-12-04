import type { FillFeature, LineFeature } from '../../application/walkshed/protocol';
import { BAND_COLORS, FILL_OPACITY, STREETS_COLOR } from '../../domain/walkshed/settings';
import type { OverlayStyle } from '../map/compose-style';

export const WALKSHED_FILL_SOURCE_ID = 'app-walkshed-fill';
export const WALKSHED_FILL_LAYER_ID = 'app/walkshed-fill';
export const WALKSHED_STREETS_SOURCE_ID = 'app-walkshed-streets';
export const WALKSHED_STREETS_LAYER_ID = 'app/walkshed-streets';
export const WALKSHED_DOWNLOADED_SOURCE_ID = 'app-walkshed-downloaded';
export const WALKSHED_DOWNLOADED_LAYER_ID = 'app/walkshed-downloaded';
export const WALKSHED_SELECTED_LAYER_PREFIX = 'app/walkshed-selected';
/** Clickable street layers, most specific first. */
export const WALKSHED_INSPECT_LAYER_IDS = [WALKSHED_STREETS_LAYER_ID, WALKSHED_DOWNLOADED_LAYER_ID];
const DOWNLOADED_COLOR = '#6b7280';
const SELECTED_COLOR = '#c2410c';

export interface StreetOverlayOptions {
  /** Every loaded street, drawn faintly beneath the reachable ones. */
  downloaded?: readonly LineFeature[] | null;
  /** Object id of the street being inspected. */
  selectedFsId?: number | null;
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
 * Walkshed fills, and downloaded and reachable streets when requested, drawn beneath basemap
 * labels. The fill source is always present so a later build only swaps its data. The inspected
 * street is outlined above labels in every street layer that is shown.
 */
export function walkshedOverlay(
  fill: readonly FillFeature[],
  streets: readonly LineFeature[] | null,
  options: StreetOverlayOptions = {},
): OverlayStyle {
  const downloaded = options.downloaded ?? null;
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
        source: WALKSHED_FILL_SOURCE_ID,
        paint: {
          // MapLibre's expression typing cannot express a match built at run time.
          'fill-color': bandColorExpression() as unknown as string,
          'fill-opacity': FILL_OPACITY,
        },
      },
    ],
    onTop: [],
  };
  if (downloaded !== null) {
    overlay.sources[WALKSHED_DOWNLOADED_SOURCE_ID] = {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [...downloaded] },
    };
    overlay.belowLabels.push({
      id: WALKSHED_DOWNLOADED_LAYER_ID,
      type: 'line',
      source: WALKSHED_DOWNLOADED_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': DOWNLOADED_COLOR, 'line-width': 1.5, 'line-opacity': 0.6 },
    });
  }
  if (streets !== null) {
    overlay.sources[WALKSHED_STREETS_SOURCE_ID] = {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [...streets] },
    };
    overlay.belowLabels.push({
      id: WALKSHED_STREETS_LAYER_ID,
      type: 'line',
      source: WALKSHED_STREETS_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': STREETS_COLOR, 'line-width': 1.5, 'line-opacity': 0.85 },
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
