/** Which results are shown for the current locations and whether they are out of date. Pure. */

import { locationSignature, type SignatureInput } from './settings';

export interface RunEntry {
  locationId: string;
  signature: string;
  status: 'ok' | 'rejected';
}

export interface RunRecord {
  runId: number;
  entries: RunEntry[];
  excludedIds?: string[];
}

export interface ResultView {
  shownIds: string[];
  stale: boolean;
}

/**
 * Derives the displayed state from the last build. Results are kept per location, so a
 * deleted location drops its polygon without making the remaining results stale, while an
 * added or changed location (or any changed setting) marks the view stale until the next build.
 */
export function resultView(
  run: RunRecord | null,
  locations: readonly { id: string; lng: number; lat: number }[],
  input: SignatureInput,
): ResultView {
  if (run === null) return { shownIds: [], stale: false };

  const currentIds = new Set(locations.map((location) => location.id));
  const shownIds = run.entries
    .filter((entry) => entry.status === 'ok' && currentIds.has(entry.locationId))
    .map((entry) => entry.locationId);

  const entryById = new Map(run.entries.map((entry) => [entry.locationId, entry]));
  const excluded = new Set(run.excludedIds);
  const stale = locations.some((location) => {
    if (excluded.has(location.id)) return false;
    const entry = entryById.get(location.id);
    return entry === undefined || entry.signature !== locationSignature(location, input);
  });

  return { shownIds, stale };
}

export type PointResult =
  | { kind: 'generated' }
  | { kind: 'rejected'; reason: string }
  | { kind: 'not-generated' }
  | { kind: 'out-of-date' };

/** Status of every current point against the entries and inputs of the last build. */
export function pointResults(
  run: RunRecord | null,
  locations: readonly { id: string; lng: number; lat: number }[],
  input: SignatureInput,
  reasons: ReadonlyMap<string, string>,
): Map<string, PointResult> {
  const entries = new Map(run?.entries.map((entry) => [entry.locationId, entry]));
  const results = new Map<string, PointResult>();

  for (const location of locations) {
    const entry = entries.get(location.id);
    let result: PointResult;
    if (!entry) result = { kind: 'not-generated' };
    else if (entry.signature !== locationSignature(location, input))
      result = { kind: 'out-of-date' };
    else if (entry.status === 'ok') result = { kind: 'generated' };
    else result = { kind: 'rejected', reason: reasons.get(location.id) ?? 'No reason reported.' };
    results.set(location.id, result);
  }

  return results;
}
