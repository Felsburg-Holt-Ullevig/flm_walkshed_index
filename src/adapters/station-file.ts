import type { StationCandidate } from '../domain/station-import';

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

/** Quoted CSV including escaped quotes and CRLF; structural damage is not repaired. */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  const input = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i <= input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === undefined)
        throw Error('Unclosed CSV quote. Correct the file and upload it again.');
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
        if (row.some((value) => value.trim() !== '')) rows.push(row);
        row = [];
        if (char === '\r' && input[i + 1] === '\n') i++;
      }
    } else {
      if (closed)
        throw Error('Unexpected text after a CSV quote. Correct the file and upload it again.');
      cell += char;
    }
    if (rows.length > 2001) throw Error('Upload at most 2,000 source records at a time.');
  }
  return rows;
}

export function parseStationCsv(csvText: string): StationCandidate[] {
  const rows = parseCsvRows(csvText);
  const header = rows.shift()?.map((value) => value.trim().toLowerCase());
  if (!header || new Set(header).size !== header.length)
    throw Error('CSV needs unique column headings.');
  const lng = header.findIndex((value) => ['longitude', 'lng', 'lon', 'x'].includes(value));
  const lat = header.findIndex((value) => ['latitude', 'lat', 'y'].includes(value));
  if (lng < 0 || lat < 0)
    throw Error('CSV needs longitude and latitude columns in WGS 84 decimal degrees.');
  return rows.map((row, index) => {
    if (row.length !== header.length)
      throw Error(
        `CSV row ${index + 2} has the wrong number of columns. Correct the file and upload it again.`,
      );
    const properties = Object.fromEntries(header.map((key, i) => [key, row[i]]));
    return {
      key: String(index + 1),
      sourceId: text(field(properties, ['station_id', 'stop_id', 'id', 'objectid', 'fid'])),
      name: text(field(properties, ['station_name', 'stop_name', 'name'])),
      lng: number(row[lng]),
      lat: number(row[lat]),
      issue: null,
    };
  });
}

export function parseStationGeoJson(value: unknown): StationCandidate[] {
  if (!record(value) || value.type !== 'FeatureCollection' || !Array.isArray(value.features))
    throw Error('Choose a GeoJSON FeatureCollection of station points.');
  if (value.crs !== undefined && !JSON.stringify(value.crs).match(/4326|CRS84/i))
    throw Error('Convert the GeoJSON coordinates to WGS 84 (EPSG:4326) before uploading.');
  if (value.features.length > 2000) throw Error('Upload at most 2,000 source records at a time.');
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
      sourceId: text(
        field(properties, ['station_id', 'stop_id', 'id', 'objectid', 'fid']) ??
          (record(feature) ? feature.id : undefined),
      ),
      name: text(field(properties, ['station_name', 'stop_name', 'name'])),
      lng: point ? number(point[0]) : null,
      lat: point ? number(point[1]) : null,
      issue: point ? null : 'Point geometry required. Correct this record in the source file.',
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
  if (end < 0) throw Error('Unreadable ZIP archive.');
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  let size = 0;
  const files: string[] = [];
  if (count > 40 || count < 1)
    throw Error('ZIP must contain a single station shapefile and its companion files.');
  for (let i = 0; i < count; i++) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== 0x02014b50)
      throw Error('Invalid ZIP directory.');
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
      throw Error('Unsupported ZIP structure.');
    size += expanded;
    files.push(
      new TextDecoder().decode(new Uint8Array(bytes, offset + 46, nameLength)).toLowerCase(),
    );
    offset = next;
  }
  if (size > 20 * 1024 * 1024) throw Error('Expanded station files must be smaller than 20 MB.');
  const shapes = files.filter((name) => name.endsWith('.shp') && !name.includes('__macosx'));
  if (shapes.length !== 1) throw Error('ZIP must contain exactly one station shapefile.');
  const base = shapes[0]?.slice(0, -4);
  if (!['.prj', '.dbf', '.shx'].every((extension) => files.includes(`${base}${extension}`)))
    throw Error(
      'Include matching .shp, .shx, .dbf and .prj files in the ZIP. The .prj identifies the coordinate system.',
    );
  return base ?? '';
}

export async function readStationFile(file: File): Promise<StationCandidate[]> {
  if (file.size > MAX_STATION_FILE_BYTES)
    throw Error('Station files must be 5 MB or smaller for this prototype.');
  const extension = file.name.split('.').at(-1)?.toLowerCase();
  let rows: StationCandidate[];
  if (extension === 'zip') {
    const bytes = await file.arrayBuffer();
    const base = checkShapefileZip(bytes);
    const { default: shp } = await import('shpjs');
    const decoded = await shp(bytes);
    const layer = Array.isArray(decoded)
      ? decoded.find(
          (value) =>
            record(value) &&
            typeof value.fileName === 'string' &&
            value.fileName.toLowerCase() === base,
        )
      : decoded;
    rows = parseStationGeoJson(layer);
  } else if (extension === 'csv') rows = parseStationCsv(await file.text());
  else if (extension === 'json' || extension === 'geojson') {
    let value: unknown;
    try {
      value = JSON.parse(await file.text());
    } catch {
      throw Error('Invalid JSON. Correct the file and upload it again.');
    }
    rows = parseStationGeoJson(value);
  } else if (extension === 'kml') {
    const xml = new DOMParser().parseFromString(await file.text(), 'application/xml');
    if (xml.getElementsByTagName('parsererror').length)
      throw Error('Invalid KML. Correct the file and upload it again.');
    const places = [...xml.getElementsByTagNameNS('*', 'Placemark')];
    rows = places.map((place, index) => {
      const points = place.getElementsByTagNameNS('*', 'Point');
      const coordinates = points[0]
        ?.getElementsByTagNameNS('*', 'coordinates')[0]
        ?.textContent?.trim()
        .split(',');
      return {
        key: String(index + 1),
        sourceId: place.getAttribute('id') ?? '',
        name: place.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim() ?? '',
        lng: number(coordinates?.[0]),
        lat: number(coordinates?.[1]),
        issue:
          points.length === 1 && place.getElementsByTagNameNS('*', 'MultiGeometry').length === 0
            ? null
            : 'One Point per station is required.',
      };
    });
  } else throw Error('Choose a zipped shapefile, GeoJSON, CSV or KML file.');
  if (!rows.length) throw Error('No station records were found.');
  if (rows.length > 2000) throw Error('Upload at most 2,000 source records at a time.');
  return rows;
}
