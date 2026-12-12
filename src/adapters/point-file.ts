import { MAX_IMPORT_RECORDS, type PointCandidate } from '../domain/point-import';

export const MAX_POINT_FILE_BYTES = 5 * 1024 * 1024;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const number = (value: unknown): number | null =>
  (typeof value === 'number' || typeof value === 'string') &&
  String(value).trim() !== '' &&
  Number.isFinite(Number(value))
    ? Number(value)
    : null;

const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

function pointName(properties: Record<string, unknown>, fallback?: unknown): string {
  const fields = new Map(
    Object.entries(properties).map(([key, value]) => [key.toLowerCase(), value]),
  );
  for (const key of [
    'name',
    'station_name',
    'stop_name',
    'id',
    'station_id',
    'stop_id',
    'objectid',
    'fid',
  ]) {
    const name = text(fields.get(key));
    if (name) return name;
  }
  return text(fallback);
}

function checkRecordLimit(count: number): void {
  if (count > MAX_IMPORT_RECORDS) throw Error('Files can contain at most 2,000 records.');
}

/** Quoted CSV including escaped quotes and CRLF; structural damage is not repaired. */
function parseCsvRows(csvText: string) {
  const rows: { line: number; cells: string[] }[] = [];
  let line = 1;
  let rowLine = line;
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  const input = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i <= input.length; i++) {
    const char = input[i];
    if (char === '\r' || (char === '\n' && input[i - 1] !== '\r')) line++;
    if (quoted) {
      if (char === undefined)
        throw Error(`Unclosed CSV quote in row ${rowLine}. Correct the file and upload it again.`);
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += char;
    } else if (char === '"' && cell === '' && !closed) quoted = true;
    else if (char === ',' || char === '\n' || char === '\r' || char === undefined) {
      row.push(cell);
      cell = '';
      closed = false;
      if (char !== ',') {
        if (row.some((value) => value.trim() !== '')) rows.push({ line: rowLine, cells: row });
        row = [];
        rowLine = line;
        if (char === '\r' && input[i + 1] === '\n') i++;
      }
    } else if (closed) {
      if (char !== ' ' && char !== '\t') {
        throw Error(
          `Unexpected text after a CSV quote in row ${rowLine}. Correct the file and upload it again.`,
        );
      }
    } else {
      cell += char;
    }
    if (rows.length > MAX_IMPORT_RECORDS + 1)
      throw Error('Files can contain at most 2,000 records.');
  }
  return rows;
}

export function parsePointCsv(csvText: string): PointCandidate[] {
  const rows = parseCsvRows(csvText);
  const header = rows.shift()?.cells.map((value) => value.trim().toLowerCase());
  if (!header) return [];
  if (new Set(header).size !== header.length) throw Error('CSV needs unique column headings.');
  const lng = header.findIndex((value) => ['longitude', 'lng', 'lon', 'x'].includes(value));
  const lat = header.findIndex((value) => ['latitude', 'lat', 'y'].includes(value));
  if (lng < 0 || lat < 0)
    throw Error('CSV needs latitude and longitude columns in WGS 84 decimal degrees.');
  return rows.map(({ cells: row, line }) => {
    if (row.length !== header.length) {
      throw Error(
        `CSV row ${line} has the wrong number of columns. Correct the file and upload it again.`,
      );
    }
    return {
      record: line,
      name: pointName(Object.fromEntries(header.map((key, i) => [key, row[i]]))),
      lng: number(row[lng]),
      lat: number(row[lat]),
      issue: null,
    };
  });
}

function isWgs84(crs: unknown): boolean {
  if (!isRecord(crs) || crs.type !== 'name' || !isRecord(crs.properties)) return false;
  const name = crs.properties.name;
  return (
    typeof name === 'string' &&
    /^(?:EPSG:4326|CRS84|urn:ogc:def:crs:EPSG:[^:]*:4326|urn:ogc:def:crs:OGC:[^:]*:CRS84|https?:\/\/www\.opengis\.net\/def\/crs\/(?:EPSG\/[^/]+\/4326|OGC\/[^/]+\/CRS84))$/i.test(
      name,
    )
  );
}

export function parsePointGeoJson(value: unknown): PointCandidate[] {
  if (!isRecord(value) || value.type !== 'FeatureCollection' || !Array.isArray(value.features))
    throw Error('Choose a GeoJSON FeatureCollection of points.');
  if (value.crs !== undefined && !isWgs84(value.crs))
    throw Error('Convert the GeoJSON coordinates to WGS 84 (EPSG:4326) before uploading.');
  checkRecordLimit(value.features.length);
  return value.features.map((feature: unknown, index: number) => {
    const properties = isRecord(feature) && isRecord(feature.properties) ? feature.properties : {};
    const geometry = isRecord(feature) && isRecord(feature.geometry) ? feature.geometry : null;
    const point =
      isRecord(feature) &&
      feature.type === 'Feature' &&
      geometry?.type === 'Point' &&
      Array.isArray(geometry.coordinates)
        ? geometry.coordinates
        : null;
    return {
      record: index + 1,
      name: pointName(properties, isRecord(feature) ? feature.id : undefined),
      lng: point ? number(point[0]) : null,
      lat: point ? number(point[1]) : null,
      issue: point ? null : 'One point per record is required.',
    };
  });
}

export function parsePointKml(fileText: string): PointCandidate[] {
  const xml = new DOMParser().parseFromString(fileText, 'application/xml');
  if (xml.documentElement.localName !== 'kml' || xml.getElementsByTagName('parsererror').length)
    throw Error('Invalid KML. Correct the file and upload it again.');
  const places = xml.getElementsByTagNameNS('*', 'Placemark');
  checkRecordLimit(places.length);
  return Array.from(places, (place, index) => {
    const points = place.getElementsByTagNameNS('*', 'Point');
    const tuples = points[0]
      ?.getElementsByTagNameNS('*', 'coordinates')[0]
      ?.textContent?.trim()
      .split(/\s+/);
    const parts = tuples?.[0]?.split(',');
    const singlePoint =
      points.length === 1 &&
      place.getElementsByTagNameNS('*', 'MultiGeometry').length === 0 &&
      (tuples?.length ?? 0) <= 1;
    return {
      record: index + 1,
      name:
        place.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim() ||
        place.getAttribute('id')?.trim() ||
        '',
      lng: number(parts?.[0]),
      lat: number(parts?.[1]),
      issue: singlePoint ? null : 'One point per record is required.',
    };
  });
}

export async function readPointFile(file: File): Promise<PointCandidate[]> {
  if (file.size > MAX_POINT_FILE_BYTES) throw Error('Files must be 5 MB or smaller.');
  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase();
  if (extension !== 'csv' && extension !== 'json' && extension !== 'geojson' && extension !== 'kml')
    throw Error('Choose a CSV, GeoJSON or KML file.');
  let fileText: string;
  try {
    fileText = await file.text();
  } catch {
    throw Error('Could not read the file. Choose it again.');
  }
  let rows: PointCandidate[];
  if (extension === 'csv') rows = parsePointCsv(fileText);
  else if (extension === 'kml') rows = parsePointKml(fileText);
  else {
    let value: unknown;
    try {
      value = JSON.parse(fileText);
    } catch {
      throw Error('Invalid JSON. Correct the file and upload it again.');
    }
    rows = parsePointGeoJson(value);
  }
  if (!rows.length) throw Error('No point records were found in this file.');
  return rows;
}
