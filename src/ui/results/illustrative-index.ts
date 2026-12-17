import type { ConceptIndexRow } from '../../application/workspace-document';

export const OVERALL_INDEX_LABEL = 'Overall Index Score';
export const COMPARISON_SUB_INDICES = [
  { key: 'component-0', label: 'Sub-index 1: Population' },
  { key: 'component-1', label: 'Sub-index 2: Transit Ridership' },
  { key: 'component-2', label: 'Sub-index 3: Traffic Safety' },
];

function sampleValue(id: string, column: number): number {
  let hash = 2166136261 ^ column;
  for (let index = 0; index < id.length; index++) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** UI samples derived only from station identity and the set of eligible stations. */
export function illustrativeIndexRows(
  stationIds: readonly string[],
  readyIds: readonly string[],
): ConceptIndexRow[] {
  const ready = new Set(readyIds);
  const eligible = stationIds.filter((id) => ready.has(id));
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
  return stationIds.map((stationId) => ({
    stationId,
    overall: overall.get(stationId) ?? null,
    components: [
      first.get(stationId) ?? null,
      second.get(stationId) ?? null,
      third.get(stationId) ?? null,
    ],
  }));
}

/** Display samples for the concept. These values do not feed the index. */
export function illustrativeMetrics(stationId: string) {
  const sample = (column: number, min: number, max: number, unit: string) => {
    const value = min + (sampleValue(stationId, column) % (max - min + 1));
    return `${value.toLocaleString('en-US')} ${unit}`;
  };

  return [
    [
      { label: 'Population', value: sample(4, 250, 8200, 'people') },
      { label: 'Households without a vehicle', value: sample(5, 15, 260, 'households') },
    ],
    [
      { label: 'Weekday boardings', value: sample(6, 35, 980, 'boardings/day') },
      { label: 'Forecast weekday boardings', value: sample(7, 50, 1500, 'boardings/day') },
    ],
    [
      { label: 'Pedestrian crashes', value: sample(8, 0, 16, 'crashes') },
      { label: 'Bicycle crashes', value: sample(9, 0, 11, 'crashes') },
    ],
  ];
}
