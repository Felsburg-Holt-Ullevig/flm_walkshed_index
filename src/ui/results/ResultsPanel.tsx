import { type CSSProperties, Fragment, useEffect, useRef } from 'react';
import type { SavedWalkshed } from '../../application/walkshed/protocol';
import type { Location } from '../../domain/locations';

import {
  COMPARISON_SUB_INDICES,
  illustrativeMetrics,
  OVERALL_INDEX_LABEL,
} from './illustrative-index';
import { SortableColumnHeader } from './SortableColumnHeader';
import type { ConceptResultsState } from './use-concept-results';

export function ResultsPanel({
  locations,

  state,

  run,

  running,

  statuses,

  onInspect,
  onHighlight,
  onSelectionChange,
  onBackToComparison,

  selectedId,

  onBuffer,
  bufferEligibleIds,
}: {
  locations: readonly Location[];

  state: ConceptResultsState;

  run: SavedWalkshed | null;

  running: boolean;

  statuses: readonly { id: string; status: string; detail: string; outdated: boolean }[];

  onInspect: (id: string) => void;
  onHighlight: (station: Location) => void;
  onSelectionChange: (ids: string[]) => void;
  onBackToComparison: () => void;

  selectedId: string | null;

  onBuffer: (id: string) => void;
  bufferEligibleIds: readonly string[];
}) {
  const showScores = !!state.index || state.running;

  const focusDetail = useRef(false);
  const returnToStation = useRef<string | null>(null);

  const visibleStations = state.comparing
    ? locations.filter((row) => state.selected.includes(row.id))
    : locations;
  const all = visibleStations.length > 0 && state.selected.length === visibleStations.length;

  const indexRows = state.index?.rows ?? [];

  const ranked = [...indexRows]

    .filter((row) => row.overall !== null)

    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));

  const rank = (id: string) => {
    const i = ranked.findIndex((row) => row.stationId === id);

    return i < 0 ? null : i + 1;
  };

  const value = (id: string, key: string): string | number | null => {
    const station = locations.find((row) => row.id === id);

    const row = indexRows.find((row) => row.stationId === id);

    return key === 'number'
      ? (station?.number ?? null)
      : key === 'name'
        ? (station?.name ?? '')
        : key === 'rank'
          ? rank(id)
          : key === 'overall'
            ? (row?.overall ?? null)
            : (row?.components[Number(key.split('-')[1])] ?? null);
  };

  // Ties and missing values fall back to stop number, so the order is always stable.
  const sorted = [...visibleStations].sort((a, b) => {
    const av = value(a.id, state.sortKey),
      bv = value(b.id, state.sortKey);

    if (av === null || bv === null)
      return Number(av === null) - Number(bv === null) || a.number - b.number;

    const comparison =
      typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av).localeCompare(String(bv));

    return (state.sortDirection === 'ascending' ? comparison : -comparison) || a.number - b.number;
  });

  // A stop selected on the map scrolls into view in the table.
  const selectedRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (selectedId) selectedRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedId]);

  const walkshedOutdated = (id: string) =>
    !running && !!statuses.find((row) => row.id === id)?.outdated;
  const indexStale = state.stale && !state.running;

  const sort = (key: string, direction?: 'ascending' | 'descending') => {
    const defaultDirection = key === 'name' || key === 'number' ? 'ascending' : 'descending';
    const nextDirection =
      state.sortKey === key
        ? state.sortDirection === 'descending'
          ? 'ascending'
          : 'descending'
        : defaultDirection;
    state.setSortKey(key);
    state.setSortDirection(direction ?? nextDirection);
  };

  const sortDirection = (key: string) => (state.sortKey === key ? state.sortDirection : 'none');

  const status = (id: string) => {
    const row = statuses.find((row) => row.id === id);

    return running
      ? 'Pending'
      : !row
        ? 'Not calculated'
        : row.outdated
          ? 'Out of date'
          : row.status === 'Built'
            ? null
            : row.detail;
  };

  const detail = locations.find((row) => row.id === state.detailId);

  const detailStatus = detail ? status(detail.id) : null;
  const score = detail ? indexRows.find((row) => row.stationId === detail.id) : null;
  const metricGroups = detail && score?.overall != null ? illustrativeMetrics(detail.id) : null;

  return detail ? (
    <section className="station-detail" aria-label="Stop Detail">
      <button
        type="button"
        className="table-station"
        ref={(button) => {
          if (button && focusDetail.current) {
            focusDetail.current = false;
            button.focus();
          }
        }}
        onClick={() => {
          returnToStation.current = detail.id;
          onBackToComparison();
        }}
      >
        Back to Comparison
      </button>
      <h3>
        {detail.name} {'\u00b7'} {OVERALL_INDEX_LABEL} {score?.overall ?? 'Not calculated'}
      </h3>
      <p>
        {detail.lat.toFixed(5)}, {detail.lng.toFixed(5)} ·{' '}
        {run?.reply.fill.some(
          (feature) =>
            feature.properties.locationId === detail.id &&
            feature.properties.geometryType === 'illustrative-buffer',
        )
          ? 'Illustrative buffer'
          : run?.illustrative
            ? 'Illustrative walkshed'
            : 'Network walkshed'}
      </p>
      {detailStatus && <p>{detailStatus}</p>}
      {bufferEligibleIds.includes(detail.id) && (
        <button type="button" onClick={() => onBuffer(detail.id)}>
          Generate Circular Buffer
        </button>
      )}
      {metricGroups && <p className="hint">Sample metrics</p>}
      {COMPARISON_SUB_INDICES.map(({ key, label }, index) => {
        const component = score?.components[index];
        const metrics = component != null ? metricGroups?.[index] : null;
        return (
          <details key={key}>
            <summary>
              {label} {'\u00b7'} {component ?? 'Not calculated'}
            </summary>
            {metrics ? (
              <dl>
                {metrics.map(({ label, value }) => (
                  <Fragment key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </Fragment>
                ))}
              </dl>
            ) : (
              <p className="hint">No metrics to display.</p>
            )}
          </details>
        );
      })}
      <p className="hint">
        Shared areas may overlap. No combined totals are calculated in this concept.
      </p>
    </section>
  ) : (
    <div className="comparison-scroll">
      <table
        className="comparison-table"
        style={
          {
            '--score-column-count': showScores ? COMPARISON_SUB_INDICES.length + 2 : 0,
          } as CSSProperties
        }
      >
        <caption className="visually-hidden">
          {state.index ? 'Walkshed index comparison' : 'Geometry generation status by stop'}
          {indexStale && ' (out of date)'}
        </caption>
        <colgroup>
          <col className="check-column" />
          <col className="number-column" />
          <col className="station-column" />
          {showScores && <col span={COMPARISON_SUB_INDICES.length + 2} />}
        </colgroup>
        <thead>
          <tr>
            <th className="frozen-check">
              <input
                ref={(input) => {
                  if (input) input.indeterminate = state.selected.length > 0 && !all;
                }}
                type="checkbox"
                aria-label="Select All Visible Stops"
                title="Select all visible stops for map highlighting, comparison and export"
                checked={all}
                onChange={(event) =>
                  onSelectionChange(
                    event.currentTarget.checked ? visibleStations.map((row) => row.id) : [],
                  )
                }
              />
            </th>
            <SortableColumnHeader
              className="frozen-number"
              label="No."
              direction={sortDirection('number')}
              onSort={(direction) => sort('number', direction)}
            />
            <SortableColumnHeader
              className="frozen-name"
              label="Stop"
              direction={sortDirection('name')}
              onSort={(direction) => sort('name', direction)}
            />
            {showScores && (
              <>
                <SortableColumnHeader
                  className="score-rank"
                  label="Overall Rank"
                  direction={sortDirection('rank')}
                  onSort={(direction) => sort('rank', direction)}
                />
                <SortableColumnHeader
                  className="score-overall"
                  label={OVERALL_INDEX_LABEL}
                  direction={sortDirection('overall')}
                  onSort={(direction) => sort('overall', direction)}
                />
                {COMPARISON_SUB_INDICES.map(({ key, label }) => (
                  <SortableColumnHeader
                    key={key}
                    label={label}
                    direction={sortDirection(key)}
                    onSort={(direction) => sort(key, direction)}
                  />
                ))}
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {sorted.map((station) => (
            <tr
              key={station.id}
              ref={selectedId === station.id ? selectedRow : undefined}
              data-selected={selectedId === station.id}
              data-outdated={walkshedOutdated(station.id) || indexStale || undefined}
              onClick={(event) => {
                if (!(event.target as Element).closest('.frozen-check, button'))
                  onHighlight(station);
              }}
              onKeyDown={(event) => {
                if (
                  event.target === event.currentTarget &&
                  (event.key === 'Enter' || event.key === ' ')
                ) {
                  event.preventDefault();
                  onHighlight(station);
                }
              }}
              tabIndex={0}
            >
              <td className="frozen-check">
                <input
                  type="checkbox"
                  aria-label={`Select ${station.name}`}
                  title="Highlight on the map and select for comparison and export"
                  checked={state.selected.includes(station.id)}
                  onChange={(event) =>
                    onSelectionChange(
                      event.currentTarget.checked
                        ? [...state.selected, station.id]
                        : state.selected.filter((id) => id !== station.id),
                    )
                  }
                />
              </td>
              <td className="frozen-number">{station.number}</td>
              <td className="frozen-name">
                <button
                  type="button"
                  className="table-station"
                  ref={(button) => {
                    if (button && returnToStation.current === station.id) {
                      returnToStation.current = null;
                      button.focus();
                    }
                  }}
                  onClick={() => {
                    focusDetail.current = true;
                    onInspect(station.id);
                  }}
                >
                  {station.name}
                </button>
                {walkshedOutdated(station.id) && <span className="outdated-tag">Out of date</span>}
              </td>
              {showScores && (
                <>
                  <td className="score-rank">{rank(station.id) ?? '—'}</td>
                  <td className="score-overall">
                    {state.running ? 'Pending' : (value(station.id, 'overall') ?? 'Not calculated')}
                  </td>
                  {COMPARISON_SUB_INDICES.map(({ key }) => (
                    <td key={key}>
                      {state.running ? 'Pending' : (value(station.id, key) ?? 'Not available')}
                    </td>
                  ))}
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
