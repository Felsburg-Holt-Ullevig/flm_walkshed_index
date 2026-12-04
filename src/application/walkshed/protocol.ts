/**
 * Messages between the page and the walkshed worker. Type-only imports keep
 * the geometry library out of the page bundle.
 */
import type { FillFeature } from '../../domain/walkshed/display';
import type { StoreStats } from './square-store';

export type { FillFeature };

export interface BuildLocation {
  id: string;
  name: string;
  lng: number;
  lat: number;
}

export interface BuildRequest {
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

export interface StreetsReport {
  /** True when the loaded streets already covered the build. */
  reused: boolean;
  features: number;
  requests: number;
  pages: number;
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
  properties: Record<string, never>;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}

export type SourceCheck =
  | { ok: true; objectIdField: string; maxRecordCount: number; missingOptional: string[] }
  | { ok: false; error: string };

export type ToWorker =
  | { type: 'configure'; url: string | null }
  | { type: 'setPoints'; points: { lng: number; lat: number }[]; reachKm: number }
  | { type: 'setHidden'; hidden: boolean }
  | { type: 'checkSource'; requestId: number; url: string }
  | { type: 'build'; runId: number; request: BuildRequest }
  | { type: 'cancel'; runId: number }
  | { type: 'display'; requestId: number; runId: number; locationIds: string[] }
  | { type: 'streets'; requestId: number; runId: number; locationIds: string[] };

export type FromWorker =
  | BuildReply
  | { type: 'progress'; runId: number; text: string }
  | { type: 'sourceChecked'; requestId: number; result: SourceCheck }
  | { type: 'displayed'; requestId: number; runId: number; fill: FillFeature[] }
  | { type: 'streetsReady'; requestId: number; runId: number; streets: LineFeature[] }
  | { type: 'squares'; statusLine: string; stats: StoreStats }
  | { type: 'failed'; requestId: number | null; runId: number | null; error: string };
