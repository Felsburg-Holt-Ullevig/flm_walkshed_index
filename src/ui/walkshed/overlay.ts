import type { Feature, LineString } from 'geojson';
import type { FillFeature, LineFeature } from '../../application/walkshed/protocol';
import { STREETS_COLOR } from '../../domain/walkshed/settings';
import type { OverlayStyle } from '../map/compose-style';

export const WALKSHED_FILL_SOURCE_ID = 'app-walkshed-fill';
export const WALKSHED_FILL_LAYER_ID = 'app/walkshed-fill';
export const WALKSHED_OUTLINE_LAYER_ID = 'app/walkshed-outline';
const BAND_COLORS = ['#475569', '#64748b', '#94a3b8'];
const FILL_OPACITY = 0.18;
const SCORE_FILL_OPACITY = 0.62;
export const SCORE_COLORS = ['#91c5eb', '#5aaddd', '#2e86c2', '#15558e', '#284679'];
// ColorBrewer five-class sequential palettes by Cynthia Brewer, Mark Harrower,
// and the Pennsylvania State University: https://colorbrewer2.org/
const SUB_INDEX_PALETTES: Readonly<Record<string, readonly string[]>> = {
  'component-0': ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'],
  'component-1': ['#feedde', '#fdbe85', '#fd8d3c', '#e6550d', '#a63603'],
  'component-2': ['#f2f0f7', '#cbc9e2', '#9e9ac8', '#756bb1', '#54278f'],
};

export function scorePalette(index: string): readonly string[] {
  return SUB_INDEX_PALETTES[index] ?? SCORE_COLORS;
}

export const SCORE_BAND_SIZE = 100 / SCORE_COLORS.length;

export function scoreColor(
  score: number | null | undefined,
  palette: readonly string[] = SCORE_COLORS,
) {
  if (score == null || !Number.isFinite(score)) return undefined;
  const band = Math.max(0, Math.min(SCORE_COLORS.length - 1, Math.floor(score / SCORE_BAND_SIZE)));
  return palette[band];
}

export const WALKSHED_STREETS_SOURCE_ID = 'app-walkshed-streets';
export const WALKSHED_STREETS_LAYER_ID = 'app/walkshed-streets';
export const WALKSHED_DOWNLOADED_SOURCE_ID = 'app-walkshed-downloaded';
export const WALKSHED_DOWNLOADED_LAYER_ID = 'app/walkshed-downloaded';
export const WALKSHED_SELECTED_LAYER_PREFIX = 'app/walkshed-selected';
/** Clickable street layers, most specific first. */
export const WALKSHED_INSPECT_LAYER_IDS = [WALKSHED_STREETS_LAYER_ID, WALKSHED_DOWNLOADED_LAYER_ID];
const DOWNLOADED_COLOR = '#7c3aed';
const CASING_COLOR = '#ffffff';
const SELECTED_COLOR = '#c2410c';

export const WALKSHED_SNAP_SOURCE_ID = 'app-walkshed-snap';
export const WALKSHED_SNAP_LAYER_ID = 'app/walkshed-snap';
export interface StreetOverlayOptions {
  snapConnections?: readonly Feature<LineString, { locationId: string }>[] | null;
  scoreColors?: readonly { id: string; color: string }[] | undefined;
  selectedStationIds?: readonly string[];
  visible?: boolean;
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
  const selected = options.selectedFsId ?? null;
  const highlighted = [
    'in',
    ['get', 'locationId'],
    ['literal', options.selectedStationIds ?? []],
  ] as const;
  const scored = options.scoreColors ?? [];
  const colors = scored.length
    ? [
        'match',
        ['get', 'locationId'],
        ...scored.flatMap((row) => [row.id, row.color]),
        bandColorExpression(),
      ]
    : bandColorExpression();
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
        layout: { visibility: options.visible === false ? 'none' : 'visible' },
        paint: {
          // MapLibre's expression typing cannot express a match built at run time.
          'fill-color': colors as unknown as string,
          'fill-opacity': scored.length
            ? [
                'match',
                ['get', 'locationId'],
                scored.map((row) => row.id),
                SCORE_FILL_OPACITY,
                FILL_OPACITY,
              ]
            : FILL_OPACITY,
        },
      },
      {
        id: WALKSHED_OUTLINE_LAYER_ID,
        type: 'line',
        source: WALKSHED_FILL_SOURCE_ID,
        layout: {
          visibility: options.visible === false ? 'none' : 'visible',
          'line-join': 'round',
          'line-sort-key': ['case', highlighted, 1, 0] as unknown as number,
        },
        paint: {
          'line-color': ['case', highlighted, '#e57200', '#416984'] as unknown as string,
          'line-width': 2.5,
        },
      },
    ],
    onTop: [],
  };
  const outline = overlay.belowLabels.find((layer) => layer.id === WALKSHED_OUTLINE_LAYER_ID);
  if (
    outline?.type === 'line' &&
    fill.some((feature) => feature.properties.geometryType === 'illustrative-buffer')
  ) {
    outline.filter = ['!=', ['get', 'geometryType'], 'illustrative-buffer'];
    overlay.belowLabels.push({
      ...outline,
      id: 'app/walkshed-buffer-outline',
      filter: ['==', ['get', 'geometryType'], 'illustrative-buffer'],
      paint: { ...outline.paint, 'line-dasharray': [3, 2] },
    });
  }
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
