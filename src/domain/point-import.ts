import { inBounds } from './locations';

export const MAX_IMPORT_RECORDS = 2000;
export const MAX_IMPORT_NAME_LENGTH = 200;

export interface PointCandidate {
  /** One-based record number in the file. */
  record: number;
  name: string;
  lng: number | null;
  lat: number | null;
  /** Set by the reader when the geometry is unusable. */
  issue: string | null;
}

export function candidateIssue(candidate: PointCandidate): string | null {
  if (candidate.issue !== null) return candidate.issue;
  const { lng, lat, name } = candidate;
  if (lng === null || lat === null || !Number.isFinite(lng) || !Number.isFinite(lat)) {
    return 'Latitude and longitude are required.';
  }
  if (!inBounds(lng, lat)) return 'Outside the supported Colorado area.';
  if (name.length > MAX_IMPORT_NAME_LENGTH) return 'Name must be 200 characters or fewer.';
  return null;
}

type Coordinates = Pick<PointCandidate, 'lng' | 'lat'>;

export function coordinateKey({ lng, lat }: Coordinates): string | null {
  return lng !== null && lat !== null && Number.isFinite(lng) && Number.isFinite(lat)
    ? `${Math.round(lng * 1e5)}:${Math.round(lat * 1e5)}`
    : null;
}

export function isPossibleDuplicate(
  candidate: PointCandidate,
  earlier: readonly Coordinates[],
): boolean {
  const key = coordinateKey(candidate);
  return key !== null && earlier.some((point) => coordinateKey(point) === key);
}
