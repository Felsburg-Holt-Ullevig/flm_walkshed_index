import type { Feature, LineString } from 'geojson';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { basemapMeasurement, onBasemapMeasurement } from '../../adapters/basemaps/usage';
import { LAYER_ADDRESS_ERROR, parseLayerUrl } from '../../adapters/featureserver/layer';
import {
  loadWalkshedSource,
  saveWalkshedSource,
} from '../../adapters/storage/walkshed-source-store';
import { createWalkshedClient, type WalkshedClient } from '../../application/walkshed/client';
import type {
  BuildReply,
  BuildRequest,
  FillFeature,
  LineFeature,
  SavedWalkshed,
} from '../../application/walkshed/protocol';
import type { Location } from '../../domain/locations';
import { geometryInputs, type WorkspaceSettings } from '../../domain/walkshed/input-mode';
import { resultView } from '../../domain/walkshed/results';
import {
  activeBudgets,
  DEFAULT_CROSSING_SEC,
  DEFAULT_DISTANCE_MILES,
  locationSignature,
  MAX_DISTANCE_MILES,
  MIN_DISTANCE_MILES,
  parseCrossingSeconds,
  parseDistance,
  parseMinutes,
  parseSpeed,
  reachKm,
  type SignatureInput,
  WALKSHED_DEFAULTS,
} from '../../domain/walkshed/settings';
import type { MapController } from '../map/MapView';
import { AUTO_UPDATE_DELAY_MS, SAMPLE_BUILD_DELAY_MS } from '../timing';
import type { DebugRunTiming, SourceFormError } from './DeveloperSettings';
import { basemapUsageLine, dataText, sessionUsageLine } from './data-size';
import { illustrativeReply } from './illustrative-run';
import type { Inspection, InspectionContext } from './StreetInspector';
import type { DebugLocationRow, WalkshedPanelProps } from './WalkshedPanel';

type OkReply = Extract<BuildReply, { ok: true }>;
export function buildFailure(error: string, repeated: boolean): WalkshedPanelProps['status'] {
  if (error.endsWith('the area is too large.')) {
    return {
      kind: 'error',
      text: 'This area has too many streets to process. Try a shorter walk time or distance. If that still fails, choose a different stop location.',
    };
  }
  const temporary =
    /could not reach|browser could not complete|timed out|HTTP (408|429|5\d\d)|server error (429|5\d\d)/i.test(
      error,
    );
  return {
    kind: 'error',
    retry: true,
    report: !temporary || repeated,
    text: temporary
      ? 'The street service is unavailable. Your stops and previous results are still available.'
      : 'Walksheds could not be created. Your stops and previous results are still available.',
  };
}

export type WalkshedState = 'idle' | 'running' | 'done' | 'error';

type Run = SavedWalkshed;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
function runTiming(totalMs: number, reply: OkReply): DebugRunTiming {
  const { timings, streets } = reply;
  return {
    total: seconds(totalMs),
    streets: streets.reused ? 'Streets already loaded' : seconds(timings.streetsMs),
    cachedSquares: streets.reused
      ? null
      : `${streets.squaresReady} of ${streets.squaresTotal} squares already downloaded`,
    network: seconds(timings.networkMs),
    walksheds: seconds(timings.walkshedsMs),
    drawing: seconds(Math.max(0, totalMs - timings.workerMs)),
  };
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function downloadFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/geo+json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Walkshed state for the page: street source, inputs, builds in the worker, the shown and
 * stale results, timing and debug details. Call from the component that renders MapView so
 * this hook's effects run after the map's overlay effect.
 */
/** Stands in for the analysis key until a cancelled run's reverted settings render. */
const CANCEL_MARKER = 'cancelled';

export function useWalkshed(
  locations: readonly Location[],
  controller: RefObject<MapController | null>,
) {
  const clientRef = useRef<WalkshedClient | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(
    () => __LOCAL_WALKSHED_SOURCE__ ?? loadWalkshedSource() ?? __PUBLIC_WALKSHED_SOURCE__,
  );
  const sourceToken = useRef<string | undefined>(undefined);
  const sourceCheckSequence = useRef(0);
  const [sourceCheck, setSourceCheck] = useState<WalkshedPanelProps['sourceCheck']>({
    state: 'idle',
    text: '',
  });
  const [minutesText, setMinutesText] = useState(String(WALKSHED_DEFAULTS.visibleMinutes));
  const [speedText, setSpeedText] = useState(String(WALKSHED_DEFAULTS.walkSpeedMph));
  const [validMinutes, setValidMinutes] = useState<number>(WALKSHED_DEFAULTS.visibleMinutes);
  const [validSpeed, setValidSpeed] = useState<number>(WALKSHED_DEFAULTS.walkSpeedMph);
  const [mode, setMode] = useState<'time' | 'distance'>('time');
  const [distanceText, setDistanceText] = useState(String(DEFAULT_DISTANCE_MILES));
  const [distanceMiles, setDistanceMiles] = useState(DEFAULT_DISTANCE_MILES);
  const [crossingText, setCrossingText] = useState(String(DEFAULT_CROSSING_SEC));
  const [crossingSeconds, setCrossingSeconds] = useState(DEFAULT_CROSSING_SEC);

  const settings = useMemo<WorkspaceSettings>(
    () => ({
      mode,
      minutes: validMinutes,
      distanceMiles,
      speedMph: validSpeed,
      crossingSeconds,
      autoUpdate: true,
    }),
    [mode, validMinutes, distanceMiles, validSpeed, crossingSeconds],
  );
  const budget = useMemo(() => geometryInputs(settings), [settings]);
  const distanceError =
    parseDistance(distanceText) === null
      ? `Enter a distance from ${MIN_DISTANCE_MILES} to ${MAX_DISTANCE_MILES} miles.`
      : null;
  const crossing = parseCrossingSeconds(crossingText);
  const crossingError = crossing.ok ? null : crossing.error;
  const sourceForResults = useRef<string | null>(null);
  const restored = useRef(false);
  const buildingKey = useRef('');
  /**
   * Analysis inputs at the last Cancel: automatic updates wait until stops or settings change
   * again. Cancel stores a marker, replaced by the key once its reverted settings render.
   */
  const autoPausedFor = useRef<string | null>(null);
  const minutes = parseMinutes(minutesText);
  const speed = parseSpeed(speedText);
  const [running, setRunning] = useState(false);
  const latestRun = useRef(0);
  const [run, setRun] = useState<Run | null>(null);
  const [fill, setFill] = useState<FillFeature[]>([]);
  const [fillIds, setFillIds] = useState<string[]>([]);
  const shownFill = useMemo(() => {
    const currentIds = new Set(locations.map(({ id }) => id));
    const excluded = new Set(run?.record.excludedIds);
    return fill.filter(
      ({ properties: { locationId } }) =>
        locationId === null || (currentIds.has(locationId) && !excluded.has(locationId)),
    );
  }, [fill, locations, run]);
  const [showSnapConnections, setShowSnapConnections] = useState(false);
  const [usageLine, setUsageLine] = useState('');
  const [basemapLine, setBasemapLine] = useState(() => basemapUsageLine(basemapMeasurement()));
  useEffect(() => onBasemapMeasurement((m) => setBasemapLine(basemapUsageLine(m))), []);
  const [showStreets, setShowStreets] = useState(false);
  const [streets, setStreets] = useState<LineFeature[] | null>(null);
  const [streetIds, setStreetIds] = useState<string[] | null>(null);
  const [showDownloaded, setShowDownloaded] = useState(false);
  const [downloaded, setDownloaded] = useState<{ runId: number; lines: LineFeature[] } | null>(
    null,
  );
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const inspectSeq = useRef(0);
  const lastFailure = useRef<string | null>(null);
  const [status, setStatus] = useState<WalkshedPanelProps['status']>({
    kind: 'idle',
    text: '',
  });
  const [state, setState] = useState<WalkshedState>('idle');
  const [generation, setGeneration] = useState(0);
  const [timing, setTiming] = useState<DebugRunTiming | null>(null);
  const [squaresLine, setSquaresLine] = useState('');
  const [drawn, setDrawn] = useState<{ runId: number; t0: number; reply: OkReply } | null>(null);

  const getClient = useCallback(() => {
    clientRef.current ??= createWalkshedClient();
    return clientRef.current;
  }, []);

  useEffect(() => {
    const client = getClient();
    const off = client.onEvent((event) => {
      if (event.type === 'squares') {
        setSquaresLine(event.statusLine);
        setUsageLine(sessionUsageLine(event.usage));
      } else if (event.runId === latestRun.current)
        setStatus({ kind: 'running', text: event.text });
    });
    const onVisibility = () => client.setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVisibility);
      client.dispose();
      clientRef.current = null;
    };
  }, [getClient]);

  useEffect(() => {
    const client = getClient();
    client.configure(sourceUrl, sourceToken.current);
    client.setHidden(document.visibilityState === 'hidden');
  }, [getClient, sourceUrl]);

  const visibleMinutes = budget.visibleMinutes;
  const speedMph = budget.speedMph;
  const analysisSource = sourceForResults.current ?? sourceUrl ?? 'concept:illustrative';
  const networkRunId =
    run && !run.illustrative && !restored.current && run.sourceUrl === sourceUrl
      ? run.record.runId
      : null;
  const readNetwork = useCallback(
    (scope: import('../../adapters/featureserver/network-scope').NetworkScope) =>
      networkRunId === null ? Promise.resolve(null) : getClient().network(networkRunId, scope),
    [getClient, networkRunId],
  );
  const changeMinutes = (text: string) => {
    setMinutesText(text);
    const parsed = parseMinutes(text);
    if (parsed.ok) setValidMinutes(parsed.value);
  };
  const changeSpeed = (text: string) => {
    setSpeedText(text);
    const parsed = parseSpeed(text);
    if (parsed.ok) setValidSpeed(parsed.value);
  };
  useEffect(() => {
    if (visibleMinutes === null || speedMph === null) return;
    const budgets = activeBudgets(visibleMinutes, WALKSHED_DEFAULTS.hiddenMinutes, mode);
    getClient().setPoints(
      locations.map((l) => ({ lng: l.lng, lat: l.lat })),
      reachKm(Math.max(...budgets), speedMph),
    );
  }, [getClient, locations, visibleMinutes, speedMph, mode]);

  const signatureInput = useCallback(
    (url: string, minutesValue: number, speedValue: number): SignatureInput => ({
      mode,
      visibleMinutes: minutesValue,
      hiddenMinutes: WALKSHED_DEFAULTS.hiddenMinutes,
      walkSpeedMph: speedValue,
      sourceUrl: url,
      shape: WALKSHED_DEFAULTS.shape,
      crossing: budget.crossing,
    }),
    [mode, budget.crossing],
  );

  // Invalid drafts do not replace the last valid analytical settings.
  const view = useMemo(
    () =>
      resultView(
        run?.record ?? null,
        locations,
        signatureInput(analysisSource, visibleMinutes, speedMph),
      ),
    [run, locations, signatureInput, analysisSource, visibleMinutes, speedMph],
  );

  useEffect(() => {
    if (!run || sameIds(view.shownIds, fillIds)) return;
    const runId = run.record.runId;
    const ids = view.shownIds;
    if (run.illustrative || restored.current) {
      setFill(
        run.reply.fill.filter(
          (feature) =>
            feature.properties.locationId !== null && ids.includes(feature.properties.locationId),
        ),
      );
      setFillIds(ids);
      return;
    }
    let active = true;
    getClient()
      .display(runId, ids)
      .then((next) => {
        if (!active || latestRun.current !== runId) return;
        setFill(next);
        setFillIds(ids);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [getClient, run, view.shownIds, fillIds]);

  useEffect(() => {
    if (!showStreets || !run || run.illustrative || restored.current) {
      setStreets(null);
      setStreetIds(null);
      return;
    }
    if (streetIds !== null && sameIds(view.shownIds, streetIds)) return;
    const runId = run.record.runId;
    const ids = view.shownIds;
    let active = true;
    getClient()
      .streets(runId, ids)
      .then((next) => {
        if (!active || latestRun.current !== runId) return;
        setStreets(next);
        setStreetIds(ids);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [getClient, showStreets, run, view.shownIds, streetIds]);

  const downloadedRunId = downloaded?.runId ?? null;
  useEffect(() => {
    if (!showDownloaded || !run || run.illustrative || restored.current) {
      setDownloaded(null);
      return;
    }
    const runId = run.record.runId;
    if (downloadedRunId === runId) return;
    getClient()
      .downloaded(runId)
      .then((lines) => {
        if (latestRun.current !== runId) return;
        setDownloaded({ runId, lines });
      })
      .catch(() => {});
  }, [getClient, showDownloaded, run, downloadedRunId]);

  const inspect = useCallback(
    (fsId: number) => {
      if (!run) return;
      const runId = run.record.runId;
      const seq = ++inspectSeq.current;
      setInspection({ fsId, state: 'loading' });
      getClient()
        .inspect(runId, fsId)
        .then((detail) => {
          if (seq !== inspectSeq.current || latestRun.current !== runId) return;
          setInspection(detail ? { fsId, state: 'ready', detail } : { fsId, state: 'missing' });
        })
        .catch((error: unknown) => {
          if (seq !== inspectSeq.current) return;
          setInspection({
            fsId,
            state: 'error',
            error: error instanceof Error ? error.message : String(error),
          });
        });
    },
    [getClient, run],
  );
  const closeInspection = useCallback(() => {
    inspectSeq.current++;
    setInspection(null);
  }, []);

  const inspectionContext = useMemo<InspectionContext | null>(
    () =>
      run
        ? {
            runId: run.record.runId,
            sourceUrl: run.sourceUrl,
            walkMinutes: run.request.visibleMinutes,
            walkSpeedMph: run.request.walkSpeedMph,
            names: new Map(locations.map((l) => [l.id, l.name])),
          }
        : null,
    [run, locations],
  );

  // Runs after MapView applied the new fill, so the next idle event follows the drawing.
  useEffect(() => {
    if (!drawn) return;
    let live = true;
    const idle = controller.current?.whenIdle() ?? Promise.resolve();
    idle.then(() => {
      if (!live || latestRun.current !== drawn.runId) return;
      setTiming(runTiming(performance.now() - drawn.t0, drawn.reply));
      setState('done');
      setDrawn(null);
    });
    return () => {
      live = false;
    };
  }, [drawn, controller]);

  const build = useCallback(
    async (automatic = false) => {
      if (
        (mode === 'time' && (!minutes.ok || !speed.ok || crossingError)) ||
        (mode === 'distance' && distanceError)
      )
        return;
      if (!automatic) autoPausedFor.current = null;
      const excluded = new Set(
        automatic
          ? run?.record.excludedIds?.filter((id) => locations.some((stop) => stop.id === id))
          : undefined,
      );
      const buildLocations = locations.filter(({ id }) => !excluded.has(id));
      if (!buildLocations.length) return;
      setGeneration((value) => value + 1);
      sourceForResults.current = null;
      const runId = ++latestRun.current;
      const t0 = performance.now();
      const request: BuildRequest = {
        mode,
        locations: buildLocations.map((l) => ({ id: l.id, name: l.name, lng: l.lng, lat: l.lat })),
        visibleMinutes,
        hiddenMinutes: WALKSHED_DEFAULTS.hiddenMinutes,
        walkSpeedMph: speedMph,
        shape: { ...WALKSHED_DEFAULTS.shape },
        crossing: { ...budget.crossing },
        flattenOverlaps: WALKSHED_DEFAULTS.flattenOverlaps,
      };
      const runSource = sourceUrl ?? 'concept:illustrative';
      const input = signatureInput(runSource, visibleMinutes, speedMph);
      const signatures = new Map(locations.map((l) => [l.id, locationSignature(l, input)]));
      setRunning(true);
      buildingKey.current = JSON.stringify([
        locations.map(({ id, lng, lat }) => [id, lng, lat]),
        input,
      ]);
      setState('running');
      setStatus({ kind: 'running', text: 'Building walksheds…' });
      let reply: BuildReply;
      try {
        reply = sourceUrl
          ? await getClient().build(runId, request)
          : await new Promise<BuildReply>((resolve) =>
              setTimeout(() => resolve(illustrativeReply(runId, request)), SAMPLE_BUILD_DELAY_MS),
            );
      } catch (error) {
        if (latestRun.current !== runId) return;
        setRunning(false);
        setState('error');
        console.warn('Walkshed request failed', error);
        setStatus(buildFailure('', true));
        return;
      }
      if (latestRun.current !== runId) return;
      setRunning(false);
      // A completed empty query establishes absent coverage. Retrieval failures do not.
      if (!reply.ok && !reply.cancelled && reply.error === 'No streets found in this area.') {
        const empty = illustrativeReply(runId, request);
        reply = {
          ...empty,
          fill: [],
          entries: empty.entries.map((entry) => ({
            ...entry,
            status: 'rejected' as const,
            reason: 'No walkable street within 500 ft.',
          })),
        };
      }
      if (!reply.ok) {
        setState(reply.cancelled ? 'idle' : 'error');
        if (!reply.cancelled) console.warn('Walkshed creation failed', reply.error);
        setStatus(
          reply.cancelled
            ? { kind: 'idle', text: 'Walkshed creation canceled.' }
            : buildFailure(reply.error, lastFailure.current === buildingKey.current),
        );
        lastFailure.current = reply.cancelled ? null : buildingKey.current;
        return;
      }
      lastFailure.current = null;
      const entries = reply.entries.map((e) => ({
        locationId: e.locationId,
        signature: signatures.get(e.locationId) ?? '',
        status: e.status,
      }));
      const built = reply.entries.filter((e) => e.status === 'ok').length;
      const rejected = reply.entries.length - built;
      sourceForResults.current = null;
      restored.current = false;
      setRun({
        record: { runId, entries, ...(excluded.size ? { excludedIds: [...excluded] } : {}) },
        reply,
        request,
        sourceUrl: runSource,
        illustrative: sourceUrl === null,
        settings,
      });
      // Details describe one run, so a new run closes them.
      closeInspection();
      setFill(reply.fill);
      setFillIds(reply.entries.filter((e) => e.status === 'ok').map((e) => e.locationId));
      setStreetIds(null);
      if (built === 0) {
        setStatus({
          kind: 'error',
          text: `No walksheds were created. Check the stops listed below.`,
        });
      } else {
        setStatus({
          kind: 'done',
          text:
            `Built ${built} ${built === 1 ? 'walkshed' : 'walksheds'}.` +
            (rejected > 0 ? ' Check the stops listed below.' : ''),
        });
      }
      console.table(
        reply.entries.map((e) => ({ location: e.locationId, status: e.status, ...e.timings })),
      );
      setDrawn({ runId, t0, reply });
    },
    [
      getClient,
      locations,
      run,
      signatureInput,
      sourceUrl,
      visibleMinutes,
      speedMph,
      closeInspection,
      mode,
      minutes.ok,
      speed.ok,
      crossingError,
      distanceError,
      budget.crossing,
      settings,
    ],
  );

  const buildRef = useRef(build);
  buildRef.current = build;
  const analysisKey = JSON.stringify([
    locations.map(({ id, lng, lat }) => [id, lng, lat]),
    signatureInput(analysisSource, visibleMinutes, speedMph),
  ]);
  useEffect(() => {
    if (running && buildingKey.current !== analysisKey) {
      getClient().cancel(latestRun.current);
      latestRun.current++;
      setRunning(false);
      setState(run ? 'done' : 'idle');
    }
    if (autoPausedFor.current === CANCEL_MARKER) autoPausedFor.current = analysisKey;
    if (autoPausedFor.current === analysisKey) return;
    autoPausedFor.current = null;
    if (
      !run ||
      !view.stale ||
      (state === 'error' && buildingKey.current === analysisKey) ||
      running ||
      (mode === 'time' && (!minutes.ok || !speed.ok || crossingError)) ||
      (mode === 'distance' && distanceError)
    )
      return;
    const timer = setTimeout(() => {
      void buildRef.current(true);
    }, AUTO_UPDATE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [
    analysisKey,
    state,
    running,
    run,
    view.stale,
    mode,
    minutes.ok,
    speed.ok,
    crossingError,
    distanceError,
    getClient,
  ]);

  const cancel = useCallback(() => {
    getClient().cancel(latestRun.current);
    latestRun.current++;
    setRunning(false);
    setState(run ? 'done' : 'idle');
    setStatus({ kind: 'idle', text: 'Walkshed creation canceled.' });
    autoPausedFor.current = CANCEL_MARKER;
    if (run) {
      sourceForResults.current = run.sourceUrl;
      const previous = run.settings;
      setMinutesText(String(previous.minutes));
      setValidMinutes(previous.minutes);
      setSpeedText(String(previous.speedMph));
      setValidSpeed(previous.speedMph);
      setMode(previous.mode);
      setDistanceText(String(previous.distanceMiles));
      setDistanceMiles(previous.distanceMiles);
      setCrossingText(String(previous.crossingSeconds));
      setCrossingSeconds(previous.crossingSeconds);
    }
  }, [getClient, run]);

  const clear = useCallback(() => {
    setGeneration((value) => value + 1);
    if (running) getClient().cancel(latestRun.current);
    latestRun.current++;
    setRunning(false);
    lastFailure.current = null;
    setRun(null);
    setFill([]);
    setFillIds([]);
    setStreets(null);
    setStreetIds(null);
    setDownloaded(null);
    closeInspection();
    setTiming(null);
    setDrawn(null);
    setState('idle');
    setStatus({ kind: 'idle', text: 'Walksheds cleared.' });
  }, [getClient, running, closeInspection]);
  const saveSource = useCallback(
    (text: string, token = ''): SourceFormError | null => {
      const parsed = parseLayerUrl(text);
      if (!parsed.ok) return { field: 'address', message: LAYER_ADDRESS_ERROR };
      const url = parsed.base;
      const trimmedToken = token.trim();
      if (trimmedToken && !url.startsWith('https://'))
        return {
          field: 'address',
          message: 'Use an HTTPS layer URL when entering an access token.',
        };
      if (trimmedToken && !/^[!-~]+$/.test(trimmedToken))
        return { field: 'token', message: 'Paste the token value without spaces or line breaks.' };
      sourceToken.current = trimmedToken || undefined;
      const sequence = ++sourceCheckSequence.current;
      const client = getClient();
      client.configure(url, sourceToken.current);
      sourceForResults.current = null;
      if (!__LOCAL_WALKSHED_SOURCE__) saveWalkshedSource(url);
      setSourceUrl(url);
      setSourceCheck({ state: 'checking', text: 'Checking the layer…' });
      client
        .checkSource(url)
        .then((result) => {
          if (sequence !== sourceCheckSequence.current) return;
          setSourceCheck(
            result.ok
              ? {
                  state: 'ok',
                  text:
                    `Layer checked: line layer, object id field ${result.objectIdField}.` +
                    (result.missingOptional.length
                      ? ` Fields not found: ${result.missingOptional.join(', ')}.`
                      : ''),
                }
              : {
                  state: 'error',
                  text: `Could not check the layer: ${result.error.replace(/^Street download failed: /, '')}`,
                },
          );
        })
        .catch(() => {
          if (sequence !== sourceCheckSequence.current) return;
          setSourceCheck({ state: 'error', text: 'Could not check the layer.' });
        });
      return null;
    },
    [getClient],
  );

  const snapConnections = useMemo(() => {
    if (!showStreets || !showSnapConnections || streets === null || !run) return null;
    const currentById = new Map(locations.map((point) => [point.id, point]));
    const originsById = new Map(run.request.locations.map((point) => [point.id, point]));
    return run.reply.entries.flatMap<Feature<LineString, { locationId: string }>>((entry) => {
      const { locationId, snap } = entry;
      if (entry.status !== 'ok' || !snap || snap.distFt <= 0) return [];
      const origin = originsById.get(locationId);
      const current = currentById.get(locationId);
      if (!origin || !current || current.lng !== origin.lng || current.lat !== origin.lat)
        return [];
      return [
        {
          type: 'Feature',
          properties: { locationId },
          geometry: {
            type: 'LineString',
            coordinates: [
              [origin.lng, origin.lat],
              [snap.lng, snap.lat],
            ],
          },
        },
      ];
    });
  }, [locations, run, showSnapConnections, showStreets, streets]);
  const debugRows = useMemo<DebugLocationRow[]>(() => {
    if (!run) return [];
    const names = new Map(locations.map((l) => [l.id, l.name]));
    return run.reply.entries.map((e) => ({
      id: e.locationId,
      name: names.get(e.locationId) ?? '(deleted)',
      status: e.status === 'ok' ? 'Built' : 'Rejected',
      result:
        e.status === 'ok'
          ? {
              status: 'Built',
              snap: `${Math.round(e.snap?.distFt ?? 0)} ft`,
              nodes: e.nodeCount.toLocaleString(),
              grid: `${Math.round(e.gridFtUsed ?? 0)} ft`,
              time: `${Math.round(e.timings.snapMs + e.timings.floodMs + e.timings.shapeMs)} ms`,
            }
          : { status: 'Rejected', reason: e.reason ?? 'No reason reported.' },
      outdated: (() => {
        const location = locations.find((item) => item.id === e.locationId);
        const entry = run.record.entries.find((item) => item.locationId === e.locationId);
        return (
          !!location &&
          entry?.signature !==
            locationSignature(location, signatureInput(analysisSource, visibleMinutes, speedMph))
        );
      })(),
      detail:
        e.status === 'ok'
          ? `snap ${Math.round(e.snap?.distFt ?? 0)} ft · ${e.nodeCount} nodes · grid ${Math.round(e.gridFtUsed ?? 0)} ft · ${Math.round(e.timings.snapMs + e.timings.floodMs + e.timings.shapeMs)} ms`
          : (e.reason ?? 'Rejected'),
    }));
  }, [run, locations, signatureInput, analysisSource, visibleMinutes, speedMph]);

  const sourceLines = useMemo<string[]>(() => {
    const lines: string[] = [];
    if (run?.illustrative)
      return ['Illustrative concept geometry; no network analysis was performed.'];
    if (run) {
      const s = run.reply.streets;
      lines.push(
        `${s.features} street features · ${s.requests} requests · ${s.pages} pages` +
          (s.reused ? ' (already loaded)' : ''),
      );
      if (!s.reused && typeof s.bytes === 'number')
        lines.push(`This run: ${dataText(s.bytes, s.transferBytes)}.`);
      lines.push(
        s.nodeCheck
          ? `Node check: ${s.splits} node ids at more than one position, ${s.merges} positions shared by different node ids.`
          : 'No node ids in this layer, so connectivity was not checked.',
      );
      if (s.missingOptional.length)
        lines.push(`Fields not found: ${s.missingOptional.join(', ')}.`);
    }
    lines.push('Street data © OpenStreetMap contributors.');
    return lines;
  }, [run]);

  const download = useCallback(() => {
    if (!run) return;
    const names = new Map(locations.map((l) => [l.id, l.name]));
    const { request } = run;
    const collection = {
      type: 'FeatureCollection',
      properties: {
        generated: new Date().toISOString(),
        sourceUrl: run.sourceUrl,
        visibleMinutes: request.visibleMinutes,
        walkSpeedMph: request.walkSpeedMph,
        shape: request.shape,
        crossing: request.crossing,
        appVersion: __APP_COMMIT__,
        analysisStatus: run.illustrative ? 'illustrative' : 'experimental',
        methodologyVersion: null,
        dataVintage: null,
      },
      features: fill.map((f) => ({
        type: 'Feature',
        properties: {
          locationId: f.properties.locationId,
          name:
            f.properties.locationId === null ? null : (names.get(f.properties.locationId) ?? null),
          minutes: f.properties.minutes,
          walkSpeedMph: request.walkSpeedMph,
          geometryType: run.illustrative ? 'Illustrative walkshed' : 'Network walkshed',
          calculationStatus: 'Unscored',
        },
        geometry: f.geometry,
      })),
    };
    downloadFile(
      `walksheds-${new Date().toISOString().slice(0, 10)}.geojson`,
      JSON.stringify(collection),
    );
  }, [run, fill, locations]);

  const panel: WalkshedPanelProps = {
    sourceUrl,
    sourceCheck,
    onSaveSource: saveSource,
    onUseLocalSource:
      __LOCAL_WALKSHED_SOURCE__ && sourceUrl !== __LOCAL_WALKSHED_SOURCE__
        ? () => {
            if (__LOCAL_WALKSHED_SOURCE__) saveSource(__LOCAL_WALKSHED_SOURCE__);
          }
        : null,
    minutesText,
    mode,
    onMode: setMode,
    distanceText,
    distanceMiles,
    distanceError,
    onDistanceText: (text: string) => {
      setDistanceText(text);
      const value = parseDistance(text);
      if (value !== null) setDistanceMiles(value);
    },
    crossingText,
    crossingError,
    onCrossingText: (text: string) => {
      setCrossingText(text);
      const parsed = parseCrossingSeconds(text);
      if (parsed.ok) setCrossingSeconds(parsed.value);
    },
    sliderMinutes: validMinutes,
    onMinutesText: changeMinutes,
    minutesError: minutes.ok ? null : minutes.error,
    speedText,
    sliderSpeed: validSpeed,
    sliderCrossing: crossingSeconds,
    onSpeedText: changeSpeed,
    onReset: () => {
      changeMinutes(String(WALKSHED_DEFAULTS.visibleMinutes));
      changeSpeed(String(WALKSHED_DEFAULTS.walkSpeedMph));
      setMode('time');
      setDistanceText(String(DEFAULT_DISTANCE_MILES));
      setDistanceMiles(DEFAULT_DISTANCE_MILES);
      setCrossingText(String(DEFAULT_CROSSING_SEC));
      setCrossingSeconds(DEFAULT_CROSSING_SEC);
    },
    speedError: speed.ok ? null : speed.error,
    canBuild:
      !running &&
      locations.length > 0 &&
      (mode === 'distance' ? !distanceError : minutes.ok && speed.ok && !crossingError),
    running,
    hasResults: run !== null,
    stale: view.stale,
    onBuild: () => {
      void build();
    },
    onCancel: cancel,
    onClear: clear,
    status,
    debug: {
      showStreets,
      onShowStreets: setShowStreets,
      showDownloaded,
      onShowDownloaded: setShowDownloaded,
      canInspect: run !== null && !run.illustrative && !restored.current,
      onInspect: inspect,
      timing,
      usageLine,
      basemapLine,
      showSnapConnections,
      onShowSnapConnections: setShowSnapConnections,
      sourceLines,
      squaresLine,
      locations: debugRows,
      canDownload: fill.length > 0,
      onDownload: download,
    },
  };

  const bufferEligibleIds =
    run && !running && !view.stale
      ? run.reply.entries
          .filter((row) => row.status === 'rejected' && row.reason?.includes('500'))
          .map((row) => row.locationId)
      : [];

  return {
    panel,
    bufferEligibleIds,
    buffer: (id: string) => {
      if (!run || !bufferEligibleIds.includes(id)) return;
      const station = run.request.locations.find((row) => row.id === id);
      if (!station) return;
      const miles =
        run.settings.mode === 'distance'
          ? run.settings.distanceMiles
          : (run.settings.minutes * run.settings.speedMph) / 60;
      const ring = Array.from({ length: 65 }, (_, i) => {
        const angle = ((i % 64) * Math.PI) / 32;
        return [
          station.lng +
            (Math.cos(angle) * miles) / (69.172 * Math.cos((station.lat * Math.PI) / 180)),
          station.lat + (Math.sin(angle) * miles) / 69.172,
        ];
      });
      const feature: FillFeature = {
        type: 'Feature',
        properties: {
          locationId: id,
          minutes: run.request.visibleMinutes,
          bandIdx: 0,
          geometryType: 'illustrative-buffer',
        },
        geometry: { type: 'Polygon', coordinates: [ring] },
      };
      const next = {
        ...run,
        reply: {
          ...run.reply,
          fill: [...run.reply.fill, feature],
          entries: run.reply.entries.map((row) =>
            row.locationId === id ? { ...row, status: 'ok' as const, reason: null } : row,
          ),
        },
        record: {
          ...run.record,
          entries: run.record.entries.map((row) =>
            row.locationId === id ? { ...row, status: 'ok' as const } : row,
          ),
        },
      };
      restored.current = true;
      setRun(next);
      setFill(next.reply.fill);
      setFillIds(
        next.reply.entries.filter((row) => row.status === 'ok').map((row) => row.locationId),
      );
      setStatus({ kind: 'done', text: 'Illustrative circular buffer generated.' });
    },
    readNetwork,
    fill: shownFill,
    generation,
    snapConnections,
    streets: showStreets ? streets : null,
    state,
    fillCount: shownFill.length,
    settings,
    sourceToken: sourceToken.current,
    savedRun: run,
    illustrative: run?.illustrative ?? sourceUrl === null,
    restore: (nextSettings: WorkspaceSettings, savedRun: Run | null) => {
      clear();
      autoPausedFor.current = null;
      sourceForResults.current = savedRun?.sourceUrl ?? null;
      restored.current = savedRun !== null;
      setMinutesText(String(nextSettings.minutes));
      setValidMinutes(nextSettings.minutes);
      setSpeedText(String(nextSettings.speedMph));
      setValidSpeed(nextSettings.speedMph);
      setMode(nextSettings.mode);
      setDistanceText(String(nextSettings.distanceMiles));
      setDistanceMiles(nextSettings.distanceMiles);
      setCrossingText(String(nextSettings.crossingSeconds));
      setCrossingSeconds(nextSettings.crossingSeconds);
      if (savedRun) {
        latestRun.current = Math.max(latestRun.current, savedRun.record.runId);
        setRun(savedRun);
        setFill(savedRun.reply.fill);
        setFillIds(
          savedRun.record.entries.filter((row) => row.status === 'ok').map((row) => row.locationId),
        );
        setState('done');
      }
    },
    calculatedSettings: run
      ? { minutes: run.request.visibleMinutes, speed: run.request.walkSpeedMph }
      : null,
    streetCount: showStreets ? (streets?.length ?? 0) : 0,
    downloaded: showDownloaded ? (downloaded?.lines ?? null) : null,
    downloadedCount: showDownloaded ? (downloaded?.lines.length ?? 0) : 0,
    inspect: run ? inspect : null,
    inspection: inspectionContext ? inspection : null,
    inspectionContext,
    closeInspection,
  };
}
