import type { CSSProperties } from 'react';

/**
 * Colours drawn by the application's own map layers. This is the only place they are set: the
 * map layers read them directly, and the legend and other interface swatches read them through
 * the custom properties from `mapColorProperties`, so the legend cannot drift from the map.
 * Basemap colours belong to the basemap adapters (decisions 0035 and 0036).
 *
 * Provisional: the interface palette is an open question (design guidelines, section 3).
 */
export const MAP_COLORS = {
  /** Shown before tiles load and wherever the basemap is off. */
  background: '#f2f2f0',
  stop: '#001970',
  stopRing: '#ffffff',
  /** Selected and checked stops and walksheds. The CDOT orange brand value. */
  highlight: '#e57200',
  /** Stop names. The interface ink, `--workspace-ink`. */
  label: '#263b49',
  labelHalo: '#ffffff',
  /** Walkshed fill by band. Only band 0 is built; the others are reserved (decision 0017). */
  walkshedBands: ['#475569', '#64748b', '#94a3b8'],
  walkshedLine: '#416984',
  /** Pedestrian network context layer: quiet, so it does not compete with the walksheds. */
  network: '#8f99a3',
  // Developer diagnostics.
  streetCasing: '#ffffff',
  reachableStreets: '#16a34a',
  downloadedStreets: '#7c3aed',
  snapConnection: '#2563eb',
  inspectedStreet: '#c2410c',
} as const;

export const WALKSHED_FILL_OPACITY = 0.18;
export const SCORE_FILL_OPACITY = 0.62;

export const SCORE_COLORS = ['#91c5eb', '#5aaddd', '#2e86c2', '#15558e', '#284679'];
// ColorBrewer five-class sequential palettes by Cynthia Brewer, Mark Harrower,
// and the Pennsylvania State University: https://colorbrewer2.org/
export const SUB_INDEX_PALETTES: Readonly<Record<string, readonly string[]>> = {
  'component-0': ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'],
  'component-1': ['#feedde', '#fdbe85', '#fd8d3c', '#e6550d', '#a63603'],
  'component-2': ['#f2f0f7', '#cbc9e2', '#9e9ac8', '#756bb1', '#54278f'],
};

/** `#rrggbb` with an alpha, as CSS `rgb()`. */
export function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgb(${value >> 16} ${(value >> 8) & 255} ${value & 255} / ${Math.round(alpha * 100)}%)`;
}

/** The custom properties the stylesheets use for map colours, set on the workspace root. */
export function mapColorProperties(): CSSProperties {
  return {
    '--map-background': MAP_COLORS.background,
    '--map-stop': MAP_COLORS.stop,
    '--map-stop-ring': MAP_COLORS.stopRing,
    '--map-highlight': MAP_COLORS.highlight,
    '--map-walkshed-fill': withAlpha(MAP_COLORS.walkshedBands[0], WALKSHED_FILL_OPACITY),
    '--map-walkshed-line': MAP_COLORS.walkshedLine,
    '--map-network': MAP_COLORS.network,
    '--map-inspected-street': MAP_COLORS.inspectedStreet,
  } as CSSProperties;
}
