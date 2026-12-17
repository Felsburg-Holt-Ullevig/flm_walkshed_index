import type { TransitDataset } from '../application/workspace-document';
import { parseCsvRows } from './station-file';

export async function readTransitFile(file: File): Promise<TransitDataset> {
  if (!file.name.toLowerCase().endsWith('.csv') || file.size > 1024 * 1024)
    throw Error('Choose a CSV file smaller than 1 MB.');
  const rows = parseCsvRows(await file.text());
  const header = rows.shift()?.cells.map((value) => value.trim().toLowerCase());
  const idIndex =
    header?.findIndex((value) => ['station_id', 'stop_id', 'id'].includes(value)) ?? -1;
  const valueIndex =
    header?.findIndex((value) => ['ridership', 'forecast', 'value'].includes(value)) ?? -1;
  if (
    !header ||
    new Set(header).size !== header.length ||
    !rows.length ||
    idIndex < 0 ||
    valueIndex < 0
  )
    throw Error('Use station_id and ridership (or forecast) columns.');
  const ids = new Set<string>();
  const records = rows.map(({ cells: row, line }) => {
    const id = row[idIndex]?.trim();
    const text = row[valueIndex]?.trim() ?? '';
    if (
      row.length !== header?.length ||
      !id ||
      id.length > 200 ||
      ids.has(id) ||
      (text !== '' && (!Number.isFinite(Number(text)) || Number(text) < 0))
    )
      throw Error(
        `Check stop ID and value at row ${line}. IDs must be unique; values must be nonnegative or blank.`,
      );
    ids.add(id);
    return { id, value: text === '' ? null : Number(text) };
  });
  return { name: file.name, records };
}
