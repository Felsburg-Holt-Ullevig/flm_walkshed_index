import type { Place, PlaceKind } from '../domain/place-search';

const KINDS = new Set<PlaceKind>(['municipality', 'community', 'neighborhood']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads the shipped place-label file; invalid features are skipped, not fatal. */
export function parsePlaceIndex(doc: unknown): Place[] {
  if (!isRecord(doc) || !Array.isArray(doc.features)) throw Error('place file is not GeoJSON');
  const places: Place[] = [];
  for (const feature of doc.features) {
    if (!isRecord(feature) || !isRecord(feature.properties) || !isRecord(feature.geometry))
      continue;
    const { name, kind, tier } = feature.properties;
    const coordinates = feature.geometry.coordinates;
    if (typeof name !== 'string' || name.trim() === '') continue;
    if (typeof kind !== 'string' || !KINDS.has(kind as PlaceKind)) continue;
    if (typeof tier !== 'number' || !Number.isFinite(tier)) continue;
    if (feature.geometry.type !== 'Point' || !Array.isArray(coordinates)) continue;
    const [lng, lat] = coordinates;
    if (typeof lng !== 'number' || typeof lat !== 'number') continue;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    places.push({ name, kind: kind as PlaceKind, tier, lng, lat });
  }
  return places;
}

let cached: Promise<Place[]> | null = null;

export function loadPlaceIndex(url: string, fetchImpl: typeof fetch = fetch): Promise<Place[]> {
  cached ??= fetchImpl(url, { credentials: 'omit' })
    .then((response) => {
      if (!response.ok) throw Error(`place file returned HTTP ${response.status}`);
      return response.json();
    })
    .then(parsePlaceIndex)
    .catch((error: unknown) => {
      cached = null;
      throw error;
    });
  return cached;
}
