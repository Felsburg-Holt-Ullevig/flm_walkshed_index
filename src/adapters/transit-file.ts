import type { TransitDataset } from '../application/workspace-document';
import { parseCsvRows } from './station-file';

export async function readTransitFile(file: File): Promise<TransitDataset> {
  if (!file.name.toLowerCase().endsWith('.csv') || file.size > 1024 * 1024)
    throw Error('Choose a CSV file smaller than 1 MB.');
  const content = await file.text().catch(() => {
    throw Error('This file could not be read. Choose the ridership file again.');
  });
  const rows = parseCsvRows(content);
  const header = rows.shift()?.cells.map((value) => value.trim().toLowerCase());
  const idIndex =
    header?.findIndex((value) => ['station_id', 'stop_id', 'id'].includes(value)) ?? -1;
  const valueIndex =
    header?.findIndex((value) => ['ridership', 'forecast', 'value'].includes(value)) ?? -1;
  if (!rows.length) throw Error('Add at least one stop row below the column headings.');
  if (!header || idIndex < 0 || valueIndex < 0)
    throw Error('Add station_id and ridership columns, or select Download Input Template.');
  if (new Set(header).size !== header.length)
    throw Error('Give each column a different heading, then upload the CSV again.');
  const ids = new Set<string>();
  const records = rows.map(({ cells: row, line }) => {
    const id = row[idIndex]?.trim();
    const text = row[valueIndex]?.trim() ?? '';
    if (row.length !== header.length)
      throw Error(`Row ${line} must have the same number of columns as the headings.`);
    if (!id) throw Error(`Enter a stop ID in row ${line}.`);
    if (id.length > 200)
      throw Error(`Shorten the stop ID in row ${line} to 200 characters or fewer.`);
    if (ids.has(id))
      throw Error(`Stop ID ${id} is repeated in row ${line}. Keep one row per stop.`);
    if (text !== '' && (!Number.isFinite(Number(text)) || Number(text) < 0))
      throw Error(`Enter a number of 0 or more in row ${line}, or leave the ridership blank.`);
    ids.add(id);
    return { id, value: text === '' ? null : Number(text) };
  });
  return { name: file.name, records };
}
