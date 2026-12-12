import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointResult } from '../../domain/walkshed/results';
import { SAMPLE_COLUMNS, type SampleIndexRow } from './sample-index';

export interface ResultRow {
  id: string;
  number: number;
  name: string;
  walkshed: PointResult;
}

const baseColumns = [
  { id: 'number', label: 'No.', defaultDirection: 'ascending' },
  { id: 'name', label: 'Point', defaultDirection: 'ascending' },
  { id: 'walkshed', label: 'Walkshed', defaultDirection: 'ascending' },
] as const;
const indexColumns = [
  { id: 'rank', label: 'Rank', defaultDirection: 'ascending' },
  ...SAMPLE_COLUMNS.map(({ key, label }) => ({
    id: key,
    label,
    defaultDirection: 'descending' as const,
  })),
] as const;

type IndexColumn = (typeof indexColumns)[number]['id'];
type Column = (typeof baseColumns)[number]['id'] | IndexColumn;
type Sort = { column: Column; direction: 'ascending' | 'descending' };
type IndexValues = Record<IndexColumn, number | null>;

const DEFAULT_SORT: Sort = { column: 'number', direction: 'ascending' };

function compareRows(
  a: ResultRow,
  b: ResultRow,
  sort: Sort,
  values: ReadonlyMap<string, IndexValues>,
): number {
  let difference: number;
  switch (sort.column) {
    case 'number':
      difference = a.number - b.number;
      break;
    case 'name':
      if (!a.name || !b.name) return Number(!a.name) - Number(!b.name) || a.number - b.number;
      difference = a.name.localeCompare(b.name);
      break;
    case 'walkshed':
      difference = a.walkshed.kind.localeCompare(b.walkshed.kind);
      if (a.walkshed.kind === 'rejected' && b.walkshed.kind === 'rejected') {
        difference = a.walkshed.reason.localeCompare(b.walkshed.reason);
      }
      break;
    default: {
      const left = values.get(a.id)?.[sort.column] ?? null;
      const right = values.get(b.id)?.[sort.column] ?? null;
      if (left === null || right === null) {
        return Number(left === null) - Number(right === null) || a.number - b.number;
      }
      difference = left - right;
    }
  }
  return difference * (sort.direction === 'ascending' ? 1 : -1) || a.number - b.number;
}

function walkshedText(result: PointResult): string {
  switch (result.kind) {
    case 'generated':
      return 'Generated';
    case 'rejected':
      return `Rejected: ${result.reason}`;
    case 'not-generated':
      return 'Not generated';
    case 'out-of-date':
      return 'Out of date';
  }
}

export function ResultsTable({
  rows,
  selectedId,
  onSelect,
  index,
}: {
  rows: readonly ResultRow[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  index?: { rows: readonly SampleIndexRow[]; stale: boolean };
}) {
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const columns = index ? [...baseColumns, ...indexColumns] : baseColumns;
  const activeSort = columns.some(({ id }) => id === sort.column) ? sort : DEFAULT_SORT;
  const samples = index?.rows;
  const values = useMemo(() => {
    const sampleById = new Map(samples?.map((sample) => [sample.pointId, sample]));
    const ranked = rows.flatMap(({ id, number }) => {
      const sample = sampleById.get(id);
      if (!sample || sample.overall === null) return [];
      return [{ id, number, overall: sample.overall, subIndices: sample.subIndices }];
    });
    ranked.sort((a, b) => b.overall - a.overall || a.number - b.number);
    return new Map<string, IndexValues>(
      ranked.map(({ id, overall, subIndices }, position) => [
        id,
        {
          rank: position + 1,
          overall,
          'sub-1': subIndices[0],
          'sub-2': subIndices[1],
          'sub-3': subIndices[2],
        },
      ]),
    );
  }, [rows, samples]);
  const sorted = [...rows].sort((a, b) => compareRows(a, b, activeSort, values));
  const tableRegion = useRef<HTMLElement>(null);
  const selectedRow = useRef<HTMLTableRowElement>(null);

  useEffect(() => {
    if (selectedId) selectedRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedId]);

  useLayoutEffect(() => {
    const region = tableRegion.current;
    const table = region?.querySelector('table');
    const header = table?.tHead;
    if (!region || !table || !header) return;

    const previewRows = Array.from(table.tBodies[0]?.rows ?? []).slice(0, 6);
    const measure = () => {
      const height = previewRows.reduce(
        (total, row) => total + row.getBoundingClientRect().height,
        header.getBoundingClientRect().height,
      );
      const scrollbar = region.offsetHeight - region.clientHeight;
      region.style.setProperty('--results-preview-height', `${Math.ceil(height + scrollbar)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(region);
    for (const row of previewRows) observer.observe(row);
    return () => observer.disconnect();
  });

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: The scrollable table needs a keyboard focus target.
    <section ref={tableRegion} className="results-table" aria-label="Results table" tabIndex={0}>
      <table data-sample-index={index ? true : undefined}>
        <caption className="visually-hidden">
          {index ? 'Walkshed and sample index results by point' : 'Walkshed results by point'}
          {index?.stale && ' (out of date)'}
        </caption>
        <thead>
          <tr>
            {columns.map(({ id, label, defaultDirection }) => {
              const direction = activeSort.column === id ? activeSort.direction : 'none';
              return (
                <th
                  key={id}
                  scope="col"
                  aria-sort={direction}
                  className={
                    id === 'number'
                      ? 'results-table__number'
                      : indexColumns.some((column) => column.id === id)
                        ? 'results-table__index'
                        : undefined
                  }
                >
                  <button
                    type="button"
                    className="results-table__sort"
                    onClick={() =>
                      setSort({
                        column: id,
                        direction:
                          direction === 'none'
                            ? defaultDirection
                            : direction === 'ascending'
                              ? 'descending'
                              : 'ascending',
                      })
                    }
                  >
                    {label}
                    {direction !== 'none' && (
                      <span aria-hidden="true"> {direction === 'ascending' ? '▲' : '▼'}</span>
                    )}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const selected = row.id === selectedId;
            return (
              <tr
                key={row.id}
                data-selected={selected || undefined}
                ref={selected ? selectedRow : undefined}
              >
                <td className="results-table__number">
                  <span className="location-number" aria-hidden="true">
                    {row.number}
                  </span>
                  <span className="visually-hidden">{row.number}</span>
                </td>
                <td>
                  <button
                    type="button"
                    className="results-table__point"
                    aria-pressed={selected}
                    onClick={() => onSelect(selected ? null : row.id)}
                  >
                    {row.name}
                  </button>
                </td>
                <td
                  className={
                    row.walkshed.kind === 'out-of-date' ? 'results-table__stale' : undefined
                  }
                >
                  {walkshedText(row.walkshed)}
                </td>
                {index &&
                  indexColumns.map(({ id }) => (
                    <td key={id} className={index.stale ? 'results-table__index-stale' : undefined}>
                      {values.get(row.id)?.[id] ?? '—'}
                    </td>
                  ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
