import { useState } from 'react';
import { readTransitFile } from '../../adapters/transit-file';
import type { Location } from '../../domain/locations';
import type { ConceptResultsState } from './use-concept-results';

export function TransitInputs({
  state,
  locations,
}: {
  state: ConceptResultsState;
  locations: readonly Location[];
}) {
  const [error, setError] = useState<string | null>(null);
  const read = async (kind: 'existing' | 'forecast', file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      state.setTransit(kind, await readTransitFile(file));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read transit file.');
    }
  };
  return (
    <details className="optional-transit workflow-disclosure">
      <summary>Advanced Settings</summary>
      <h3>Optional Transit Data</h3>
      {(['existing', 'forecast'] as const).map((kind) => {
        const file = state.transit[kind];
        const unmatched =
          file?.records.filter(
            (record) =>
              !locations.some((station) =>
                [station.id, station.sourceId, station.name].includes(record.id),
              ),
          ) ?? [];
        return (
          <div key={kind}>
            <label>
              {kind === 'existing' ? 'Existing Ridership' : 'Forecasted Ridership'}
              <input
                type="file"
                accept=".csv"
                onChange={(event) => {
                  void read(kind, event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            {file && (
              <>
                <p>
                  {file.name} · {file.records.length} records
                </p>
                {unmatched.length > 0 && (
                  <p className="field-error">
                    These stop IDs are not in this project:{' '}
                    {unmatched.map((row) => row.id).join(', ')}. Use an ID or name from your stop
                    list, then upload the corrected file.
                  </p>
                )}
                <button type="button" onClick={() => state.setTransit(kind, null)}>
                  Remove {kind === 'existing' ? 'ridership' : 'forecast'}
                </button>
              </>
            )}
          </div>
        );
      })}
      <a
        download="transit-template.csv"
        href="data:text/csv;charset=utf-8,station_id%2Cridership%0A001%2C120%0A"
      >
        Download Input Template
      </a>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
    </details>
  );
}
