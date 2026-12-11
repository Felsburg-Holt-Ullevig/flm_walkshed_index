import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, { digest, intersects, PREFIX } from './worker.mjs';

class Bucket {
  objects = new Map();
  async put(key, value, options = {}) {
    this.objects.set(key, { value, ...options });
  }
  async get(key, options) {
    const o = this.objects.get(key);
    const value =
      o && options?.range
        ? Buffer.from(o.value)
            .subarray(options.range.offset, options.range.offset + options.range.length)
            .toString('utf8')
        : o?.value;
    return o ? { text: async () => value, json: async () => JSON.parse(value) } : null;
  }
  async head(key) {
    return this.objects.get(key);
  }
  async list({ prefix }) {
    return {
      truncated: false,
      objects: [...this.objects]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, o]) => ({
          key,
          size: Buffer.byteLength(o.value),
          customMetadata: o.customMetadata,
        })),
    };
  }
}
const feature = (fid, coords) => ({
  type: 'Feature',
  properties: { fid, highway: 'footway' },
  geometry: { type: 'LineString', coordinates: coords },
});
async function fixture() {
  const bucket = new Bucket();
  const features = [
    feature(2, [
      [-105.02, 40.01],
      [-104.97, 40.01],
    ]),
    feature(1, [
      [-104.995, 40],
      [-104.995, 40.02],
    ]),
  ];
  const value = JSON.stringify(features);
  const sha256 = await digest(value);
  const tiles = { 'tiles/-4200_1600.json': { bytes: Buffer.byteLength(value), sha256 } };
  const m = {
    schema: 'flm-network-host-v1',
    release: 'test-v1',
    bounds: [-105, 40, -104.95, 40.05],
    crs: 'EPSG:4326',
    cellSize: 0.025,
    tiles,
    featureCount: 2,
    attribution: 'fixture',
  };
  await bucket.put('test-v1/tiles/-4200_1600.json', value, { customMetadata: { sha256 } });
  await bucket.put('test-v1/manifest.json', JSON.stringify(m));
  await bucket.put('active.json', JSON.stringify({ release: 'test-v1' }));
  return { bucket, m, env: { NETWORK: bucket, INGEST_KEY: 'test-only-key' } };
}
const request = (path, init) => new Request(`https://network.test${path}`, init);
const query = (extra = {}) =>
  `${PREFIX}/0/query?${new URLSearchParams({ geometry: '-104.999,40.005,-104.99,40.015', f: 'geojson', ...extra })}`;

test('exact rectangle intersection includes crossing segments without an interior vertex', () => {
  assert.equal(
    intersects(
      feature(1, [
        [-2, 0],
        [2, 0],
      ]).geometry,
      [-1, -1, 1, 1],
    ),
    true,
  );
  assert.equal(
    intersects(
      feature(1, [
        [-2, 2],
        [2, 2],
      ]).geometry,
      [-1, -1, 1, 1],
    ),
    false,
  );
  assert.equal(
    intersects(
      feature(1, [
        [1, 1],
        [2, 2],
      ]).geometry,
      [-1, -1, 1, 1],
    ),
    true,
  );
});
test('metadata, stable numeric order and paginated whole geometries', async () => {
  const { env } = await fixture();
  const meta = await (await worker.fetch(request(`${PREFIX}/0?f=json`), env)).json();
  assert.equal(meta.objectIdField, 'fid');
  assert.equal(meta.geometryType, 'esriGeometryPolyline');
  const first = await (await worker.fetch(request(query({ resultRecordCount: '1' })), env)).json();
  assert.equal(first.features[0].properties.fid, 1);
  assert.equal(first.exceededTransferLimit, true);
  const second = await (
    await worker.fetch(request(query({ resultRecordCount: '1', resultOffset: '1' })), env)
  ).json();
  assert.equal(second.features[0].properties.fid, 2);
  assert.equal(second.exceededTransferLimit, false);
  assert.deepEqual(second.features[0].geometry.coordinates, [
    [-105.02, 40.01],
    [-104.97, 40.01],
  ]);
});
test('missing and corrupt partitions fail explicitly, never as empty coverage', async () => {
  const { env, bucket } = await fixture();
  bucket.objects.delete('test-v1/tiles/-4200_1600.json');
  assert.equal((await worker.fetch(request(query()), env)).status, 503);
  await bucket.put('test-v1/tiles/-4200_1600.json', '[]');
  assert.equal((await worker.fetch(request(query()), env)).status, 503);
});
test('unsupported queries, excessive extents and outside coverage are rejected', async () => {
  const { env } = await fixture();
  for (const params of [
    { where: 'fid=1' },
    { resultOffset: '-1' },
    { outSR: '3857' },
    { geometry: '-105,40,-104,41' },
  ])
    assert.equal((await worker.fetch(request(query(params)), env)).status, 400);
  assert.equal(
    (await worker.fetch(request(query({ geometry: '-105.01,40,-105,40.01' })), env)).status,
    422,
  );
});
test('public writes are denied and immutable object replacement is rejected', async () => {
  const { env } = await fixture();
  assert.equal(
    (await worker.fetch(request('/admin/import', { method: 'POST', body: '{}' }), env)).status,
    401,
  );
  const value = '[]';
  const body = JSON.stringify({
    objects: [{ key: 'test-v1/tiles/-4200_1600.json', value, sha256: await digest(value) }],
  });
  assert.equal(
    (
      await worker.fetch(
        request('/admin/import', {
          method: 'POST',
          headers: { Authorization: 'Bearer test-only-key' },
          body,
        }),
        env,
      )
    ).status,
    409,
  );
});
test('activation verifies the complete partition inventory', async () => {
  const { env, bucket, m } = await fixture();
  const body = JSON.stringify({
    release: m.release,
    manifestSha256: await digest(JSON.stringify(m)),
  });
  const init = { method: 'POST', headers: { Authorization: 'Bearer test-only-key' }, body };
  assert.equal((await worker.fetch(request('/admin/activate', init), env)).status, 200);
  bucket.objects.delete('test-v1/tiles/-4200_1600.json');
  assert.equal((await worker.fetch(request('/admin/activate', init), env)).status, 409);
});

test('packed storage reads the exact indexed byte range and verifies its hash', async () => {
  const { env, bucket, m } = await fixture();
  const key = 'tiles/-4200_1600.json';
  const tile = bucket.objects.get(`test-v1/${key}`).value;
  const packed = `[]\n${tile}\n`;
  m.tiles[key].pack = 'packs/00000.jsonl';
  m.tiles[key].offset = 3;
  m.objects = {
    'packs/00000.jsonl': { bytes: Buffer.byteLength(packed), sha256: await digest(packed) },
  };
  await bucket.put('test-v1/packs/00000.jsonl', packed, {
    customMetadata: { sha256: await digest(packed) },
  });
  await bucket.put('test-v1/manifest.json', JSON.stringify(m));
  const response = await (await worker.fetch(request(query()), env)).json();
  assert.deepEqual(
    response.features.map((f) => f.properties.fid),
    [1, 2],
  );
  assert.equal(
    (await worker.fetch(request(`${PREFIX.replace('pedestrian_network', 'test-v1')}/0`), env))
      .status,
    200,
  );
  await bucket.put('test-v1/packs/00000.jsonl', 'corrupt');
  assert.equal((await worker.fetch(request(query()), env)).status, 503);
});
