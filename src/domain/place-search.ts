/** Local place search: no network requests beyond the shipped place-name file. */

export type PlaceKind =
  | 'municipality'
  | 'community'
  | 'neighborhood'
  | 'location'
  | 'intersection'
  | 'address'
  | 'street'
  | 'city'
  | 'zip';

export interface Place {
  name: string;
  kind: PlaceKind;
  /** 1 = most prominent. Locations use 0 so they rank first. */
  tier: number;
  lng: number;
  lat: number;
  /** Set for user-placed locations. */
  locationId?: string;
}

export const MIN_QUERY_LENGTH = 2;
export const MAX_RESULTS = 8;

const KIND_LABELS: Record<PlaceKind, string> = {
  municipality: 'City or town',
  community: 'Community',
  neighborhood: 'Neighborhood',
  location: 'Your stop',
  intersection: 'Intersection',
  address: 'Address',
  street: 'Street',
  city: 'City',
  zip: 'ZIP code',
};
export const kindLabel = (kind: PlaceKind) => KIND_LABELS[kind];

/** Zoom that shows a place at a useful scale. */
export function zoomFor(place: Place): number {
  if (place.kind === 'location' || place.kind === 'intersection' || place.kind === 'address')
    return 16;
  if (place.kind === 'street') return 14;
  if (place.kind === 'city' || place.kind === 'zip') return 12;
  if (place.kind === 'neighborhood') return 14;
  if (place.kind === 'community') return 13;
  return place.tier === 1 ? 11 : place.tier === 2 ? 12 : 13;
}

/** Lower case without accents or punctuation, so "Cañon City" matches "canon city". */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function score(name: string, query: string): number {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (` ${name}`.includes(` ${query}`)) return 2;
  if (name.includes(query)) return 3;
  return -1;
}

export function searchPlaces(places: readonly Place[], query: string): Place[] {
  const q = normalize(query);
  if (q.length < MIN_QUERY_LENGTH) return [];
  return places
    .map((place) => ({ place, rank: score(normalize(place.name), q) }))
    .filter((entry) => entry.rank >= 0)
    .sort(
      (a, b) =>
        a.rank - b.rank || a.place.tier - b.place.tier || a.place.name.localeCompare(b.place.name),
    )
    .slice(0, MAX_RESULTS)
    .map((entry) => entry.place);
}
