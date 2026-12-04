import { describe, expect, it } from 'vitest';
import {
  checkMetadata,
  DEFAULT_PRESET,
  hasMore,
  LAYER_ADDRESS_ERROR,
  pageUrl,
  parseLayerUrl,
  toStreetFeatures,
  validatePage,
} from './layer';

const LAYER =
  'http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0';

const METADATA = {
  geometryType: 'esriGeometryPolyline',
  objectIdField: 'fid',
  maxRecordCount: 2000,
  fields: [
    { name: 'fid', type: 'esriFieldTypeOID' },
    { name: 'highway', type: 'esriFieldTypeString' },
    { name: 'name', type: 'esriFieldTypeString' },
    { name: 'way_id', type: 'esriFieldTypeString' },
    { name: 'from_node_id', type: 'esriFieldTypeString' },
    { name: 'to_node_id', type: 'esriFieldTypeString' },
  ],
};

function line(fid: number, coordinates: unknown, properties: Record<string, unknown> = {}) {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates },
    properties: { fid, ...properties },
  };
}

describe('parseLayerUrl', () => {
  it('trims the address and drops the trailing slash from the base', () => {
    expect(parseLayerUrl(` ${LAYER}/ `)).toEqual({ ok: true, base: LAYER, layerId: 0 });
  });

  it('rejects a query, a fragment, a non-http scheme and a missing layer number', () => {
    for (const url of [
      'http://x/FeatureServer/0?f=json',
      'http://x/FeatureServer/0#top',
      'ftp://x/FeatureServer/0',
      'http://x/FeatureServer',
      '',
    ]) {
      expect(parseLayerUrl(url)).toEqual({ ok: false, error: LAYER_ADDRESS_ERROR });
    }
  });
});

describe('checkMetadata', () => {
  it('accepts the pedestrian-network layer and lists the optional fields it lacks', () => {
    expect(checkMetadata(METADATA, DEFAULT_PRESET)).toEqual({
      ok: true,
      objectIdField: 'fid',
      maxRecordCount: 2000,
      outFields: ['fid', 'highway', 'name', 'way_id', 'from_node_id', 'to_node_id'],
      missingOptional: ['sidewalk', 'footway'],
    });
  });

  it('requires the highway field', () => {
    const fields = METADATA.fields.filter((f) => f.name !== 'highway');
    expect(checkMetadata({ ...METADATA, fields }, DEFAULT_PRESET)).toEqual({
      ok: false,
      error: 'service lacks field "highway"',
    });
  });

  it('rejects a point layer', () => {
    expect(
      checkMetadata({ ...METADATA, geometryType: 'esriGeometryPoint' }, DEFAULT_PRESET),
    ).toEqual({
      ok: false,
      error: 'layer is not a line layer (geometryType esriGeometryPoint)',
    });
  });

  it('reports a server error body with its code, message and details', () => {
    expect(
      checkMetadata(
        { error: { code: 400, message: 'Invalid', details: ['a', 'b'] } },
        DEFAULT_PRESET,
      ),
    ).toEqual({ ok: false, error: 'server error 400 Invalid (a; b)' });
  });

  it('falls back to the OID-typed field and the default record count', () => {
    expect(
      checkMetadata({ ...METADATA, objectIdField: 'nope', maxRecordCount: 0 }, DEFAULT_PRESET),
    ).toMatchObject({ ok: true, objectIdField: 'fid', maxRecordCount: 1000 });
  });

  it('rejects a metadata value that is not an object', () => {
    expect(checkMetadata(null, DEFAULT_PRESET)).toEqual({
      ok: false,
      error: 'layer metadata is not a JSON object',
    });
  });

  it('rejects an unknown preset name', () => {
    expect(checkMetadata(METADATA, 'other')).toEqual({
      ok: false,
      error: 'unknown field preset other',
    });
  });

  it('rejects metadata whose field list is not an array', () => {
    expect(checkMetadata({ ...METADATA, fields: 'x' }, DEFAULT_PRESET)).toEqual({
      ok: false,
      error: 'layer metadata has no field list',
    });
  });

  it('rejects a layer with no object ID field', () => {
    const fields = METADATA.fields.filter((f) => f.name !== 'fid');
    expect(checkMetadata({ ...METADATA, objectIdField: '', fields }, DEFAULT_PRESET)).toEqual({
      ok: false,
      error: 'layer has no object ID field',
    });
  });
});

describe('pageUrl', () => {
  it('builds the query string in the fixed parameter order', () => {
    expect(
      pageUrl(
        'http://127.0.0.1:8086/arcgis/rest/services/x/FeatureServer/0',
        [-105, 39.74, -104.99, 39.75],
        2000,
        'fid',
        ['fid', 'highway', 'name'],
        2000,
      ),
    ).toBe(
      'http://127.0.0.1:8086/arcgis/rest/services/x/FeatureServer/0/query?where=1%3D1&geometry=-105.000000%2C39.740000%2C-104.990000%2C39.750000&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=fid%2Chighway%2Cname&outSR=4326&returnGeometry=true&returnZ=false&returnM=false&orderByFields=fid&resultOffset=2000&resultRecordCount=2000&f=geojson',
    );
  });

  it('starts at offset 0 when no offset is given', () => {
    expect(pageUrl(LAYER, [0, 0, 1, 1], null, 'fid', ['fid'], 5)).toContain(
      '&resultOffset=0&resultRecordCount=5&',
    );
  });

  it('rejects a bbox that does not have four finite numbers', () => {
    expect(() => pageUrl(LAYER, [0, 0, 0], 0, 'fid', ['fid'], 5)).toThrow('Invalid bbox');
  });

  it('rejects an empty layer address', () => {
    expect(() => pageUrl('', [0, 0, 1, 1], 0, 'fid', ['fid'], 5)).toThrow('Invalid layer address');
  });

  it('rejects a page size that is not a positive integer', () => {
    expect(() => pageUrl(LAYER, [0, 0, 1, 1], 0, 'fid', ['fid'], 0)).toThrow('Invalid page size');
  });
});

describe('hasMore', () => {
  it('reads the transfer-limit flag at the top level or under properties', () => {
    expect(hasMore({ exceededTransferLimit: true })).toBe(true);
    expect(hasMore({ properties: { exceededTransferLimit: true } })).toBe(true);
  });

  it('requires a boolean true flag', () => {
    expect(hasMore({ exceededTransferLimit: 'true' })).toBe(false);
    expect(hasMore(null)).toBe(false);
  });
});

describe('validatePage', () => {
  const page = (features: unknown[]) => ({ type: 'FeatureCollection', features });

  it('accepts a page of valid line features', () => {
    expect(
      validatePage(
        page([
          line(1, [
            [0, 0],
            [1, 1],
          ]),
        ]),
        'fid',
      ),
    ).toEqual({ ok: true });
  });

  it('rejects a point feature', () => {
    expect(
      validatePage(
        page([
          { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: {} },
        ]),
        'fid',
      ),
    ).toEqual({ ok: false, error: 'feature 0 has geometry type Point' });
  });

  it('rejects a coordinate outside longitude and latitude range', () => {
    expect(validatePage(page([line(1, [[200, 0]])]), 'fid')).toEqual({
      ok: false,
      error: 'feature 0 has a coordinate outside longitude/latitude range',
    });
  });

  it('rejects a malformed coordinate', () => {
    expect(validatePage(page([line(1, [[1, 'a']])]), 'fid')).toEqual({
      ok: false,
      error: 'feature 0 has malformed coordinates',
    });
  });

  it('rejects a malformed coordinate inside a MultiLineString', () => {
    const multi = {
      type: 'Feature',
      geometry: {
        type: 'MultiLineString',
        coordinates: [
          [
            [0, 0],
            [1, 1],
          ],
          [[1, 'a']],
        ],
      },
      properties: { fid: 1 },
    };
    expect(validatePage(page([multi]), 'fid')).toEqual({
      ok: false,
      error: 'feature 0 has malformed coordinates',
    });
  });

  it('rejects a feature without a numeric object id', () => {
    const feature = {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [0, 0],
          [1, 1],
        ],
      },
      properties: { fid: '1' },
    };
    expect(validatePage(page([feature]), 'fid')).toEqual({
      ok: false,
      error: 'feature 0 has no fid',
    });
  });

  it('rejects a value that is not a FeatureCollection', () => {
    expect(validatePage({ type: 'Feature' }, 'fid')).toEqual({
      ok: false,
      error: 'not a FeatureCollection',
    });
  });
});

describe('toStreetFeatures', () => {
  // Input in service order: a duplicate object id, a null geometry and a shared node.
  const input = [
    line(
      1,
      [
        [0, 0],
        [1, 0],
      ],
      { highway: 'footway', way_id: '123', from_node_id: 'n1', to_node_id: 'n2' },
    ),
    line(
      2,
      [
        [1, 0],
        [2, 0],
      ],
      { highway: null, way_id: 5.5, from_node_id: 'n2', to_node_id: 'n3' },
    ),
    line(
      3,
      [
        [1.0000001, 0],
        [3, 0],
      ],
      { highway: 'path', from_node_id: 'n2', to_node_id: 'n4' },
    ),
    line(
      2,
      [
        [5, 5],
        [6, 6],
      ],
      { highway: 'primary' },
    ),
    { type: 'Feature', geometry: null, properties: { fid: 9 } },
    line(
      4,
      [
        [2, 0],
        [2, 1],
      ],
      { from_node_id: 'n3', to_node_id: 'n2' },
    ),
  ];

  it('converts features, keeps the first copy of a duplicate id and reports the node check', () => {
    const { collection, report } = toStreetFeatures(input, DEFAULT_PRESET, 'fid');
    expect(collection.type).toBe('FeatureCollection');
    expect(collection.features.map((f) => f.properties)).toEqual([
      { highway: 'footway', name: '', sidewalk: '', footway: '', wayId: 123, fsId: 1 },
      { highway: '', name: '', sidewalk: '', footway: '', wayId: 30000000002, fsId: 2 },
      { highway: 'path', name: '', sidewalk: '', footway: '', wayId: 30000000003, fsId: 3 },
      { highway: '', name: '', sidewalk: '', footway: '', wayId: 30000000004, fsId: 4 },
    ]);
    expect(report).toEqual({
      features: 4,
      duplicates: 1,
      skipped: 1,
      nodeCheck: true,
      splits: 1,
      merges: 0,
    });
  });

  it('skips a feature whose geometry is not a line, and counts it as skipped', () => {
    const point = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [0, 0] },
      properties: { fid: 1 },
    };
    expect(toStreetFeatures([point], DEFAULT_PRESET, 'fid').report).toEqual({
      features: 0,
      duplicates: 0,
      skipped: 1,
      nodeCheck: false,
      splits: 0,
      merges: 0,
    });
  });

  it('returns an empty collection for an unknown preset', () => {
    expect(toStreetFeatures(input, 'other', 'fid')).toEqual({
      collection: { type: 'FeatureCollection', features: [] },
      report: { features: 0, duplicates: 0, skipped: 0, nodeCheck: false, splits: 0, merges: 0 },
    });
  });
});
