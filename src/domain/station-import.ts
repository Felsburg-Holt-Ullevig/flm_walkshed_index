import { inBounds } from './locations';

export interface StationCandidate {
  key: string;
  sourceId: string;
  name: string;
  lng: number | null;
  lat: number | null;
  issue: string | null;
}

export function stationIssue(row: StationCandidate): string | null {
  if (row.issue) return row.issue;
  if (
    row.lng === null ||
    row.lat === null ||
    !Number.isFinite(row.lng) ||
    !Number.isFinite(row.lat)
  )
    return 'Enter valid longitude and latitude.';
  if (!inBounds(row.lng, row.lat)) return 'Coordinates are outside the supported Colorado area.';
  if (row.name.length > 200 || row.sourceId.length > 200)
    return 'Name and ID must be 200 characters or fewer.';
  return null;
}

export function possibleDuplicate(
  row: StationCandidate,
  previous: readonly { sourceId?: string; lng: number | null; lat: number | null }[],
): boolean {
  return previous.some(
    (other) =>
      (row.sourceId !== '' && other.sourceId === row.sourceId) ||
      (row.lng !== null && row.lat !== null && other.lng === row.lng && other.lat === row.lat),
  );
}
