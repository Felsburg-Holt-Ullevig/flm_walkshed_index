import type { BasemapStyle, LayerSpecification } from './basemap';
import { BASEMAP_LAYER_PREFIX } from './basemap';
import { INTERSTATE_SPRITE, WALKING_INTERSTATE_SPRITE } from './interstate-shield';
import { parseColor, type Rgba } from './muted';

/**
 * Alternative looks for the state vector basemap, made by rewriting the published style as it
 * loads. Layers are recognised by their tile data layer (`source-layer`), which is more stable
 * than the style's layer IDs. The tiles contain roads, rail, trails (COTREX), water, parks and
 * public lands, municipal and county boundaries, city points and building footprints; they have
 * no sidewalks, crossings or transit stops.
 */
export type BasemapVariant = 'dark' | 'contrast' | 'minimal' | 'walking' | 'tinted';

type Layer = Record<string, unknown> & {
  type: string;
  minzoom?: number;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
};

/** Colour of one paint property; `key` is the property name, such as `text-halo-color`. */
type Recolor = (color: Rgba, key: string, layer: Layer) => Rgba;

interface VariantRules {
  /** Map background colour; the application's light grey shows when omitted. */
  background?: string;
  /** Data layers removed entirely. */
  hide?: (sourceLayer: string, layer: Layer) => boolean;
  recolor: Recolor;
  /** Further changes to a layer after recolouring. */
  adjust?: (layer: Layer, sourceLayer: string) => void;
}

// Data layer groups in the state basemap.
const WATER = /^NHD /;
const PARKS = /^(Denver Parks|State Lands\/State Parks|State Parks)(\/label)?$/;
const TRAILS = /^COTREX/;
const OTHER_PUBLIC_LANDS =
  /^(National Wilderness Areas|BLM Lands|National Grasslands|US Fish and Wildlife Lands|BLM Wilderness Study Areas|State Wildlife Areas|National Forests|National Parks)(\/label)?$/;

/** Walking focus: park fill, water, trail green, and how far rail is lightened. */
const PARK_GREEN = '#C3ECB2';
const WATER_BLUE = '#AADAFF';
const LAND_GREY = '#F0F0F0';
/** Trail green at overview zooms, also used by the legend; trails lighten when zoomed in. */
export const WALKING_TRAIL_COLOR = '#5FAF70';
const TRAIL_GREEN = parseColor(WALKING_TRAIL_COLOR) as Rgba;
const RAIL_LIGHTEN = 0.82;
const BUILDING_FOOTPRINT_ZOOM = 14;
/** Rail is faint at overview zooms and firmer close in, where crossings matter. */
const RAIL_OPACITY_FAR = 0.35;
const RAIL_OPACITY_NEAR = 0.85;
// Around the 1,000 ft and 300 ft scale readings in Denver, respectively.
const RAIL_EASE_FROM = 14.1;
const RAIL_EASE_TO = 16;
/** Below this zoom, highway shields are spaced further apart. */
const OVERVIEW_SHIELD_END_ZOOM = 11;
const OVERVIEW_SHIELD_SPACING = 850;
/** Trails are wider and darker at overview zooms and ease off between these zoom levels. */
const TRAIL_EASE_FROM = 15;
const TRAIL_EASE_TO = 17;
const TRAIL_WIDTH_FAR = 1.8;
const TRAIL_WIDTH_NEAR = 1.2;
const TRAIL_LIGHTEN_NEAR = 0.3;

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const luma = (c: Rgba) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const grey = (v: number, a: number): Rgba => ({ r: clamp(v), g: clamp(v), b: clamp(v), a });
const rgb = (r: number, g: number, b: number, a = 1): Rgba => ({ r, g, b, a });
/** Mixes `from` towards `to`; t = 0 gives `from`, 1 gives `to`. */
const mix = (from: Rgba, to: Rgba, t: number): Rgba => ({
  r: clamp(from.r + (to.r - from.r) * t),
  g: clamp(from.g + (to.g - from.g) * t),
  b: clamp(from.b + (to.b - from.b) * t),
  a: from.a,
});
const WHITE = rgb(255, 255, 255);
const format = (c: Rgba) =>
  c.a === 1 ? `rgb(${c.r}, ${c.g}, ${c.b})` : `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})`;

const isText = (key: string) => key === 'text-color';
const isHalo = (key: string) => key === 'text-halo-color';
/** Labels drawn on an icon (such as Interstate numbers on shields) keep their colours. */
const onIcon = (layer: Layer) => layer.layout?.['icon-image'] !== undefined;

/** Grey of the same brightness, moved `lighten` of the way to white (the muted basemap). */
function muted(c: Rgba, key: string, lighten: number): Rgba {
  const l = luma(c);
  return isText(key) ? grey(l, c.a) : grey(l + (255 - l) * lighten, c.a);
}

function recolorValue(value: unknown, fn: (c: Rgba) => Rgba): unknown {
  if (typeof value === 'string') {
    const color = parseColor(value);
    return color ? format(fn(color)) : value;
  }
  if (Array.isArray(value)) return value.map((item) => recolorValue(item, fn));
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, recolorValue(item, fn)]),
    );
  return value;
}

/** Multiplies a width given as a number or as zoom stops; other expressions are left alone. */
function scaleWidth(value: unknown, factor: number): unknown {
  if (typeof value === 'number') return value * factor;
  if (typeof value === 'object' && value !== null && 'stops' in value) {
    const stops = (value as { stops: unknown }).stops;
    if (Array.isArray(stops))
      return {
        ...value,
        stops: stops.map((stop) =>
          Array.isArray(stop) && typeof stop[1] === 'number' ? [stop[0], stop[1] * factor] : stop,
        ),
      };
  }
  return value;
}

/** Zoom-interpolated value: `far` up to TRAIL_EASE_FROM, `near` from TRAIL_EASE_TO. */
const zoomEase = (far: number | string, near: number | string) => [
  'interpolate',
  ['linear'],
  ['zoom'],
  TRAIL_EASE_FROM,
  far,
  TRAIL_EASE_TO,
  near,
];

const RULES: Record<BasemapVariant, VariantRules> = {
  // Light features become dark and dark lines light; water stays faintly blue.
  dark: {
    background: '#1d2026',
    recolor: (c, key, layer) => {
      if (onIcon(layer)) return c;
      if (isHalo(key)) return rgb(29, 32, 38, c.a);
      const l = luma(c) / 255;
      if (isText(key)) return grey(232 - l * 80, c.a);
      if (WATER.test(String(layer['source-layer']))) return rgb(38, 62, 92, c.a);
      return grey(42 + (1 - l) * 140, c.a);
    },
  },
  // White background, no area fills except water, black labels with wide white halos.
  contrast: {
    background: '#ffffff',
    hide: (source, layer) => layer.type === 'fill' && !WATER.test(source),
    recolor: (c, key, layer) => {
      if (onIcon(layer)) return c;
      if (isText(key)) return rgb(0, 0, 0, c.a);
      if (isHalo(key)) return rgb(255, 255, 255, c.a);
      if (layer.type === 'fill') return grey(205, c.a);
      return grey(luma(c) * 0.45, c.a);
    },
    adjust: (layer) => {
      if (layer.type === 'symbol' && layer.paint?.['text-color'] !== undefined)
        layer.paint['text-halo-width'] = 2;
    },
  },
  // Streets, water, parks and place names only, in very light greys.
  minimal: {
    hide: (source) =>
      OTHER_PUBLIC_LANDS.test(source) ||
      TRAILS.test(source) ||
      /^(OpenStreetMap Building Footprints|Rail Lines|Municipal Boundaries(\/label)?|NHD Flowlines\/label)$/.test(
        source,
      ) ||
      source === 'Colorado City Point Locations',
    recolor: (c, key, layer) => (onIcon(layer) ? c : muted(c, key, 0.5)),
  },
  // Muted, except trails, parks and water, which keep colour. Parks use one flat green, trails are
  // drawn solid, green and wide (easing off when zoomed in), rail is pale and faded without ties,
  // and Interstate shields are quieter and sparser at overview zooms.
  walking: {
    hide: (source, layer) =>
      (source === 'Colorado City Point Locations' && layer.type === 'circle') ||
      (source === 'Rail Lines' && layer.type === 'symbol' && onIcon(layer)),
    background: LAND_GREY,
    recolor: (c, key, layer) => {
      if (onIcon(layer)) return c;
      const source = String(layer['source-layer']);
      if (TRAILS.test(source)) {
        if (isText(key)) return rgb(20, 90, 45, c.a);
        // A label halo keeps its light colour; only the trail line itself is green.
        return isHalo(key) ? c : TRAIL_GREEN;
      }
      if (PARKS.test(source)) {
        const park = parseColor(PARK_GREEN) as Rgba;
        if (key === 'fill-color') return park;
        if (key === 'fill-outline-color') return mix(park, rgb(0, 0, 0), 0.2);
        return c;
      }
      if (WATER.test(source)) {
        // Dams, weirs, locks and spillways are structures, so they keep their pale grey.
        const structure = String(layer.id).includes('Dam, Weir, Lock, or Spillway');
        if (!structure && (key === 'fill-color' || key === 'line-color'))
          return { ...(parseColor(WATER_BLUE) as Rgba), a: c.a };
        return isText(key) ? c : mix(c, WHITE, 0.35);
      }
      if (source === 'Rail Lines') return muted(c, key, RAIL_LIGHTEN);
      return muted(c, key, 0.4);
    },
    adjust: (layer, source) => {
      if (source === 'OpenStreetMap Building Footprints' && layer.type === 'fill') {
        layer.minzoom = BUILDING_FOOTPRINT_ZOOM;
      }
      if (source === 'Highway - Labels/label' && layer.layout) {
        const layout = layer.layout;
        if (layout['icon-image'] === INTERSTATE_SPRITE)
          layout['icon-image'] = WALKING_INTERSTATE_SPRITE;
        const spacing = layout['symbol-spacing'];
        if (
          layout['symbol-placement'] === 'line' &&
          (spacing === undefined || typeof spacing === 'number')
        )
          layout['symbol-spacing'] = [
            'step',
            ['zoom'],
            Math.max(OVERVIEW_SHIELD_SPACING, spacing ?? 250),
            OVERVIEW_SHIELD_END_ZOOM,
            spacing ?? 250,
          ];
      }
      const paint = layer.paint;
      if (!paint) return;
      if (source === 'COTREX' && layer.type === 'line') {
        const width = paint['line-width'] ?? 1;
        paint['line-width'] =
          typeof width === 'number'
            ? zoomEase(width * TRAIL_WIDTH_FAR, width * TRAIL_WIDTH_NEAR)
            : scaleWidth(width, TRAIL_WIDTH_FAR);
        paint['line-color'] = zoomEase(
          format(TRAIL_GREEN),
          format(mix(TRAIL_GREEN, WHITE, TRAIL_LIGHTEN_NEAR)),
        );
        delete paint['line-dasharray'];
      }
      // The faint city fill would tint the background and parks inside city limits; its outline stays.
      if (source === 'Municipal Boundaries' && layer.type === 'fill')
        paint['fill-color'] = 'rgba(0, 0, 0, 0)';
      // A fill opacity would blend the park green into the colour beneath it.
      if (layer.type === 'fill' && PARKS.test(source)) delete paint['fill-opacity'];
      if (source === 'Rail Lines' && layer.type === 'line') {
        const opacity = paint['line-opacity'];
        if (opacity === undefined || typeof opacity === 'number') {
          const sourceOpacity = opacity ?? 1;
          paint['line-opacity'] = [
            'interpolate',
            ['linear'],
            ['zoom'],
            RAIL_EASE_FROM,
            sourceOpacity * RAIL_OPACITY_FAR,
            RAIL_EASE_TO,
            sourceOpacity * RAIL_OPACITY_NEAR,
          ];
        }
      }
    },
  },
  // The muted greys shifted towards a pale blue drawn from the CDOT dark blue.
  tinted: {
    background: '#eef1f6',
    recolor: (c, key, layer) => {
      if (onIcon(layer)) return c;
      const v = muted(c, key, 0.35).r / 255;
      const dark = isText(key) ? rgb(10, 22, 70, c.a) : rgb(40, 58, 110, c.a);
      return mix(dark, WHITE, v);
    },
  },
};

/** Rewrites a loaded state basemap style into one of the alternative looks. */
export function styleVariant(style: BasemapStyle, variant: BasemapVariant): BasemapStyle {
  const rules = RULES[variant];
  const layers: LayerSpecification[] = [];
  const trailZooms = (style.layers as unknown as Layer[])
    .filter((layer) => layer.type === 'line' && layer['source-layer'] === 'COTREX')
    .map((layer) => (typeof layer.minzoom === 'number' ? layer.minzoom : 0));
  const trailMinZoom = trailZooms.length ? Math.min(...trailZooms) : null;
  const intermediateRoadZoom = Math.min(
    ...(style.layers as unknown as Layer[])
      .filter((layer) => layer.type === 'line' && layer['source-layer'] === 'Major Roads')
      .map((layer) => (typeof layer.minzoom === 'number' ? layer.minzoom : 0)),
  );
  const localRoadZoom = Math.min(
    ...(style.layers as unknown as Layer[])
      .filter((layer) => layer.type === 'line' && layer['source-layer'] === 'Local Roads')
      .map((layer) =>
        Math.min(typeof layer.minzoom === 'number' ? layer.minzoom : 0, trailMinZoom ?? Infinity),
      ),
  );
  for (const original of style.layers as unknown as Layer[]) {
    const source = String(original['source-layer'] ?? '');
    if (rules.hide?.(source, original)) continue;
    const layer = structuredClone(original);
    if (
      variant === 'walking' &&
      source === 'Local Roads' &&
      layer.type === 'line' &&
      trailMinZoom !== null
    )
      layer.minzoom = Math.min(typeof layer.minzoom === 'number' ? layer.minzoom : 0, trailMinZoom);
    if (variant === 'walking' && source === 'Rail Lines') {
      const roadZoom =
        layer.type === 'line' && Number.isFinite(intermediateRoadZoom)
          ? intermediateRoadZoom
          : localRoadZoom;
      if (Number.isFinite(roadZoom))
        layer.minzoom = Math.max(typeof layer.minzoom === 'number' ? layer.minzoom : 0, roadZoom);
    }
    if (layer.paint)
      for (const [key, value] of Object.entries(layer.paint))
        if (key.endsWith('-color'))
          layer.paint[key] = recolorValue(value, (c) => rules.recolor(c, key, layer));
    rules.adjust?.(layer, source);
    layers.push(layer as unknown as LayerSpecification);
  }
  if (rules.background)
    layers.unshift({
      id: `${BASEMAP_LAYER_PREFIX}background`,
      type: 'background',
      paint: { 'background-color': rules.background },
    });
  return { ...style, layers };
}
