export interface SampleIndexRow {
  pointId: string;
  overall: number | null;
  subIndices: [number | null, number | null, number | null];
}

export const SAMPLE_COLUMNS = [
  { key: 'overall', label: 'Overall (Sample)' },
  { key: 'sub-1', label: 'Sub-index 1 (Sample)' },
  { key: 'sub-2', label: 'Sub-index 2 (Sample)' },
  { key: 'sub-3', label: 'Sub-index 3 (Sample)' },
] as const;

function sampleValue(id: string, column: number): number {
  let hash = 2166136261 ^ column;
  for (let index = 0; index < id.length; index++) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** Deterministic placeholder values for interface testing. Not a scoring method. */
export function sampleIndexRows(
  pointIds: readonly string[],
  eligibleIds: readonly string[],
): SampleIndexRow[] {
  const eligibleSet = new Set(eligibleIds);
  const eligible = pointIds.filter((id) => eligibleSet.has(id));
  const samples = (column: number) => {
    const ordered = eligible
      .map((id) => ({ id, value: sampleValue(id, column) }))
      .sort((a, b) => a.value - b.value || a.id.localeCompare(b.id));
    const first = ordered[0]?.value ?? 0;
    const last = ordered.at(-1)?.value ?? 0;
    return new Map(
      ordered.map(({ id, value }, rank) => {
        if (rank === ordered.length - 1) return [id, 100];
        if (rank === 0) return [id, 0];
        const fraction =
          last === first ? rank / (ordered.length - 1) : (value - first) / (last - first);
        return [id, Math.max(1, Math.min(99, Math.round(fraction * 100)))];
      }),
    );
  };
  const overall = samples(0);
  const first = samples(1);
  const second = samples(2);
  const third = samples(3);
  return pointIds.map((pointId) => ({
    pointId,
    overall: overall.get(pointId) ?? null,
    subIndices: [
      first.get(pointId) ?? null,
      second.get(pointId) ?? null,
      third.get(pointId) ?? null,
    ],
  }));
}
