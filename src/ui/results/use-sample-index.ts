import { useEffect, useState } from 'react';
import type { Location } from '../../domain/locations';
import { type SampleIndexRow, sampleIndexRows } from './sample-index';

export function useSampleIndex({
  enabled,
  locations,
  walkshedRunId,
  walkshedsCurrent,
  generatedIds,
}: {
  enabled: boolean;
  locations: readonly Location[];
  walkshedRunId: number | null;
  walkshedsCurrent: boolean;
  generatedIds: readonly string[];
}) {
  const [state, setState] = useState<{ walkshedRunId: number; rows: SampleIndexRow[] } | null>(
    null,
  );
  const active = enabled && walkshedRunId !== null;
  const rows = active ? (state?.rows ?? null) : null;
  const stale = rows !== null && (state?.walkshedRunId !== walkshedRunId || !walkshedsCurrent);
  const canRun = active && walkshedsCurrent && generatedIds.length > 0;
  let disabledReason: string | null = null;
  if (walkshedRunId === null) disabledReason = 'Generate walksheds first.';
  else if (!walkshedsCurrent) disabledReason = 'Update walksheds first.';
  else if (generatedIds.length === 0) disabledReason = 'No point has a walkshed.';

  useEffect(() => {
    if (!active) setState(null);
  }, [active]);

  return {
    rows,
    stale,
    canRun,
    disabledReason,
    run: () => {
      if (!canRun) return;
      setState({
        walkshedRunId,
        rows: sampleIndexRows(
          locations.map(({ id }) => id),
          generatedIds,
        ),
      });
    },
    clear: () => setState(null),
  };
}
