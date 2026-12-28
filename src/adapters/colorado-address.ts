import { inBounds } from '../domain/locations';
import { MAX_RESULTS, type Place } from '../domain/place-search';

const LOCATOR =
  'https://gis.colorado.gov/gp/rest/services/Geocoders/PA_Composite_Pro/GeocodeServer';
const WORLD_LOCATOR = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer';
const AREA_CATEGORIES = { street: 'Street Name', city: 'City', zip: 'Postal' } as const;
const AREA_TYPES = { street: 'StreetName', city: 'Locality', zip: 'Postal' } as const;
const AREA_EXTENT = '-109.06,36.99,-102.04,41.01';
type AreaKind = keyof typeof AREA_CATEGORIES;

const HOUSE_NUMBER = /^(\d+(?:-\d+)?[a-z]?)\s/i;
const ADDRESS_TYPES = new Set(['PointAddress', 'Subaddress', 'StreetAddress']);

export interface AddressSuggestion {
  name: string;
  magicKey: string;
  kind?: AreaKind;
}

function houseNumber(text: string) {
  return text.trim().match(HOUSE_NUMBER)?.[1]?.toLowerCase();
}

export function isAddressQuery(text: string) {
  return /^\d+(?:-\d+)?[a-z]?\s+\S\s*\S/i.test(text.trim());
}

function zipPrefix(text: string) {
  return text.match(/^(\d{3,5})$/)?.[1] ?? text.match(/^(8(?:0\d|1[0-6])\d{2})[ ,]+\p{L}/u)?.[1];
}

export function isAreaQuery(text: string) {
  const query = text.trim();
  return (
    !!zipPrefix(query) ||
    ((/^\p{L}/u.test(query) || /^\d+(?:st|nd|rd|th)\s+\p{L}/iu.test(query)) && query.length >= 3)
  );
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

async function lookup(
  operation: 'suggest' | 'findAddressCandidates',
  params: Record<string, string>,
  signal: AbortSignal,
  locator = LOCATOR,
) {
  const query = new URLSearchParams({ ...params, f: 'json' });
  const response = await fetch(`${locator}/${operation}?${query}`, {
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!response.ok) throw new Error('Address locator request failed');
  const payload = record(await response.json());
  if (!payload || payload.error) throw new Error('Invalid address locator response');
  return payload;
}

export async function suggestAddresses(
  text: string,
  signal: AbortSignal,
): Promise<AddressSuggestion[]> {
  const number = houseNumber(text);
  if (!number) return [];
  const { suggestions } = await lookup(
    'suggest',
    { text: text.trim(), maxSuggestions: String(MAX_RESULTS) },
    signal,
  );
  if (!Array.isArray(suggestions)) throw new Error('Invalid address suggestions');

  const matches = new Map<string, AddressSuggestion>();
  for (const row of suggestions) {
    const item = record(row);
    if (
      item?.isCollection === false &&
      typeof item.text === 'string' &&
      houseNumber(item.text) === number &&
      typeof item.magicKey === 'string' &&
      item.magicKey &&
      !matches.has(item.text)
    ) {
      matches.set(item.text, { name: item.text, magicKey: item.magicKey });
    }
  }
  return [...matches.values()].slice(0, MAX_RESULTS);
}

export async function suggestAreas(
  text: string,
  signal: AbortSignal,
): Promise<AddressSuggestion[]> {
  const query = text.trim();
  const zip = zipPrefix(query);
  const kinds: readonly AreaKind[] = zip ? ['zip'] : ['city', 'street'];
  const lookups = kinds.map(async (kind) => {
    const { suggestions } = await lookup(
      'suggest',
      {
        text: query,
        category: AREA_CATEGORIES[kind],
        searchExtent: AREA_EXTENT,
        maxSuggestions: '4',
      },
      signal,
      WORLD_LOCATOR,
    );
    if (!Array.isArray(suggestions)) throw new Error('Invalid area suggestions');
    const matches = new Map<string, AddressSuggestion>();
    for (const row of suggestions) {
      const item = record(row);
      if (
        item?.isCollection === false &&
        typeof item.text === 'string' &&
        /, CO(?:,|$)/i.test(item.text) &&
        (kind !== 'zip' || (!!zip && item.text.startsWith(zip))) &&
        typeof item.magicKey === 'string' &&
        item.magicKey &&
        !matches.has(item.text)
      ) {
        matches.set(item.text, { name: item.text, magicKey: item.magicKey, kind });
      }
    }
    return [...matches.values()].slice(0, 4);
  });
  // A Colorado ZIP followed by text can also be a street address with a five-digit house number.
  if (zip && isAddressQuery(query)) lookups.push(suggestAddresses(query, signal));
  const lists = await Promise.allSettled(lookups);
  if (lists.every((list) => list.status === 'rejected')) throw new Error('Area search unavailable');
  return lists.flatMap((list) => (list.status === 'fulfilled' ? list.value : []));
}

export async function resolveAddress(
  suggestion: AddressSuggestion,
  signal: AbortSignal,
): Promise<Place | null> {
  const { candidates } = await lookup(
    'findAddressCandidates',
    {
      SingleLine: suggestion.name,
      magicKey: suggestion.magicKey,
      outSR: '4326',
      maxLocations: '1',
      matchOutOfRange: 'false',
      outFields: 'Addr_type,AddNum,RegionAbbr',
      ...(suggestion.kind && {
        category: AREA_CATEGORIES[suggestion.kind],
        searchExtent: AREA_EXTENT,
      }),
    },
    signal,
    suggestion.kind ? WORLD_LOCATOR : LOCATOR,
  );
  if (!Array.isArray(candidates)) throw new Error('Invalid address candidates');
  const candidate = record(candidates[0]);
  const attributes = record(candidate?.attributes);
  const location = record(candidate?.location);
  const lng = location?.x;
  const lat = location?.y;
  if (
    typeof candidate?.address !== 'string' ||
    !candidate.address.trim() ||
    typeof attributes?.Addr_type !== 'string' ||
    (suggestion.kind
      ? attributes.Addr_type !== AREA_TYPES[suggestion.kind] || attributes.RegionAbbr !== 'CO'
      : !ADDRESS_TYPES.has(attributes.Addr_type) ||
        typeof attributes.AddNum !== 'string' ||
        attributes.AddNum.trim().toLowerCase() !== houseNumber(suggestion.name)) ||
    typeof lng !== 'number' ||
    typeof lat !== 'number' ||
    !Number.isFinite(lng) ||
    !Number.isFinite(lat) ||
    !inBounds(lng, lat)
  ) {
    return null;
  }
  return { name: candidate.address, kind: suggestion.kind ?? 'address', tier: 0, lng, lat };
}
