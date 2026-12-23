import {
  type CSSProperties,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  basemapById,
  basemapFromAddress,
  labelsFromAddress,
  localGlyphsUrl,
  placeLabelsUrl,
  prefetchBasemap,
} from '../../adapters/basemaps/registry';
import { loadPlaceIndex } from '../../adapters/places-index';
import { PROJECT_NAME_MAX_LENGTH, projectFingerprint } from '../../adapters/project-file';
import { loadLocations, saveLocations } from '../../adapters/storage/locations-store';
import type { WorkspaceDocument } from '../../application/workspace-document';
import {
  defaultStopName,
  inBounds,
  initialState,
  type Location,
  type LocationSet,
  locationsReducer,
  MAX_LOCATIONS,
  redoChange,
  stopReference,
  stopsBeforeClear,
  undoChange,
  willRedoClearStops,
} from '../../domain/locations';
import { type Place, zoomFor } from '../../domain/place-search';
import { DEFAULT_WORKSPACE_SETTINGS } from '../../domain/walkshed/input-mode';
import { locationsOverlay } from '../locations/overlay';
import { StationInputs } from '../locations/StationInputs';
import { TestStationInputs } from '../locations/TestStationInputs';
import { MUTED_TRAIL_COLOR, mergeOverlays } from '../map/compose-style';
import type { BasemapState, LocationInteraction, MapController, MapViewport } from '../map/MapView';
import { NetworkDisplayStatus } from '../map/NetworkDisplayStatus';
import { networkOverlay } from '../map/network-overlay';
import { mapColorProperties } from '../map/palette';
import { StationSelectionBox } from '../map/StationSelectionBox';
import { useNetworkLayer } from '../map/use-network-layer';
import { ExportResults } from '../results/ExportResults';
import { COMPARISON_SUB_INDICES } from '../results/illustrative-index';
import { ResultsPanel } from '../results/ResultsPanel';
import { TransitInputs } from '../results/TransitInputs';
import { useConceptResults } from '../results/use-concept-results';
import { PlaceSearch } from '../search/PlaceSearch';
import { DeveloperSettings } from '../walkshed/DeveloperSettings';
import {
  SCORE_BAND_SIZE,
  scoreColor,
  scorePalette,
  WALKSHED_INSPECT_LAYER_IDS,
  walkshedOverlay,
} from '../walkshed/overlay';
import { StreetInspector } from '../walkshed/StreetInspector';
import { useWalkshed } from '../walkshed/use-walkshed';
import { WalkshedAction, WalkshedPanel } from '../walkshed/WalkshedPanel';
import { HeaderIcon, HeaderMenu } from '../workspace/HeaderMenu';
import { Modal } from '../workspace/Modal';
import { ProjectMenu } from '../workspace/ProjectMenu';
import { ResizeHandle } from '../workspace/ResizeHandle';
import './workspace.css';
import { isNarrow } from '../breakpoints';
import { NOTICE_DURATION_MS, SIDEBAR_SLIDE_MS } from '../timing';

const NARROW_NOTICE_DISMISSED = 'flm-walkshed-index:narrow-notice-dismissed';

const MapView = lazy(() =>
  import('../map/MapView').then((module) => ({ default: module.MapView })),
);
const messagePaths = {
  mode: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  success: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7 12l3 3 7-7',
  warning: 'M12 3 1 21h22L12 3Zm0 6v5m0 3v.1',
  error: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7v6m0 4v.1',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 17v-6m0-4v.1',
};

function MessageIcon({ tone }: { tone: keyof typeof messagePaths }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={messagePaths[tone]} />
    </svg>
  );
}

interface Notice {
  text: string;
  /** Timed confirmations clear on the next stop change. Search results stay until dismissed. */
  stops?: keyof typeof NOTICE_DURATION_MS;
  /** The stops the message describes, recorded once its change has applied. */
  present?: LocationSet;
  /** A search result not yet a stop: the message offers to add a stop there. */
  place?: { lng: number; lat: number };
}
const APP_TITLE = 'First/Last Mile Walkshed Index';
const stopCount = (n: number) => `${n} ${n === 1 ? 'stop' : 'stops'}`;
const DEFAULT_SIDEBAR_WIDTH = 304;
const DEFAULT_RESULTS_HEIGHT = 220;
const DEFAULT_PROJECT_NAME = 'Untitled project';
const analysisTabs = [
  { id: 'stations', label: 'Stops' },
  { id: 'walksheds', label: 'Walksheds' },
  { id: 'index', label: 'Index Analysis' },
] as const;
type AnalysisTab = (typeof analysisTabs)[number]['id'];

function NextStep({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div className="step-navigation">
      <button type="button" className="next-step" onClick={onClick}>
        Continue to {label}
        <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}

/** Closes one map message. Messages about the current task (such as add mode) have none. */
function DismissMessage({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  return (
    <button
      type="button"
      className="message-dismiss"
      aria-label={`Dismiss Message: ${text}`}
      onClick={onDismiss}
    />
  );
}

export function AppShell() {
  const [basemapId] = useState(() => basemapFromAddress(window.location.search));
  const [labels, setLabels] = useState(() => labelsFromAddress(window.location.search));
  const chooseLabels = (simplified: boolean) => {
    setLabels(simplified ? 'walkshed' : 'original');
    // Kept in the address so the current view can be shared as a link.
    const url = new URL(window.location.href);
    if (simplified) url.searchParams.delete('labels');
    else url.searchParams.set('labels', 'original');
    window.history.replaceState(null, '', url);
  };
  useState(() => prefetchBasemap(basemapId));
  const [basemapState, setBasemapState] = useState<BasemapState>({ kind: 'loading' });
  const [history, dispatch] = useReducer(locationsReducer, undefined, () =>
    initialState(loadLocations() ?? undefined),
  );
  const locations = history.present.locations;
  const [storageAvailable, setStorageAvailable] = useState(true);
  useEffect(() => setStorageAvailable(saveLocations(history.present)), [history.present]);
  const clearedStopSet = stopsBeforeClear(history);
  const clearedProjects = useRef(new WeakMap<LocationSet, WorkspaceDocument>());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addMode, setAddMode] = useState(false);
  const [moving, setMoving] = useState<Location | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeElement = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = noticeElement.current;
    if (!element || !notice?.stops || addMode) return;
    let remaining = NOTICE_DURATION_MS[notice.stops];
    let started = 0;
    let timer: number | undefined;
    const pause = () => {
      if (timer === undefined) return;
      window.clearTimeout(timer);
      timer = undefined;
      remaining -= performance.now() - started;
    };
    const resume = () => {
      if (timer !== undefined || document.hidden || element.matches(':focus-within, :hover'))
        return;
      started = performance.now();
      timer = window.setTimeout(() => {
        setNotice((current) => (current === notice ? null : current));
      }, remaining);
    };
    const visibility = () => (document.hidden ? pause() : resume());
    const controller = new AbortController();
    const options = { signal: controller.signal };
    element.addEventListener('mouseenter', pause, options);
    element.addEventListener('mouseleave', resume, options);
    element.addEventListener('focusin', pause, options);
    element.addEventListener('focusout', resume, options);
    document.addEventListener('visibilitychange', visibility, options);
    resume();
    return () => {
      controller.abort();
      pause();
    };
  }, [notice, addMode]);
  useEffect(() => {
    setNotice((current) => {
      if (!current?.stops) return current;
      if (!current.present) return { ...current, present: history.present };
      return current.present === history.present ? current : null;
    });
  }, [history.present]);
  const [sampleIndex, setSampleIndex] = useState(true);
  const [helpOpen, setHelpOpen] = useState<
    'Getting Started' | 'Keyboard Shortcuts' | 'About This Tool' | null
  >(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>('stations');
  const [resultsOpen, setResultsOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [resultsHeight, setResultsHeight] = useState(DEFAULT_RESULTS_HEIGHT);
  const [detailResized, setDetailResized] = useState(false);
  const [viewport, setViewport] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const [layers, setLayers] = useState({
    stations: true,
    walksheds: true,
    basemap: true,
    network: true,
  });
  const [layersOpen, setLayersOpen] = useState(false);
  const layersList = useRef<HTMLFieldSetElement>(null);
  // The legend column is clipped when the map is short (for example with results open), so the
  // Layers list opens in the top layer, anchored to its button and kept inside the window.
  useLayoutEffect(() => {
    const list = layersList.current;
    const trigger = layersTrigger.current;
    if (!layersOpen || !list || !trigger) return;
    list.showPopover();
    const position = () => {
      const anchor = trigger.getBoundingClientRect();
      const viewport = document.documentElement;
      const gap = 4;
      list.style.maxHeight = `${viewport.clientHeight - 2 * gap}px`;
      const { width, height } = list.getBoundingClientRect();
      list.style.left = `${Math.max(gap, Math.min(anchor.right - width, viewport.clientWidth - width - gap))}px`;
      const below = anchor.bottom + gap;
      const top = below + height <= viewport.clientHeight - gap ? below : anchor.top - height - gap;
      list.style.top = `${Math.max(gap, Math.min(top, viewport.clientHeight - height - gap))}px`;
    };
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      if (list.matches(':popover-open')) list.hidePopover();
    };
  }, [layersOpen]);
  const [boxSelecting, setBoxSelecting] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(NARROW_NOTICE_DISMISSED) === 'true';
    } catch {
      return false;
    }
  });
  const [headerMenu, setHeaderMenu] = useState(false);
  const header = useRef<HTMLElement>(null);
  const headerMenuTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!headerMenu) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('dialog[open]')) return;
      if (event.target instanceof Node && !header.current?.contains(event.target)) {
        setHeaderMenu(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [headerMenu]);
  const [legendOpen, setLegendOpen] = useState(() => !isNarrow());
  const [dismissedMap, setDismissedMap] = useState<{
    state: BasemapState;
    viewport: MapViewport | null;
  } | null>(null);
  const [dismissedNetwork, setDismissedNetwork] = useState<{ message: string } | null>(null);
  const [basemapAttempt, setBasemapAttempt] = useState(0);
  const [projectName, setProjectName] = useState('');
  useEffect(() => {
    const name = projectName.trim();
    document.title = name ? `${name} – ${APP_TITLE}` : APP_TITLE;
  }, [projectName]);
  const [projectRevision, setProjectRevision] = useState(0);
  const [savedFingerprint, setSavedFingerprint] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [bufferId, setBufferId] = useState<string | null>(null);
  const [exampleRevision, setExampleRevision] = useState(0);
  const resultsToggle = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const resultsContent = useRef<HTMLDivElement>(null);
  const layersTrigger = useRef<HTMLButtonElement>(null);

  const controller = useRef<MapController | null>(null);
  const zoomWithWheel = useCallback((event: WheelEvent) => {
    controller.current?.zoomWithWheel(event);
  }, []);
  const middlePan = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const pendingNavigation = useRef<((map: MapController) => void) | null>(null);
  const navigate = useCallback((action: (map: MapController) => void) => {
    if (controller.current) action(controller.current);
    else pendingNavigation.current = action;
  }, []);
  const mapReady = useCallback(() => {
    if (controller.current && pendingNavigation.current) {
      const action = pendingNavigation.current;
      pendingNavigation.current = null;
      action(controller.current);
    }
  }, []);
  // Stops kept from an earlier visit open in view.
  const savedStops = useRef(locations);
  useEffect(() => {
    if (savedStops.current.length) navigate((map) => map.fitLocations(savedStops.current));
  }, [navigate]);
  const walkshed = useWalkshed(locations, controller);
  const [mapViewport, setMapViewport] = useState<MapViewport | null>(null);
  const readyIds = [
    ...new Set(
      walkshed.fill
        .map((feature) => feature.properties.locationId)
        .filter((id): id is string => id !== null),
    ),
  ];
  const geometryKey = JSON.stringify([
    walkshed.savedRun?.record ?? null,
    locations.map(({ id, lng, lat }) => [id, lng, lat]),
    walkshed.savedRun?.request ?? null,
  ]);
  const concept = useConceptResults(
    locations,
    readyIds,
    geometryKey,
    walkshed.panel.stale,
    walkshed.panel.running,
    sampleIndex,
  );
  const hasIndex = concept.index !== null;
  useEffect(() => {
    if (!concept.detailId) setDetailResized(false);
  }, [concept.detailId]);
  useEffect(() => {
    const content = resultsContent.current;
    if (!content || !resultsOpen || !concept.detailId || detailResized) return;
    const observer = new ResizeObserver(() => {
      if (content.offsetHeight) setResultsHeight(Math.max(150, content.offsetHeight));
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [resultsOpen, concept.detailId, detailResized]);
  const canRunIndex =
    sampleIndex &&
    readyIds.length > 0 &&
    !walkshed.panel.stale &&
    !walkshed.panel.running &&
    !concept.running &&
    !moving;
  const indexBlockedReason = !sampleIndex
    ? 'Only sample scores are available. Enable them to preview the index with your walksheds.'
    : readyIds.length === 0
      ? 'Create walksheds in Step 2 before running the index.'
      : walkshed.panel.stale
        ? 'Update the walksheds in Step 2 before running the index.'
        : moving
          ? 'Save or cancel the stop move first.'
          : null;
  const getProject = (): WorkspaceDocument => ({
    format: 'flm-concept-project',
    version: 1,
    appVersion: __APP_COMMIT__,
    name: projectName.trim() || DEFAULT_PROJECT_NAME,
    locations: history.present,
    settings: walkshed.settings,
    run: walkshed.savedRun,
    view: {
      bounds: mapViewport ? [...mapViewport.bounds] : [-109.1, 36.9, -101.9, 41.1],
      zoom: mapViewport?.zoom ?? 6,
      layers,
      sidebarOpen,
      resultsOpen,
      sidebarWidth,
      resultsHeight: Math.min(resultsHeight, 420),
      selectedId,
      detailId: concept.detailId,
      exportIds: concept.selected,
      mappedIndex: concept.mappedIndex,
      sortKey: concept.sortKey,
      sortDirection: concept.sortDirection,
      columns: COMPARISON_SUB_INDICES.map(({ key }) => key),
    },
    index: concept.index,
    transit: concept.transit,
  });
  const fingerprint = projectFingerprint(getProject());
  const initialFingerprint = useRef(fingerprint);
  const dirty = fingerprint !== (savedFingerprint ?? initialFingerprint.current);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const openProject = (document: WorkspaceDocument) => {
    setProjectRevision((revision) => revision + 1);
    dispatch({ type: 'restore', set: document.locations });
    walkshed.restore(document.settings, document.run);
    concept.restore(document);
    setProjectName(document.name);
    setLayers(document.view.layers);
    setSidebarOpen(document.view.sidebarOpen);
    setAnalysisTab('stations');
    sidebarRef.current?.querySelectorAll('.workflow-body').forEach((body) => {
      body.scrollTo({ top: 0 });
    });
    sidebarRef.current?.scrollTo({ top: 0 });
    setResultsOpen(document.view.resultsOpen);
    setSidebarWidth(document.view.sidebarWidth);
    setResultsHeight(document.view.resultsHeight);
    setSelectedId(document.view.selectedId);
    setMoving(null);
    setAddMode(false);
    setNotice({
      text: `Opened ${document.name}: ${stopCount(document.locations.locations.length)}.`,
      stops: 'project',
    });
    setSavedFingerprint(projectFingerprint(document));
    requestAnimationFrame(() => {
      navigate((map) => map.restoreView(document.view.bounds, document.view.zoom));
      setResultsOpen(document.view.resultsOpen);
    });
  };
  const startOver = () => {
    setProjectRevision((revision) => revision + 1);
    const fresh = {
      ...getProject(),
      name: DEFAULT_PROJECT_NAME,
      locations: { locations: [], nextNumber: 1 },
      settings: { ...DEFAULT_WORKSPACE_SETTINGS },
      run: null,
      index: null,
      transit: { existing: null, forecast: null },
    };
    dispatch({ type: 'restore', set: fresh.locations });
    walkshed.restore(fresh.settings, null);
    concept.reset();
    setProjectName('');
    setLayers({ stations: true, walksheds: true, basemap: true, network: true });
    setSidebarOpen(true);
    setAnalysisTab('stations');
    sidebarRef.current?.scrollTo({ top: 0 });
    setResultsOpen(false);
    setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
    setResultsHeight(DEFAULT_RESULTS_HEIGHT);
    setSelectedId(null);
    setMoving(null);
    setAddMode(false);
    setNotice(null);
    setSavedFingerprint(projectFingerprint(fresh));
    requestAnimationFrame(() =>
      controller.current?.fitLocations([
        { lng: -109.1, lat: 36.9 },
        { lng: -101.9, lat: 41.1 },
      ]),
    );
  };
  const network = useNetworkLayer(
    walkshed.panel.sourceUrl,
    layers.network,
    mapViewport,
    walkshed.fill,
    walkshed.generation,
    walkshed.readNetwork,
    walkshed.sourceToken,
  );
  const showNetwork = network.collection !== null;
  useEffect(() => {
    const resize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useEffect(() => {
    if (selectedId && !locations.some((station) => station.id === selectedId)) setSelectedId(null);
  }, [locations, selectedId]);
  const selectStation = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      concept.setDetailId(hasIndex ? id : null);
      const station = locations.find((item) => item.id === id);
      if (station) controller.current?.revealLocation(station.lng, station.lat);
    },
    [locations, concept.setDetailId, hasIndex],
  );
  const add = useCallback(
    (lng: number, lat: number, name?: string) => {
      const { locations: current, nextNumber } = history.present;
      if (current.length >= MAX_LOCATIONS || !inBounds(lng, lat)) return;
      const id = crypto.randomUUID();
      dispatch({ type: 'add', id, lng, lat, ...(name ? { name } : {}) });
      setSelectedId(id);
      setLayers((layers) => ({ ...layers, stations: true }));
      const stop = { number: nextNumber, name: name?.trim() || defaultStopName(nextNumber) };
      setNotice({ text: `Added ${stopReference(stop)}.`, stops: 'single' });
    },
    [history.present],
  );
  const clearStopAnalysis = () => {
    clearedProjects.current.set(history.present, getProject());
    walkshed.panel.onClear();
    concept.reset();
    setAddMode(false);
    setSelectedId(null);
    setNotice(null);
  };
  const undo = () => {
    const cleared = clearedStopSet && clearedProjects.current.get(clearedStopSet);
    if (cleared) {
      walkshed.restore(walkshed.settings, cleared.run);
      concept.restore(cleared);
      setSelectedId(cleared.view.selectedId);
      setResultsOpen(cleared.view.resultsOpen);
    }
    dispatch({ type: 'undo' });
    setNotice(null);
  };
  const redo = () => {
    if (willRedoClearStops(history)) clearStopAnalysis();
    dispatch({ type: 'redo' });
    setNotice(null);
  };
  const onHistoryKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      setBoxSelecting(false);
      setAddMode(false);
      setMoving(null);
      return;
    }
    const target = event.target;
    if (
      moving ||
      !(event.ctrlKey || event.metaKey) ||
      (target instanceof HTMLElement &&
        (target.isContentEditable || target.matches('input,textarea')))
    )
      return;
    if (event.key.toLowerCase() === 'z' && !event.shiftKey) undo();
    else if ((event.key.toLowerCase() === 'z' && event.shiftKey) || event.key.toLowerCase() === 'y')
      redo();
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => onHistoryKey(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const displayedLocations = useMemo(
    () => locations.map((station) => (station.id === moving?.id ? moving : station)),
    [locations, moving],
  );
  const overlays = useMemo(() => {
    const markers = locationsOverlay(
      displayedLocations,
      selectedId,
      localGlyphsUrl(),
      concept.selected,
    );
    if (!layers.stations)
      for (const layer of markers.onTop)
        if ('filter' in layer || layer.type === 'circle' || layer.type === 'symbol')
          layer.filter = ['==', ['get', 'id'], selectedId ?? ''];
    const highlightedIds = new Set(concept.selected);
    if (selectedId) highlightedIds.add(selectedId);
    const selectedStationIds = [...highlightedIds];
    const polygons = walkshedOverlay(walkshed.fill, walkshed.streets, {
      snapConnections: walkshed.snapConnections,
      downloaded: walkshed.downloaded,
      selectedFsId: walkshed.inspection?.fsId ?? null,
      visible: layers.walksheds || highlightedIds.size > 0,
      selectedStationIds,
      scoreColors: concept.index?.rows.flatMap((row) => {
        const score =
          concept.mappedIndex === 'overall'
            ? row.overall
            : row.components[Number(concept.mappedIndex.split('-')[1])];
        const color = scoreColor(score, scorePalette(concept.mappedIndex));
        return color ? [{ id: row.stationId, color }] : [];
      }),
    });
    if (!layers.walksheds && highlightedIds.size > 0)
      for (const layer of polygons.belowLabels)
        if (layer.type === 'fill' || layer.type === 'line')
          layer.filter = [
            'all',
            layer.filter ?? true,
            ['in', ['get', 'locationId'], ['literal', selectedStationIds]],
          ] as NonNullable<typeof layer.filter>;
    const boundaries = polygons.belowLabels.filter((layer) => layer.type === 'line');
    polygons.belowLabels = polygons.belowLabels.filter((layer) => layer.type !== 'line');
    return mergeOverlays(
      polygons,
      ...(showNetwork ? [networkOverlay()] : []),
      { sources: {}, belowLabels: [], onTop: boundaries },
      markers,
    );
  }, [
    displayedLocations,
    selectedId,
    layers.stations,
    layers.walksheds,
    walkshed.fill,
    walkshed.streets,
    walkshed.snapConnections,
    walkshed.downloaded,
    walkshed.inspection,
    showNetwork,
    concept.index,
    concept.selected,
    concept.mappedIndex,
  ]);
  const selectFromMap = useCallback(
    (id: string | null) => {
      if (id && (!hasIndex || analysisTab !== 'index') && concept.selected.includes(id)) {
        concept.setSelected((current) => current.filter((item) => item !== id));
        if (concept.selected.length === 1) concept.setComparing(false);
        setSelectedId(null);
        concept.setDetailId(null);
        return;
      }
      if (!id || !hasIndex || analysisTab !== 'index') {
        selectStation(id);
        return;
      }
      const removing = concept.selected.includes(id) || selectedId === id;
      setSelectedId(removing ? null : id);
      concept.setDetailId(null);
      concept.setSelected((current) =>
        removing ? current.filter((item) => item !== id) : [...current, id],
      );
      if (removing && concept.selected.length <= 1) concept.setComparing(false);
      setResultsOpen(true);
      requestAnimationFrame(() => {
        resultsContent.current?.querySelector('tr[data-selected="true"]')?.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
        });
      });
    },
    [
      analysisTab,
      hasIndex,
      selectStation,
      selectedId,
      concept.selected,
      concept.setComparing,
      concept.setSelected,
      concept.setDetailId,
    ],
  );
  const interaction = useMemo<LocationInteraction>(
    () => ({
      items: displayedLocations,
      selectedId,
      checkedIds: concept.selected,
      addMode: addMode && locations.length < MAX_LOCATIONS,
      moveId: moving?.id ?? null,
      onAdd: add,
      onSelect: selectFromMap,
      onInspect: (ids) => {
        if (ids.length === 1 && ids[0]) {
          selectFromMap(ids[0]);
          if (hasIndex) setResultsOpen(true);
        } else if (ids.length > 1) {
          const alreadySelected = ids.every((id) => concept.selected.includes(id));
          setSelectedId(null);
          concept.setDetailId(null);
          const next = alreadySelected
            ? concept.selected.filter((id) => !ids.includes(id))
            : [...new Set([...concept.selected, ...ids])];
          concept.setSelected(next);
          if (next.length < 2) concept.setComparing(false);
          if (hasIndex) setResultsOpen(true);
        }
      },
      onMove: (id, lng, lat) =>
        setMoving((current) => (current?.id === id ? { ...current, lng, lat } : current)),
    }),
    [
      displayedLocations,
      selectedId,
      addMode,
      locations.length,
      moving,
      add,
      selectFromMap,
      hasIndex,
      concept.selected,
      concept.setSelected,
      concept.setDetailId,
      concept.setComparing,
    ],
  );
  const [places, setPlaces] = useState<Place[]>([]);
  const [placesUnavailable, setPlacesUnavailable] = useState(false);
  const searchable = useMemo<Place[]>(
    () => [
      ...locations.map((station) => ({
        ...station,
        kind: 'location' as const,
        tier: 0,
        locationId: station.id,
      })),
      ...places,
    ],
    [locations, places],
  );
  const loadPlaces = () => {
    setPlacesUnavailable(false);
    loadPlaceIndex(placeLabelsUrl()).then(
      (loaded) => {
        setPlaces(loaded);
        setPlacesUnavailable(false);
      },
      () => setPlacesUnavailable(true),
    );
  };
  const choosePlace = (place: Place) => {
    navigate((map) => map.flyTo(place.lng, place.lat, zoomFor(place)));
    setAddMode(false);
    if (place.locationId) {
      setSelectedId(place.locationId);
      setNotice(null);
      return;
    }
    const area = place.kind === 'zip' || place.kind === 'city' || place.kind === 'street';
    setNotice({
      text: `Showing ${place.name}.`,
      ...(!area && { place: { lng: place.lng, lat: place.lat } }),
    });
  };
  const activeBasemap = layers.basemap ? basemapId : 'none';
  const basemapText =
    basemapState.kind === 'ready'
      ? activeBasemap === 'none'
        ? 'No basemap selected.'
        : `${basemapById(activeBasemap).label} background map loaded.`
      : basemapState.kind === 'partial'
        ? 'Part of the background map did not load. You can still view your stops and walksheds.'
        : basemapState.kind === 'unavailable'
          ? 'The background map did not load. You can still view your stops and walksheds.'
          : 'Loading background map…';
  const noticePlace = notice?.place;
  const narrow = isNarrow();
  const showMapExit = narrow || !sidebarOpen || analysisTab !== 'stations';
  const shownNotice: { text: string; action?: { label: string; run: () => void } } | null = addMode
    ? {
        text: 'Click the map to add a stop.',
        ...(showMapExit ? { action: { label: 'Done Adding', run: () => setAddMode(false) } } : {}),
      }
    : notice && {
        text: notice.text,
        ...(notice.stops && notice.stops !== 'project' && undoChange(history) && !moving
          ? { action: { label: 'Undo', run: undo } }
          : noticePlace && locations.length < MAX_LOCATIONS && !moving
            ? {
                action: {
                  label: 'Add Stop Here',
                  run: () => add(noticePlace.lng, noticePlace.lat),
                },
              }
            : {}),
      };
  const mapStatusText = shownNotice?.text ?? basemapText;
  const tone = addMode
    ? 'mode'
    : notice
      ? notice.place
        ? 'info'
        : 'success'
      : basemapState.kind === 'unavailable'
        ? 'error'
        : basemapState.kind === 'partial'
          ? 'warning'
          : 'info';
  const networkTone = network.kind === 'error' ? 'error' : 'warning';
  const mapStatusHidden =
    (!shownNotice && basemapState.kind === 'ready') ||
    (!shownNotice &&
      dismissedMap?.state === basemapState &&
      (basemapState.kind !== 'partial' || dismissedMap.viewport === mapViewport));
  const sidebarToggleLabel = sidebarOpen ? 'Collapse Sidebar' : 'Expand Sidebar';
  const sidebarMax = Math.max(280, Math.min(540, Math.floor(viewport.width * 0.45)));
  const resultsStatus = concept.running
    ? 'Running Walkshed Index\u2026'
    : walkshed.panel.running
      ? 'Generating walksheds\u2026'
      : walkshed.panel.stale || concept.stale
        ? 'Out of date'
        : '';
  const mappedPalette = scorePalette(concept.mappedIndex);
  const mappedSubIndex = COMPARISON_SUB_INDICES.find(({ key }) => key === concept.mappedIndex);
  const selectedCount = resultsOpen ? concept.selected.length : 0;
  const extentLabel =
    !locations.length && analysisTab === 'stations'
      ? 'Reset to Statewide View'
      : 'Fit Map to Stops';
  const availableResultsHeight = Math.max(150, viewport.height - 288);
  const resultsMax = Math.min(
    availableResultsHeight,
    Math.max(150, Math.min(420, Math.floor(viewport.height * 0.5)), resultsHeight),
  );
  const panelProps = {
    ...walkshed.panel,
    onCancel: () => {
      network.dismissInitialProgress();
      walkshed.panel.onCancel();
    },
    canBuild: walkshed.panel.canBuild && !moving,
    buildBlockedReason: !locations.length
      ? 'Add at least one stop in Step 1.'
      : moving
        ? 'Save or cancel the stop move first.'
        : null,
    debug: {
      ...walkshed.panel.debug,
      canDownload:
        walkshed.panel.debug.canDownload &&
        !walkshed.panel.stale &&
        !walkshed.panel.running &&
        !moving,
    },
  };
  const currentWalksheds =
    readyIds.length > 0 &&
    panelProps.canBuild &&
    !panelProps.stale &&
    !panelProps.status.retry &&
    panelProps.status.kind !== 'error';
  const eligibleExportIds =
    moving || panelProps.running
      ? []
      : readyIds.filter((id) => !panelProps.debug.locations.find((row) => row.id === id)?.outdated);
  const bufferEligibleIds = moving ? [] : walkshed.bufferEligibleIds;
  const style = {
    ...mapColorProperties(),
    '--workspace-sidebar': `${Math.min(sidebarWidth, sidebarMax)}px`,
    '--sidebar-slide': `${SIDEBAR_SLIDE_MS}ms`,
    '--workspace-results': `${narrow ? resultsHeight : Math.min(resultsHeight, resultsMax)}px`,
    '--workspace-results-max': `${availableResultsHeight}px`,
  } as CSSProperties;
  const showAnalysisTab = (tab: AnalysisTab) => {
    setBoxSelecting(false);
    setSidebarOpen(true);
    setAnalysisTab(tab);
    if (tab !== 'stations') setAddMode(false);
    setMoving(null);
    sidebarRef.current?.querySelectorAll('.workflow-body').forEach((body) => {
      body.scrollTo({ top: 0 });
    });
    sidebarRef.current?.scrollTo({ top: 0 });
  };
  const stopEditing = {
    onZoomTo: (stop: Location) => controller.current?.flyTo(stop.lng, stop.lat, undefined, true),
    onRename: (id: string, name: string) => dispatch({ type: 'rename', id, name }),
    onRemove: (id: string) => {
      const stop = locations.find((item) => item.id === id);
      if (!stop) return;
      dispatch({ type: 'remove', id });
      setNotice({ text: `Deleted ${stopReference(stop)}.`, stops: 'single' });
    },
    onStartMove: (stop: Location) => {
      setBoxSelecting(false);
      setAddMode(false);
      setLayers((current) => ({ ...current, stations: true }));
      setMoving(stop);
    },
    onFinishMove: (save: boolean) => {
      if (save && moving)
        dispatch({ type: 'move', id: moving.id, lng: moving.lng, lat: moving.lat });
      setMoving(null);
    },
  };
  const revealAnalysisTab = (tab: AnalysisTab) => {
    showAnalysisTab(tab);
    requestAnimationFrame(() => {
      document.getElementById(`analysis-tab-${tab}`)?.focus();
    });
  };

  return (
    <div className="app workspace" style={style}>
      <a className="skip-link" href="#panel">
        Skip to Analysis Controls
      </a>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the header menu from any descendant. */}
      <header
        ref={header}
        className="app-header"
        onKeyDown={(event) => {
          // A dialog opened from the menu handles its own Escape.
          if (event.target instanceof Element && event.target.closest('dialog')) return;
          if (event.key === 'Escape' && headerMenu) {
            event.stopPropagation();
            setHeaderMenu(false);
            headerMenuTrigger.current?.focus();
          }
        }}
      >
        <div className="app-brand">
          <img
            className="brand-mark"
            src={`${import.meta.env.BASE_URL}cdot-logo.png`}
            alt="Colorado Department of Transportation"
            width={3044}
            height={667}
          />
          <div>
            <h1>First/Last Mile Walkshed Index</h1>
          </div>
        </div>
        <button
          ref={headerMenuTrigger}
          type="button"
          className="header-menu-trigger"
          aria-label="Menu"
          aria-expanded={headerMenu}
          aria-controls="header-menu"
          onClick={() => setHeaderMenu(!headerMenu)}
        >
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div className="header-menu" id="header-menu" data-open={headerMenu}>
          <div className="project-controls">
            <ProjectMenu
              dirty={dirty}
              rename={() => {
                projectInput.current?.focus();
                projectInput.current?.select();
              }}
              getProject={getProject}
              onSaved={() => setSavedFingerprint(fingerprint)}
              onStartOver={startOver}
              onOpen={openProject}
            >
              <input
                ref={projectInput}
                className="project-name"
                aria-label="Project Name"
                aria-describedby={dirty ? 'project-save-status' : undefined}
                placeholder="Untitled Project"
                title={projectName || 'Untitled Project'}
                maxLength={PROJECT_NAME_MAX_LENGTH}
                value={projectName}
                onChange={(event) => setProjectName(event.currentTarget.value)}
              />
            </ProjectMenu>
          </div>
          <nav aria-label="Guidance">
            <HeaderMenu
              label="Help & Resources"
              id="help-actions"
              items={[
                {
                  label: 'Getting Started',
                  detail: 'Add stops, create walksheds and run the index',
                  icon: 'start',
                  run: () => setHelpOpen('Getting Started'),
                },
                {
                  label: 'User Guide',
                  detail: 'Explore the prototype and its features',
                  icon: 'guide',
                  url: 'https://github.com/Felsburg-Holt-Ullevig/flm_walkshed_index/blob/main/docs/prototype-overview.md',
                },
                {
                  label: 'Methodology',
                  detail: 'Review the draft methods and limitations',
                  icon: 'method',
                  url: 'https://github.com/Felsburg-Holt-Ullevig/flm_walkshed_index/blob/main/docs/methodology.md',
                },
                {
                  label: 'Keyboard Shortcuts',
                  detail: 'Find shortcuts for editing and navigation',
                  icon: 'keys',
                  run: () => setHelpOpen('Keyboard Shortcuts'),
                },
                {
                  label: 'About This Tool',
                  detail: 'Check the version and data sources',
                  icon: 'about',
                  run: () => setHelpOpen('About This Tool'),
                },
              ]}
            >
              <HeaderIcon name="help" />
              Help &amp; Resources
            </HeaderMenu>
          </nav>
        </div>
      </header>
      <div className="workflow-bar">
        <div className="analysis-tabs" role="tablist" aria-label="Analysis steps">
          {analysisTabs.map(({ id, label }, index) => (
            <button
              type="button"
              role="tab"
              key={id}
              id={`analysis-tab-${id}`}
              aria-controls={`analysis-panel-${id}`}
              aria-selected={analysisTab === id}
              tabIndex={analysisTab === id ? 0 : -1}
              onClick={() => {
                showAnalysisTab(id);
                if (narrow) {
                  requestAnimationFrame(() => {
                    sidebarRef.current?.scrollIntoView({ block: 'start' });
                  });
                }
              }}
              onKeyDown={(event) => {
                const targets: Record<string, number | undefined> = {
                  ArrowLeft: (index + analysisTabs.length - 1) % analysisTabs.length,
                  ArrowRight: (index + 1) % analysisTabs.length,
                  Home: 0,
                  End: analysisTabs.length - 1,
                };
                const target = targets[event.key];
                if (target === undefined) return;
                event.preventDefault();
                const tab = analysisTabs[target];
                if (tab) revealAnalysisTab(tab.id);
              }}
            >
              <span className="analysis-tab-number">{index + 1}</span>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
      {!noticeDismissed && (
        <div className="narrow-guidance" role="note">
          <span>
            This tool is designed for larger screens. You can still review and edit stops here.
          </span>
          <button
            type="button"
            className="message-dismiss"
            aria-label="Dismiss Notice"
            onClick={() => {
              try {
                sessionStorage.setItem(NARROW_NOTICE_DISMISSED, 'true');
              } catch {
                /* Keep the dismissal for this visit. */
              }
              setNoticeDismissed(true);
              headerMenuTrigger.current?.focus();
            }}
          />
        </div>
      )}
      <main className="app-body">
        <aside
          id="panel"
          ref={sidebarRef}
          className="panel"
          aria-label="Stop and analysis controls"
          tabIndex={-1}
        >
          <button
            type="button"
            className="sidebar-toggle"
            aria-expanded={sidebarOpen}
            aria-controls="sidebar-content"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label={
              !sidebarOpen && !narrow ? 'Show Panel (Expand Sidebar)' : sidebarToggleLabel
            }
            title={sidebarToggleLabel}
          >
            {!sidebarOpen && !narrow && <span className="sidebar-toggle-label">Show Panel</span>}
            {sidebarOpen ? '‹' : '›'}
          </button>
          <div id="sidebar-content" hidden={!sidebarOpen} inert={!sidebarOpen}>
            <div
              id="analysis-panel-stations"
              role="tabpanel"
              aria-labelledby="analysis-tab-stations"
              hidden={analysisTab !== 'stations'}
            >
              <div className="workflow-body">
                <StationInputs
                  key={exampleRevision}
                  locations={locations}
                  checkedIds={concept.selected}
                  selectedId={selectedId}
                  addMode={addMode}
                  moving={moving}
                  onToggleAddMode={() => {
                    setBoxSelecting(false);
                    setLayers((current) => ({ ...current, stations: true }));
                    setAddMode(!addMode);
                    if (!addMode && isNarrow())
                      document.querySelector('.map-area')?.scrollIntoView({ block: 'nearest' });
                  }}
                  onImport={(stations, mode, fileName) => {
                    dispatch({ type: 'import', locations: stations, mode });
                    if (mode === 'replace') {
                      walkshed.panel.onClear();
                      concept.reset();
                    }
                    setSelectedId(null);
                    setAddMode(false);
                    setMoving(null);
                    setLayers((current) => ({ ...current, stations: true }));
                    navigate((map) =>
                      map.fitLocations(mode === 'append' ? [...locations, ...stations] : stations),
                    );
                    setNotice({
                      text: `${mode === 'replace' && locations.length ? 'Replaced stops with' : 'Added'} ${stopCount(stations.length)} from ${fileName}.`,
                      stops: 'bulk',
                    });
                  }}
                  onSelect={selectStation}
                  {...stopEditing}
                  onUndo={undo}
                  onRedo={redo}
                  undoChange={undoChange(history)}
                  redoChange={redoChange(history)}
                  storageAvailable={storageAvailable}
                  onClear={() => {
                    const count = locations.length;
                    clearStopAnalysis();
                    dispatch({ type: 'clear' });
                    setNotice({ text: `Cleared ${stopCount(count)}.`, stops: 'bulk' });
                  }}
                />
                <details className="workflow-disclosure examples-footer">
                  <summary>
                    Example Stops <small>Beta</small>
                  </summary>
                  <TestStationInputs
                    locations={locations}
                    moving={!!moving}
                    onReplace={(stations, presetIds, walkMinutes) => {
                      dispatch({ type: 'replace-test-stations', locations: stations, presetIds });
                      walkshed.panel.onMinutesText(String(walkMinutes));
                      setExampleRevision((revision) => revision + 1);
                      setSelectedId(null);
                      setAddMode(false);
                      setLayers((current) => ({ ...current, stations: true }));
                      navigate((map) => map.fitLocations(stations));
                    }}
                  />
                </details>
              </div>
              {locations.length > 0 && !moving && (
                <div className="workflow-footer">
                  <NextStep
                    label="Walkshed Settings"
                    onClick={() => revealAnalysisTab('walksheds')}
                  />
                </div>
              )}
            </div>
            <div
              id="analysis-panel-walksheds"
              role="tabpanel"
              aria-labelledby="analysis-tab-walksheds"
              hidden={analysisTab !== 'walksheds'}
            >
              <div className="workflow-body">
                <WalkshedPanel
                  {...panelProps}
                  stopEditor={
                    analysisTab === 'walksheds' &&
                    locations.length > 0 && (
                      <details className="workflow-disclosure">
                        <summary>Edit Stops</summary>
                        <StationInputs
                          editOnly
                          locations={locations}
                          checkedIds={concept.selected}
                          selectedId={selectedId}
                          moving={moving}
                          onSelect={selectStation}
                          {...stopEditing}
                        />
                      </details>
                    )
                  }
                  networkStatus={
                    <NetworkDisplayStatus network={network} generating={walkshed.panel.running} />
                  }
                  bufferAction={{ ids: bufferEligibleIds, open: setBufferId }}
                />

                {panelProps.hasResults && !panelProps.running && (
                  <div className="walkshed-completion">
                    {currentWalksheds && (
                      <span role="status">
                        {readyIds.length === locations.length
                          ? `\u2713 ${readyIds.length} ${readyIds.length === 1 ? 'walkshed' : 'walksheds'} ready`
                          : `Walksheds for ${readyIds.length} of ${locations.length} stops`}
                      </span>
                    )}
                    <button type="button" onClick={panelProps.onClear}>
                      Clear Walksheds
                    </button>
                  </div>
                )}
              </div>
              <div className="workflow-footer">
                {currentWalksheds ? (
                  <NextStep label="Index Analysis" onClick={() => revealAnalysisTab('index')} />
                ) : (
                  <WalkshedAction {...panelProps} />
                )}
              </div>
            </div>
            <div
              id="analysis-panel-index"
              role="tabpanel"
              aria-labelledby="analysis-tab-index"
              hidden={analysisTab !== 'index'}
            >
              <div className="step-content workflow-body">
                <p className="hint">
                  {readyIds.length} {readyIds.length === 1 ? 'walkshed' : 'walksheds'}
                  {sampleIndex && ' – Sample scores'}
                </p>
                {indexBlockedReason && (
                  <p id="index-run-guidance" className="hint">
                    {indexBlockedReason}
                  </p>
                )}
                {!sampleIndex && (
                  <button type="button" onClick={() => setSampleIndex(true)}>
                    Enable Sample Scores
                  </button>
                )}
                {concept.running && (
                  <p role="status">
                    Running Walkshed Index…{' '}
                    <button type="button" onClick={concept.cancel}>
                      Cancel Index
                    </button>
                  </p>
                )}
                <TransitInputs state={concept} locations={locations} />
              </div>
              <div className="workflow-footer">
                {' '}
                <button
                  type="button"
                  className="primary"
                  disabled={!canRunIndex}
                  aria-describedby={indexBlockedReason ? 'index-run-guidance' : undefined}
                  onClick={() => {
                    if (!canRunIndex) return;
                    if (!hasIndex) setResultsOpen(true);
                    void concept.run();
                  }}
                >
                  {concept.index ? 'Update Walkshed Index' : 'Run Walkshed Index'}
                </button>
              </div>
            </div>
          </div>
          <div className="developer-footer" hidden={!sidebarOpen} inert={!sidebarOpen}>
            <DeveloperSettings
              {...panelProps}
              sampleIndex={sampleIndex}
              onSampleIndex={setSampleIndex}
            />
          </div>
        </aside>
        {sidebarOpen && (
          <ResizeHandle
            axis="sidebar"
            controls="panel"
            min={280}
            max={sidebarMax}
            value={Math.min(sidebarWidth, sidebarMax)}
            onChange={setSidebarWidth}
            onReset={() => setSidebarWidth(Math.min(DEFAULT_SIDEBAR_WIDTH, sidebarMax))}
          />
        )}
        <div className="map-and-results">
          <div
            className="map-area"
            onPointerDown={(event) => {
              if (
                event.pointerType !== 'mouse' ||
                event.button !== 1 ||
                !(event.target instanceof Element) ||
                !event.target.matches('.maplibregl-canvas, .station-selection-box')
              )
                return;
              // Capture above both surfaces so the gesture works in every map mode.
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              middlePan.current = {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
              };
            }}
            onPointerMove={(event) => {
              const drag = middlePan.current;
              if (drag?.pointerId !== event.pointerId) return;
              if (!(event.buttons & 4)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
                return;
              }
              const x = drag.x - event.clientX;
              const y = drag.y - event.clientY;
              drag.x = event.clientX;
              drag.y = event.clientY;
              if (x || y) controller.current?.panBy(x, y, event.nativeEvent);
            }}
            onLostPointerCapture={(event) => {
              if (middlePan.current?.pointerId === event.pointerId) middlePan.current = null;
            }}
            data-basemap={activeBasemap}
            data-basemap-state={basemapState.kind}
            data-stations-visible={layers.stations}
            data-walksheds-visible={layers.walksheds}
            data-walkshed-state={walkshed.state}
            data-walkshed-count={walkshed.fillCount}
            data-walkshed-streets={walkshed.streetCount}
            data-walkshed-downloaded={walkshed.downloadedCount}
            data-network-state={network.kind}
            data-network-count={network.collection?.features.length ?? 0}
          >
            <Suspense fallback={<p className="map-loading">Loading map…</p>}>
              <MapView
                basemapAttempt={basemapAttempt}
                basemapId={activeBasemap}
                labels={labels}
                overlays={overlays}
                networkCollection={network.collection}
                onControllerReady={mapReady}
                onBasemapState={setBasemapState}
                onViewport={setMapViewport}
                onNavigation={network.dismissInitialProgress}
                locations={interaction}
                controller={controller}
                inspect={
                  walkshed.inspect
                    ? { layers: WALKSHED_INSPECT_LAYER_IDS, onPick: walkshed.inspect }
                    : undefined
                }
              />
            </Suspense>
            {boxSelecting && (
              <StationSelectionBox
                onWheel={zoomWithWheel}
                onFinish={(box) => {
                  setBoxSelecting(false);
                  if (!box) return;
                  const ids = locations
                    .filter(({ lng, lat }) => {
                      const pt = controller.current?.projectStation(lng, lat);
                      return (
                        pt &&
                        pt.x >= box.left &&
                        pt.x <= box.left + box.width &&
                        pt.y >= box.top &&
                        pt.y <= box.top + box.height
                      );
                    })
                    .map((station) => station.id);
                  if (!ids.length) return;
                  setSelectedId(null);
                  concept.setDetailId(null);
                  concept.setSelected((current) => [...new Set([...current, ...ids])]);
                  if (hasIndex) setResultsOpen(true);
                }}
              />
            )}
            <fieldset className="zoom-controls" aria-label="Map zoom and extent">
              <button
                type="button"
                aria-label={extentLabel}
                title={extentLabel}
                disabled={!locations.length && analysisTab !== 'stations'}
                onClick={() => {
                  network.dismissInitialProgress();
                  controller.current?.fitLocations(locations);
                }}
              >
                <svg
                  aria-hidden="true"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15" />
                  <circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Zoom In"
                onClick={() => {
                  network.dismissInitialProgress();
                  controller.current?.zoomIn();
                }}
              >
                +
              </button>
              <button
                type="button"
                aria-label="Zoom Out"
                onClick={() => {
                  network.dismissInitialProgress();
                  controller.current?.zoomOut();
                }}
              >
                −
              </button>
            </fieldset>
            <div className="map-pointer-tools">
              <div className="station-selection-tools">
                <button
                  type="button"
                  aria-label="Pan"
                  title="Pan"
                  aria-pressed={!boxSelecting && !addMode}
                  onClick={() => {
                    setAddMode(false);
                    setBoxSelecting(false);
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  >
                    <path d="M6.5 13V5.5a1.6 1.6 0 0 1 3.2 0V11 3.6a1.6 1.6 0 0 1 3.2 0V11 4.6a1.6 1.6 0 0 1 3.2 0V12 7.4a1.6 1.6 0 0 1 3.2 0V15c0 4-2.8 7-7 7-2.7 0-4.6-1.1-6.1-3.3l-3.6-5.4c-1.2-1.9 1.2-3.5 2.6-2Z" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Select Multiple"
                  title={
                    !locations.length
                      ? 'Add stops to select'
                      : moving
                        ? 'Finish moving the stop to select'
                        : 'Select Multiple'
                  }
                  aria-pressed={boxSelecting}
                  disabled={!locations.length || !!moving}
                  onClick={() => {
                    setAddMode(false);
                    setLayersOpen(false);
                    setBoxSelecting(!boxSelecting);
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  >
                    <path d="M10 18H3V3H18V10" strokeDasharray="3 2" />
                    <path
                      d="M11 10L22 15L17 16.5L20.5 21L18.5 22.5L15 18L13 22Z"
                      fill="currentColor"
                      strokeWidth="1"
                    />
                  </svg>
                </button>
              </div>
              {(!hasIndex || !resultsOpen) && concept.selected.length > 0 && !boxSelecting && (
                <button
                  type="button"
                  className="map-selection-count"
                  aria-label="Clear Selection"
                  title="Clear Selection"
                  onClick={() => {
                    concept.setSelected([]);
                    concept.setComparing(false);
                    setSelectedId(null);
                    concept.setDetailId(null);
                  }}
                >
                  {concept.selected.length} selected ×
                </button>
              )}
            </div>
            <div className="map-search">
              <PlaceSearch
                key={projectRevision}
                places={searchable}
                unavailable={placesUnavailable}
                onFocus={loadPlaces}
                onChoose={choosePlace}
              />
            </div>
            <div className="workspace-map-controls">
              <section className="workspace-legend" aria-label="Legend">
                <h2>
                  <button
                    type="button"
                    className="legend-toggle"
                    aria-expanded={legendOpen}
                    aria-controls="legend-items"
                    onClick={() => setLegendOpen(!legendOpen)}
                  >
                    Legend
                  </button>
                </h2>
                <div id="legend-items" hidden={!legendOpen}>
                  {concept.index && (
                    <>
                      <p className="results-kind">
                        Walkshed Index Score
                        {mappedSubIndex && ` \u00b7 ${mappedSubIndex.label}`}
                        {concept.stale ? ' \u00b7 Out of date' : ''}
                      </p>
                      <div className="score-ramp">
                        {mappedPalette.map((color, index) => (
                          <div key={color}>
                            <span className="score-swatch" style={{ background: color }} />
                            <small>
                              {`${index * SCORE_BAND_SIZE}\u2013${index === mappedPalette.length - 1 ? 100 : (index + 1) * SCORE_BAND_SIZE - 1}`}
                            </small>
                          </div>
                        ))}
                      </div>
                      {concept.mappedIndex !== 'overall' && (
                        <button type="button" onClick={() => concept.setMappedIndex('overall')}>
                          Return to Overall Index
                        </button>
                      )}
                    </>
                  )}
                  {walkshed.fill.some(
                    (f) => f.properties.geometryType === 'illustrative-buffer',
                  ) && <p>Dashed: illustrative circular buffer</p>}
                  <p>
                    <span className="legend-station" />
                    Stop
                  </p>
                  <p>
                    <span className="legend-walkshed" aria-hidden="true" />
                    Walkshed
                  </p>
                  {layers.network && walkshed.panel.sourceUrl && (
                    <p>
                      <span className="legend-network" aria-hidden="true" />
                      Pedestrian Network{network.kind === 'limited' && ' (partial coverage)'}
                      {network.kind === 'paused' && ' (hidden in this view)'}
                    </p>
                  )}
                  {layers.basemap && basemapId === 'oit-vector-walking' && (
                    <p>
                      <span
                        className="legend-trail"
                        style={{ background: MUTED_TRAIL_COLOR }}
                        aria-hidden="true"
                      />
                      Trails
                    </p>
                  )}
                </div>
              </section>
              <button
                ref={layersTrigger}
                type="button"
                aria-expanded={layersOpen}
                aria-controls="workspace-layers"
                onClick={() => setLayersOpen(!layersOpen)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && layersOpen) {
                    event.stopPropagation();
                    setLayersOpen(false);
                  }
                }}
              >
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                >
                  <path d="M12 2 2 7l10 5 10-5Z" />
                  <path d="m2 12 10 5 10-5" />
                  <path d="m2 17 10 5 10-5" />
                </svg>{' '}
                Layers <span aria-hidden="true">{layersOpen ? '▴' : '▾'}</span>
              </button>
              {layersOpen && (
                <fieldset
                  ref={layersList}
                  popover="manual"
                  className="workspace-layers"
                  aria-label="Map layers"
                  id="workspace-layers"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.stopPropagation();
                      setLayersOpen(false);
                      layersTrigger.current?.focus();
                    }
                  }}
                >
                  {(['basemap', 'stations', 'walksheds'] as const).map((layer) => (
                    <label className="check" key={layer}>
                      <input
                        type="checkbox"
                        checked={layers[layer]}
                        onChange={(event) =>
                          setLayers({ ...layers, [layer]: event.currentTarget.checked })
                        }
                      />
                      {layer === 'basemap'
                        ? 'Basemap'
                        : layer === 'stations'
                          ? 'Stops'
                          : 'Walksheds'}
                    </label>
                  ))}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={layers.network}
                      disabled={!walkshed.panel.sourceUrl}
                      onChange={(event) =>
                        setLayers({ ...layers, network: event.currentTarget.checked })
                      }
                    />
                    Pedestrian Network
                  </label>
                  {network.kind === 'limited' && (
                    <p className="hint">Some surrounding streets are unavailable in this view.</p>
                  )}
                  {network.kind === 'paused' && (
                    <p className="hint">
                      Street detail is hidden in this view. It returns automatically when available.
                    </p>
                  )}
                  {!walkshed.panel.sourceUrl && (
                    <p className="hint">Street detail is unavailable for this map.</p>
                  )}
                  <hr />
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={labels === 'walkshed'}
                      onChange={(event) => chooseLabels(event.currentTarget.checked)}
                    />
                    Simplified Basemap Labels
                  </label>
                </fieldset>
              )}
            </div>{' '}
            <div className="map-feedback">
              {
                <div
                  ref={noticeElement}
                  className={`map-status${mapStatusHidden ? ' visually-hidden' : ''}`}
                  data-tone={tone}
                  role="status"
                >
                  <MessageIcon tone={tone} />
                  <span>
                    {mapStatusText}
                    {addMode && !showMapExit && (
                      <>
                        {' '}
                        Press <kbd>Esc</kbd> to finish.
                      </>
                    )}
                  </span>
                  {!shownNotice &&
                    !mapStatusHidden &&
                    (basemapState.kind === 'unavailable' || basemapState.kind === 'partial') && (
                      <button
                        type="button"
                        className="notice-action"
                        onClick={() => setBasemapAttempt((attempt) => attempt + 1)}
                      >
                        Retry Map
                      </button>
                    )}
                  {shownNotice?.action && (
                    <button
                      type="button"
                      className="notice-action"
                      onClick={shownNotice.action.run}
                    >
                      {shownNotice.action.label}
                    </button>
                  )}
                  {!mapStatusHidden && !addMode && (
                    <DismissMessage
                      text={mapStatusText}
                      onDismiss={() => {
                        if (shownNotice) setNotice(null);
                        else setDismissedMap({ state: basemapState, viewport: mapViewport });
                      }}
                    />
                  )}
                </div>
              }
              {layers.network &&
                walkshed.panel.hasResults &&
                walkshed.panel.sourceUrl &&
                network.kind !== 'loading' &&
                network.message &&
                dismissedNetwork !== network.notice && (
                  <p
                    className="network-display-status"
                    role="status"
                    data-kind={network.kind}
                    data-tone={networkTone}
                  >
                    <MessageIcon tone={networkTone} />
                    <span>{network.message}</span>
                    {network.kind === 'error' && (
                      <button type="button" onClick={network.retry}>
                        Retry Loading Streets
                      </button>
                    )}
                    <DismissMessage
                      text={network.message}
                      onDismiss={() => setDismissedNetwork(network.notice)}
                    />
                  </p>
                )}
              {!panelProps.stale && concept.stale && (
                <div className="stale-banner" data-tone="warning">
                  <MessageIcon tone="warning" />
                  <strong>Index results are out of date.</strong>
                  <button type="button" onClick={() => revealAnalysisTab('index')}>
                    Go to Index Analysis
                  </button>
                </div>
              )}
              {moving && (
                <div className="move-map-banner" data-tone="mode">
                  <MessageIcon tone="mode" />
                  <span>Moving {moving.name} · Save or cancel the move in the stop list.</span>
                </div>
              )}
              {walkshed.inspection && walkshed.inspectionContext && (
                <StreetInspector
                  key={walkshed.inspection.fsId}
                  inspection={walkshed.inspection}
                  context={walkshed.inspectionContext}
                  onClose={walkshed.closeInspection}
                />
              )}
            </div>
          </div>
          {hasIndex && (
            <section className="workspace-results" aria-labelledby="results-heading">
              {/* Dragging a closed drawer upward opens it; dragging it down closes it. */}
              <ResizeHandle
                axis="results"
                controls="geometry-results"
                min={150}
                max={availableResultsHeight}
                value={resultsOpen ? Math.min(resultsHeight, availableResultsHeight) : 0}
                onReset={() => {
                  if (concept.detailId) setDetailResized(true);
                  setResultsHeight(Math.min(DEFAULT_RESULTS_HEIGHT, resultsMax));
                  setResultsOpen(true);
                }}
                onChange={(height, startHeight) => {
                  // A pointer drag follows the pointer at any height; onEnd settles it.
                  if (startHeight !== undefined) {
                    if (concept.detailId) setDetailResized(true);
                    if (!resultsOpen && height > 0) setResultsOpen(true);
                    setResultsHeight(height);
                    return;
                  }
                  if (concept.detailId) setDetailResized(true);
                  setResultsHeight(height);
                }}
                onEnd={(height, startHeight) => {
                  if (height >= 100) {
                    setResultsHeight(Math.max(150, height));
                    return;
                  }
                  const wasOpen = startHeight > 0;
                  setResultsHeight(
                    wasOpen
                      ? Math.max(150, startHeight)
                      : Math.min(DEFAULT_RESULTS_HEIGHT, resultsMax),
                  );
                  setResultsOpen(false);
                  if (wasOpen) requestAnimationFrame(() => resultsToggle.current?.focus());
                }}
              />
              <header>
                <h2 id="results-heading">
                  <button
                    type="button"
                    aria-expanded={resultsOpen}
                    aria-controls="geometry-results"
                    ref={resultsToggle}
                    onClick={() => setResultsOpen(!resultsOpen)}
                  >
                    <span aria-hidden="true">{resultsOpen ? '\u25be' : '\u25b8'}</span> Walkshed
                    Index Results Table
                  </button>
                </h2>
                <div className="results-meta" hidden={!selectedCount && !resultsStatus}>
                  {selectedCount > 0 && (
                    <span className="results-selection-count">
                      <span role="status">{selectedCount} selected</span>
                      <button
                        type="button"
                        className="clear-selection"
                        aria-label="Clear Selection"
                        title="Clear Selection"
                        onClick={() => {
                          setBoxSelecting(false);
                          setSelectedId(null);
                          concept.setSelected([]);
                          concept.setComparing(false);
                          concept.setDetailId(null);
                        }}
                      >
                        ×
                      </button>
                      {(selectedCount >= 2 || concept.comparing) && !concept.detailId && (
                        <>
                          {' '}
                          (
                          <button
                            type="button"
                            className="compare-selected"
                            onClick={() => {
                              setSelectedId(null);
                              concept.setComparing(!concept.comparing);
                            }}
                          >
                            {concept.comparing ? 'Show All' : 'Compare Selected'}
                          </button>
                          )
                        </>
                      )}
                    </span>
                  )}
                  {resultsStatus && <span role="status">{resultsStatus}</span>}
                </div>
                {resultsOpen && (
                  <div className="results-actions">
                    <label className="score-selector">
                      Display Walksheds By
                      <select
                        value={concept.mappedIndex}
                        onChange={(event) => concept.setMappedIndex(event.currentTarget.value)}
                      >
                        <option value="overall">Overall Walkshed Index</option>
                        {COMPARISON_SUB_INDICES.map(({ key, label }) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="export-results"
                      onClick={() => setExportOpen(true)}
                      disabled={!walkshed.savedRun || walkshed.panel.running}
                    >
                      Export Results
                    </button>
                  </div>
                )}
              </header>
              <div
                ref={resultsContent}
                id="geometry-results"
                data-auto-size={!!concept.detailId && !detailResized}
                hidden={!resultsOpen}
              >
                {walkshed.panel.hasResults || walkshed.panel.running ? (
                  <ResultsPanel
                    locations={locations}
                    state={concept}
                    selectedId={selectedId}
                    onBuffer={setBufferId}
                    bufferEligibleIds={bufferEligibleIds}
                    run={walkshed.savedRun}
                    running={walkshed.panel.running}
                    statuses={walkshed.panel.debug.locations}
                    onInspect={selectStation}
                    onSelectionChange={(ids) => {
                      setSelectedId(null);
                      if (!ids.length) concept.setComparing(false);
                      concept.setSelected(ids);
                    }}
                    onHighlight={(station) => {
                      setSelectedId(station.id);
                      controller.current?.revealLocation(station.lng, station.lat);
                    }}
                    onBackToComparison={() => {
                      const height = resultsContent.current?.offsetHeight;
                      if (height) setResultsHeight(Math.max(150, height));
                      concept.setDetailId(null);
                    }}
                  />
                ) : (
                  <p className="empty-state">No walksheds yet.</p>
                )}
              </div>
            </section>
          )}
        </div>
      </main>
      {helpOpen && (
        <Modal title={helpOpen} onClose={() => setHelpOpen(null)}>
          {helpOpen === 'Getting Started' && (
            <>
              <ol>
                <li>
                  Add stops on the map or by uploading a file. Use search to find places and stops.
                </li>
                <li>
                  {panelProps.sourceUrl
                    ? 'A pedestrian network is connected. View or change its source in Developer Settings in the sidebar.'
                    : 'For network-based geometry, connect a street layer in Developer Settings in the sidebar. Without a configured layer, the concept uses explicitly illustrative shapes.'}
                </li>
                <li>Choose a walking time and select Create Walksheds.</li>
                <li>
                  Review geometry on the map and use Export Results or Download Walksheds (GeoJSON)
                  to download it. Run the index to open the results panel.
                </li>
              </ol>
              <p>
                Choose Save to download a project file to your device. To resume work, choose Open
                from the dropdown beside the project name.
              </p>
            </>
          )}{' '}
          {helpOpen === 'Keyboard Shortcuts' && (
            <>
              <table className="help-shortcuts">
                <caption className="visually-hidden">Keyboard shortcuts</caption>
                <tbody>
                  <tr>
                    <th scope="row">Esc</th>
                    <td>Stop adding stops, cancel a move, or close a menu or dialog</td>
                  </tr>
                  <tr>
                    <th scope="row">Ctrl+Z (⌘Z on Mac)</th>
                    <td>Undo a stop change</td>
                  </tr>
                  <tr>
                    <th scope="row">Ctrl+Shift+Z or Ctrl+Y (⇧⌘Z on Mac)</th>
                    <td>Redo</td>
                  </tr>
                  <tr>
                    <th scope="row">Arrow Keys, Home, End</th>
                    <td>Resize a focused panel separator; Home and End choose its limits</td>
                  </tr>
                </tbody>
              </table>
              <p>Upload File and Rename work without the map.</p>
            </>
          )}{' '}
          {helpOpen === 'About This Tool' && (
            <>
              {' '}
              <h3>Concept Data</h3>
              <p>
                Uploads and local project files work in this concept. With a configured street
                source, generation uses the experimental network engine; otherwise shapes are
                illustrative. Index values are generated samples for interface review. Time/distance
                and crossing controls use provisional prototype ranges. Saving downloads a JSON
                file; no account or server-side project storage is used. Street requests send
                analysis-area rectangles to the configured server.
              </p>
              <p>Build {__APP_COMMIT__}</p>
              <p>
                This product includes color specifications and designs developed by Cynthia Brewer (
                <a href="https://colorbrewer.org/">colorbrewer.org</a>).{' '}
                <a href={`${import.meta.env.BASE_URL}colorbrewer-license.txt`}>Palette license</a>
              </p>
            </>
          )}{' '}
        </Modal>
      )}
      {exportOpen && (
        <ExportResults
          getProject={getProject}
          selected={concept.selected}
          eligibleIds={eligibleExportIds}
          indexEligible={
            hasIndex && !concept.stale && !concept.running && !walkshed.panel.running && !moving
          }
          onClose={() => setExportOpen(false)}
        />
      )}
      {bufferId && (
        <Modal title="Generate Circular Buffer" onClose={() => setBufferId(null)}>
          <p>
            This illustrative straight-line buffer does not account for network connectivity or
            barriers. The concept uses distance, or time × walking speed, without crossing delay.
            Final radius and scoring eligibility require methodology approval.
          </p>
          <div className="button-row">
            <button
              type="button"
              disabled={!bufferEligibleIds.includes(bufferId)}
              onClick={() => {
                walkshed.buffer(bufferId);
                setBufferId(null);
              }}
            >
              Generate Illustrative Buffer
            </button>
            <button type="button" onClick={() => setBufferId(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
