import {
  type CSSProperties,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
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
  defaultPointName,
  EMPTY_SET,
  initialState,
  type Location,
  locationsReducer,
  MAX_LOCATIONS,
  pointReference,
  redoChange,
  undoChange,
} from '../../domain/locations';
import { type Place, zoomFor } from '../../domain/place-search';
import { AppHeader } from '../layout/AppHeader';
import { BottomDrawer } from '../layout/BottomDrawer';
import { MapOverlay } from '../layout/MapOverlay';
import { MessageStack } from '../layout/MessageStack';
import { selectMapMessages } from '../layout/messages';
import { NarrowNotice } from '../layout/NarrowNotice';
import { ResizeBar } from '../layout/ResizeBar';
import { resultsSummary } from '../layout/results-summary';
import { Sidebar } from '../layout/Sidebar';
import { locationsOverlay } from '../locations/overlay';
import { PointsStep } from '../locations/PointsStep';
import { mergeOverlays } from '../map/compose-style';
import { Legend } from '../map/Legend';
import { MapControls } from '../map/MapControls';
import type {
  BasemapState,
  FeatureInspection,
  LocationInteraction,
  MapController,
} from '../map/MapView';
import { ProjectDialogs } from '../project/ProjectDialogs';
import { ProjectMenu } from '../project/ProjectMenu';
import { useProject } from '../project/use-project';
import { IndexAnalysisStep } from '../results/IndexAnalysisStep';
import { ResultsTable } from '../results/ResultsTable';
import { useSampleIndex } from '../results/use-sample-index';
import { PlaceSearch } from '../search/PlaceSearch';
import { DeveloperSettings } from '../walkshed/DeveloperSettings';
import { WALKSHED_INSPECT_LAYER_IDS, walkshedOverlay } from '../walkshed/overlay';
import { StreetInspector } from '../walkshed/StreetInspector';
import { useWalkshed } from '../walkshed/use-walkshed';
import { WalkshedSettingsStep } from '../walkshed/WalkshedSettingsStep';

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
      return `${state.failedTiles} basemap ${state.failedTiles === 1 ? 'tile' : 'tiles'} did not load. Points still display.`;
    case 'unavailable':
      return `Basemap unavailable (${state.reason}). Points still display.`;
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
const NARROW_QUERY = '(width < 48rem)';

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
  const [sidebarWidth, setSidebarWidth] = useState<number>();
  // The basemap style comes from the address (e.g. ?basemap=dark) and otherwise the default. The
  // page offers no control to change it.
  const [basemapId] = useState(() => basemapFromAddress(window.location.search));
  const [labels, setLabels] = useState(() => labelsFromAddress(window.location.search));
  const [pointsVisible, setPointsVisible] = useState(true);
  const [walkshedsVisible, setWalkshedsVisible] = useState(true);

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
  const [initialPoints, setInitialPoints] = useState(locations);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [sampleIndexEnabled, setSampleIndexEnabled] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addMode, setAddMode] = useState(false);
  const mapArea = useRef<HTMLDivElement>(null);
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

  const add = useCallback(
    (lng: number, lat: number) => {
      if (locations.length >= MAX_LOCATIONS) return;
      const id = crypto.randomUUID();
      dispatch({ type: 'add', id, lng, lat });
      setSelectedId(id);
      setNotice({
        text: `Added ${defaultPointName(history.present.nextNumber)}.`,
        action: {
          label: 'Undo',
          run: () => {
            dispatch({ type: 'undo' });
            setNotice(null);
          },
        },
      });
    },
    [history.present.nextNumber, locations.length],
  );
  const undo = useCallback(() => {
    dispatch({ type: 'undo' });
    setNotice(null);
  }, []);
  const redo = useCallback(() => {
    dispatch({ type: 'redo' });
    setNotice(null);
  }, []);
  const toggleAddMode = useCallback(() => {
    if (!addMode) setPointsVisible(true);
    setAddMode((on) => {
      if (!on && isNarrow())
        document.querySelector('.map-area')?.scrollIntoView({ block: 'nearest' });
      return !on;
    });
  }, [addMode]);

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
  const resultRows = useMemo(
    () =>
      locations.map(({ id, number, name }) => ({
        id,
        number,
        name,
        walkshed: walkshed.pointResults.get(id) ?? { kind: 'not-generated' as const },
      })),
    [locations, walkshed.pointResults],
  );
  const sampleIndex = useSampleIndex({
    enabled: sampleIndexEnabled,
    locations,
    walkshedRunId: walkshed.runId,
    walkshedsCurrent: walkshed.panel.hasResults && !walkshed.panel.stale,
    generatedIds: resultRows
      .filter(({ walkshed }) => walkshed.kind === 'generated')
      .map(({ id }) => id),
  });
  const project = useProject({
    points: history.present,
    minutesText: walkshed.panel.minutesText,
    speedText: walkshed.panel.speedText,
    onReplace: (opened) => {
      const points = opened?.points ?? EMPTY_SET;
      dispatch({ type: 'load', set: points });
      if (opened) {
        walkshed.panel.onMinutesText(String(opened.walkshed.visibleMinutes));
        walkshed.panel.onSpeedText(String(opened.walkshed.walkSpeedMph));
      }
      walkshed.panel.onClear();
      sampleIndex.clear();
      setResultsOpen(false);
      setSelectedId(null);
      setAddMode(false);
      if (!controller.current) setInitialPoints(points.locations);
      const count = points.locations.length;
      setNotice(
        opened
          ? {
              text: `Opened ${opened.name}: ${count} ${count === 1 ? 'point' : 'points'}. Generate walksheds to see results.`,
            }
          : null,
      );
    },
  });
  const fitProjectPoints = useEffectEvent(() => {
    controller.current?.fitPoints(locations, false);
  });
  useEffect(() => {
    // Apply the camera change after MapView updates the project overlays.
    if (project.revision > 0) fitProjectPoints();
  }, [project.revision]);

  const indexPointCount =
    sampleIndex.rows?.filter(
      ({ pointId, overall }) => overall !== null && walkshed.pointResults.has(pointId),
    ).length ?? 0;
  const glyphs = useMemo(() => localGlyphsUrl(), []);
  const walkshedLayers = useMemo(
    () =>
      walkshedOverlay(walkshed.fill, walkshed.streets, {
        fillVisible: walkshedsVisible,
        downloaded: walkshed.downloaded,
        snapConnections: walkshed.snapConnections,
        selectedFsId: walkshed.inspection?.fsId ?? null,
      }),
    [
      walkshed.fill,
      walkshed.streets,
      walkshed.downloaded,
      walkshed.snapConnections,
      walkshed.inspection,
      walkshedsVisible,
    ],
  );
  const locationLayers = useMemo(
    () => locationsOverlay(locations, selectedId, glyphs, { visible: pointsVisible }),
    [locations, selectedId, glyphs, pointsVisible],
  );
  const overlays = useMemo(
    () => mergeOverlays(walkshedLayers, locationLayers),
    [walkshedLayers, locationLayers],
  );
  const interaction = useMemo<LocationInteraction>(
    () => ({
      items: pointsVisible ? locations : [],
      selectedId,
      addMode,
      onAdd: add,
      onSelect: setSelectedId,
      onMove: (id, lng, lat) => dispatch({ type: 'move', id, lng, lat }),
    }),
    [locations, selectedId, addMode, add, pointsVisible],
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
        action: { label: 'Add Point Here', run: () => add(place.lng, place.lat) },
      });
    },
    [add],
  );

  return (
    <div className="app">
      <a className="skip-link" href="#panel">
        Skip to Analysis Steps
      </a>
      <AppHeader project={<ProjectMenu onAction={project.request} />}>
        <PlaceSearch
          places={searchable}
          error={placesError}
          onFocus={loadPlaces}
          onChoose={choosePlace}
        />
      </AppHeader>
      <ProjectDialogs project={project} />
      <NarrowNotice />
      <main
        className="app-body"
        style={
          sidebarWidth === undefined
            ? undefined
            : ({ '--sidebar-user-width': `${sidebarWidth}px` } as CSSProperties)
        }
      >
        {/* MapLibre labels its canvas as the "Map" region, so this wrapper adds no landmark. */}
        <div
          ref={mapArea}
          className="map-area"
          tabIndex={-1}
          data-points-visible={pointsVisible}
          data-walksheds-visible={walkshedsVisible}
          data-basemap={basemapId}
          data-basemap-state={basemapState.kind}
          data-walkshed-state={walkshed.state}
          data-walkshed-count={walkshed.fillCount}
          data-walkshed-streets={walkshed.streetCount}
          data-walkshed-snap-connections={walkshed.snapConnections?.length ?? 0}
          data-walkshed-downloaded={walkshed.downloadedCount}
        >
          <div className="map-frame">
            <Suspense fallback={null}>
              <MapView
                basemapId={basemapId}
                labels={labels}
                overlays={overlays}
                onBasemapState={onBasemapState}
                locations={interaction}
                controller={controller}
                initialPoints={initialPoints}
                inspect={featureInspection}
              />
            </Suspense>
            <MapControls
              zoomIn={() => controller.current?.zoomIn()}
              zoomOut={() => controller.current?.zoomOut()}
              fit={() => controller.current?.fitPoints(locations)}
              hasPoints={locations.length > 0}
            >
              <label className="check">
                <input
                  type="checkbox"
                  checked={pointsVisible}
                  onChange={(event) => setPointsVisible(event.currentTarget.checked)}
                />
                Points
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={walkshedsVisible}
                  onChange={(event) => setWalkshedsVisible(event.currentTarget.checked)}
                />
                Walksheds
              </label>
              <hr />
              <label className="check">
                <input
                  type="checkbox"
                  checked={labels === 'walkshed'}
                  onChange={(event) => chooseLabels(event.currentTarget.checked)}
                />
                Simplified Basemap Labels
              </label>
            </MapControls>
            {walkshed.inspection && walkshed.inspectionContext && (
              <MapOverlay slot="top-left">
                {' '}
                <StreetInspector
                  key={walkshed.inspection.fsId}
                  inspection={walkshed.inspection}
                  context={walkshed.inspectionContext}
                  onClose={walkshed.closeInspection}
                />{' '}
              </MapOverlay>
            )}
            <Legend
              initiallyOpen={startOpen}
              points={pointsVisible}
              walksheds={walkshedsVisible}
              generated={walkshed.fillCount > 0}
            />
          </div>
          <MessageStack
            onDismiss={(id) => {
              if (id === 'notice') setNotice(null);
              mapArea.current?.focus({ preventScroll: true });
            }}
            messages={selectMapMessages({
              addMode,
              notice,
              walkshedsStale: walkshedsVisible && walkshed.fillCount > 0 && walkshed.panel.stale,
              ...(walkshed.panel.canBuild && { onUpdateWalksheds: walkshed.panel.onBuild }),
              basemap: { kind: basemapState.kind, text: statusMessage(basemapId, basemapState) },
            })}
          />
        </div>
        <Sidebar
          footer={
            <DeveloperSettings
              {...walkshed.panel}
              sampleIndex={sampleIndexEnabled}
              onSampleIndex={setSampleIndexEnabled}
            />
          }
        >
          <PointsStep
            key={project.revision}
            nextNumber={history.present.nextNumber}
            onAddCoordinates={(lng, lat, name) => {
              const id = crypto.randomUUID();
              dispatch({ type: 'add', id, lng, lat, name });
              setSelectedId(id);
              controller.current?.flyTo(lng, lat);
              setNotice({
                text: `Added ${pointReference({ number: history.present.nextNumber, name: name.trim() || defaultPointName(history.present.nextNumber) })}.`,
                action: { label: 'Undo', run: undo },
              });
            }}
            onImport={(points, replace, fileName) => {
              const withIds = points.map((point) => ({ ...point, id: crypto.randomUUID() }));
              const count = withIds.length;
              const label = count === 1 ? 'point' : 'points';
              dispatch({
                type: 'addMany',
                points: withIds,
                replace,
                change: `import ${count} ${label} from ${fileName}`,
              });
              setSelectedId(null);
              setAddMode(false);
              controller.current?.fitPoints(withIds);
              setNotice({
                text: `${replace ? 'Replaced points with' : 'Added'} ${count} ${label} from ${fileName}.`,
                action: { label: 'Undo', run: undo },
              });
            }}
            locations={locations}
            selectedId={selectedId}
            addMode={addMode}
            undoChange={undoChange(history)}
            redoChange={redoChange(history)}
            onToggleAddMode={toggleAddMode}
            onSelect={setSelectedId}
            onZoomTo={(location: Location) => controller.current?.flyTo(location.lng, location.lat)}
            onEdit={(id, name, lng, lat) => dispatch({ type: 'edit', id, name, lng, lat })}
            onRemove={(id) => {
              const point = locations.find((item) => item.id === id);
              if (!point) return;
              dispatch({ type: 'remove', id });
              setNotice({
                text: `Deleted ${pointReference(point)}.`,
                action: { label: 'Undo', run: undo },
              });
            }}
            onUndo={undo}
            onRedo={redo}
            canClear={locations.length > 0 || walkshed.panel.hasResults || walkshed.panel.running}
            onClear={() => {
              const count = locations.length;
              const clearsResults = walkshed.panel.hasResults || walkshed.panel.running;
              if (count > 0) dispatch({ type: 'clear' });
              walkshed.panel.onClear();
              sampleIndex.clear();
              setResultsOpen(false);
              setAddMode(false);
              setNotice({
                text: clearsResults
                  ? 'Cleared points, walksheds, and index results.'
                  : `Cleared ${count} ${count === 1 ? 'point' : 'points'}.`,
                ...(count > 0 && { action: { label: 'Undo', run: undo } }),
              });
            }}
          />
          {!saved && (
            <p className="hint hint--warning">
              Browser storage is unavailable; points will not be kept after reload.
            </p>
          )}
          <WalkshedSettingsStep
            {...walkshed.panel}
            defaultOpen={startOpen}
            pointCount={locations.length}
          />
          <IndexAnalysisStep
            enabled={sampleIndexEnabled}
            hasRows={sampleIndex.rows !== null}
            pointCount={indexPointCount}
            stale={sampleIndex.stale}
            canRun={sampleIndex.canRun}
            disabledReason={sampleIndex.disabledReason}
            onRun={() => {
              sampleIndex.run();
              setResultsOpen(true);
            }}
          />
        </Sidebar>
        <ResizeBar axis="sidebar" onResize={setSidebarWidth} />
        <BottomDrawer
          title="Results"
          expanded={resultsOpen}
          onExpandedChange={setResultsOpen}
          summary={resultsSummary({
            status: walkshed.panel.status.kind,
            hasResults: walkshed.panel.hasResults,
            ...(sampleIndex.rows && { index: sampleIndex.stale ? 'stale' : 'current' }),
            rows: walkshed.panel.debug.locations.map(({ result }) => ({
              status: result.status,
              detail: result.status === 'Rejected' ? result.reason : '',
            })),
          })}
        >
          {walkshed.panel.hasResults ? (
            <ResultsTable
              rows={resultRows}
              selectedId={selectedId}
              onSelect={setSelectedId}
              {...(sampleIndex.rows && {
                index: { rows: sampleIndex.rows, stale: sampleIndex.stale },
              })}
            />
          ) : null}
        </BottomDrawer>
      </main>
    </div>
  );
}
