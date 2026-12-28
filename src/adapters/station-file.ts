import { MAX_IMPORT_RECORDS, type StationCandidate } from '../domain/station-import';

export const MAX_STATION_FILE_BYTES = 5 * 1024 * 1024;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const number = (value: unknown): number | null =>
  (typeof value === 'number' || typeof value === 'string') &&
  String(value).trim() !== '' &&
  Number.isFinite(Number(value))
    ? Number(value)
    : null;
function field(properties: Record<string, unknown>, names: string[]): unknown {
  const key = Object.keys(properties).find((key) => names.includes(key.toLowerCase()));
  return key ? properties[key] : undefined;
}
const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
const ID_FIELDS = ['station_id', 'stop_id', 'id', 'objectid', 'fid'];
const NAME_FIELDS = ['station_name', 'stop_name', 'name'];

const LIMIT_MESSAGE = `Files can contain at most ${MAX_IMPORT_RECORDS.toLocaleString('en-US')} records.`;
function checkRecordLimit(count: number): void {
  if (count > MAX_IMPORT_RECORDS) throw Error(LIMIT_MESSAGE);
}

/**
 * Quoted CSV including escaped quotes and CRLF; structural damage is not repaired. Each row
 * carries the physical line it starts on, so messages point at the line a user sees.
 */
export function parseCsvRows(csvText: string): { line: number; cells: string[] }[] {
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
      if (char !== ' ' && char !== '\t')
        throw Error(
          `Unexpected text after a CSV quote in row ${rowLine}. Correct the file and upload it again.`,
        );
    } else cell += char;
    if (rows.length > MAX_IMPORT_RECORDS + 1) throw Error(LIMIT_MESSAGE);
  }
  return rows;
}

export function parseStationCsv(csvText: string): StationCandidate[] {
  const rows = parseCsvRows(csvText);
  const header = rows.shift()?.cells.map((value) => value.trim().toLowerCase());
  if (!header) return [];
  if (new Set(header).size !== header.length)
    throw Error('Give each column a different heading, then upload the CSV again.');
  const lng = header.findIndex((value) => ['longitude', 'lng', 'lon', 'x'].includes(value));
  const lat = header.findIndex((value) => ['latitude', 'lat', 'y'].includes(value));
  if (lng < 0 || lat < 0)
    throw Error(
      'Add latitude and longitude columns in decimal degrees, or select Download CSV Template.',
    );
  return rows.map(({ cells: row, line }) => {
    if (row.length !== header.length)
      throw Error(
        `CSV row ${line} has the wrong number of columns. Correct the file and upload it again.`,
      );
    const properties = Object.fromEntries(header.map((key, i) => [key, row[i]]));
    return {
      key: String(line),
      record: line,
      sourceId: text(field(properties, ID_FIELDS)),
      name: text(field(properties, NAME_FIELDS)),
      lng: number(row[lng]),
      lat: number(row[lat]),
      issue: null,
    };
  });
}

/** Only a named WGS 84 definition is accepted; anything else must be converted first. */
function isWgs84(crs: unknown): boolean {
  if (!record(crs) || crs.type !== 'name' || !record(crs.properties)) return false;
  const name = crs.properties.name;
  return (
    typeof name === 'string' &&
    /^(?:EPSG:4326|CRS84|urn:ogc:def:crs:EPSG:[^:]*:4326|urn:ogc:def:crs:OGC:[^:]*:CRS84|https?:\/\/www\.opengis\.net\/def\/crs\/(?:EPSG\/[^/]+\/4326|OGC\/[^/]+\/CRS84))$/i.test(
      name,
    )
  );
}

export function parseStationGeoJson(value: unknown): StationCandidate[] {
  if (!record(value) || value.type !== 'FeatureCollection' || !Array.isArray(value.features))
    throw Error('Choose a GeoJSON file that contains point locations.');
  if (value.crs !== undefined && !isWgs84(value.crs))
    throw Error('Choose a GeoJSON file with latitude and longitude in WGS 84.');
  checkRecordLimit(value.features.length);
  return value.features.map((feature: unknown, index: number) => {
    const properties = record(feature) && record(feature.properties) ? feature.properties : {};
    const geometry = record(feature) && record(feature.geometry) ? feature.geometry : null;
    const point =
      record(feature) &&
      feature.type === 'Feature' &&
      geometry?.type === 'Point' &&
      Array.isArray(geometry.coordinates)
        ? geometry.coordinates
        : null;
    return {
      key: String(index + 1),
      record: index + 1,
      sourceId: text(field(properties, ID_FIELDS) ?? (record(feature) ? feature.id : undefined)),
      name: text(field(properties, NAME_FIELDS)),
      lng: point ? number(point[0]) : null,
      lat: point ? number(point[1]) : null,
      issue: point ? null : 'Use one point for each stop.',
    };
  });
}

/** Bound expanded ZIP data before handing it to the local shapefile decoder. */
function checkShapefileZip(bytes: ArrayBuffer): string {
  const view = new DataView(bytes);
  let end = -1;
  for (let i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error('Choose a ZIP file that contains a stop shapefile.');
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  let size = 0;
  const files: string[] = [];
  if (count > 40 || count < 1)
    throw Error('ZIP must contain a single stop shapefile and its companion files.');
  for (let i = 0; i < count; i++) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== 0x02014b50)
      throw Error('This ZIP file could not be read. Choose another ZIP file.');
    if (view.getUint16(offset + 8, true) & 1) throw Error('Encrypted ZIP files are not supported.');
    const expanded = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const next =
      offset +
      46 +
      nameLength +
      view.getUint16(offset + 30, true) +
      view.getUint16(offset + 32, true);
    if (next > view.byteLength || expanded === 0xffffffff)
      throw Error('This ZIP file could not be read. Choose another ZIP file.');
    size += expanded;
    files.push(
      new TextDecoder().decode(new Uint8Array(bytes, offset + 46, nameLength)).toLowerCase(),
    );
    offset = next;
  }
  if (size > 20 * 1024 * 1024) throw Error('Expanded stop files must be smaller than 20 MB.');
  const shapes = files.filter((name) => name.endsWith('.shp') && !name.includes('__macosx'));
  if (shapes.length !== 1) throw Error('ZIP must contain exactly one stop shapefile.');
  const base = shapes[0]?.slice(0, -4);
  if (!['.prj', '.dbf', '.shx'].every((extension) => files.includes(`${base}${extension}`)))
    throw Error(
      'Include matching .shp, .shx, .dbf and .prj files in the ZIP. The .prj identifies the coordinate system.',
    );
  return base ?? '';
}

export function parseStationKml(fileText: string): StationCandidate[] {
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
      key: String(index + 1),
      record: index + 1,
      sourceId: place.getAttribute('id')?.trim() ?? '',
      name: place.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim() ?? '',
      lng: number(parts?.[0]),
      lat: number(parts?.[1]),
      issue: singlePoint ? null : 'Use one point for each stop.',
    };
  });
}

export async function readStationFile(file: File): Promise<StationCandidate[]> {
  if (file.size > MAX_STATION_FILE_BYTES) throw Error('Files must be 5 MB or smaller.');
  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase();
  if (!['zip', 'csv', 'json', 'geojson', 'kml'].includes(extension ?? ''))
    throw Error('Choose a CSV, GeoJSON, KML, or ZIP file containing a stop shapefile.');
  let rows: StationCandidate[];
  if (extension === 'zip') {
    const bytes = await file.arrayBuffer().catch(() => {
      throw Error('This file could not be read. Choose the stop file again.');
    });
    const base = checkShapefileZip(bytes);
    const { default: shp } = await import('shpjs');
    const decoded = await shp(bytes).catch(() => {
      throw Error('This shapefile could not be read. Choose another stop file.');
    });
    const layer = Array.isArray(decoded)
      ? decoded.find(
          (value) =>
            record(value) &&
            typeof value.fileName === 'string' &&
            value.fileName.toLowerCase() === base,
        )
      : decoded;
    rows = parseStationGeoJson(layer);
  } else {
    let fileText: string;
    try {
      fileText = await file.text();
    } catch {
      throw Error('Could not read the file. Choose it again.');
    }
    if (extension === 'csv') rows = parseStationCsv(fileText);
    else if (extension === 'kml') rows = parseStationKml(fileText);
    else {
      let value: unknown;
      try {
        value = JSON.parse(fileText);
      } catch {
        throw Error('Invalid JSON. Correct the file and upload it again.');
      }
      rows = parseStationGeoJson(value);
    }
  }
  if (!rows.length)
    throw Error('This file contains no stops. Choose a file with at least one stop.');
  checkRecordLimit(rows.length);
  return rows;
}
