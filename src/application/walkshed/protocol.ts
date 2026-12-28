/**
 * Messages between the page and the walkshed worker. Type-only imports keep
 * the geometry library out of the page bundle.
 */
import type { FillFeature } from '../../domain/walkshed/display';
import type { WorkspaceSettings } from '../../domain/walkshed/input-mode';
import type { StreetDetail } from '../../domain/walkshed/inspect';
import type { RunRecord } from '../../domain/walkshed/results';
import type { BudgetMode } from '../../domain/walkshed/settings';
import type { StoreStats } from './square-store';

export interface SavedWalkshed {
  record: RunRecord;
  reply: Extract<BuildReply, { ok: true }>;
  request: BuildRequest;
  sourceUrl: string;
  illustrative: boolean;
  settings: WorkspaceSettings;
}

export type { FillFeature };

export interface BuildLocation {
  id: string;
  name: string;
  lng: number;
  lat: number;
}

export interface BuildRequest {
  /** Existing version 1 saved runs may omit this field. */
  mode?: BudgetMode;
  locations: BuildLocation[];
  visibleMinutes: number;
  hiddenMinutes: readonly (number | null)[];
  walkSpeedMph: number;
  shape: { holeAcres: number; gridFt: number; offStreetFt: number };
  crossing: { majorSec: number; minorSec: number };
  flattenOverlaps: boolean;
}

export interface EntryTimings {
  snapMs: number;
  floodMs: number;
  shapeMs: number;
}

export interface EntryReport {
  locationId: string;
  status: 'ok' | 'rejected';
  /** User-facing text when rejected. */
  reason: string | null;
  snap: { lng: number; lat: number; distFt: number; fsId: number } | null;
  nodeCount: number;
  gridFtPlanned: number | null;
  gridFtUsed: number | null;
  timings: EntryTimings;
}

/** Street-server traffic for the current source since it was set in this page session. */
export interface SessionUsage {
  requests: number;
  /** Response bodies received, uncompressed. */
  bytes: number;
  /** Compressed bytes transferred; null when the server does not report sizes. */
  transferBytes: number | null;
}

export interface StreetsReport {
  /** True when the loaded streets already covered the build. */
  reused: boolean;
  features: number;
  requests: number;
  pages: number;
  /** Response bodies received for this run, uncompressed. */
  bytes: number;
  /** Compressed bytes transferred for this run; null when the server does not report sizes. */
  transferBytes: number | null;
  squaresReady: number;
  squaresTotal: number;
  downloadMs: number;
  buildMs: number;
  nodeCheck: boolean;
  splits: number;
  merges: number;
  missingOptional: string[];
}

export interface BuildTimings {
  workerMs: number;
  streetsMs: number;
  networkMs: number;
  walkshedsMs: number;
}

export type BuildReply =
  | {
      type: 'built';
      runId: number;
      ok: true;
      entries: EntryReport[];
      fill: FillFeature[];
      timings: BuildTimings;
      streets: StreetsReport;
    }
  | {
      type: 'built';
      runId: number;
      ok: false;
      cancelled: boolean;
      error: string;
      timings: { workerMs: number };
    };

export interface LineFeature {
  type: 'Feature';
  /** Object id of the street feature the line belongs to. */
  properties: { fsId: number };
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}

export type { StreetDetail };

export type SourceCheck =
  | { ok: true; objectIdField: string; maxRecordCount: number; missingOptional: string[] }
  | { ok: false; error: string };

export interface DisplayStreets {
  bounds: import('../../domain/prefetch-grid').Box[];
  collection: import('../../adapters/featureserver/layer').StreetCollection;
}

export type ToWorker =
  | {
      type: 'network';
      requestId: number;
      runId: number;
      scope: import('../../adapters/featureserver/network-scope').NetworkScope;
    }
  | { type: 'configure'; url: string | null; token?: string }
  | { type: 'setPoints'; points: { lng: number; lat: number }[]; reachKm: number }
  | { type: 'setHidden'; hidden: boolean }
  | { type: 'checkSource'; requestId: number; url: string }
  | { type: 'build'; runId: number; request: BuildRequest }
  | { type: 'cancel'; runId: number }
  | { type: 'display'; requestId: number; runId: number; locationIds: string[] }
  | { type: 'streets'; requestId: number; runId: number; locationIds: string[] }
  | { type: 'downloaded'; requestId: number; runId: number }
  | { type: 'inspect'; requestId: number; runId: number; fsId: number };

export type FromWorker =
  | { type: 'networkReady'; requestId: number; network: DisplayStreets | null }
  | BuildReply
  | { type: 'progress'; runId: number; text: string }
  | { type: 'sourceChecked'; requestId: number; result: SourceCheck }
  | { type: 'displayed'; requestId: number; runId: number; fill: FillFeature[] }
  | { type: 'streetsReady'; requestId: number; runId: number; streets: LineFeature[] }
  | { type: 'downloadedReady'; requestId: number; runId: number; streets: LineFeature[] }
  | { type: 'inspected'; requestId: number; runId: number; detail: StreetDetail | null }
  | { type: 'squares'; statusLine: string; stats: StoreStats; usage: SessionUsage }
  | { type: 'failed'; requestId: number | null; runId: number | null; error: string };
