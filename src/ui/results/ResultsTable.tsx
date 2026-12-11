import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointResult } from '../../domain/walkshed/results';

export interface ResultRow {
  id: string;
  number: number;
  name: string;
  walkshed: PointResult;
}

const columns = [
  { id: 'number', label: 'No.' },
  { id: 'name', label: 'Point' },
  { id: 'walkshed', label: 'Walkshed' },
] as const;

type Column = (typeof columns)[number]['id'];
type Sort = { column: Column; direction: 'ascending' | 'descending' };

function compareRows(a: ResultRow, b: ResultRow, sort: Sort): number {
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
}: {
  rows: readonly ResultRow[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [sort, setSort] = useState<Sort>({ column: 'number', direction: 'ascending' });
  const sorted = useMemo(() => [...rows].sort((a, b) => compareRows(a, b, sort)), [rows, sort]);
  const selectedRow = useRef<HTMLTableRowElement>(null);

  useEffect(() => {
    if (selectedId) selectedRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedId]);

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: The scrollable table needs a keyboard focus target.
    <section className="results-table" aria-label="Results table" tabIndex={0}>
      <table>
        <caption className="visually-hidden">Walkshed results by point</caption>
        <thead>
          <tr>
            {columns.map(({ id, label }) => {
              const direction = sort.column === id ? sort.direction : 'none';
              return (
                <th
                  key={id}
                  scope="col"
                  aria-sort={direction}
                  className={id === 'number' ? 'results-table__number' : undefined}
                >
                  <button
                    type="button"
                    className="results-table__sort"
                    onClick={() =>
                      setSort((current) => ({
                        column: id,
                        direction:
                          current.column === id && current.direction === 'ascending'
                            ? 'descending'
                            : 'ascending',
                      }))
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
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
