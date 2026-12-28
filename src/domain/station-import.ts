import { inBounds } from './locations';

export const MAX_IMPORT_RECORDS = 2000;

export interface StationCandidate {
  key: string;
  /** One-based record number: the physical line for CSV, the feature or placemark otherwise. */
  record: number;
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
    return 'Enter numeric latitude and longitude.';
  if (!inBounds(row.lng, row.lat)) return 'Enter coordinates within the supported map area.';
  if (row.name.length > 200 || row.sourceId.length > 200)
    return 'Name and ID must be 200 characters or fewer.';
  return null;
}

type Coordinates = { lng: number | null; lat: number | null };

/** Coordinates rounded to 5 decimal places (about 1 m), for duplicate checks. */
export function coordinateKey({ lng, lat }: Coordinates): string | null {
  return lng !== null && lat !== null && Number.isFinite(lng) && Number.isFinite(lat)
    ? `${Math.round(lng * 1e5)}:${Math.round(lat * 1e5)}`
    : null;
}

/** A record matching an earlier stop's source ID, or its position to about 1 m. */
export function possibleDuplicate(
  row: StationCandidate,
  previous: readonly (Coordinates & { sourceId?: string })[],
): boolean {
  const key = coordinateKey(row);
  return previous.some(
    (other) =>
      (row.sourceId !== '' && other.sourceId === row.sourceId) ||
      (key !== null && coordinateKey(other) === key),
  );
}
