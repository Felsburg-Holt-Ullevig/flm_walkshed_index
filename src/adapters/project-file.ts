import Ajv from 'ajv';
import type { WorkspaceDocument } from '../application/workspace-document';
import { inBounds } from '../domain/locations';
import {
  MAX_CROSSING_SEC,
  MAX_DISTANCE_MILES,
  MAX_MINUTES,
  MAX_SPEED_MPH,
  MIN_CROSSING_SEC,
  MIN_DISTANCE_MILES,
  MIN_MINUTES,
  MIN_SPEED_MPH,
} from '../domain/walkshed/settings';
import { parseLayerUrl } from './featureserver/layer';

const text = { type: 'string', maxLength: 10000 };
const id = { type: 'string', minLength: 1, maxLength: 200 };
const numeric = { type: 'number', minimum: 0, maximum: 1e12 };
const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const array = (items: object, maxItems = 100) => ({ type: 'array', items, maxItems });
const object = (properties: Record<string, object>, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const coordinate = { type: 'number', minimum: -180, maximum: 180 };
const position = { type: 'array', items: coordinate, minItems: 2, maxItems: 2 };
const ring = { ...array(position, 100000), minItems: 4 };
const polygon = { ...array(ring, 200), minItems: 1 };
const location = object(
  {
    id,
    name: { type: 'string', minLength: 1, maxLength: 200 },
    sourceId: { type: 'string', maxLength: 200 },
    lng: coordinate,
    lat: coordinate,
  },
  ['id', 'name', 'lng', 'lat'],
);
const stop = object(
  {
    id,
    number: { type: 'integer', minimum: 1, maximum: 1e9 },
    name: { type: 'string', minLength: 1, maxLength: 200 },
    sourceId: { type: 'string', maxLength: 200 },
    lng: coordinate,
    lat: coordinate,
  },
  ['id', 'number', 'name', 'lng', 'lat'],
);
const budgetMode = { enum: ['time', 'distance'] };
const settings = object({
  mode: budgetMode,
  minutes: { type: 'integer', minimum: MIN_MINUTES, maximum: MAX_MINUTES },
  distanceMiles: { type: 'number', minimum: MIN_DISTANCE_MILES, maximum: MAX_DISTANCE_MILES },
  speedMph: { type: 'number', minimum: MIN_SPEED_MPH, maximum: MAX_SPEED_MPH },
  crossingSeconds: { type: 'integer', minimum: MIN_CROSSING_SEC, maximum: MAX_CROSSING_SEC },
  autoUpdate: { type: 'boolean' },
});
const crossing = object({ majorSec: numeric, minorSec: numeric });
const shape = object({ holeAcres: numeric, gridFt: numeric, offStreetFt: numeric });
const entry = object({
  locationId: id,
  status: { enum: ['ok', 'rejected'] },
  reason: nullable(text),
  snap: nullable(
    object({ lng: coordinate, lat: coordinate, distFt: numeric, fsId: { type: 'number' } }),
  ),
  nodeCount: numeric,
  gridFtPlanned: nullable(numeric),
  gridFtUsed: nullable(numeric),
  timings: object({ snapMs: numeric, floodMs: numeric, shapeMs: numeric }),
});
const fill = object({
  type: { const: 'Feature' },
  properties: object(
    {
      locationId: nullable(id),
      minutes: numeric,
      bandIdx: numeric,
      geometryType: { const: 'illustrative-buffer' },
    },
    ['locationId', 'minutes', 'bandIdx'],
  ),
  geometry: {
    oneOf: [
      object({ type: { const: 'Polygon' }, coordinates: polygon }),
      object({ type: { const: 'MultiPolygon' }, coordinates: array(polygon, 200) }),
    ],
  },
});
const requestFields = {
  locations: array(location),
  visibleMinutes: numeric,
  hiddenMinutes: array(nullable(numeric), 3),
  walkSpeedMph: numeric,
  shape,
  crossing,
  flattenOverlaps: { type: 'boolean' },
};
const run = object({
  record: object(
    {
      runId: numeric,
      entries: array(
        object({ locationId: id, signature: text, status: { enum: ['ok', 'rejected'] } }),
      ),
      excludedIds: array(id),
    },
    ['runId', 'entries'],
  ),
  request: object({ ...requestFields, mode: budgetMode }, Object.keys(requestFields)),
  sourceUrl: text,
  illustrative: { type: 'boolean' },
  settings,
  reply: object({
    type: { const: 'built' },
    runId: numeric,
    ok: { const: true },
    entries: array(entry),
    fill: array(fill, 300),
    timings: object({
      workerMs: numeric,
      streetsMs: numeric,
      networkMs: numeric,
      walkshedsMs: numeric,
    }),
    streets: object({
      reused: { type: 'boolean' },
      features: numeric,
      requests: numeric,
      pages: numeric,
      squaresReady: numeric,
      squaresTotal: numeric,
      downloadMs: numeric,
      buildMs: numeric,
      nodeCheck: { type: 'boolean' },
      splits: numeric,
      merges: numeric,
      missingOptional: array(text),
    }),
  }),
});
/** Longest project name the version 1 schema accepts. */
export const PROJECT_NAME_MAX_LENGTH = 100;
export const MAX_PROJECT_BYTES = 20 * 1024 * 1024;

const schema = object({
  format: { const: 'flm-concept-project' },
  version: { const: 1 },
  appVersion: text,
  name: { type: 'string', minLength: 1, maxLength: PROJECT_NAME_MAX_LENGTH },
  locations: object({
    locations: array(stop),
    nextNumber: { type: 'integer', minimum: 1, maximum: 1e9 },
  }),
  settings,
  run: nullable(run),
  view: object({
    bounds: { type: 'array', items: coordinate, minItems: 4, maxItems: 4 },
    zoom: { type: 'number', minimum: 0, maximum: 22 },
    layers: object({
      stations: { type: 'boolean' },
      walksheds: { type: 'boolean' },
      basemap: { type: 'boolean' },
      network: { type: 'boolean' },
    }),
    sidebarOpen: { type: 'boolean' },
    resultsOpen: { type: 'boolean' },
    sidebarWidth: { type: 'number', minimum: 280, maximum: 540 },
    resultsHeight: { type: 'number', minimum: 150, maximum: 420 },
    selectedId: nullable(id),
    detailId: nullable(id),
    exportIds: array(id),
    mappedIndex: { enum: ['overall', 'component-0', 'component-1', 'component-2'] },
    sortKey: {
      enum: ['number', 'name', 'rank', 'overall', 'component-0', 'component-1', 'component-2'],
    },
    sortDirection: { enum: ['ascending', 'descending'] },
    columns: {
      ...array({ enum: ['component-0', 'component-1', 'component-2'] }, 3),
      uniqueItems: true,
    },
  }),
  index: nullable(
    object({
      rows: array(
        object({
          stationId: id,
          overall: nullable(numeric),
          components: { type: 'array', items: nullable(numeric), minItems: 3, maxItems: 3 },
        }),
      ),
      signature: text,
      illustrative: { const: true },
    }),
  ),
  transit: object({
    existing: nullable(
      object({ name: id, records: array(object({ id, value: nullable(numeric) }), 2000) }),
    ),
    forecast: nullable(
      object({ name: id, records: array(object({ id, value: nullable(numeric) }), 2000) }),
    ),
  }),
});
const validate = new Ajv({ allErrors: false }).compile<WorkspaceDocument>(schema);

/**
 * Session traffic counters are absent from the version 1 project schema. The output is
 * checked with the same validation as Open, so a saved file can always be reopened.
 */
export function serializeProject(data: WorkspaceDocument): string {
  let output: object = data;
  if (data.run) {
    const { reply } = data.run;
    const { bytes: _bytes, transferBytes: _transferBytes, ...streets } = reply.streets;
    output = { ...data, run: { ...data.run, reply: { ...reply, streets } } };
  }
  const text = JSON.stringify(output);
  parseProject(text);
  return text;
}

/** Validate a smaller, reopenable copy before offering it in the Save dialog. */
export function prepareProjectSave(project: WorkspaceDocument) {
  try {
    return { inputsOnly: false, text: serializeProject(project) };
  } catch (error) {
    if (!project.run && !project.index) throw error;
    const text = serializeProject({
      ...project,
      run: null,
      index: null,
      view: {
        ...project.view,
        resultsOpen: false,
        detailId: null,
        exportIds: [],
        mappedIndex: 'overall',
      },
    });
    return { inputsOnly: true, text };
  }
}

export function parseProject(text: string): WorkspaceDocument {
  if (
    text.length > MAX_PROJECT_BYTES ||
    new TextEncoder().encode(text).byteLength > MAX_PROJECT_BYTES
  )
    throw Error('Choose a project file that is 20 MB or smaller.');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error(
      'This project file could not be read. Choose another .flm.json file saved from the app.',
    );
  }
  if (!validate(value))
    throw Error('This file is incompatible. Choose a .flm.json project file saved from the app.');
  const unique = <T>(values: T[]) => new Set(values).size === values.length;
  const stops = value.locations;
  if (
    !unique(stops.locations.map((row) => row.id)) ||
    !unique(stops.locations.map((row) => row.number)) ||
    stops.locations.some((row) => !inBounds(row.lng, row.lat) || row.number >= stops.nextNumber)
  )
    throw Error('This project contains invalid stop data. Choose another saved project file.');
  if (value.run) {
    const saved = value.run;
    if (saved.sourceUrl !== 'concept:illustrative' && !parseLayerUrl(saved.sourceUrl).ok)
      throw Error(
        'This project contains invalid walkshed data. Choose another saved project file.',
      );
    const ids = new Set(saved.request.locations.map((row) => row.id));
    const excluded = new Set(saved.record.excludedIds);
    if (
      !unique(saved.request.locations.map((row) => row.id)) ||
      !unique(saved.record.entries.map((row) => row.locationId)) ||
      excluded.size !== (saved.record.excludedIds?.length ?? 0) ||
      saved.record.entries.some((row) => excluded.has(row.locationId)) ||
      saved.reply.runId !== saved.record.runId ||
      saved.reply.entries.some((row) => !ids.has(row.locationId) || excluded.has(row.locationId)) ||
      saved.reply.fill.some(
        (row) =>
          row.properties.locationId !== null &&
          (!ids.has(row.properties.locationId) || excluded.has(row.properties.locationId)),
      )
    )
      throw Error('The saved walksheds do not match the stops. Choose another saved project file.');
    let points = 0;
    for (const feature of saved.reply.fill) {
      const polygons =
        feature.geometry.type === 'Polygon'
          ? [feature.geometry.coordinates]
          : feature.geometry.coordinates;
      for (const polygon of polygons)
        for (const ring of polygon) {
          points += ring.length;
          const start = ring[0];
          const end = ring.at(-1);
          if (
            points > 500000 ||
            !start ||
            !end ||
            start[0] !== end[0] ||
            start[1] !== end[1] ||
            ring.some((position) => Math.abs(position[1] ?? 999) > 90)
          )
            throw Error(
              'This project contains walkshed shapes that cannot be opened. Choose another saved project file.',
            );
        }
    }
  }
  return value;
}

export function downloadLocal(
  name: string,
  data: string | Uint8Array,
  type = 'application/json',
): void {
  const blob = new Blob([typeof data === 'string' ? data : (data.slice().buffer as ArrayBuffer)], {
    type,
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const safeFilename = (name: string) =>
  name
    .replace(/[<>:"/\\|?*]/g, '-')
    .split('')
    .map((character) => (character.charCodeAt(0) < 32 ? '-' : character))
    .join('')
    .trim()
    .slice(0, 80) || 'Untitled project';

export function projectFingerprint(
  data: Pick<WorkspaceDocument, 'name' | 'locations' | 'settings' | 'run' | 'index' | 'transit'>,
): string {
  return JSON.stringify([
    data.name,
    data.locations,
    data.settings,
    data.run?.record.runId ?? null,
    data.run?.record.excludedIds ?? [],
    data.index,
    data.transit,
  ]);
}
