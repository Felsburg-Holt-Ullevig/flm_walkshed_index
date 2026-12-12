import type { Feature, LineString } from 'geojson';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { basemapMeasurement, onBasemapMeasurement } from '../../adapters/basemaps/usage';
import { LAYER_ADDRESS_ERROR, parseLayerUrl } from '../../adapters/featureserver/layer';
import { downloadText } from '../../adapters/project-file';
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
} from '../../application/walkshed/protocol';
import type { Location } from '../../domain/locations';
import { pointResults, type RunRecord, resultView } from '../../domain/walkshed/results';
import {
  activeBudgets,
  locationSignature,
  parseMinutes,
  parseSpeed,
  reachKm,
  type SignatureInput,
  WALKSHED_DEFAULTS,
} from '../../domain/walkshed/settings';
import type { MapController } from '../map/MapView';
import type {
  DebugLocationRow,
  DebugRunTiming,
  SourceFormError,
  WalkshedPanelProps,
} from './DeveloperSettings';
import { basemapUsageLine, dataText, sessionUsageLine } from './data-size';
import type { Inspection, InspectionContext } from './StreetInspector';

type OkReply = Extract<BuildReply, { ok: true }>;
type StatusKind = WalkshedPanelProps['status']['kind'];
export type WalkshedState = 'idle' | 'running' | 'done' | 'error';

interface Run {
  record: RunRecord;
  reply: OkReply;
  request: BuildRequest;
  sourceUrl: string;
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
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

/**
 * Walkshed state for the page: street source, inputs, builds in the worker, the shown and
 * stale results, timing and debug details. Call from the component that renders MapView so
 * this hook's effects run after the map's overlay effect.
 */
export function useWalkshed(
  locations: readonly Location[],
  controller: RefObject<MapController | null>,
) {
  const clientRef = useRef<WalkshedClient | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(() => loadWalkshedSource());
  const sourceToken = useRef<string | undefined>(undefined);
  const sourceCheckSequence = useRef(0);
  const [sourceCheck, setSourceCheck] = useState<WalkshedPanelProps['sourceCheck']>({
    state: 'idle',
    text: '',
  });
  const [minutesText, setMinutesText] = useState(String(WALKSHED_DEFAULTS.visibleMinutes));
  const [speedText, setSpeedText] = useState(String(WALKSHED_DEFAULTS.walkSpeedMph));
  const minutes = parseMinutes(minutesText);
  const speed = parseSpeed(speedText);
  const [running, setRunning] = useState(false);
  const latestRun = useRef(0);
  const [run, setRun] = useState<Run | null>(null);
  const [fill, setFill] = useState<FillFeature[]>([]);
  const [fillIds, setFillIds] = useState<string[]>([]);
  const [showStreets, setShowStreets] = useState(false);
  const [showSnapConnections, setShowSnapConnections] = useState(false);
  const [streets, setStreets] = useState<LineFeature[] | null>(null);
  const [streetIds, setStreetIds] = useState<string[] | null>(null);
  const [showDownloaded, setShowDownloaded] = useState(false);
  const [downloaded, setDownloaded] = useState<{ runId: number; lines: LineFeature[] } | null>(
    null,
  );
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const inspectSeq = useRef(0);
  const [status, setStatus] = useState<{ kind: StatusKind; text: string }>({
    kind: 'idle',
    text: '',
  });
  const [state, setState] = useState<WalkshedState>('idle');
  const [timing, setTiming] = useState<DebugRunTiming | null>(null);
  const [squaresLine, setSquaresLine] = useState('');
  const [usageLine, setUsageLine] = useState('');
  const [basemapLine, setBasemapLine] = useState(() => basemapUsageLine(basemapMeasurement()));
  useEffect(() => onBasemapMeasurement((m) => setBasemapLine(basemapUsageLine(m))), []);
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

  const visibleMinutes = minutes.ok ? minutes.value : null;
  const speedMph = speed.ok ? speed.value : null;
  useEffect(() => {
    if (visibleMinutes === null || speedMph === null) return;
    const budgets = activeBudgets(visibleMinutes, WALKSHED_DEFAULTS.hiddenMinutes);
    getClient().setPoints(
      locations.map((l) => ({ lng: l.lng, lat: l.lat })),
      reachKm(Math.max(...budgets), speedMph),
    );
  }, [getClient, locations, visibleMinutes, speedMph]);

  const signatureInput = useCallback(
    (url: string, minutesValue: number, speedValue: number): SignatureInput => ({
      visibleMinutes: minutesValue,
      hiddenMinutes: WALKSHED_DEFAULTS.hiddenMinutes,
      walkSpeedMph: speedValue,
      sourceUrl: url,
      shape: WALKSHED_DEFAULTS.shape,
      crossing: WALKSHED_DEFAULTS.crossing,
    }),
    [],
  );

  // Invalid inputs give NaN, so every location reads as out of date until they are fixed.

  const currentInput = useMemo(
    () => signatureInput(sourceUrl ?? '', visibleMinutes ?? Number.NaN, speedMph ?? Number.NaN),
    [signatureInput, sourceUrl, visibleMinutes, speedMph],
  );
  const view = useMemo(
    () => resultView(run?.record ?? null, locations, currentInput),
    [run, locations, currentInput],
  );
  const currentPointResults = useMemo(() => {
    const reasons = new Map<string, string>();
    for (const entry of run?.reply.entries ?? []) {
      if (entry.reason !== null) reasons.set(entry.locationId, entry.reason);
    }
    return pointResults(run?.record ?? null, locations, currentInput, reasons);
  }, [run, locations, currentInput]);

  useEffect(() => {
    if (!run || sameIds(view.shownIds, fillIds)) return;
    const runId = run.record.runId;
    const ids = view.shownIds;
    getClient()
      .display(runId, ids)
      .then((next) => {
        if (latestRun.current !== runId) return;
        setFill(next);
        setFillIds(ids);
      })
      .catch(() => {});
  }, [getClient, run, view.shownIds, fillIds]);

  useEffect(() => {
    if (!showStreets || !run) {
      setStreets(null);
      setStreetIds(null);
      return;
    }
    if (streetIds !== null && sameIds(view.shownIds, streetIds)) return;
    const runId = run.record.runId;
    const ids = view.shownIds;
    getClient()
      .streets(runId, ids)
      .then((next) => {
        if (latestRun.current !== runId) return;
        setStreets(next);
        setStreetIds(ids);
      })
      .catch(() => {});
  }, [getClient, showStreets, run, view.shownIds, streetIds]);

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

  const downloadedRunId = downloaded?.runId ?? null;
  useEffect(() => {
    if (!showDownloaded || !run) {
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

  const build = useCallback(async () => {
    if (sourceUrl === null || visibleMinutes === null || speedMph === null) return;
    if (locations.length === 0) return;
    const runId = ++latestRun.current;
    const t0 = performance.now();
    const request: BuildRequest = {
      locations: locations.map((l) => ({ id: l.id, name: l.name, lng: l.lng, lat: l.lat })),
      visibleMinutes,
      hiddenMinutes: WALKSHED_DEFAULTS.hiddenMinutes,
      walkSpeedMph: speedMph,
      shape: { ...WALKSHED_DEFAULTS.shape },
      crossing: { ...WALKSHED_DEFAULTS.crossing },
      flattenOverlaps: WALKSHED_DEFAULTS.flattenOverlaps,
    };
    const input = signatureInput(sourceUrl, visibleMinutes, speedMph);
    const signatures = new Map(locations.map((l) => [l.id, locationSignature(l, input)]));
    setRunning(true);
    setState('running');
    setStatus({ kind: 'running', text: 'Generating walksheds…' });
    let reply: BuildReply;
    try {
      reply = await getClient().build(runId, request);
    } catch (error) {
      if (latestRun.current !== runId) return;
      setRunning(false);
      setState('error');
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (latestRun.current !== runId) return;
    setRunning(false);
    if (!reply.ok) {
      setState(reply.cancelled ? 'idle' : 'error');
      setStatus({ kind: reply.cancelled ? 'idle' : 'error', text: reply.error });
      return;
    }
    const entries = reply.entries.map((e) => ({
      locationId: e.locationId,
      signature: signatures.get(e.locationId) ?? '',
      status: e.status,
    }));
    const built = reply.entries.filter((e) => e.status === 'ok').length;
    const rejected = reply.entries.length - built;
    setRun({ record: { runId, entries }, reply, request, sourceUrl });
    // Details describe one run, so a new run closes them.
    closeInspection();
    setFill(reply.fill);
    setFillIds(reply.entries.filter((e) => e.status === 'ok').map((e) => e.locationId));
    setStreetIds(null);
    if (built === 0) {
      setStatus({
        kind: 'error',
        text: `No walksheds generated. ${plural(rejected, 'point')} rejected; see Results.`,
      });
    } else {
      setStatus({
        kind: 'done',
        text:
          `Generated ${plural(built, 'walkshed')}.` +
          (rejected > 0 ? ` ${plural(rejected, 'point')} rejected; see Results.` : ''),
      });
    }
    console.table(
      reply.entries.map((e) => ({ location: e.locationId, status: e.status, ...e.timings })),
    );
    setDrawn({ runId, t0, reply });
  }, [getClient, locations, signatureInput, sourceUrl, visibleMinutes, speedMph, closeInspection]);

  const cancel = useCallback(() => {
    getClient().cancel(latestRun.current);
  }, [getClient]);

  const clear = useCallback(() => {
    if (running) getClient().cancel(latestRun.current);
    latestRun.current++;
    setRunning(false);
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
    setStatus({ kind: 'idle', text: '' });
  }, [getClient, running, closeInspection]);

  const saveSource = useCallback(
    (text: string, token: string): SourceFormError | null => {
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
      saveWalkshedSource(url);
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

  const debugRows = useMemo<DebugLocationRow[]>(() => {
    if (!run) return [];
    const names = new Map(locations.map((l) => [l.id, l.name]));
    return run.reply.entries.map((e) => ({
      id: e.locationId,
      name: names.get(e.locationId) ?? '(deleted)',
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
    }));
  }, [run, locations]);

  const sourceLines = useMemo<string[]>(() => {
    const lines: string[] = [];
    if (run) {
      const s = run.reply.streets;
      lines.push(
        `${s.features} street features · ${s.requests} requests · ${s.pages} pages` +
          (s.reused ? ' (already loaded)' : ''),
      );
      if (!s.reused) lines.push(`This run: ${dataText(s.bytes, s.transferBytes)}.`);
      lines.push(
        s.nodeCheck
          ? `Node check: ${s.splits} node ids at more than one position, ${s.merges} positions shared by different node ids.`
          : 'No node ids in this layer, so connectivity was not checked.',
      );
      if (s.missingOptional.length)
        lines.push(`Fields not found: ${s.missingOptional.join(', ')}.`);
    }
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
      },
      features: fill.map((f) => ({
        type: 'Feature',
        properties: {
          locationId: f.properties.locationId,
          name:
            f.properties.locationId === null ? null : (names.get(f.properties.locationId) ?? null),
          minutes: f.properties.minutes,
          walkSpeedMph: request.walkSpeedMph,
        },
        geometry: f.geometry,
      })),
    };
    downloadText(
      `walksheds-${new Date().toISOString().slice(0, 10)}.geojson`,
      JSON.stringify(collection),
      'application/geo+json',
    );
  }, [run, fill, locations]);

  const panel: WalkshedPanelProps = {
    sourceUrl,
    sourceCheck,
    onSaveSource: saveSource,
    minutesText,
    onMinutesText: setMinutesText,
    minutesError: minutes.ok ? null : minutes.error,
    speedText,
    onSpeedText: setSpeedText,
    speedError: speed.ok ? null : speed.error,
    canBuild:
      !running &&
      sourceUrl !== null &&
      locations.length > 0 &&
      visibleMinutes !== null &&
      speedMph !== null,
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
      showSnapConnections,
      onShowSnapConnections: setShowSnapConnections,
      showDownloaded,
      onShowDownloaded: setShowDownloaded,
      canInspect: run !== null,
      onInspect: inspect,
      timing,
      sourceLines,
      squaresLine,
      usageLine,
      basemapLine,
      locations: debugRows,
      canDownload: fill.length > 0,
      onDownload: download,
    },
  };

  return {
    panel,
    pointResults: currentPointResults,
    runId: run?.record.runId ?? null,
    fill,
    streets: showStreets ? streets : null,
    state,
    fillCount: fill.length,
    snapConnections,
    streetCount: showStreets ? (streets?.length ?? 0) : 0,
    downloaded: showDownloaded ? (downloaded?.lines ?? null) : null,
    downloadedCount: showDownloaded ? (downloaded?.lines.length ?? 0) : 0,
    inspect: run ? inspect : null,
    inspection: inspectionContext ? inspection : null,
    inspectionContext,
    closeInspection,
  };
}
