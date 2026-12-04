import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import type { BasemapId } from '../../adapters/basemaps/basemap';
import {
  basemapById,
  basemapFromAddress,
  labelsFromAddress,
  localGlyphsUrl,
  placeLabelsUrl,
  prefetchBasemap,
} from '../../adapters/basemaps/registry';
import { loadPlaceIndex } from '../../adapters/places-index';
import { loadLocations, saveLocations } from '../../adapters/storage/locations-store';
import {
  initialState,
  type Location,
  locationsReducer,
  MAX_LOCATIONS,
  redoChange,
  undoChange,
} from '../../domain/locations';
import { type Place, zoomFor } from '../../domain/place-search';
import { LocationsPanel } from '../locations/LocationsPanel';
import { locationsOverlay } from '../locations/overlay';
import { mergeOverlays } from '../map/compose-style';
import type {
  BasemapState,
  FeatureInspection,
  LocationInteraction,
  MapController,
} from '../map/MapView';
import { PlaceSearch } from '../search/PlaceSearch';
import { WALKSHED_INSPECT_LAYER_IDS, walkshedOverlay } from '../walkshed/overlay';
import { StreetInspector } from '../walkshed/StreetInspector';
import { useWalkshed } from '../walkshed/use-walkshed';
import { WalkshedPanel } from '../walkshed/WalkshedPanel';

// The map engine is the largest dependency; loading it separately lets the page shell render first.
const MapView = lazy(() =>
  import('../map/MapView').then((module) => ({ default: module.MapView })),
);

function statusMessage(id: BasemapId, state: BasemapState): string {
  const basemap = basemapById(id);
  switch (state.kind) {
    case 'loading':
      return id === 'oit-raster'
        ? 'Loading basemap images. The state map server can take up to a minute in dense areas.'
        : 'Loading basemap.';
    case 'ready':
      return id === 'none' ? 'No basemap selected.' : `Basemap style loaded: ${basemap.label}.`;
    case 'partial':
      return `${state.failedTiles} basemap ${state.failedTiles === 1 ? 'tile' : 'tiles'} did not load. Locations still display.`;
    case 'unavailable':
      return `Basemap unavailable (${state.reason}). Locations still display.`;
  }
}

/** Records a choice in the address so the current view can be shared as a link. */
function setAddressParam(name: string, value: string | null): void {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  window.history.replaceState(null, '', url);
}

// Matches the stacked layout breakpoint in styles.css.
const NARROW_QUERY = '(max-width: 48rem)';

const isNarrow = () => window.matchMedia(NARROW_QUERY).matches;

function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement &&
        !['checkbox', 'radio', 'button'].includes(target.type)))
  );
}

interface Notice {
  text: string;
  action?: { label: string; run: () => void };
}

export function AppShell() {
  const [startOpen] = useState(() => !isNarrow());
  // The basemap style comes from the address (e.g. ?basemap=dark) and otherwise the default. The
  // page offers no control to change it.
  const [basemapId] = useState(() => basemapFromAddress(window.location.search));
  const [labels, setLabels] = useState(() => labelsFromAddress(window.location.search));
  const [notice, setNotice] = useState<Notice | null>(null);
  const chooseLabels = useCallback((walkshed: boolean) => {
    setLabels(walkshed ? 'walkshed' : 'original');
    setAddressParam('labels', walkshed ? null : 'original');
  }, []);
  // Starts the slow style request during the first render, before the lazily loaded map engine
  // arrives. A state initializer is used because it runs exactly once per mount, during render,
  // which is earlier than an effect; prefetchBasemap ignores repeat calls (as in Strict Mode).
  useState(() => prefetchBasemap(basemapId));
  const [basemapState, setBasemapState] = useState<BasemapState>({ kind: 'loading' });
  const onBasemapState = useCallback((state: BasemapState) => setBasemapState(state), []);

  const [history, dispatch] = useReducer(locationsReducer, undefined, () =>
    initialState(loadLocations() ?? undefined),
  );
  const locations = history.present.locations;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addMode, setAddMode] = useState(false);
  const controller = useRef<MapController | null>(null);
  const [saved, setSaved] = useState(true);

  useEffect(() => setSaved(saveLocations(history.present)), [history.present]);
  useEffect(() => {
    if (selectedId && !locations.some((location) => location.id === selectedId))
      setSelectedId(null);
  }, [locations, selectedId]);
  useEffect(() => {
    if (addMode && locations.length >= MAX_LOCATIONS) setAddMode(false);
  }, [addMode, locations.length]);

  const add = useCallback((lng: number, lat: number) => {
    const id = crypto.randomUUID();
    dispatch({ type: 'add', id, lng, lat });
    setSelectedId(id);
    setNotice(null);
  }, []);
  const undo = useCallback(() => {
    dispatch({ type: 'undo' });
    setNotice(null);
  }, []);
  const redo = useCallback(() => {
    dispatch({ type: 'redo' });
    setNotice(null);
  }, []);
  const toggleAddMode = useCallback(() => {
    setAddMode((on) => {
      if (!on && isNarrow())
        document.querySelector('.map-area')?.scrollIntoView({ block: 'nearest' });
      return !on;
    });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && addMode) {
        setAddMode(false);
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || isTextField(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) undo();
      else if ((key === 'z' && event.shiftKey) || key === 'y') redo();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [addMode, undo, redo]);

  const walkshed = useWalkshed(locations, controller);
  const glyphs = useMemo(() => localGlyphsUrl(), []);
  const walkshedLayers = useMemo(
    () =>
      walkshedOverlay(walkshed.fill, walkshed.streets, {
        downloaded: walkshed.downloaded,
        selectedFsId: walkshed.inspection?.fsId ?? null,
      }),
    [walkshed.fill, walkshed.streets, walkshed.downloaded, walkshed.inspection],
  );
  const locationLayers = useMemo(
    () => locationsOverlay(locations, selectedId, glyphs),
    [locations, selectedId, glyphs],
  );
  const overlays = useMemo(
    () => mergeOverlays(walkshedLayers, locationLayers),
    [walkshedLayers, locationLayers],
  );
  const interaction = useMemo<LocationInteraction>(
    () => ({
      items: locations,
      selectedId,
      addMode,
      onAdd: add,
      onSelect: setSelectedId,
      onMove: (id, lng, lat) => dispatch({ type: 'move', id, lng, lat }),
    }),
    [locations, selectedId, addMode, add],
  );

  const pick = walkshed.inspect;
  const featureInspection = useMemo<FeatureInspection | undefined>(
    () => (pick ? { layers: WALKSHED_INSPECT_LAYER_IDS, onPick: pick } : undefined),
    [pick],
  );

  const [places, setPlaces] = useState<Place[]>([]);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const loadPlaces = useCallback(() => {
    loadPlaceIndex(placeLabelsUrl()).then(
      (loaded) => {
        setPlaces(loaded);
        setPlacesError(null);
      },
      (error: unknown) => setPlacesError(error instanceof Error ? error.message : String(error)),
    );
  }, []);
  const searchable = useMemo<Place[]>(
    () => [
      ...locations.map((location) => ({
        name: location.name,
        kind: 'location' as const,
        tier: 0,
        lng: location.lng,
        lat: location.lat,
        locationId: location.id,
      })),
      ...places,
    ],
    [locations, places],
  );
  const choosePlace = useCallback(
    (place: Place) => {
      controller.current?.flyTo(place.lng, place.lat, zoomFor(place));
      setAddMode(false);
      if (place.locationId) {
        setSelectedId(place.locationId);
        setNotice(null);
        return;
      }
      setNotice({
        text: `Showing ${place.name}.`,
        action: { label: 'Add location here', run: () => add(place.lng, place.lat) },
      });
    },
    [add],
  );

  const shownNotice: Notice | null = addMode
    ? { text: 'Click the map to add a location. Press Esc to stop.' }
    : notice;

  return (
    <div className="app">
      <a className="skip-link" href="#panel">
        Skip to locations
      </a>
      <header className="app-header">
        <h1>First/Last Mile Walkshed Index</h1>
        <PlaceSearch
          places={searchable}
          error={placesError}
          onFocus={loadPlaces}
          onChoose={choosePlace}
        />
      </header>
      <main className="app-body">
        <aside
          id="panel"
          className="panel"
          aria-label="Locations, walksheds and map options"
          tabIndex={-1}
        >
          <LocationsPanel
            locations={locations}
            selectedId={selectedId}
            addMode={addMode}
            undoChange={undoChange(history)}
            redoChange={redoChange(history)}
            onToggleAddMode={toggleAddMode}
            onSelect={setSelectedId}
            onZoomTo={(location: Location) => controller.current?.flyTo(location.lng, location.lat)}
            onEdit={(id, name, lng, lat) => dispatch({ type: 'edit', id, name, lng, lat })}
            onRemove={(id) => dispatch({ type: 'remove', id })}
            onUndo={undo}
            onRedo={redo}
            onClear={() => {
              const count = locations.length;
              dispatch({ type: 'clear' });
              setAddMode(false);
              setNotice({
                text: `Cleared ${count} ${count === 1 ? 'location' : 'locations'}.`,
                action: { label: 'Undo', run: undo },
              });
            }}
          />
          {!saved && (
            <p className="hint panel-content">
              Browser storage is unavailable; locations will not be kept after reload.
            </p>
          )}
          <WalkshedPanel {...walkshed.panel} defaultOpen={startOpen} />
          {/* Narrow screens stack the panel above the map, so the options start collapsed there. */}
          <details className="panel-options" open={startOpen}>
            <summary>Map options</summary>
            <div className="panel-content">
              <label className="check">
                <input
                  type="checkbox"
                  checked={labels === 'walkshed'}
                  onChange={(event) => chooseLabels(event.currentTarget.checked)}
                />
                <span>Walkshed labels</span>
              </label>
            </div>
          </details>
          <p className="build panel-content">Build {__APP_COMMIT__}</p>
        </aside>
        {/* MapLibre labels its canvas as the "Map" region, so this wrapper adds no landmark. */}
        <div
          className="map-area"
          data-basemap={basemapId}
          data-basemap-state={basemapState.kind}
          data-walkshed-state={walkshed.state}
          data-walkshed-count={walkshed.fillCount}
          data-walkshed-streets={walkshed.streetCount}
          data-walkshed-downloaded={walkshed.downloadedCount}
        >
          <Suspense fallback={null}>
            <MapView
              basemapId={basemapId}
              labels={labels}
              overlays={overlays}
              onBasemapState={onBasemapState}
              locations={interaction}
              controller={controller}
              inspect={featureInspection}
            />
          </Suspense>
          {walkshed.inspection && walkshed.inspectionContext && (
            <StreetInspector
              key={walkshed.inspection.fsId}
              inspection={walkshed.inspection}
              context={walkshed.inspectionContext}
              onClose={walkshed.closeInspection}
            />
          )}
          <div
            role="status"
            className="map-status"
            data-kind={shownNotice ? 'notice' : basemapState.kind}
          >
            {shownNotice ? (
              <>
                {shownNotice.text}
                {shownNotice.action && (
                  <button type="button" className="notice-action" onClick={shownNotice.action.run}>
                    {shownNotice.action.label}
                  </button>
                )}
              </>
            ) : (
              statusMessage(basemapId, basemapState)
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
