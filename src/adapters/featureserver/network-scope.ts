import buffer from '@turf/buffer';
import type { Feature, Position as GeoPosition, MultiPolygon, Polygon } from 'geojson';
import type { NetworkBounds } from './display-network';
import type { Position, StreetCollection } from './layer';

// Context for map display only; never an analytical walking budget or buffer fallback.
export const NETWORK_CONTEXT_FEET = 1000;
export interface NetworkScope {
  polygons: GeoPosition[][][];
  bounds: NetworkBounds;
}

export function networkScope(
  fills: readonly Feature<Polygon | MultiPolygon>[],
): NetworkScope | null {
  if (!fills.length) return null;
  const polygons: GeoPosition[][][] = [];
  for (const fill of fills) {
    const expanded = buffer(fill, NETWORK_CONTEXT_FEET * 0.3048, { units: 'meters' });
    if (!expanded) throw new Error('Could not prepare the network display boundary.');
    polygons.push(
      ...(expanded.geometry.type === 'Polygon'
        ? [expanded.geometry.coordinates]
        : expanded.geometry.coordinates),
    );
  }
  const points = polygons.flat(2);
  const bounds: [number, number, number, number] = [180, 90, -180, -90];
  for (const point of points) {
    bounds[0] = Math.min(bounds[0], point[0] ?? Infinity);
    bounds[1] = Math.min(bounds[1], point[1] ?? Infinity);
    bounds[2] = Math.max(bounds[2], point[0] ?? -Infinity);
    bounds[3] = Math.max(bounds[3], point[1] ?? -Infinity);
  }
  return { polygons, bounds };
}

function inRing(point: Position, ring: GeoPosition[]): boolean {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1] as Position;
    const b = ring[i] as Position;
    if (
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}
function inside(point: Position, scope: NetworkScope): boolean {
  return scope.polygons.some(
    (rings) =>
      rings[0] && inRing(point, rings[0]) && !rings.slice(1).some((ring) => inRing(point, ring)),
  );
}

/** Clip display line segments, retaining holes and separate station areas. EPSG:4326. */
export function clipNetwork(collection: StreetCollection, scope: NetworkScope): StreetCollection {
  const edges = scope.polygons.flatMap((rings) =>
    rings.flatMap((ring) =>
      ring.slice(1).map((b, i) => [ring[i] as Position, b as Position] as const),
    ),
  );
  return {
    type: 'FeatureCollection',
    features: collection.features.flatMap((feature) => {
      const lines =
        feature.geometry.type === 'LineString'
          ? [feature.geometry.coordinates]
          : feature.geometry.coordinates;
      const clipped: Position[][] = [];
      for (const line of lines) {
        let path: Position[] | undefined;
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1] as Position;
          const b = line[i] as Position;
          if (
            Math.max(a[0], b[0]) < scope.bounds[0] ||
            Math.min(a[0], b[0]) > scope.bounds[2] ||
            Math.max(a[1], b[1]) < scope.bounds[1] ||
            Math.min(a[1], b[1]) > scope.bounds[3]
          )
            continue;
          const dx = b[0] - a[0],
            dy = b[1] - a[1];
          if (dx === 0 && dy === 0) continue;
          const cuts = [0, 1];
          for (const [c, d] of edges) {
            if (
              Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
              Math.min(c[0], d[0]) > Math.max(a[0], b[0]) ||
              Math.max(c[1], d[1]) < Math.min(a[1], b[1]) ||
              Math.min(c[1], d[1]) > Math.max(a[1], b[1])
            )
              continue;
            const ex = d[0] - c[0],
              ey = d[1] - c[1];
            const cross = dx * ey - dy * ex;
            if (Math.abs(cross) < 1e-20) continue;
            const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / cross;
            const u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / cross;
            if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
          }
          cuts.sort((x, y) => x - y);
          const at = (t: number): Position => [a[0] + dx * t, a[1] + dy * t];
          for (let j = 1; j < cuts.length; j++) {
            const lo = cuts[j - 1] as number,
              hi = cuts[j] as number;
            if (hi - lo <= 1e-10 || !inside(at((lo + hi) / 2), scope)) continue;
            // Preserve continuous paths so the tile worker can simplify interior vertices.
            const start = lo === 0 ? a : at(lo);
            const end = hi === 1 ? b : at(hi);
            const last = path?.at(-1);
            if (path && last && last[0] === start[0] && last[1] === start[1]) path.push(end);
            else {
              path = [start, end];
              clipped.push(path);
            }
          }
        }
      }
      return clipped.length
        ? [{ ...feature, geometry: { type: 'MultiLineString' as const, coordinates: clipped } }]
        : [];
    }),
  };
}

export function scopeView(bounds: NetworkBounds, scope: NetworkScope): NetworkBounds | null {
  const intersection: NetworkBounds = [
    Math.max(bounds[0], scope.bounds[0]),
    Math.max(bounds[1], scope.bounds[1]),
    Math.min(bounds[2], scope.bounds[2]),
    Math.min(bounds[3], scope.bounds[3]),
  ];
  return intersection[0] < intersection[2] && intersection[1] < intersection[3]
    ? intersection
    : null;
}

/** Group overlapping envelopes while avoiding downloads across gaps between distant stations. */
export function scopeViews(bounds: NetworkBounds, scope: NetworkScope): NetworkBounds[] {
  const views: NetworkBounds[] = [];
  for (const polygon of scope.polygons) {
    const points = polygon[0] ?? [];
    if (!points.length) continue;
    const xs = points.map((point) => point[0] ?? Infinity);
    const ys = points.map((point) => point[1] ?? Infinity);
    let intersection = scopeView(bounds, {
      polygons: [polygon],
      bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    });
    if (!intersection) continue;
    // Restart after merging: a larger local envelope may connect another nearby area.
    for (let i = 0; i < views.length; ) {
      const other = views[i];
      if (
        other &&
        intersection[0] <= other[2] &&
        intersection[2] >= other[0] &&
        intersection[1] <= other[3] &&
        intersection[3] >= other[1]
      ) {
        intersection = [
          Math.min(intersection[0], other[0]),
          Math.min(intersection[1], other[1]),
          Math.max(intersection[2], other[2]),
          Math.max(intersection[3], other[3]),
        ];
        views.splice(i, 1);
        i = 0;
      } else i++;
    }
    views.push(intersection);
  }
  return views;
}
