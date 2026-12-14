import { inBounds } from '../domain/locations';
import { MAX_RESULTS, normalize, type Place } from '../domain/place-search';

const root = '/data/generated/prototype/';
const direction = /^(north|east|south|west|n|e|s|w) /;
const abbreviations: Record<string, string> = {
  avenue: 'ave',
  boulevard: 'blvd',
  street: 'st',
  road: 'rd',
  drive: 'dr',
  highway: 'hwy',
  lane: 'ln',
  parkway: 'pkwy',
  court: 'ct',
  place: 'pl',
  circle: 'cir',
  trail: 'trl',
};
function street(text: string) {
  return normalize(text)
    .replace(direction, '')
    .split(' ')
    .map((word) => (Object.hasOwn(abbreviations, word) ? abbreviations[word] : word))
    .join(' ');
}
function point(lng: unknown, lat: unknown): boolean {
  return (
    typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    inBounds(lng, lat)
  );
}
export function intersectionMatches(rows: unknown, first: string, second: string): Place[] {
  if (!Array.isArray(rows)) throw Error('Invalid intersection index');
  const matches: Place[] = [];
  const left = street(first),
    right = street(second);
  if (!left || !right) return [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [a, b, lng, lat] = row;
    if (typeof a !== 'string' || typeof b !== 'string' || !point(lng, lat)) continue;
    const x = street(a),
      y = street(b);
    if (
      !((x.startsWith(left) && y.startsWith(right)) || (x.startsWith(right) && y.startsWith(left)))
    )
      continue;
    const name = `${a} & ${b}`;
    if (
      matches.some(
        (p) => p.name === name && Math.abs(p.lng - lng) < 0.0004 && Math.abs(p.lat - lat) < 0.0004,
      )
    )
      continue;
    matches.push({ kind: 'intersection', name, lng, lat, tier: 0 });
    if (matches.length === MAX_RESULTS) break;
  }
  return matches;
}

export function addressMatches(rows: unknown, query: string): Place[] {
  if (!Array.isArray(rows)) throw Error('Invalid address index');
  const matches: Place[] = [];
  const prefix = street(query);
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [name, lng, lat] = row;
    if (typeof name !== 'string' || !point(lng, lat) || !street(name).startsWith(prefix)) continue;
    matches.push({ kind: 'address', name, lng, lat, tier: 0 });
    if (matches.length === MAX_RESULTS) break;
  }
  return matches;
}

async function load(path: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(root + path, { signal, credentials: 'omit' });
  if (!res.ok || !res.headers.get('content-type')?.includes('application/json'))
    throw Error('Local search data unavailable');
  return res.json();
}
export function localQuery(text: string) {
  const parts = text.split(/\s*(?:&|@|\band\b)\s*/i);
  if (parts.length === 2 && parts[0] && parts[1] && parts[0].trim().length >= 2)
    return { first: parts[0], second: parts[1] };
  if (/^\d+\s+\S{2}/.test(text.trim())) return { address: text.trim() };
  return null;
}
export async function localMatches(
  query: NonNullable<ReturnType<typeof localQuery>>,
  signal: AbortSignal,
) {
  if (query.address) return addressMatches(await load('addresses.json', signal), query.address);
  if (!query.first || !query.second) return [];
  const key = normalize(query.first)
    .replace(direction, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 2);
  const buckets = await load('intersections/buckets.json', signal);
  if (!Array.isArray(buckets) || !key || !buckets.includes(key)) return [];
  return intersectionMatches(
    await load(`intersections/${key}.json`, signal),
    query.first,
    query.second,
  );
}
