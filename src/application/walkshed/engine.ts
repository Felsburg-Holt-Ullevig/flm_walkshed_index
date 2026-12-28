/**
 * Worker-side walkshed state: street source, background squares, the loaded
 * street graph, builds and the last run's results. The worker entry only
 * forwards messages here, so the whole flow is testable without a worker.
 */
import {
  FAILED,
  FeatureServerClient,
  type SquarePayload,
  type SquareResult,
  STOPPED,
  type StreetUsage,
} from '../../adapters/featureserver/client';
import {
  DEFAULT_PRESET,
  type MetadataCheck,
  type StreetFeature,
  toStreetFeatures,
} from '../../adapters/featureserver/layer';
import { clipNetwork } from '../../adapters/featureserver/network-scope';
import {
  browserTransferMeter,
  type TransferMeter,
} from '../../adapters/featureserver/transfer-meter';
import { coverRect, reachBox } from '../../domain/prefetch-grid';
import { computeWalkshed, REASON_TEXT } from '../../domain/walkshed/compute';
import { crossingPenaltyKm } from '../../domain/walkshed/crossing-cost';
import { type DisplayEntry, fillFeatures } from '../../domain/walkshed/display';
import { buildGraph, type WalkGraph } from '../../domain/walkshed/graph';
import {
  componentLabels,
  describeStreet,
  type LocationFlood,
  type StreetDetail,
} from '../../domain/walkshed/inspect';
import {
  activeBudgets,
  budgetKm,
  FT_TO_KM,
  KM_PER_MILE,
  maxBudgetMinutes,
  reachKm,
  SNAP_MAX_KM,
  shapeKm,
} from '../../domain/walkshed/settings';
import { runLimited, untilAborted } from './pool';
import type {
  BuildReply,
  BuildRequest,
  EntryReport,
  FillFeature,
  FromWorker,
  LineFeature,
  SourceCheck,
  StreetsReport,
  ToWorker,
} from './protocol';
import { SQUARE_DEG, SquareStore, type StoreLimits } from './square-store';

/** Foreground downloads allow far more pages and time than background ones. */
export const BUILD_PAGE_CAP = 500;
export const BUILD_TIMEOUT_MS = 60000;
export const CHECK_TIMEOUT_MS = 30000;
/** Squares a build downloads at once. */
export const BUILD_CONCURRENCY = 4;
/** Background status is posted at most this often. */
export const SQUARES_POST_MS = 500;

export type Box = readonly [number, number, number, number];

export interface StreetClient {
  setCredentials(url: string | null, token?: string): boolean;
  checkLayer(url: string, signal: AbortSignal | null, timeoutMs: number): Promise<MetadataCheck>;
  fetchSquare(
    url: string,
    rect: readonly number[],
    signal: AbortSignal | null,
    opts: { pageCap: number; timeoutMs: number },
  ): Promise<SquareResult>;
  lastMetadata(url: string): MetadataCheck | null;
  /** Requests and uncompressed bytes since the last resetUsage. */
  usage(): StreetUsage;
  resetUsage(): void;
}

export interface EngineDeps {
  post: (message: FromWorker) => void;
  client?: StreetClient;
  now?: () => number;
  storeLimits?: Partial<StoreLimits>;
  /** Compressed transfer sizes; defaults to the browser's resource timing. */
  transferMeter?: TransferMeter;
  /** Squares a build downloads at once; defaults to BUILD_CONCURRENCY. */
  buildConcurrency?: number;
  /** Lets other work (cancel messages) run between locations. */
  yieldNow?: () => Promise<void>;
}

interface LoadedStreets {
  url: string;
  graph: WalkGraph;
  rects: Box[];
  report: Omit<StreetsReport, 'reused'>;
  features: StreetFeature[];
  objectIdField: string;
  /** Source attributes by object id, for inspection. */
  sourceProperties: Map<number, Record<string, unknown>>;
  /** Built on first inspection. */
  components: Map<string, number> | null;
  downloadedLines: LineFeature[] | null;
}

interface RunEntry {
  locationId: string;
  bands: { minutes: number; polygon: DisplayEntry['bands'][number]['polygon'] }[];
  streets: LineFeature[];
}

interface LastRun {
  runId: number;
  streets: LoadedStreets;
  floods: LocationFlood[];
  kmPerMinute: number;
  entries: RunEntry[];
  visibleMinutes: number;
  flattenOverlaps: boolean;
}

interface CurrentBuild {
  runId: number;
  abort: AbortController;
  done: Promise<void>;
}

/** True when every needed box lies inside one loaded rectangle. */
export function boxesContain(loaded: readonly Box[], need: readonly Box[]): boolean {
  if (loaded.length === 0 || need.length === 0) return false;
  return need.every((b) =>
    loaded.some((l) => b[0] >= l[0] && b[1] >= l[1] && b[2] <= l[2] && b[3] <= l[3]),
  );
}

class BuildStopped extends Error {
  constructor(
    message: string,
    readonly cancelled: boolean,
  ) {
    super(message);
  }
}

const CANCELLED = 'Walkshed generation cancelled.';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class WalkshedEngine {
  private readonly post: (message: FromWorker) => void;
  private readonly client: StreetClient;
  private readonly now: () => number;
  private readonly yieldNow: () => Promise<void>;
  private readonly store: SquareStore;
  private readonly buildConcurrency: number;
  private readonly meter: TransferMeter;
  private sourceUrl: string | null = null;
  private loaded: LoadedStreets | null = null;
  private lastRun: LastRun | null = null;
  private current: CurrentBuild | null = null;
  private squaresTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSquaresPost = Number.NEGATIVE_INFINITY;

  constructor(deps: EngineDeps) {
    this.post = deps.post;
    this.client = deps.client ?? new FeatureServerClient();
    this.now = deps.now ?? (() => performance.now());
    this.buildConcurrency = deps.buildConcurrency ?? BUILD_CONCURRENCY;
    this.meter = deps.transferMeter ?? browserTransferMeter();
    this.yieldNow = deps.yieldNow ?? (() => new Promise((resolve) => setTimeout(resolve, 0)));
    const client = this.client;
    this.store = new SquareStore({
      fetchSquare: (url, rect, signal, opts) => client.fetchSquare(url, rect, signal, opts),
      now: () => Date.now(),
      ...(deps.storeLimits ? { limits: deps.storeLimits } : {}),
      onChange: () => this.scheduleSquaresPost(),
    });
  }

  /** Handles one message. Request messages always get exactly one reply. */
  async handle(message: ToWorker): Promise<void> {
    switch (message.type) {
      case 'configure':
        if (this.client.setCredentials(message.url, message.token)) {
          this.current?.abort.abort();
          this.loaded = null;
          this.store.setSource(null);
        }
        if (message.url !== this.sourceUrl) {
          // Session traffic is counted per source.
          this.client.resetUsage();
          this.meter.setHost(hostOf(message.url));
          this.scheduleSquaresPost();
        }
        this.sourceUrl = message.url;
        this.store.setSource(message.url);
        return;
      case 'setPoints':
        this.store.setPoints(message.points, message.reachKm);
        return;
      case 'setHidden':
        this.store.setHidden(message.hidden);
        return;
      case 'checkSource':
        this.post({
          type: 'sourceChecked',
          requestId: message.requestId,
          result: await this.checkSource(message.url),
        });
        return;
      case 'build':
        await this.build(message.runId, message.request);
        return;
      case 'cancel':
        if (this.current?.runId === message.runId) this.current.abort.abort();
        return;
      case 'display':
        this.post({
          type: 'displayed',
          requestId: message.requestId,
          runId: message.runId,
          fill: this.displayFill(message.runId, message.locationIds),
        });
        return;
      case 'streets':
        this.post({
          type: 'streetsReady',
          requestId: message.requestId,
          runId: message.runId,
          streets: this.reachableStreets(message.runId, message.locationIds),
        });
        return;
      case 'network': {
        const run = this.lastRun;
        const streets = run?.runId === message.runId ? run.streets : null;
        const network =
          streets && streets === this.loaded && streets.url === this.sourceUrl
            ? {
                bounds: streets.rects,
                collection: clipNetwork(
                  { type: 'FeatureCollection', features: streets.features },
                  message.scope,
                ),
              }
            : null;
        this.post({ type: 'networkReady', requestId: message.requestId, network });
        return;
      }
      case 'downloaded':
        this.post({
          type: 'downloadedReady',
          requestId: message.requestId,
          runId: message.runId,
          streets: this.downloadedStreets(message.runId),
        });
        return;
      case 'inspect':
        this.post({
          type: 'inspected',
          requestId: message.requestId,
          runId: message.runId,
          detail: this.inspect(message.runId, message.fsId),
        });
        return;
    }
  }

  dispose(): void {
    this.current?.abort.abort();
    this.store.dispose();
    if (this.squaresTimer !== null) clearTimeout(this.squaresTimer);
    this.squaresTimer = null;
  }

  private async checkSource(url: string): Promise<SourceCheck> {
    const check = await this.client.checkLayer(url, null, CHECK_TIMEOUT_MS);
    this.scheduleSquaresPost();
    return check.ok
      ? {
          ok: true,
          objectIdField: check.objectIdField,
          maxRecordCount: check.maxRecordCount,
          missingOptional: check.missingOptional,
        }
      : { ok: false, error: check.error };
  }

  private async build(runId: number, request: BuildRequest): Promise<void> {
    const previous = this.current;
    if (previous) {
      previous.abort.abort();
      await previous.done;
    }
    const abort = new AbortController();
    let finish = (): void => {};
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const current: CurrentBuild = { runId, abort, done };
    this.current = current;
    try {
      this.post(await this.runBuild(runId, request, abort.signal));
    } finally {
      if (this.current === current) this.current = null;
      finish();
    }
  }

  private async runBuild(
    runId: number,
    request: BuildRequest,
    signal: AbortSignal,
  ): Promise<BuildReply> {
    const started = this.now();
    const fail = (error: string, cancelled: boolean): BuildReply => ({
      type: 'built',
      runId,
      ok: false,
      cancelled,
      error,
      timings: { workerMs: this.now() - started },
    });
    const url = this.sourceUrl;
    if (url === null) return fail('No street source is set.', false);
    if (request.locations.length === 0) return fail('Add at least one stop.', false);
    try {
      const speed = request.walkSpeedMph;
      const budgets = activeBudgets(request.visibleMinutes, request.hiddenMinutes, request.mode);
      const reach = reachKm(Math.max(...budgets), speed);
      const boxes: Box[] = request.locations.map((location) => {
        const box = reachBox(location.lng, location.lat, reach);
        if (box === null) throw new Error(`location ${location.name} has invalid coordinates`);
        return box;
      });

      const streetsStarted = this.now();
      const streets = await this.streetsFor(url, boxes, runId, signal);
      const streetsMs = this.now() - streetsStarted;

      const shape = shapeKm(request.shape);
      const budgetsKm = budgets.map((minutes) => budgetKm(minutes, speed));
      const displayedMinutes = Math.min(request.visibleMinutes, maxBudgetMinutes(request.mode));
      const streetsBudgetKm = budgetKm(displayedMinutes, speed);
      const penaltyKm = crossingPenaltyKm(request.crossing, speed * KM_PER_MILE);
      const reports: EntryReport[] = [];
      const entries: RunEntry[] = [];
      const floods: LocationFlood[] = [];
      const walkshedsStarted = this.now();
      const total = request.locations.length;
      for (let i = 0; i < total; i++) {
        if (i > 0) await this.yieldNow();
        if (signal.aborted) throw new BuildStopped(CANCELLED, true);
        const location = request.locations[i];
        if (!location) continue;
        const result = computeWalkshed(streets.graph, {
          origin: [location.lng, location.lat],
          budgetsKm,
          streetsBudgetKm,
          shape,
          penaltyKm,
          snapMaxKm: SNAP_MAX_KM,
          now: this.now,
        });
        if (result.ok) {
          entries.push({
            locationId: location.id,
            bands: result.bands.map((band, k) => ({
              minutes: budgets[k] ?? Number.NaN,
              polygon: band.polygon,
            })),
            streets: result.reachableStreets,
          });
          floods.push({
            locationId: location.id,
            distMap: result.distMap,
            snap: result.snap,
            limitKm: streetsBudgetKm,
          });
          reports.push({
            locationId: location.id,
            status: 'ok',
            reason: null,
            snap: {
              lng: result.snap.coord[0],
              lat: result.snap.coord[1],
              distFt: result.snap.distKm / FT_TO_KM,
              fsId: result.snap.fsId,
            },
            nodeCount: result.reachableCount,
            gridFtPlanned: result.gridKmPlanned / FT_TO_KM,
            gridFtUsed: result.gridKmUsed / FT_TO_KM,
            timings: result.timings,
          });
        } else {
          reports.push({
            locationId: location.id,
            status: 'rejected',
            reason: REASON_TEXT[result.reason],
            snap: null,
            nodeCount: 0,
            gridFtPlanned: null,
            gridFtUsed: null,
            timings: result.timings,
          });
        }
        if (total > 1) {
          this.post({
            type: 'progress',
            runId,
            text: `Calculating walksheds… ${i + 1} of ${total} done`,
          });
        }
      }
      const walkshedsMs = this.now() - walkshedsStarted;

      this.lastRun = {
        runId,
        streets: streets.loaded,
        floods,
        kmPerMinute: (speed * KM_PER_MILE) / 60,
        entries,
        visibleMinutes: displayedMinutes,
        flattenOverlaps: request.flattenOverlaps,
      };
      const fill = this.fillFor(this.lastRun, null);
      return {
        type: 'built',
        runId,
        ok: true,
        entries: reports,
        fill,
        timings: {
          workerMs: this.now() - started,
          streetsMs: streets.reused ? 0 : streetsMs - streets.report.buildMs,
          networkMs: streets.reused ? 0 : streets.report.buildMs,
          walkshedsMs,
        },
        streets: { ...streets.report, reused: streets.reused },
      };
    } catch (error) {
      if (error instanceof BuildStopped) return fail(error.message, error.cancelled);
      if (signal.aborted) return fail(CANCELLED, true);
      return fail(`Walkshed build failed: ${errorText(error)}`, false);
    }
  }

  /** Reuses the loaded streets when they cover every box; otherwise downloads. */
  private async streetsFor(
    url: string,
    boxes: readonly Box[],
    runId: number,
    signal: AbortSignal,
  ): Promise<{
    graph: WalkGraph;
    loaded: LoadedStreets;
    reused: boolean;
    report: Omit<StreetsReport, 'reused'>;
  }> {
    const loaded = this.loaded;
    if (loaded && loaded.url === url && boxesContain(loaded.rects, boxes)) {
      return {
        graph: loaded.graph,
        loaded,
        reused: true,
        report: {
          ...loaded.report,
          requests: 0,
          pages: 0,
          bytes: 0,
          transferBytes: loaded.report.transferBytes === null ? null : 0,
          downloadMs: 0,
          buildMs: 0,
        },
      };
    }

    const downloadStarted = this.now();
    const plan = this.store.squaresFor(boxes);
    const missing = plan.missing;
    const downloads = new AbortController();
    const stopDownloads = (): void => downloads.abort();
    signal.addEventListener('abort', stopDownloads);
    if (signal.aborted) downloads.abort();
    let done = 0;
    let requests = 0;
    let pages = 0;
    let bytes = 0;
    const postProgress = (): void =>
      this.post({
        type: 'progress',
        runId,
        text: `Downloading streets… ${done} of ${missing.length} squares`,
      });
    // The background starts nothing while this build downloads.
    if (missing.length > 0) this.store.holdBackground(true);
    let fresh: SquarePayload[];
    try {
      if (missing.length > 0) postProgress();
      const results = await runLimited(
        missing,
        this.buildConcurrency,
        downloads.signal,
        async (square) => {
          try {
            // The background may have finished this square since the plan was made.
            const stored = this.store.stored(square.key);
            if (stored) {
              done++;
              postProgress();
              return stored;
            }
            // Reuse a background download of this square instead of requesting it again.
            const shared = this.store.pending(square.key);
            if (shared) {
              const payload = await untilAborted(shared, downloads.signal);
              if (payload) {
                done++;
                postProgress();
                return payload;
              }
              if (downloads.signal.aborted) throw new BuildStopped(CANCELLED, true);
              // The background attempt failed: download it here.
            }
            const result = await this.client.fetchSquare(url, square.rect, downloads.signal, {
              pageCap: BUILD_PAGE_CAP,
              timeoutMs: BUILD_TIMEOUT_MS,
            });
            requests += result.requests;
            pages += result.pages;
            bytes += result.bytes ?? 0;
            if (!result.ok) {
              if (signal.aborted) throw new BuildStopped(CANCELLED, true);
              if (result.tooBig) {
                throw new BuildStopped(
                  `${STOPPED}square ${square.key} exceeded ${BUILD_PAGE_CAP} pages; the area is too large.`,
                  false,
                );
              }
              throw new BuildStopped(result.error, false);
            }
            this.store.store(square, result.payload);
            done++;
            postProgress();
            return result.payload;
          } catch (error) {
            // Stops the other running requests at once; runLimited reports only the first error.
            downloads.abort();
            throw error;
          }
        },
      );
      if (signal.aborted) throw new BuildStopped(CANCELLED, true);
      // Plan order, not finishing order, so the merged features match a sequential download.
      fresh = results.map((payload, i) => {
        if (payload === undefined) throw new Error(`square ${missing[i]?.key} was not downloaded`);
        return payload;
      });
    } catch (error) {
      downloads.abort();
      throw error;
    } finally {
      signal.removeEventListener('abort', stopDownloads);
      if (missing.length > 0) this.store.holdBackground(false);
    }
    const downloadEnded = this.now();
    const downloadMs = downloadEnded - downloadStarted;

    const buildStarted = this.now();
    const payloads = [...plan.ready.map((square) => square.payload), ...fresh];
    const oidField = payloads[0]?.objectIdField ?? '';
    if (payloads.some((payload) => payload.objectIdField !== oidField)) {
      throw new BuildStopped(`${FAILED}stored squares disagree on the object id field`, false);
    }
    // Neighbouring squares share the features that cross their edges.
    const seen = new Set<string>();
    const merged: unknown[] = [];
    for (const payload of payloads) {
      for (const feature of payload.features) {
        const id = objectId(feature, oidField);
        if (id !== null) {
          if (seen.has(id)) continue;
          seen.add(id);
        }
        merged.push(feature);
      }
    }
    const conversion = toStreetFeatures(merged, DEFAULT_PRESET, oidField);
    if (conversion.report.skipped > 0) {
      throw new BuildStopped(
        `${FAILED}${conversion.report.skipped} features had no usable geometry or object id`,
        false,
      );
    }
    const features: StreetFeature[] = conversion.collection.features;
    if (features.length === 0) throw new BuildStopped('No streets found in this area.', false);
    if (this.sourceUrl !== url) {
      throw new BuildStopped('Street source changed while loading; nothing was loaded.', false);
    }
    const graph = buildGraph(features);
    const buildMs = this.now() - buildStarted;
    const rects: Box[] = [];
    for (const box of boxes) {
      const rect = coverRect(box, SQUARE_DEG);
      if (rect !== null) rects.push(rect);
    }
    const meta = this.client.lastMetadata(url);
    const report: Omit<StreetsReport, 'reused'> = {
      features: features.length,
      requests,
      pages,
      bytes,
      // Read after the graph is built, so the browser has recorded every download's timing.
      transferBytes: this.meter.between(downloadStarted, downloadEnded),
      squaresReady: plan.ready.length,
      squaresTotal: plan.ready.length + plan.missing.length,
      downloadMs,
      buildMs,
      nodeCheck: conversion.report.nodeCheck,
      splits: conversion.report.splits,
      merges: conversion.report.merges,
      missingOptional: meta?.ok ? meta.missingOptional : [],
    };
    const sourceProperties = new Map<number, Record<string, unknown>>();
    for (const feature of merged) {
      const properties = propertiesOf(feature);
      const id = properties?.[oidField];
      if (properties && typeof id === 'number') sourceProperties.set(id, properties);
    }
    const next: LoadedStreets = {
      url,
      graph,
      rects,
      report,
      features,
      objectIdField: oidField,
      sourceProperties,
      components: null,
      downloadedLines: null,
    };
    this.loaded = next;
    return { graph, loaded: next, reused: false, report };
  }

  private fillFor(run: LastRun, ids: ReadonlySet<string> | null): FillFeature[] {
    const entries: DisplayEntry[] = run.entries
      .filter((entry) => ids === null || ids.has(entry.locationId))
      .map((entry) => ({
        locationId: entry.locationId,
        bands: entry.bands.filter((band) => band.minutes === run.visibleMinutes),
      }));
    return fillFeatures(entries, run.flattenOverlaps);
  }

  private displayFill(runId: number, locationIds: readonly string[]): FillFeature[] {
    const run = this.lastRun;
    if (!run || run.runId !== runId) return [];
    return this.fillFor(run, new Set(locationIds));
  }

  private reachableStreets(runId: number, locationIds: readonly string[]): LineFeature[] {
    const run = this.lastRun;
    if (!run || run.runId !== runId) return [];
    const ids = new Set(locationIds);
    return run.entries.filter((entry) => ids.has(entry.locationId)).flatMap((e) => e.streets);
  }

  /** Every loaded street, one line per part, for the last run's street set. */
  private downloadedStreets(runId: number): LineFeature[] {
    const run = this.lastRun;
    if (!run || run.runId !== runId) return [];
    const streets = run.streets;
    streets.downloadedLines ??= streets.features.flatMap((feature) => {
      const parts =
        feature.geometry.type === 'LineString'
          ? [feature.geometry.coordinates]
          : feature.geometry.coordinates;
      return parts
        .filter((part) => part.length >= 2)
        .map(
          (part): LineFeature => ({
            type: 'Feature',
            properties: { fsId: feature.properties.fsId },
            geometry: { type: 'LineString', coordinates: part.map((c) => [c[0], c[1]]) },
          }),
        );
    });
    return streets.downloadedLines;
  }

  private inspect(runId: number, fsId: number): StreetDetail | null {
    const run = this.lastRun;
    if (!run || run.runId !== runId) return null;
    const streets = run.streets;
    streets.components ??= componentLabels(streets.graph);
    const properties = streets.sourceProperties.get(fsId) ?? {};
    return describeStreet(
      streets.graph,
      fsId,
      run.floods,
      streets.components,
      run.kmPerMinute,
      {
        objectIdField: streets.objectIdField,
        fields: Object.entries(properties),
        missingOptional: streets.report.missingOptional,
      },
      SQUARE_DEG,
    );
  }

  private scheduleSquaresPost(): void {
    if (this.squaresTimer !== null) return;
    const wait = Math.max(0, this.lastSquaresPost + SQUARES_POST_MS - Date.now());
    this.squaresTimer = setTimeout(() => {
      this.squaresTimer = null;
      this.lastSquaresPost = Date.now();
      this.post({
        type: 'squares',
        statusLine: this.store.statusLine(),
        stats: this.store.stats(),
        usage: { ...this.client.usage(), transferBytes: this.meter.total() },
      });
    }, wait);
  }
}

function hostOf(url: string | null): string | null {
  if (url === null) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

function propertiesOf(feature: unknown): Record<string, unknown> | null {
  if (typeof feature !== 'object' || feature === null) return null;
  const properties = (feature as { properties?: unknown }).properties;
  if (typeof properties !== 'object' || properties === null) return null;
  return properties as Record<string, unknown>;
}

function objectId(feature: unknown, field: string): string | null {
  const properties = propertiesOf(feature);
  if (properties === null) return null;
  const value = properties[field];
  return value === undefined || value === null ? null : String(value);
}
