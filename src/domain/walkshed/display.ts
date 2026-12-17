/** Fill features for the map: per-location rings and optional flattened tiers. Pure: no React, DOM or storage access. */
import { difference } from '@turf/difference';
import { featureCollection } from '@turf/helpers';
import { union } from '@turf/union';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { PolygonFeature } from './shape';

export interface DisplayEntry {
  locationId: string;
  bands: { minutes: number; polygon: PolygonFeature | null }[];
}

export type FillFeature = Feature<
  Polygon | MultiPolygon,
  {
    locationId: string | null;
    minutes: number;
    bandIdx: number;
    geometryType?: 'illustrative-buffer';
  }
>;

/** Folds polygons into one union; a polygon whose union fails is skipped. */
export function foldUnion(polys: readonly PolygonFeature[]): PolygonFeature | null {
  const first = polys[0];
  if (!first) return null;
  let acc: PolygonFeature = first;
  for (let i = 1; i < polys.length; i++) {
    const next = polys[i];
    if (!next) continue;
    try {
      acc = union(featureCollection([acc, next])) ?? acc;
    } catch {
      // skip the polygon that cannot be merged
    }
  }
  return acc;
}

/** Largest band first; each band minus the next smaller one so the inner band stays solid. */
export function ringFeatures(entries: readonly DisplayEntry[]): FillFeature[] {
  const out: FillFeature[] = [];
  for (const e of entries) {
    for (let bi = e.bands.length - 1; bi >= 0; bi--) {
      const band = e.bands[bi];
      if (!band?.polygon) continue;
      let ringPoly: PolygonFeature = band.polygon;
      const smaller = e.bands[bi - 1]?.polygon;
      if (bi > 0 && smaller) {
        try {
          ringPoly = difference(featureCollection([ringPoly, smaller])) ?? ringPoly;
        } catch {
          // keep the un-differenced polygon
        }
      }
      out.push({
        type: 'Feature',
        properties: { locationId: e.locationId, minutes: band.minutes, bandIdx: bi },
        geometry: ringPoly.geometry,
      });
    }
  }
  return out;
}

/** Per-tier unions across every location, ascending by minutes. */
export function buildTierUnions(
  entries: readonly DisplayEntry[],
): { minutes: number; tierIdx: number; union: PolygonFeature }[] {
  const byMinutes = new Map<number, PolygonFeature[]>();
  for (const e of entries) {
    for (const band of e.bands) {
      if (!band.polygon) continue;
      const list = byMinutes.get(band.minutes);
      if (list) list.push(band.polygon);
      else byMinutes.set(band.minutes, [band.polygon]);
    }
  }
  const tiers = [...byMinutes.keys()].sort((a, b) => a - b);
  const out: { minutes: number; tierIdx: number; union: PolygonFeature }[] = [];
  tiers.forEach((minutes, tierIdx) => {
    const tierUnion = foldUnion(byMinutes.get(minutes) ?? []);
    if (tierUnion) out.push({ minutes, tierIdx, union: tierUnion });
  });
  return out;
}

/** One polygon per distinct minutes value, minus every smaller value, so the shortest walk wins in overlaps. */
export function flattenedFeatures(entries: readonly DisplayEntry[]): FillFeature[] {
  const features: FillFeature[] = [];
  let smallerUnion: PolygonFeature | null = null;
  for (const t of buildTierUnions(entries)) {
    let ringPoly: PolygonFeature = t.union;
    if (smallerUnion) {
      try {
        ringPoly = difference(featureCollection([ringPoly, smallerUnion])) ?? ringPoly;
      } catch {
        // keep the un-differenced tier union
      }
    }
    features.push({
      type: 'Feature',
      properties: { locationId: null, minutes: t.minutes, bandIdx: t.tierIdx },
      geometry: ringPoly.geometry,
    });
    smallerUnion = smallerUnion ? foldUnion([smallerUnion, t.union]) : t.union;
  }
  return features;
}

export function fillFeatures(entries: readonly DisplayEntry[], flatten: boolean): FillFeature[] {
  return flatten ? flattenedFeatures(entries) : ringFeatures(entries);
}
