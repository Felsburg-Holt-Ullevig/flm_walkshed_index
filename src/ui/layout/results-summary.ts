import { REASON_TEXT } from '../../domain/walkshed/reasons';

interface ResultsInput {
  status: 'idle' | 'running' | 'done' | 'error';
  hasResults: boolean;
  index?: 'current' | 'stale';
  rows: readonly { status: string; detail: string }[];
}

export function resultsSummary(input: ResultsInput): string {
  const summary = walkshedSummary(input);
  if (input.index === 'current')
    return `${summary} Sample index values shown; not a scoring method.`;
  if (input.index === 'stale') return `${summary} Sample index values are out of date.`;
  return summary;
}

function walkshedSummary({ status, hasResults, rows }: ResultsInput): string {
  if (status === 'running') return 'Generating walksheds…';

  const rejected = rows.filter((row) => row.status === 'Rejected');
  const built = rows.length - rejected.length;
  const failure = 'Walksheds could not be generated.';
  if (hasResults && rejected.length > 0 && built === 0) {
    const reasons = new Set(rejected.map((row) => row.detail));
    if (reasons.size === 1 && reasons.has(REASON_TEXT['no-street-within-500-ft'])) {
      return `${failure} No walkable street was found within 500 ft of any point. Move the points closer to walkable streets and try again.`;
    }
    if (reasons.size === 1 && reasons.has(REASON_TEXT['no-reachable-area'])) {
      return `${failure} Nearby streets are too sparse or disconnected. Try moving the points near connected walkable streets.`;
    }
    return `${failure} Open Results to see why each point was rejected.`;
  }
  if (status === 'error') return `${failure} See Walkshed Settings for details.`;
  if (!hasResults) return 'Appear here after you generate walksheds.';

  const summary = `${built} ${built === 1 ? 'walkshed' : 'walksheds'} generated.`;
  if (rejected.length === 0) return summary;
  return `${summary} ${rejected.length} ${rejected.length === 1 ? 'point' : 'points'} rejected.`;
}
