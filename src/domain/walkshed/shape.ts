/** Walkshed boundary shape: cost samples to cleaned, nested polygon bands. Pure: no React, DOM or storage access. */
import { area } from '@turf/area';
import { buffer } from '@turf/buffer';
import { featureCollection } from '@turf/helpers';
import { intersect } from '@turf/intersect';
import { isobands } from '@turf/isobands';
import { pointGrid } from '@turf/point-grid';
import { polygonSmooth } from '@turf/polygon-smooth';
import { rewind } from '@turf/rewind';
import { simplify } from '@turf/simplify';
import { union } from '@turf/union';
import type { Feature, MultiPolygon, Point, Polygon, Position } from 'geojson';
import { M2_PER_ACRE } from './settings';

export type PolygonFeature = Feature<Polygon | MultiPolygon>;

// Matches the contour sample shape [lng, lat, cost].
type Sample = readonly [number, number, number];

export const SAMPLE_STEP_CELLS = 2;
export const MAX_CELLS = 250000;

const SPECK_M2 = 0.5 * M2_PER_ACRE;
const KM_PER_DEG = 111.32; // simplify tolerance is in degrees
const COARSE_ROUND_KM = 0.09; // ~300 ft: the default 330 ft rounding is above this

const lng = (p: Position): number => p[0] ?? 0;
const lat = (p: Position): number => p[1] ?? 0;

function isAreal(f: Feature | null | undefined): f is PolygonFeature {
  if (!f?.geometry) return false;
  const g = f.geometry;
  return (
    (g.type === 'Polygon' || g.type === 'MultiPolygon') &&
    !!g.coordinates &&
    g.coordinates.length > 0
  );
}

function ringArea(ring: Position[]): number {
  return area({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  });
}

function withProps(geom: Polygon | MultiPolygon, src: PolygonFeature): PolygonFeature {
  return { type: 'Feature', properties: src.properties || {}, geometry: geom };
}

/** Drops every interior ring smaller than holeAcres; a non-positive limit keeps everything. Never mutates the input. */
export function fillHoles(feature: PolygonFeature, holeAcres: number): PolygonFeature {
  if (!isAreal(feature) || !(holeAcres > 0)) return feature;
  const limit = holeAcres * M2_PER_ACRE;
  const keep = (poly: Position[][]): Position[][] => {
    const first = poly[0];
    const out: Position[][] = first ? [first] : [];
    for (let i = 1; i < poly.length; i++) {
      const ring = poly[i];
      if (!ring) continue;
      let a: number;
      try {
        a = ringArea(ring);
      } catch {
        a = Number.POSITIVE_INFINITY;
      }
      if (a >= limit) out.push(ring);
    }
    return out;
  };
  const g = feature.geometry;
  const geom: Polygon | MultiPolygon =
    g.type === 'Polygon'
      ? { type: 'Polygon', coordinates: keep(g.coordinates) }
      : { type: 'MultiPolygon', coordinates: g.coordinates.map(keep) };
  return withProps(geom, feature);
}

/**
 * Adds vertices along every edge longer than maxSegKm. Chaikin smoothing cuts each corner
 * by a quarter of its adjacent edges, so capping edge length first confines the rounding
 * (an un-densified rectangle lost about 16% of its area).
 */
function densify(feature: PolygonFeature, maxSegKm: number): PolygonFeature {
  const kmLat = 110.574;
  const ring = (r: Position[]): Position[] => {
    const out: Position[] = [];
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i];
      const b = r[i + 1];
      if (!a || !b) continue;
      out.push(a);
      const kmLng = 111.32 * Math.cos((lat(a) * Math.PI) / 180);
      const len = Math.sqrt(((lng(b) - lng(a)) * kmLng) ** 2 + ((lat(b) - lat(a)) * kmLat) ** 2);
      const n = Math.ceil(len / maxSegKm);
      for (let k = 1; k < n; k++) {
        out.push([lng(a) + ((lng(b) - lng(a)) * k) / n, lat(a) + ((lat(b) - lat(a)) * k) / n]);
      }
    }
    const last = r[r.length - 1];
    if (last) out.push(last);
    return out;
  };
  const g = feature.geometry;
  const geom: Polygon | MultiPolygon =
    g.type === 'Polygon'
      ? { type: 'Polygon', coordinates: g.coordinates.map(ring) }
      : { type: 'MultiPolygon', coordinates: g.coordinates.map((p) => p.map(ring)) };
  return withProps(geom, feature);
}

// [ax, ay, bx, by, ringId, idxInRing, ringLen]
type Seg = readonly [number, number, number, number, number, number, number];

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const v = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

function onSeg(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  return (
    Math.min(ax, bx) <= cx &&
    cx <= Math.max(ax, bx) &&
    Math.min(ay, by) <= cy &&
    cy <= Math.max(ay, by)
  );
}

function segmentsTouch(p: Seg, q: Seg): boolean {
  const o1 = orient(p[0], p[1], p[2], p[3], q[0], q[1]);
  const o2 = orient(p[0], p[1], p[2], p[3], q[2], q[3]);
  const o3 = orient(q[0], q[1], q[2], q[3], p[0], p[1]);
  const o4 = orient(q[0], q[1], q[2], q[3], p[2], p[3]);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSeg(p[0], p[1], p[2], p[3], q[0], q[1])) return true;
  if (o2 === 0 && onSeg(p[0], p[1], p[2], p[3], q[2], q[3])) return true;
  if (o3 === 0 && onSeg(q[0], q[1], q[2], q[3], p[0], p[1])) return true;
  if (o4 === 0 && onSeg(q[0], q[1], q[2], q[3], p[2], p[3])) return true;
  return false;
}

/**
 * True when any two non-adjacent ring edges cross or touch. Edges are bucketed into a grid
 * so only edges sharing a cell are compared. Pure arithmetic on lng/lat.
 */
export function selfIntersects(feature: PolygonFeature | null | undefined): boolean {
  const g = feature?.geometry;
  if (!g) return false;
  const polys: Position[][][] =
    g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const segs: Seg[] = [];
  let ringId = 0;
  let totalLen = 0;
  for (const poly of polys) {
    for (const ring of poly) {
      const n = ring.length - 1; // closed ring: last == first
      for (let i = 0; i < n; i++) {
        const a = ring[i];
        const b = ring[i + 1];
        if (!a || !b) continue;
        segs.push([lng(a), lat(a), lng(b), lat(b), ringId, i, n]);
        totalLen += Math.abs(lng(b) - lng(a)) + Math.abs(lat(b) - lat(a));
      }
      ringId++;
    }
  }
  if (segs.length < 4) return false;
  const cell = Math.max(totalLen / segs.length, 1e-9);
  const buckets = new Map<string, number[]>();
  for (let s = 0; s < segs.length; s++) {
    const q = segs[s];
    if (!q) continue;
    const x0 = Math.floor(Math.min(q[0], q[2]) / cell);
    const x1 = Math.floor(Math.max(q[0], q[2]) / cell);
    const y0 = Math.floor(Math.min(q[1], q[3]) / cell);
    const y1 = Math.floor(Math.max(q[1], q[3]) / cell);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const k = `${x}:${y}`;
        let arr = buckets.get(k);
        if (!arr) {
          arr = [];
          buckets.set(k, arr);
        }
        arr.push(s);
      }
    }
  }
  const seen = new Set<number>();
  for (const arr of buckets.values()) {
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const ia = arr[i];
        const ib = arr[j];
        if (ia === undefined || ib === undefined) continue;
        const a = segs[ia];
        const b = segs[ib];
        if (!a || !b) continue;
        if (a[4] === b[4]) {
          const d = Math.abs(a[5] - b[5]);
          if (d === 1 || d === a[6] - 1) continue; // neighbours share a vertex by design
        }
        const pk = ia < ib ? ia * 1e7 + ib : ib * 1e7 + ia;
        if (seen.has(pk)) continue;
        seen.add(pk);
        if (segmentsTouch(a, b)) return true;
      }
    }
  }
  return false;
}

/**
 * Fill holes, close (buffer out then in), simplify (about 3 m), Chaikin smooth, validate
 * (a self-intersecting smooth falls back to the simplified shape), fill holes again. A throw
 * or an invalid/empty result in any step keeps the previous step's output.
 */
export function refine(
  feature: PolygonFeature,
  opts: { holeAcres: number; roundKm: number },
): PolygonFeature {
  if (!isAreal(feature)) return feature;
  const { holeAcres, roundKm } = opts;
  const step = (
    cur: PolygonFeature,
    fn: (c: PolygonFeature) => Feature | null | undefined,
  ): PolygonFeature => {
    try {
      const next = fn(cur);
      return isAreal(next) ? next : cur;
    } catch {
      return cur;
    }
  };
  let p = step(feature, (c) => fillHoles(c, holeAcres));
  if (roundKm > 0) {
    // Large roundings erase anything finer than ~1/3 of the radius, so thin the outline to
    // a tenth of it first and draw buffer arcs coarsely (buffer cost grows with vertex
    // count). Small roundings keep the exact path.
    const coarse = roundKm >= COARSE_ROUND_KM;
    p = step(p, (c) => {
      const src = coarse
        ? simplify(c, { tolerance: (roundKm * 0.1) / KM_PER_DEG, highQuality: false })
        : c;
      const bopts = coarse
        ? { units: 'kilometers' as const, steps: 4 }
        : { units: 'kilometers' as const };
      const grown = buffer(src, roundKm, bopts);
      if (!grown) return undefined;
      return buffer(grown, -roundKm, bopts);
    });
  }
  p = step(p, (c) => simplify(c, { tolerance: 0.00003, highQuality: false }));
  const simplified = p;
  p = step(p, (c) => {
    const dense = densify(c, Math.max(roundKm * 1.5, 0.02));
    const sm = polygonSmooth(dense, { iterations: 2 }); // returns a FeatureCollection
    return sm?.features?.[0];
  });
  if (p !== simplified) {
    let bad = false;
    try {
      bad = selfIntersects(p);
    } catch {
      bad = true;
    }
    if (bad) p = simplified;
  }
  p = step(p, (c) => fillHoles(c, holeAcres));
  return { ...p, properties: { ...(feature.properties || {}), ...(p.properties || {}) } };
}

/** Grid spacing grows with the square root of the walk size: ratio 1 keeps the set grid, 4 gives 2x. */
export function scaledGridKm(gridKm: number, ratio: number): number {
  return gridKm * Math.max(1, Math.sqrt(ratio > 0 ? ratio : 1));
}

/**
 * Traces one polygon band per budget from [lng, lat, cost] samples (cost in the same unit
 * as budgets). A grid point's cost is the cheapest sample within offStreetKm plus the
 * straight-line walk to it; anything farther from every sample is unreachable, so disjoint
 * clusters stay disjoint. The grid coarsens rather than exceed MAX_CELLS. Each band is
 * cleaned with refine, then clipped to the next larger band so bands stay nested.
 */
export function contour(
  samples: readonly Sample[],
  budgets: readonly number[],
  opts: {
    gridKm: number;
    offStreetKm: number;
    costPerKm: number;
    holeAcres: number;
    roundKm: number;
  },
): { bands: (PolygonFeature | null)[]; gridKmUsed: number; gridKmPlanned: number } {
  const out: { bands: (PolygonFeature | null)[]; gridKmUsed: number; gridKmPlanned: number } = {
    bands: budgets.map(() => null),
    gridKmUsed: opts.gridKm,
    gridKmPlanned: opts.gridKm,
  };
  if (!samples.length || !budgets.length) return out;
  let gridKm = opts.gridKm > 0 ? opts.gridKm : 0.025;
  const reach = opts.offStreetKm > 0 ? opts.offStreetKm : 0.1;
  const perKm = opts.costPerKm > 0 ? opts.costPerKm : 1;
  const maxB = Math.max(...budgets);

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const s of samples) {
    if (s[0] < minX) minX = s[0];
    if (s[0] > maxX) maxX = s[0];
    if (s[1] < minY) minY = s[1];
    if (s[1] > maxY) maxY = s[1];
  }
  const kx = 111.32 * Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const ky = 110.574;
  const bboxFor = (g: number): [number, number, number, number] => {
    const pad = reach + 2 * g;
    return [minX - pad / kx, minY - pad / ky, maxX + pad / kx, maxY + pad / ky];
  };
  let bbox = bboxFor(gridKm);
  while (
    (((bbox[2] - bbox[0]) * kx) / gridKm) * (((bbox[3] - bbox[1]) * ky) / gridKm) >
    MAX_CELLS
  ) {
    gridKm *= 1.25;
    bbox = bboxFor(gridKm);
  }
  out.gridKmUsed = gridKm;

  // Hash samples into reach-sized cells so each grid point checks a 3x3 block.
  const hash = new Map<string, Sample[]>();
  for (const sm of samples) {
    const hk = `${Math.floor(((sm[0] - bbox[0]) * kx) / reach)}:${Math.floor(((sm[1] - bbox[1]) * ky) / reach)}`;
    let arr = hash.get(hk);
    if (!arr) {
      arr = [];
      hash.set(hk, arr);
    }
    arr.push(sm);
  }

  // pointGrid's own ordering is what isobands expects.
  const grid = pointGrid(bbox, gridKm, { units: 'kilometers' });
  const far = maxB * 10;
  for (const feat of grid.features) {
    const p = feat.geometry.coordinates;
    const px = lng(p);
    const py = lat(p);
    const gx = Math.floor(((px - bbox[0]) * kx) / reach);
    const gy = Math.floor(((py - bbox[1]) * ky) / reach);
    let best = far;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const cell = hash.get(`${gx + dx}:${gy + dy}`);
        if (!cell) continue;
        for (const q of cell) {
          const ex = (q[0] - px) * kx;
          const ey = (q[1] - py) * ky;
          const e = Math.sqrt(ex * ex + ey * ey);
          if (e > reach) continue;
          const t = q[2] + e * perKm;
          if (t < best) best = t;
        }
      }
    }
    feat.properties = { t: best };
  }

  // ONE isobands pass for every budget: one annulus per interval ([-1,b1], [b1,b2], ...);
  // each band is the running union of those.
  const sortedB = [...budgets].sort((a, b) => a - b);
  const cumulative = new Map<number, PolygonFeature | null>();
  try {
    const bandsFc = isobands(
      grid as { type: 'FeatureCollection'; features: Feature<Point>[] },
      [-1, ...sortedB],
      {
        zProperty: 't',
      },
    );
    let running: PolygonFeature | null = null;
    sortedB.forEach((b, k) => {
      const piece = bandsFc?.features?.[k];
      if (isAreal(piece)) {
        if (!running) running = piece;
        else {
          try {
            running = union(featureCollection([running, piece])) || running;
          } catch {
            // keep the smaller band rather than lose it
          }
        }
      }
      cumulative.set(b, running);
    });
  } catch {
    // every band stays null
  }

  const raw = budgets.map((b): PolygonFeature | null => {
    try {
      const f0 = cumulative.get(b);
      if (!f0 || !isAreal(f0)) return null;
      // Drop specks, merge into one (Multi)Polygon, fix ring winding.
      const g0 = f0.geometry;
      let polys: Position[][][] = g0.type === 'Polygon' ? [g0.coordinates] : g0.coordinates;
      polys = polys.filter((pp) => {
        try {
          const outer = pp[0];
          return outer !== undefined && ringArea(outer) >= SPECK_M2;
        } catch {
          return false;
        }
      });
      const only = polys[0];
      if (!only) return null;
      const geom: Polygon | MultiPolygon =
        polys.length === 1
          ? { type: 'Polygon', coordinates: only }
          : { type: 'MultiPolygon', coordinates: polys };
      // rewind's typing is the wide Geometry | Feature | FeatureCollection union; given a Feature it returns one.
      return rewind({ type: 'Feature', properties: {}, geometry: geom }) as PolygonFeature;
    } catch {
      return null;
    }
  });

  const cleaned = raw.map((f) =>
    f ? refine(f, { holeAcres: opts.holeAcres, roundKm: opts.roundKm }) : null,
  );

  // Nesting: clip each band to the smallest larger band that exists.
  const order = budgets.map((_, k) => k).sort((a, b) => (budgets[a] ?? 0) - (budgets[b] ?? 0));
  for (let oi = order.length - 2; oi >= 0; oi--) {
    const innerIdx = order[oi];
    if (innerIdx === undefined) continue;
    const inner = cleaned[innerIdx];
    let outer: PolygonFeature | null = null;
    for (let oj = oi + 1; oj < order.length && !outer; oj++) {
      const outerIdx = order[oj];
      outer = (outerIdx !== undefined ? cleaned[outerIdx] : null) ?? null;
    }
    if (!inner || !outer) continue;
    try {
      const clipped = intersect(featureCollection([inner, outer]));
      if (isAreal(clipped)) cleaned[innerIdx] = clipped;
    } catch {
      // keep the unclipped band
    }
  }
  out.bands = cleaned;
  return out;
}
