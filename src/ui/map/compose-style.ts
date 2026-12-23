import type {
  BasemapStyle,
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from '../../adapters/basemaps/basemap';
import { MAP_COLORS } from './palette';

/** Application layers drawn over any basemap. IDs must not start with `basemap`. */
export interface OverlayStyle {
  sources: Record<string, SourceSpecification>;
  /** Drawn above basemap features but beneath basemap labels, so street names stay legible. */
  belowLabels: LayerSpecification[];
  /** Drawn above everything, including basemap labels. */
  onTop: LayerSpecification[];
  /** Glyph template for overlay labels, used when the basemap supplies none. */
  glyphs?: string;
}

/** No application layers yet; stations and walksheds will be added here. */
export const NO_OVERLAYS: OverlayStyle = { sources: {}, belowLabels: [], onTop: [] };

/**
 * Combines overlays: sources merged, layers concatenated in argument order (earlier overlays
 * draw beneath later ones), glyphs from the first overlay that defines them.
 */
export function mergeOverlays(...overlays: OverlayStyle[]): OverlayStyle {
  const merged: OverlayStyle = { sources: {}, belowLabels: [], onTop: [] };
  for (const overlay of overlays) {
    for (const [id, source] of Object.entries(overlay.sources)) {
      if (id in merged.sources) throw Error(`Duplicate overlay source ID: ${id}`);
      merged.sources[id] = source;
    }
    merged.belowLabels.push(...overlay.belowLabels);
    merged.onTop.push(...overlay.onTop);
    if (merged.glyphs === undefined && overlay.glyphs !== undefined) merged.glyphs = overlay.glyphs;
  }
  return merged;
}

export const MUTED_TRAIL_COLOR = '#81957b';
export type BasemapMode = 'original' | 'walking' | 'network';
export const BACKGROUND_LAYER_ID = 'app/background';

/**
 * Builds the complete style from an optional basemap and the application overlays. The map is
 * always rendered from this one description, so replacing or losing the basemap never removes
 * stations or walksheds.
 */
export function composeStyle(
  basemap: BasemapStyle | null,
  overlays: OverlayStyle,
  mode: BasemapMode = 'original',
): StyleSpecification {
  for (const id of Object.keys(overlays.sources))
    if (id.startsWith('basemap')) throw Error(`Overlay source ID is reserved: ${id}`);
  for (const layer of [...overlays.belowLabels, ...overlays.onTop])
    if (layer.id.startsWith('basemap') || layer.id === BACKGROUND_LAYER_ID)
      throw Error(`Overlay layer ID is reserved: ${layer.id}`);

  const baseLayers = (basemap?.layers ?? []).map((layer) => {
    if (mode === 'original' || layer.type !== 'line') return layer;
    if (
      /^(Local Roads|Major Roads|Highways for Large Scale|State Highways|US Highways|Interstates)$/.test(
        layer['source-layer'] ?? '',
      )
    ) {
      return { ...layer, paint: { ...layer.paint, 'line-opacity': 0.35 } };
    }
    if (!layer['source-layer']?.startsWith('COTREX')) return layer;
    return {
      ...layer,
      paint: {
        ...layer.paint,
        'line-color': MUTED_TRAIL_COLOR,
        'line-width': 1.1,
        'line-opacity': 0.66,
      },
    };
  });
  const firstLabel = baseLayers.findIndex((layer) => layer.type === 'symbol');
  const split = firstLabel === -1 ? baseLayers.length : firstLabel;
  const style: StyleSpecification = {
    version: 8,
    sources: { ...(basemap?.sources ?? {}), ...overlays.sources },
    layers: [
      {
        id: BACKGROUND_LAYER_ID,
        type: 'background',
        paint: { 'background-color': MAP_COLORS.background },
      },
      ...(mode === 'network'
        ? baseLayers.filter((layer) => layer.type !== 'symbol')
        : baseLayers.slice(0, split)),
      ...overlays.belowLabels,
      ...(mode === 'network'
        ? baseLayers.filter((layer) => layer.type === 'symbol')
        : baseLayers.slice(split)),
      ...overlays.onTop,
    ],
  };
  if (basemap?.sprite !== undefined) style.sprite = basemap.sprite;
  const glyphs = basemap?.glyphs ?? overlays.glyphs;
  if (glyphs !== undefined) style.glyphs = glyphs;
  return style;
}
