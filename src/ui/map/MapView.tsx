import {
  type GeoJSONSource,
  type MapEventType,
  type MapLayerMouseEvent,
  type MapLayerTouchEvent,
  Map as MapLibreMap,
  ScaleControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre looks for its worker beside its own module, which does not survive bundling. Vite
// emits the self-contained worker as a separate asset and supplies its final address.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { type RefObject, useEffect, useRef, useState } from 'react';
import type { BasemapId, BasemapStyle } from '../../adapters/basemaps/basemap';
import { resolveWalkingInterstateShield } from '../../adapters/basemaps/interstate-shield';
import type { LabelPreset } from '../../adapters/basemaps/labels';
import { basemapById } from '../../adapters/basemaps/registry';
import type { NetworkBounds } from '../../adapters/featureserver/display-network';
import type { StreetCollection } from '../../adapters/featureserver/layer';
import type { Location } from '../../domain/locations';
import { motionAllowed } from '../breakpoints';
import { LOCATION_HIT_LAYER_ID, LOCATIONS_SOURCE_ID, locationsGeoJSON } from '../locations/overlay';
import { MAP_ANIMATION_MS } from '../timing';
import { WALKSHED_FILL_LAYER_ID } from '../walkshed/overlay';
import { type BasemapMode, composeStyle, type OverlayStyle } from './compose-style';
import { NETWORK_SOURCE_ID } from './network-overlay';

setWorkerUrl(workerUrl);

export type BasemapState =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'partial'; failedTiles: number }
  | { kind: 'unavailable'; reason: string };

export interface MapViewport {
  bounds: NetworkBounds;
  zoom: number;
}

interface MapViewProps {
  basemapAttempt: number;
  basemapId: BasemapId;
  labels: LabelPreset;
  overlays: OverlayStyle;
  networkCollection: StreetCollection | null;
  onBasemapState: (state: BasemapState) => void;
  locations?: LocationInteraction;
  controller?: RefObject<MapController | null>;
  inspect?: FeatureInspection | undefined;
  onViewport?: (viewport: MapViewport) => void;
  onNavigation?: () => void;
  onControllerReady?: () => void;
}

/** Clicking a feature in one of these layers reports its numeric `fsId` property. */
export interface FeatureInspection {
  /** Layer ids, most specific first; layers not in the style are skipped. */
  layers: readonly string[];
  onPick: (fsId: number) => void;
}

/** Lines are thin, so clicks within this many pixels count as hits. */
const PICK_TOLERANCE_PX = 4;

export interface LocationInteraction {
  onInspect?: (ids: string[]) => void;
  items: readonly Location[];
  selectedId: string | null;
  checkedIds?: readonly string[];
  addMode: boolean;
  /** Only this station can be moved; coordinates remain a draft until the UI saves. */
  moveId?: string | null;
  onAdd: (lng: number, lat: number) => void;
  onSelect: (id: string | null) => void;
  onMove: (id: string, lng: number, lat: number) => void;
}

export interface MapController {
  projectStation: (lng: number, lat: number) => { x: number; y: number } | undefined;
  panBy: (x: number, y: number, originalEvent: PointerEvent) => void;
  zoomWithWheel: (event: WheelEvent) => void;
  restoreView: (bounds: readonly [number, number, number, number], zoom: number) => void;
  /** Pan only when a selected station is outside the visible map. */
  revealLocation: (lng: number, lat: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitLocations: (locations: readonly { lng: number; lat: number }[]) => void;
  /** Without a zoom, zooms in to at least street level. */
  flyTo: (lng: number, lat: number, zoom?: number, animate?: boolean) => void;
  /**
   * Resolves on the map's next `idle` event, or at once without a map. Call it from an effect
   * that runs after MapView's overlay effect in the same commit (child effects run first), so
   * the idle event follows the newly applied overlays.
   */
  whenIdle: () => Promise<void>;
}

/** Statewide opening extent; map navigation never limits analytical retrieval. */
const INITIAL_BOUNDS: [[number, number], [number, number]] = [
  [-109.1, 36.9],
  [-101.9, 41.1],
];
/** Margin around the statewide extent, in pixels. */
const STATEWIDE_PADDING_PX = 28;
/** Margin around the stops when fitting the map to them, in pixels. */
const STOPS_PADDING_PX = 64;

// Colorado with a margin; the state basemap has no content beyond its borders.
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [-112.5, 34.5],
  [-97.5, 43.5],
];

interface LoadedBasemap {
  id: BasemapId;
  style: BasemapStyle | null;
}

/**
 * Owns one MapLibre instance for the component's lifetime. The rendered style is always
 * rebuilt from the selected basemap and the current overlays, so switching or losing the
 * basemap never discards application layers.
 */
export function MapView({
  basemapAttempt,
  basemapId,
  labels,
  overlays,
  networkCollection,
  onBasemapState,
  locations,
  controller,
  inspect,
  onViewport,
  onNavigation,
  onControllerReady,
}: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [loaded, setLoaded] = useState<LoadedBasemap | null>(null);
  const report = useRef(onBasemapState);
  const overlaysRef = useRef(overlays);
  const appliedStyle = useRef<{
    map: MapLibreMap;
    loaded: LoadedBasemap | null;
    overlays: OverlayStyle;
    mode: BasemapMode;
  } | null>(null);
  const viewportReport = useRef(onViewport);
  const navigationReport = useRef(onNavigation);
  useEffect(() => {
    navigationReport.current = onNavigation;
  }, [onNavigation]);
  useEffect(() => {
    viewportReport.current = onViewport;
  }, [onViewport]);
  // Tile failures for the current basemap; reset whenever a different basemap is applied.
  const tileFailures = useRef(0);
  const lastReport = useRef('');
  // The basemap most recently requested; an older one still on screen must not report ready.
  const requested = useRef(basemapId);
  const lastBasemapAttempt = useRef(basemapAttempt);

  useEffect(() => {
    report.current = onBasemapState;
  }, [onBasemapState]);

  // Stable for the component's lifetime: it reads only refs.
  const emit = useRef((state: BasemapState) => {
    const key = JSON.stringify(state);
    if (key === lastReport.current) return;
    lastReport.current = key;
    report.current(state);
  }).current;

  useEffect(() => {
    if (!container.current) return;
    const map = new MapLibreMap({
      container: container.current,
      style: composeStyle(null, overlaysRef.current),
      bounds: INITIAL_BOUNDS,
      fitBoundsOptions: { padding: STATEWIDE_PADDING_PX },
      maxBounds: MAX_BOUNDS,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
    });
    map.setMissingStyleImageResolver((id) => resolveWalkingInterstateShield(map, id));
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new ScaleControl({ unit: 'imperial', maxWidth: 120 }), 'bottom-right');
    // While a panel is dragged, keep the map content still on screen instead of keeping
    // its centre, which would slide the map by half the change on every frame. Window
    // resizes and panel toggles keep the centre.
    let lastRect = container.current.getBoundingClientRect();
    const observeSize = new ResizeObserver(() => {
      const element = container.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const shiftX = rect.left + rect.width / 2 - (lastRect.left + lastRect.width / 2);
      const shiftY = rect.top + rect.height / 2 - (lastRect.top + lastRect.height / 2);
      const hadSize = lastRect.width > 0 && lastRect.height > 0;
      lastRect = rect;
      map.resize();
      if (hadSize && document.documentElement.dataset.panelResizing && (shiftX || shiftY))
        map.panBy([shiftX, shiftY], { animate: false });
      // Resizing clears the canvas; repaint now so the cleared frame never reaches the screen.
      map.redraw();
    });
    observeSize.observe(container.current);
    // Keep overlays above the scale and attribution, which wraps as the map width changes.
    const attributionCorner = container.current.querySelector('.maplibregl-ctrl-bottom-right');
    const observeAttribution = new ResizeObserver(() => {
      if (attributionCorner)
        container.current?.parentElement?.style.setProperty(
          '--map-attribution-height',
          `${attributionCorner.getBoundingClientRect().height}px`,
        );
    });
    if (attributionCorner) observeAttribution.observe(attributionCorner);
    const recordView = () => {
      if (!container.current) return;
      container.current.dataset.zoom = map.getZoom().toFixed(2);
      container.current.dataset.bounds = map.getBounds().toArray().flat().join(',');
      const bounds = map.getBounds();
      viewportReport.current?.({
        bounds: [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()],
        zoom: map.getZoom(),
      });
    };
    map.on('moveend', recordView);
    map.on('movestart', (event) => {
      if ('originalEvent' in event && event.originalEvent) navigationReport.current?.();
    });
    map.on('load', recordView);
    map.on('error', (event: MapEventType['error']) => {
      const sourceId = (event as { sourceId?: unknown }).sourceId;
      if (typeof sourceId === 'string' && sourceId.startsWith('basemap')) tileFailures.current++;
      else console.warn('Map error', event.error);
    });
    mapRef.current = map;
    return () => {
      observeSize.disconnect();
      observeAttribution.disconnect();
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (!controller) return;
    controller.current = {
      projectStation: (lng, lat) => mapRef.current?.project([lng, lat]),
      panBy: (x, y, originalEvent) =>
        mapRef.current?.panBy([x, y], { animate: false }, { originalEvent }),
      zoomWithWheel: (event) => {
        mapRef.current?.getCanvas().dispatchEvent(new WheelEvent('wheel', event));
      },
      restoreView: (bounds, zoom) =>
        mapRef.current?.jumpTo({
          center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
          zoom,
        }),
      revealLocation: (lng, lat) => {
        const map = mapRef.current;
        if (map && !map.getBounds().contains([lng, lat]))
          map.panTo([lng, lat], {
            animate: motionAllowed(),
            duration: MAP_ANIMATION_MS,
          });
      },
      zoomIn: () =>
        mapRef.current?.zoomIn({
          animate: motionAllowed(),
        }),
      zoomOut: () =>
        mapRef.current?.zoomOut({
          animate: motionAllowed(),
        }),
      fitLocations: (items) => {
        if (!items.length) {
          mapRef.current?.fitBounds(INITIAL_BOUNDS, {
            padding: STATEWIDE_PADDING_PX,
            animate: false,
          });
          return;
        }
        mapRef.current?.fitBounds(
          [
            [
              Math.min(...items.map((item) => item.lng)),
              Math.min(...items.map((item) => item.lat)),
            ],
            [
              Math.max(...items.map((item) => item.lng)),
              Math.max(...items.map((item) => item.lat)),
            ],
          ],
          {
            padding: STOPS_PADDING_PX,
            maxZoom: 16,
            animate: false,
          },
        );
      },
      flyTo: (lng, lat, zoom, animate = false) =>
        mapRef.current?.easeTo({
          center: [lng, lat],
          zoom: zoom ?? Math.max(mapRef.current.getZoom(), 15),
          animate: animate && motionAllowed(),
          duration: MAP_ANIMATION_MS,
        }),
      whenIdle: () =>
        new Promise<void>((resolve) => {
          const map = mapRef.current;
          if (!map) {
            resolve();
            return;
          }
          map.once('idle', () => resolve());
          map.triggerRepaint();
        }),
    };
    onControllerReady?.();
    return () => {
      controller.current = null;
    };
  }, [controller, onControllerReady]);

  const inspection = useRef(inspect);
  useEffect(() => {
    inspection.current = inspect;
  }, [inspect]);

  const interaction = useRef(locations);
  useEffect(() => {
    interaction.current = locations;
    const canvas = mapRef.current?.getCanvas();
    if (canvas) canvas.style.cursor = locations?.addMode ? 'crosshair' : '';
  }, [locations]);

  // Click to add or select; drag a marker to move it (committed once, on release).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let dragging: { id: string; moved: boolean } | null = null;
    // The click that follows a drag's release must not add or deselect.
    let suppressClick = false;
    const markerAt = (point: { x: number; y: number }): string | null => {
      if (!map.getLayer(LOCATION_HIT_LAYER_ID)) return null;
      const id = map.queryRenderedFeatures([point.x, point.y], {
        layers: [LOCATION_HIT_LAYER_ID],
      })[0]?.properties?.id;
      return typeof id === 'string' ? id : null;
    };
    const pickableAt = (point: { x: number; y: number }): number | null => {
      const current = inspection.current;
      if (!current) return null;
      const t = PICK_TOLERANCE_PX;
      const box: [[number, number], [number, number]] = [
        [point.x - t, point.y - t],
        [point.x + t, point.y + t],
      ];
      for (const layer of current.layers) {
        if (!map.getLayer(layer)) continue;
        const fsId = map.queryRenderedFeatures(box, { layers: [layer] })[0]?.properties?.fsId;
        if (typeof fsId === 'number') return fsId;
      }
      return null;
    };
    const onClick = (event: MapLayerMouseEvent) => {
      const current = interaction.current;
      if (!current) return;
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      const id = markerAt(event.point);
      if (current.moveId) {
        current.onMove(current.moveId, event.lngLat.lng, event.lngLat.lat);
        return;
      }
      if (id) {
        current.onSelect(id);
        return;
      }
      if (current.addMode) {
        current.onAdd(event.lngLat.lng, event.lngLat.lat);
        return;
      }
      const fsId = pickableAt(event.point);
      if (fsId !== null) inspection.current?.onPick(fsId);
      else {
        const ids = map.getLayer(WALKSHED_FILL_LAYER_ID)
          ? [
              ...new Set(
                map
                  .queryRenderedFeatures(event.point, { layers: [WALKSHED_FILL_LAYER_ID] })
                  .map((feature) => feature.properties?.locationId)
                  .filter((id): id is string => typeof id === 'string'),
              ),
            ]
          : [];
        if (ids.length && current.onInspect) current.onInspect(ids);
        else current.onSelect(null);
      }
    };
    const start = (event: MapLayerMouseEvent | MapLayerTouchEvent) => {
      if ('button' in event.originalEvent && event.originalEvent.button !== 0) return;
      if ('points' in event && event.points.length !== 1) return;
      const id = markerAt(event.point);
      if (!id || interaction.current?.moveId !== id) return;
      event.preventDefault();
      dragging = { id, moved: false };
      suppressClick = false;
      map.getCanvas().style.cursor = 'grabbing';
    };
    const move = (event: MapLayerMouseEvent | MapLayerTouchEvent) => {
      const current = interaction.current;
      if (!dragging || !current) return;
      dragging.moved = true;
      const items = current.items.map((item) =>
        item.id === dragging?.id ? { ...item, lng: event.lngLat.lng, lat: event.lngLat.lat } : item,
      );
      (map.getSource(LOCATIONS_SOURCE_ID) as GeoJSONSource | undefined)?.setData(
        locationsGeoJSON(items, dragging.id, current.checkedIds),
      );
    };
    const end = (event: MapLayerMouseEvent | MapLayerTouchEvent) => {
      if ('button' in event.originalEvent && event.originalEvent.button !== 0) return;
      const current = interaction.current;
      if (!dragging || !current) return;
      const { id, moved } = dragging;
      dragging = null;
      suppressClick = moved;
      map.getCanvas().style.cursor = current.addMode ? 'crosshair' : '';
      current.onSelect(id);
      if (moved) current.onMove(id, event.lngLat.lng, event.lngLat.lat);
    };
    const hover = (event: MapLayerMouseEvent) => {
      if (dragging) return;
      const marker = markerAt(event.point);
      const over = marker !== null;
      const addMode = interaction.current?.addMode === true;
      map.getCanvas().style.cursor = over
        ? interaction.current?.moveId === marker
          ? 'grab'
          : 'pointer'
        : addMode
          ? 'crosshair'
          : pickableAt(event.point) !== null
            ? 'pointer'
            : '';
    };
    map.on('click', onClick);
    map.on('mousedown', start);
    map.on('touchstart', start);
    map.on('mousemove', move);
    map.on('touchmove', move);
    map.on('mouseup', end);
    map.on('touchend', end);
    map.on('mousemove', hover);
    return () => {
      map.off('click', onClick);
      map.off('mousedown', start);
      map.off('touchstart', start);
      map.off('mousemove', move);
      map.off('touchmove', move);
      map.off('mouseup', end);
      map.off('touchend', end);
      map.off('mousemove', hover);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requested.current = basemapId;
    if (lastBasemapAttempt.current !== basemapAttempt) {
      lastBasemapAttempt.current = basemapAttempt;
      setLoaded(null);
    }
    lastReport.current = '';
    emit({ kind: 'loading' });
    basemapById(basemapId)
      .load(controller.signal, { labels })
      .then(
        (style) => {
          if (!controller.signal.aborted) setLoaded({ id: basemapId, style });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          setLoaded({ id: basemapId, style: null });
          emit({
            kind: 'unavailable',
            reason: error instanceof Error ? error.message : String(error),
          });
        },
      );
    return () => controller.abort();
  }, [basemapId, labels, emit, basemapAttempt]);

  useEffect(() => {
    overlaysRef.current = overlays;
    const map = mapRef.current;
    if (!map) return;
    const mode =
      loaded?.id !== 'oit-vector-walking'
        ? 'original'
        : (networkCollection?.features.length ?? 0) > 0
          ? 'network'
          : 'walking';
    const previous = appliedStyle.current;
    const networkSource = map.getSource<GeoJSONSource>(NETWORK_SOURCE_ID);
    if (
      previous?.map === map &&
      previous.loaded === loaded &&
      previous.overlays === overlays &&
      previous.mode === mode &&
      networkSource &&
      networkCollection
    ) {
      // Keep the layers and basemap intact while MapLibre processes the new streets.
      void networkSource
        .setData(networkCollection)
        .catch((error: unknown) => console.warn('Could not update pedestrian network', error));
      return;
    }
    const style = composeStyle(loaded?.style ?? null, overlays, mode);
    const source = style.sources[NETWORK_SOURCE_ID];
    if (source?.type === 'geojson' && networkCollection) {
      style.sources[NETWORK_SOURCE_ID] = { ...source, data: networkCollection };
    }
    // A loaded layer means the style itself is ready even while tiles or marker data load.
    // Keep the basemap alive when stop edits arrive during those requests.
    const canDiff =
      previous?.loaded === loaded &&
      (map.isStyleLoaded() === true || !!map.getLayer(LOCATION_HIT_LAYER_ID));
    map.setStyle(style, { diff: canDiff });
    appliedStyle.current = { map, loaded, overlays, mode };
    // An unchanged style draws nothing; request a frame so an idle event still follows.
    map.triggerRepaint();
  }, [loaded, overlays, networkCollection]);

  // Report the basemap ready, or partly failed, each time the map finishes loading tiles.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || loaded.style === null) return;
    tileFailures.current = 0;
    const onIdle = () => {
      if (loaded.id !== requested.current) return;
      emit(
        tileFailures.current > 0
          ? { kind: 'partial', failedTiles: tileFailures.current }
          : { kind: 'ready' },
      );
    };
    map.on('idle', onIdle);
    return () => {
      map.off('idle', onIdle);
    };
  }, [loaded, emit]);

  return <div ref={container} className="map-canvas" data-testid="map" />;
}
