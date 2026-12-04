import { nodeTier } from './crossing-cost';
import { distanceKm } from './distance';

export type Position = readonly [number, number];

export interface Edge {
  node: string;
  weight: number;
  hwy: string;
}

export interface Segment {
  startKey: string;
  endKey: string;
  startCoord: Position;
  endCoord: Position;
  hwy: string;
  wayId: number | null;
  fsId: number;
  name: string;
}

export interface WalkGraph {
  adjacency: Map<string, Edge[]>;
  segments: Segment[];
  segGrid: Map<string, number[]>;
  gridLatDeg: number;
  gridLngDeg: number;
  nodeTier: Map<string, 'major' | 'minor'>;
  featureCount: number;
}

// Structural so the domain does not import the adapter's street types.
export interface GraphInputFeature {
  geometry:
    | { type: 'LineString'; coordinates: readonly Position[] }
    | { type: 'MultiLineString'; coordinates: readonly (readonly Position[])[] }
    | null;
  properties: { highway?: string; name?: string; wayId?: number | null; fsId: number };
}

const GRID_CELL_KM = 0.5;
const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG_EQUATOR = 111.32;

// Two line ends join when their coordinates agree to six decimals.
export function nodeKey(c: Position): string {
  return `${c[0].toFixed(6)},${c[1].toFixed(6)}`;
}

export function keyToCoord(key: string): [number, number] {
  const parts = key.split(',');
  return [Number.parseFloat(parts[0] ?? ''), Number.parseFloat(parts[1] ?? '')];
}

export function gridKey(gx: number, gy: number): string {
  return `${gx},${gy}`;
}

export function gridCellOf(
  lng: number,
  lat: number,
  gridLngDeg: number,
  gridLatDeg: number,
): [number, number] {
  return [Math.floor(lng / gridLngDeg), Math.floor(lat / gridLatDeg)];
}

function addEdge(
  adjacency: Map<string, Edge[]>,
  fromKey: string,
  toKey: string,
  weight: number,
  hwy: string,
): void {
  const from = adjacency.get(fromKey);
  if (from) from.push({ node: toKey, weight, hwy });
  else adjacency.set(fromKey, [{ node: toKey, weight, hwy }]);
  const to = adjacency.get(toKey);
  if (to) to.push({ node: fromKey, weight, hwy });
  else adjacency.set(toKey, [{ node: fromKey, weight, hwy }]);
}

function buildSegGrid(
  segments: readonly Segment[],
  gridLatDeg: number,
  gridLngDeg: number,
): Map<string, number[]> {
  const grid = new Map<string, number[]>();
  segments.forEach((seg, i) => {
    const a = gridCellOf(seg.startCoord[0], seg.startCoord[1], gridLngDeg, gridLatDeg);
    const b = gridCellOf(seg.endCoord[0], seg.endCoord[1], gridLngDeg, gridLatDeg);
    for (let gx = Math.min(a[0], b[0]); gx <= Math.max(a[0], b[0]); gx++) {
      for (let gy = Math.min(a[1], b[1]); gy <= Math.max(a[1], b[1]); gy++) {
        const key = gridKey(gx, gy);
        const bucket = grid.get(key);
        if (bucket) bucket.push(i);
        else grid.set(key, [i]);
      }
    }
  });
  return grid;
}

// Intersections only: nodes with fewer than three incident segments have no tier.
function buildNodeTierMap(adjacency: ReadonlyMap<string, readonly Edge[]>) {
  const map = new Map<string, 'major' | 'minor'>();
  for (const [key, edges] of adjacency) {
    const tier = nodeTier(edges.map((e) => e.hwy));
    if (tier) map.set(key, tier);
  }
  return map;
}

export function buildGraph(features: readonly GraphInputFeature[]): WalkGraph {
  // Sorting by fsId makes segment order, and so snapping ties, independent of
  // the order in which street squares were downloaded.
  const sorted = [...features].sort((a, b) => a.properties.fsId - b.properties.fsId);
  const adjacency = new Map<string, Edge[]>();
  const segments: Segment[] = [];
  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

  for (const f of sorted) {
    const geom = f.geometry;
    if (!geom) continue;
    const props = f.properties;
    const hwy = props.highway || '';
    const name = props.name || '';
    const wayId = props.wayId ?? null;

    const lines: (readonly Position[])[] = [];
    if (geom.type === 'LineString') {
      if (geom.coordinates.length >= 2) lines.push(geom.coordinates);
    } else {
      for (const part of geom.coordinates) {
        if (part.length >= 2) lines.push(part);
      }
    }

    for (const coords of lines) {
      for (let j = 0; j < coords.length - 1; j++) {
        const c1 = coords[j];
        const c2 = coords[j + 1];
        if (!c1 || !c2) continue;
        const k1 = nodeKey(c1);
        const k2 = nodeKey(c2);
        addEdge(adjacency, k1, k2, distanceKm(c1, c2), hwy);
        segments.push({
          startKey: k1,
          endKey: k2,
          startCoord: c1,
          endCoord: c2,
          hwy,
          wayId,
          fsId: props.fsId,
          name,
        });
        minLat = Math.min(minLat, c1[1], c2[1]);
        maxLat = Math.max(maxLat, c1[1], c2[1]);
      }
    }
  }

  const gridLatDeg = GRID_CELL_KM / KM_PER_DEG_LAT;
  const midLat = segments.length > 0 ? (minLat + maxLat) / 2 : 0;
  const gridLngDeg = GRID_CELL_KM / (KM_PER_DEG_LNG_EQUATOR * Math.cos((midLat * Math.PI) / 180));

  return {
    adjacency,
    segments,
    segGrid: buildSegGrid(segments, gridLatDeg, gridLngDeg),
    gridLatDeg,
    gridLngDeg,
    nodeTier: buildNodeTierMap(adjacency),
    featureCount: features.length,
  };
}
