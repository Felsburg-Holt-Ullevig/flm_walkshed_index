/**
 * FeatureServer street layer: address parsing, metadata checks, query URLs,
 * page validation and conversion to street features. Pure: no fetch, timers,
 * DOM or storage. Message text is user-facing and compared byte for byte in
 * the tests.
 */

export const WAYID_BASE = 30000000000;
export const DEFAULT_PRESET = 'pedestrian-network';
export const LAYER_ADDRESS_ERROR =
  'Enter an HTTP or HTTPS layer URL ending in /FeatureServer/<number>, without query parameters.';

/** Used when the service reports no usable maxRecordCount. */
const FALLBACK_MAX_RECORD_COUNT = 1000;
const LAYER_ADDRESS = /^https?:\/\/[^/]+(\/.*)?\/FeatureServer\/([0-9]+)\/?$/;

export type Position = [number, number];

export interface StreetProperties {
  highway: string;
  name: string;
  sidewalk: string;
  footway: string;
  wayId: number;
  fsId: number;
}

export type StreetGeometry =
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] };

export interface StreetFeature {
  type: 'Feature';
  geometry: StreetGeometry;
  properties: StreetProperties;
}

export interface StreetCollection {
  type: 'FeatureCollection';
  features: StreetFeature[];
}

export interface ConversionReport {
  features: number;
  duplicates: number;
  skipped: number;
  nodeCheck: boolean;
  splits: number;
  merges: number;
}

export type ParsedUrl = { ok: true; base: string; layerId: number } | { ok: false; error: string };

export type MetadataCheck =
  | {
      ok: true;
      objectIdField: string;
      maxRecordCount: number;
      outFields: string[];
      missingOptional: string[];
    }
  | { ok: false; error: string };

export type PageCheck = { ok: true } | { ok: false; error: string };

type FieldRole = 'highway' | 'name' | 'sidewalk' | 'footway' | 'wayId' | 'fromNode' | 'toNode';

interface Preset {
  required: readonly FieldRole[];
  fields: Record<FieldRole, string>;
}

/** Role order fixes the order of outFields and missingOptional in the metadata check. */
const FIELD_ROLES: readonly FieldRole[] = [
  'highway',
  'name',
  'sidewalk',
  'footway',
  'wayId',
  'fromNode',
  'toNode',
];

const PRESETS: ReadonlyMap<string, Preset> = new Map<string, Preset>([
  [
    DEFAULT_PRESET,
    {
      required: ['highway'],
      fields: {
        highway: 'highway',
        name: 'name',
        sidewalk: 'sidewalk',
        footway: 'footway',
        wayId: 'way_id',
        fromNode: 'from_node_id',
        toNode: 'to_node_id',
      },
    },
  ],
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPositiveInteger(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0 && Math.floor(value) === value;
}

function isBbox(bbox: readonly unknown[]): boolean {
  return bbox.length === 4 && bbox.every(isFiniteNumber);
}

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

function isPosition(value: unknown): value is Position {
  // Two-dimensional only: the service is queried with returnZ=false.
  return (
    isUnknownArray(value) &&
    value.length === 2 &&
    isFiniteNumber(value[0]) &&
    isFiniteNumber(value[1])
  );
}

function isPositionLine(value: unknown): value is Position[] {
  return isUnknownArray(value) && value.every(isPosition);
}

/** Accepts only a plain http(s) address ending in /FeatureServer/<layer>. */
export function parseLayerUrl(url: unknown): ParsedUrl {
  if (typeof url !== 'string') return { ok: false, error: LAYER_ADDRESS_ERROR };
  const s = url.trim();
  const match = LAYER_ADDRESS.exec(s);
  if (!match || s.includes('?') || s.includes('#')) {
    return { ok: false, error: LAYER_ADDRESS_ERROR };
  }
  // The base must take "/query" directly, so a trailing slash is dropped.
  const base = s.endsWith('/') ? s.slice(0, -1) : s;
  return { ok: true, base, layerId: Number(match[2]) };
}

function hasFieldNamed(fields: readonly unknown[], name: string): boolean {
  return fields.some((field) => isRecord(field) && field.name === name);
}

/** The layer's own objectIdField wins when it names a real field; otherwise the OID-typed field. */
function findObjectIdField(meta: Record<string, unknown>, fields: readonly unknown[]): string {
  const declared = meta.objectIdField;
  if (typeof declared === 'string' && declared !== '' && hasFieldNamed(fields, declared)) {
    return declared;
  }
  for (const field of fields) {
    if (
      isRecord(field) &&
      field.type === 'esriFieldTypeOID' &&
      typeof field.name === 'string' &&
      field.name !== ''
    ) {
      return field.name;
    }
  }
  return '';
}

function serverErrorText(error: Record<string, unknown>): string {
  const code = error.code;
  const details = error.details;
  const codePart = code === null || code === undefined ? '' : `${String(code)} `;
  const message = error.message ? String(error.message) : '';
  const detailPart =
    isUnknownArray(details) && details.length > 0 ? ` (${details.join('; ')})` : '';
  return `server error ${codePart}${message}${detailPart}`;
}

/** Checks the layer metadata before any features are requested. The first failure is returned. */
export function checkMetadata(meta: unknown, presetName: string): MetadataCheck {
  if (!isRecord(meta)) return { ok: false, error: 'layer metadata is not a JSON object' };
  // A server error body arrives in place of metadata and has no field list.
  const serverError = meta.error;
  if (isRecord(serverError)) return { ok: false, error: serverErrorText(serverError) };
  const preset = PRESETS.get(presetName);
  if (preset === undefined) return { ok: false, error: `unknown field preset ${presetName}` };
  if (meta.geometryType !== 'esriGeometryPolyline') {
    return {
      ok: false,
      error: `layer is not a line layer (geometryType ${text(meta.geometryType)})`,
    };
  }
  const fields = meta.fields;
  if (!isUnknownArray(fields)) return { ok: false, error: 'layer metadata has no field list' };
  const objectIdField = findObjectIdField(meta, fields);
  if (objectIdField === '') return { ok: false, error: 'layer has no object ID field' };
  for (const role of preset.required) {
    const needed = preset.fields[role];
    if (!hasFieldNamed(fields, needed)) {
      return { ok: false, error: `service lacks field "${needed}"` };
    }
  }
  const outFields = [objectIdField];
  const missingOptional: string[] = [];
  for (const role of FIELD_ROLES) {
    const name = preset.fields[role];
    if (hasFieldNamed(fields, name)) outFields.push(name);
    else if (!preset.required.includes(role)) missingOptional.push(name);
  }
  const maxRecordCount = meta.maxRecordCount;
  return {
    ok: true,
    objectIdField,
    maxRecordCount: isPositiveInteger(maxRecordCount) ? maxRecordCount : FALLBACK_MAX_RECORD_COUNT,
    outFields,
    missingOptional,
  };
}

/** Throws on invalid input. The parameter order is fixed and tests compare the whole string. */
export function pageUrl(
  base: string,
  bbox: readonly number[],
  offset: number | null | undefined,
  objectIdField: string,
  outFields: readonly string[],
  pageSize: number,
): string {
  if (!isBbox(bbox)) throw new Error('Invalid bbox');
  if (typeof base !== 'string' || base === '') throw new Error('Invalid layer address');
  if (!isPositiveInteger(pageSize)) throw new Error('Invalid page size');
  const geometry = bbox.map((v) => v.toFixed(6)).join(',');
  const params: [string, string][] = [
    ['where', '1=1'],
    ['geometry', geometry],
    ['geometryType', 'esriGeometryEnvelope'],
    ['inSR', '4326'],
    ['spatialRel', 'esriSpatialRelIntersects'],
    ['outFields', outFields.join(',')],
    ['outSR', '4326'],
    ['returnGeometry', 'true'],
    ['returnZ', 'false'],
    ['returnM', 'false'],
    ['orderByFields', objectIdField],
    ['resultOffset', String(offset ?? 0)],
    ['resultRecordCount', String(pageSize)],
    ['f', 'geojson'],
  ];
  const query = params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `${base}/query?${query}`;
}

/** The flag may sit at the top level or under properties; either means another page follows. */
export function hasMore(page: unknown): boolean {
  if (!isRecord(page)) return false;
  if (page.exceededTransferLimit === true) return true;
  const properties = page.properties;
  return isRecord(properties) && properties.exceededTransferLimit === true;
}

type CoordinateProblem = 'ok' | 'malformed' | 'range';

/** nesting 0 = LineString positions, 1 = MultiLineString lines. */
function coordinateProblem(coordinates: unknown, nesting: number): CoordinateProblem {
  if (!isUnknownArray(coordinates)) return 'malformed';
  if (nesting > 0) {
    for (const part of coordinates) {
      const inner = coordinateProblem(part, nesting - 1);
      if (inner !== 'ok') return inner;
    }
    return 'ok';
  }
  for (const position of coordinates) {
    if (!isUnknownArray(position)) return 'malformed';
    const [lng, lat] = position;
    if (!isFiniteNumber(lng) || !isFiniteNumber(lat)) return 'malformed';
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return 'range';
  }
  return 'ok';
}

/**
 * Page-wide checks in this order: geometry types, then coordinates, then object
 * ids. A failing page is never loaded.
 */
export function validatePage(page: unknown, objectIdField: string): PageCheck {
  if (!isRecord(page) || page.type !== 'FeatureCollection') {
    return { ok: false, error: 'not a FeatureCollection' };
  }
  const features = page.features;
  if (!isUnknownArray(features)) return { ok: false, error: 'features is not an array' };

  const geometries: Record<string, unknown>[] = [];
  for (const [i, feature] of features.entries()) {
    const geometry = isRecord(feature) ? feature.geometry : undefined;
    const type = isRecord(geometry) ? geometry.type : undefined;
    if (!isRecord(geometry) || (type !== 'LineString' && type !== 'MultiLineString')) {
      return { ok: false, error: `feature ${i} has geometry type ${text(type)}` };
    }
    geometries.push(geometry);
  }

  for (const [i, geometry] of geometries.entries()) {
    const nesting = geometry.type === 'MultiLineString' ? 1 : 0;
    const problem = coordinateProblem(geometry.coordinates, nesting);
    if (problem === 'range') {
      return {
        ok: false,
        error: `feature ${i} has a coordinate outside longitude/latitude range`,
      };
    }
    if (problem === 'malformed') {
      return { ok: false, error: `feature ${i} has malformed coordinates` };
    }
  }

  for (const [i, feature] of features.entries()) {
    const properties = isRecord(feature) ? feature.properties : undefined;
    if (!isRecord(properties) || !isFiniteNumber(properties[objectIdField])) {
      return { ok: false, error: `feature ${i} has no ${objectIdField}` };
    }
  }
  return { ok: true };
}

/**
 * A digit string or a whole number in range is used as the way id. Anything else
 * gets the object id offset by WAYID_BASE, so every street still has a stable id.
 */
function wayIdOf(value: unknown, objectId: number): number {
  if (typeof value === 'string' && /^[0-9]{1,15}$/.test(value)) return Number(value);
  if (
    isFiniteNumber(value) &&
    Math.floor(value) === value &&
    value >= 0 &&
    value <= 999999999999999
  ) {
    return value;
  }
  return WAYID_BASE + objectId;
}

/**
 * Rounded to 6 decimals so two ends of one junction that differ only in
 * floating-point noise still match.
 */
function positionKey(position: Position | undefined): string | null {
  if (position === undefined) return null;
  return `${position[0].toFixed(6)},${position[1].toFixed(6)}`;
}

function lineEnds(
  geometry: StreetGeometry,
): { first: Position | undefined; last: Position | undefined } | null {
  if (geometry.type === 'LineString') {
    const coordinates = geometry.coordinates;
    if (coordinates.length === 0) return null;
    return { first: coordinates[0], last: coordinates[coordinates.length - 1] };
  }
  const parts = geometry.coordinates;
  if (parts.length === 0) return null;
  const firstPart = parts[0];
  const lastPart = parts[parts.length - 1];
  return { first: firstPart?.[0], last: lastPart?.[lastPart.length - 1] };
}

/** Partners seen for one node or position, counted once per distinct partner. */
interface PartnerTable {
  count: number;
  partners: Set<string>;
}

function addPair(table: Map<string, PartnerTable>, id: string, partner: string): void {
  let entry = table.get(id);
  if (entry === undefined) {
    entry = { count: 0, partners: new Set() };
    table.set(id, entry);
  }
  if (!entry.partners.has(partner)) {
    entry.partners.add(partner);
    entry.count++;
  }
}

function countShared(table: ReadonlyMap<string, PartnerTable>): number {
  let n = 0;
  for (const entry of table.values()) {
    if (entry.count > 1) n++;
  }
  return n;
}

interface SourceFeature {
  geometry: StreetGeometry;
  properties: Record<string, unknown>;
  objectId: number;
}

/** Features without a usable geometry, properties object or object id are skipped. */
function readSource(value: unknown, objectIdField: string): SourceFeature | null {
  if (!isRecord(value)) return null;
  const geometry = value.geometry;
  const properties = value.properties;
  if (!isRecord(geometry) || !isRecord(properties)) return null;
  const objectId = properties[objectIdField];
  if (!isFiniteNumber(objectId)) return null;
  const streetGeometry = toStreetGeometry(geometry);
  if (streetGeometry === null) return null;
  return { geometry: streetGeometry, properties, objectId };
}

function toStreetGeometry(geometry: Record<string, unknown>): StreetGeometry | null {
  const coordinates = geometry.coordinates;
  if (geometry.type === 'LineString' && isUnknownArray(coordinates)) {
    if (coordinates.every(isPosition)) return { type: 'LineString', coordinates };
    return null;
  }
  if (geometry.type === 'MultiLineString' && isUnknownArray(coordinates)) {
    if (coordinates.every(isPositionLine)) return { type: 'MultiLineString', coordinates };
  }
  return null;
}

/**
 * Converts validated page features into street features. Duplicate object ids
 * keep their first occurrence. The node check is diagnostic only: a node id at
 * two positions (splits) or two node ids at one position (merges) means the
 * from/to fields disagree with the geometry, and nothing is repaired.
 */
export function toStreetFeatures(
  features: readonly unknown[],
  presetName: string,
  objectIdField: string,
): { collection: StreetCollection; report: ConversionReport } {
  const out: StreetFeature[] = [];
  const collection: StreetCollection = { type: 'FeatureCollection', features: out };
  const report: ConversionReport = {
    features: 0,
    duplicates: 0,
    skipped: 0,
    nodeCheck: false,
    splits: 0,
    merges: 0,
  };
  const preset = PRESETS.get(presetName);
  const list: unknown = features;
  if (preset === undefined || !isUnknownArray(list)) return { collection, report };

  const seen = new Set<string>();
  const keysByNode = new Map<string, PartnerTable>();
  const nodesByKey = new Map<string, PartnerTable>();
  for (const value of list) {
    const source = readSource(value, objectIdField);
    if (source === null) {
      report.skipped++;
      continue;
    }
    const { geometry, properties, objectId } = source;
    const idKey = String(objectId);
    if (seen.has(idKey)) {
      report.duplicates++;
      continue;
    }
    seen.add(idKey);
    const fromId = text(properties[preset.fields.fromNode]);
    const toId = text(properties[preset.fields.toNode]);
    out.push({
      type: 'Feature',
      geometry,
      properties: {
        highway: text(properties[preset.fields.highway]),
        name: text(properties[preset.fields.name]),
        sidewalk: text(properties[preset.fields.sidewalk]),
        footway: text(properties[preset.fields.footway]),
        wayId: wayIdOf(properties[preset.fields.wayId], objectId),
        fsId: objectId,
      },
    });
    report.features++;
    if (fromId !== '') report.nodeCheck = true;
    const ends = lineEnds(geometry);
    if (ends) {
      const firstKey = positionKey(ends.first);
      const lastKey = positionKey(ends.last);
      if (fromId !== '' && firstKey !== null) {
        addPair(keysByNode, fromId, firstKey);
        addPair(nodesByKey, firstKey, fromId);
      }
      if (toId !== '' && lastKey !== null) {
        addPair(keysByNode, toId, lastKey);
        addPair(nodesByKey, lastKey, toId);
      }
    }
  }
  report.splits = countShared(keysByNode);
  report.merges = countShared(nodesByKey);
  return { collection, report };
}
