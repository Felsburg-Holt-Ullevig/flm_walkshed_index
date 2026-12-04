import { gridCellOf, gridKey, nodeKey, type Position, type WalkGraph } from './graph';

export interface SnapResult {
  coord: [number, number];
  key: string;
  segStartKey: string;
  segEndKey: string;
  segStartCoord: Position;
  segEndCoord: Position;
  distKm: number;
  segmentIndex: number;
  fsId: number;
}

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG_EQUATOR = 111.32;

// Nearest point on segment A-B in local kilometres around the query point
// (equirectangular), which is the origin of that local frame.
function nearestOnSegmentKm(
  queryLng: number,
  queryLat: number,
  kmPerDegLng: number,
  kmPerDegLat: number,
  a: Position,
  b: Position,
): { distKm: number; lng: number; lat: number } {
  const ax = (a[0] - queryLng) * kmPerDegLng;
  const ay = (a[1] - queryLat) * kmPerDegLat;
  const bx = (b[0] - queryLng) * kmPerDegLng;
  const by = (b[1] - queryLat) * kmPerDegLat;
  const dx = bx - ax;
  const dy = by - ay;
  let t: number;
  if (dx === 0 && dy === 0) {
    t = 0;
  } else {
    t = -(ax * dx + ay * dy) / (dx * dx + dy * dy);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const nx = ax + t * dx;
  const ny = ay + t * dy;
  return {
    distKm: Math.sqrt(nx * nx + ny * ny),
    lng: queryLng + nx / kmPerDegLng,
    lat: queryLat + ny / kmPerDegLat,
  };
}

export function snapToNetwork(
  graph: WalkGraph,
  lngLat: Position,
  maxKm: number,
): SnapResult | null {
  if (graph.segments.length === 0) return null;
  const queryLng = lngLat[0];
  const queryLat = lngLat[1];
  const kmPerDegLng = KM_PER_DEG_LNG_EQUATOR * Math.cos((queryLat * Math.PI) / 180);
  let bestDist = Number.POSITIVE_INFINITY;
  let bestIndex = -1;
  let bestLng = 0;
  let bestLat = 0;

  const consider = (idx: number): void => {
    const seg = graph.segments[idx];
    if (!seg) return;
    const np = nearestOnSegmentKm(
      queryLng,
      queryLat,
      kmPerDegLng,
      KM_PER_DEG_LAT,
      seg.startCoord,
      seg.endCoord,
    );
    // Exact ties go to the northernmost snap point, then the lowest segment
    // index, so the result never depends on visit order.
    const better =
      bestIndex < 0 ||
      np.distKm < bestDist ||
      (np.distKm === bestDist && (np.lat > bestLat || (np.lat === bestLat && idx < bestIndex)));
    if (better) {
      bestDist = np.distKm;
      bestIndex = idx;
      bestLng = np.lng;
      bestLat = np.lat;
    }
  };

  // Only the 3x3 cells around the query are searched; 0.5 km cells cover any
  // limit up to 0.5 km, which includes the product snap limit.
  const [gx0, gy0] = gridCellOf(queryLng, queryLat, graph.gridLngDeg, graph.gridLatDeg);
  const seen = new Set<number>();
  for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) {
    for (let gy = gy0 - 1; gy <= gy0 + 1; gy++) {
      for (const idx of graph.segGrid.get(gridKey(gx, gy)) ?? []) {
        if (seen.has(idx)) continue;
        seen.add(idx);
        consider(idx);
      }
    }
  }

  const best = graph.segments[bestIndex];
  if (!best || bestDist > maxKm) return null;
  const coord: [number, number] = [bestLng, bestLat];
  return {
    coord,
    key: nodeKey(coord),
    segStartKey: best.startKey,
    segEndKey: best.endKey,
    segStartCoord: best.startCoord,
    segEndCoord: best.endCoord,
    distKm: bestDist,
    segmentIndex: bestIndex,
    fsId: best.fsId,
  };
}
