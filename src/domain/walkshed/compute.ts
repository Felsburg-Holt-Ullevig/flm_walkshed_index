/** One walkshed: snap, flood, reachable streets and band polygons. Pure: no React, DOM or storage access. */
import { type Penalty, runWalkFlood } from './flood';
import type { Position, WalkGraph } from './graph';
import { contourSamples } from './samples';
import { GRID_REFERENCE_KM, type ShapeSettingsKm } from './settings';
import { contour, type PolygonFeature, SAMPLE_STEP_CELLS, scaledGridKm } from './shape';
import type { SnapResult } from './snap';

export type LineFeature = {
  type: 'Feature';
  /** Object id of the street feature the line belongs to. */
  properties: { fsId: number };
  geometry: { type: 'LineString'; coordinates: [number, number][] };
};

export interface WalkshedRequest {
  origin: Position;
  budgetsKm: readonly number[]; // ascending, at least one
  streetsBudgetKm: number; // displayed band
  shape: ShapeSettingsKm;
  penaltyKm: Penalty | null;
  snapMaxKm: number;
  now?: () => number;
}

export interface Band {
  budgetKm: number;
  polygon: PolygonFeature | null;
  nodeCount: number;
}

export type WalkshedFailure = 'no-street-within-500-ft' | 'no-reachable-area';

export type WalkshedResult =
  | {
      ok: true;
      bands: Band[];
      reachableStreets: LineFeature[];
      reachableCount: number;
      /** Walking distance (km) to every node settled by the flood. */
      distMap: Map<string, number>;
      snap: SnapResult;
      gridKmPlanned: number;
      gridKmUsed: number;
      timings: { snapMs: number; floodMs: number; shapeMs: number };
    }
  | {
      ok: false;
      reason: WalkshedFailure;
      timings: { snapMs: number; floodMs: number; shapeMs: number };
    };

export const REASON_TEXT: Record<WalkshedFailure, string> = {
  'no-street-within-500-ft': 'No walkable street within 500 ft',
  'no-reachable-area': 'No reachable area (sparse or disconnected streets)',
};

function lineOf(a: Position, b: Position, fsId: number): LineFeature {
  return {
    type: 'Feature',
    properties: { fsId },
    geometry: {
      type: 'LineString',
      coordinates: [
        [a[0], a[1]],
        [b[0], b[1]],
      ],
    },
  };
}

export function computeWalkshed(graph: WalkGraph, req: WalkshedRequest): WalkshedResult {
  const now = req.now ?? (() => 0);
  // One flood at the largest budget serves every band.
  const floodBudgetKm = Math.max(...req.budgetsKm);
  const flood = runWalkFlood(graph, req.origin, floodBudgetKm, {
    penaltyKm: req.penaltyKm,
    snapMaxKm: req.snapMaxKm,
    now,
  });
  if (!flood) {
    return {
      ok: false,
      reason: 'no-street-within-500-ft',
      timings: { snapMs: 0, floodMs: 0, shapeMs: 0 },
    };
  }
  const { distMap, snap } = flood;
  const limit = req.streetsBudgetKm;

  // Both ends must be settled within the displayed budget: the flood ran at the
  // largest budget, so presence in distMap alone would draw the wider bands' streets.
  const reachableStreets: LineFeature[] = [];
  for (const seg of graph.segments) {
    const dStart = distMap.get(seg.startKey);
    const dEnd = distMap.get(seg.endKey);
    if (dStart !== undefined && dEnd !== undefined && dStart <= limit && dEnd <= limit) {
      reachableStreets.push(lineOf(seg.startCoord, seg.endCoord, seg.fsId));
    }
  }
  // Stubs tie the streets back to the snap point.
  const dSegStart = distMap.get(snap.segStartKey);
  if (dSegStart !== undefined && dSegStart <= limit) {
    reachableStreets.push(lineOf(snap.coord, snap.segStartCoord, snap.fsId));
  }
  const dSegEnd = distMap.get(snap.segEndKey);
  if (dSegEnd !== undefined && dSegEnd <= limit) {
    reachableStreets.push(lineOf(snap.coord, snap.segEndCoord, snap.fsId));
  }

  const tc0 = now();
  // The grid scales from a fixed reference distance, not from the walking speed.
  const gridKm = scaledGridKm(req.shape.gridKm, floodBudgetKm / GRID_REFERENCE_KM);
  const res = contour(
    contourSamples(graph, distMap, floodBudgetKm, gridKm * SAMPLE_STEP_CELLS, 1, true),
    req.budgetsKm,
    {
      gridKm,
      offStreetKm: req.shape.offStreetKm,
      costPerKm: 1,
      holeAcres: req.shape.holeAcres,
      roundKm: req.shape.roundKm,
    },
  );
  const shapeMs = Math.round(now() - tc0);

  const bands: Band[] = req.budgetsKm.map((b, k) => {
    let nodeCount = 0;
    for (const d of distMap.values()) if (d <= b) nodeCount++;
    return { budgetKm: b, polygon: res.bands[k] ?? null, nodeCount };
  });
  const timings = { snapMs: flood.snapMs, floodMs: flood.floodMs, shapeMs };
  if (!bands[0]?.polygon) return { ok: false, reason: 'no-reachable-area', timings };
  return {
    ok: true,
    bands,
    reachableStreets,
    reachableCount: distMap.size,
    distMap,
    snap,
    gridKmPlanned: res.gridKmPlanned,
    gridKmUsed: res.gridKmUsed,
    timings,
  };
}
