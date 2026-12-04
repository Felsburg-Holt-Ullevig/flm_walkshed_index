/**
 * Debug inspection of one street feature: its geometry, its graph nodes and how each built
 * walkshed treated it. Pure: no React, DOM or storage access.
 */
import { squaresForBox } from '../prefetch-grid';
import { distanceKm } from './distance';
import { gridCellOf, gridKey, keyToCoord, type WalkGraph } from './graph';
import { FT_TO_KM } from './settings';
import type { SnapResult } from './snap';

/** Distinct nodes closer than this to a street end are reported as possible missed joins. */
export const NEAR_NODE_KM = 0.001;

export type StreetReach = 'reached' | 'partly' | 'beyond-budget' | 'not-connected';

export const REACH_TEXT: Record<StreetReach, string> = {
  reached: 'Reached: every vertex is within the walk time',
  partly: 'Partly reached: some vertices are within the walk time',
  'beyond-budget': 'Not reached: connected, but farther than the walk time',
  'not-connected': 'Not reached: not connected to the streets reached from this location',
};

export interface EndNode {
  key: string;
  /** Street segments meeting at the node; 1 means a dead end. */
  degree: number;
  /** Other graph nodes within NEAR_NODE_KM, which look joined on the map but are not. */
  nearbyKeys: string[];
}

export interface LocationReach {
  locationId: string;
  reach: StreetReach;
  /** Walk minutes at the first and last vertex; null when the flood did not settle the node. */
  startMinutes: number | null;
  endMinutes: number | null;
  reachedVertices: number;
  vertexCount: number;
  /** True when this location snapped onto this street. */
  snapped: boolean;
}

export interface StreetDetail {
  fsId: number;
  objectIdField: string;
  /** Source attributes in the order the layer returned them. */
  fields: [string, unknown][];
  missingOptional: string[];
  lengthFt: number;
  vertexCount: number;
  segmentCount: number;
  squares: string[];
  start: EndNode;
  end: EndNode;
  locations: LocationReach[];
}

export interface LocationFlood {
  locationId: string;
  distMap: ReadonlyMap<string, number>;
  snap: SnapResult;
  /** Distance limit of the displayed walk time. */
  limitKm: number;
}

/** Connected-component label per node, so reachability questions are answered in O(1). */
export function componentLabels(graph: WalkGraph): Map<string, number> {
  const labels = new Map<string, number>();
  let next = 0;
  for (const start of graph.adjacency.keys()) {
    if (labels.has(start)) continue;
    const label = next++;
    labels.set(start, label);
    const stack = [start];
    while (stack.length > 0) {
      const key = stack.pop() as string;
      for (const edge of graph.adjacency.get(key) ?? []) {
        if (labels.has(edge.node)) continue;
        labels.set(edge.node, label);
        stack.push(edge.node);
      }
    }
  }
  return labels;
}

function nearbyKeys(graph: WalkGraph, key: string): string[] {
  const coord = keyToCoord(key);
  const [gx, gy] = gridCellOf(coord[0], coord[1], graph.gridLngDeg, graph.gridLatDeg);
  const found = new Set<string>();
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (const index of graph.segGrid.get(gridKey(gx + dx, gy + dy)) ?? []) {
        const seg = graph.segments[index];
        if (!seg) continue;
        for (const [other, at] of [
          [seg.startKey, seg.startCoord],
          [seg.endKey, seg.endCoord],
        ] as const) {
          if (other !== key && distanceKm(coord, at) < NEAR_NODE_KM) found.add(other);
        }
      }
    }
  }
  return [...found].sort();
}

function endNode(graph: WalkGraph, key: string): EndNode {
  return {
    key,
    degree: graph.adjacency.get(key)?.length ?? 0,
    nearbyKeys: nearbyKeys(graph, key),
  };
}

/**
 * Describes one street feature, or returns null when the graph has no segment with that
 * object id. `kmPerMinute` converts flood distances to walk minutes.
 */
export function describeStreet(
  graph: WalkGraph,
  fsId: number,
  floods: readonly LocationFlood[],
  components: ReadonlyMap<string, number>,
  kmPerMinute: number,
  source: { objectIdField: string; fields: [string, unknown][]; missingOptional: string[] },
  squareDeg: number,
): StreetDetail | null {
  const segments = graph.segments.filter((seg) => seg.fsId === fsId);
  const first = segments[0];
  const last = segments[segments.length - 1];
  if (!first || !last) return null;

  const keys = new Set<string>();
  let lengthKm = 0;
  let west = Number.POSITIVE_INFINITY;
  let south = Number.POSITIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  let north = Number.NEGATIVE_INFINITY;
  for (const seg of segments) {
    keys.add(seg.startKey);
    keys.add(seg.endKey);
    lengthKm += distanceKm(seg.startCoord, seg.endCoord);
    for (const c of [seg.startCoord, seg.endCoord]) {
      west = Math.min(west, c[0]);
      east = Math.max(east, c[0]);
      south = Math.min(south, c[1]);
      north = Math.max(north, c[1]);
    }
  }

  const minutes = (km: number | undefined) => (km === undefined ? null : km / kmPerMinute);
  const locations = floods.map((flood): LocationReach => {
    let reachedVertices = 0;
    for (const key of keys) {
      const d = flood.distMap.get(key);
      if (d !== undefined && d <= flood.limitKm) reachedVertices++;
    }
    const snapped = flood.snap.fsId === fsId;
    let reach: StreetReach;
    if (reachedVertices === keys.size) reach = 'reached';
    else if (reachedVertices > 0 || snapped) reach = 'partly';
    else {
      const origin = components.get(flood.snap.segStartKey);
      reach =
        origin !== undefined && components.get(first.startKey) === origin
          ? 'beyond-budget'
          : 'not-connected';
    }
    return {
      locationId: flood.locationId,
      reach,
      startMinutes: minutes(flood.distMap.get(first.startKey)),
      endMinutes: minutes(flood.distMap.get(last.endKey)),
      reachedVertices,
      vertexCount: keys.size,
      snapped,
    };
  });

  return {
    fsId,
    objectIdField: source.objectIdField,
    fields: source.fields,
    missingOptional: source.missingOptional,
    lengthFt: lengthKm / FT_TO_KM,
    vertexCount: keys.size,
    segmentCount: segments.length,
    squares: squaresForBox([west, south, east, north], squareDeg).map((s) => s.key),
    start: endNode(graph, first.startKey),
    end: endNode(graph, last.endKey),
    locations,
  };
}
