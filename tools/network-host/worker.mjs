// Read-only FeatureServer-compatible adapter over immutable spatial partitions.
export const PREFIX = '/arcgis/rest/services/pedestrian_network/FeatureServer';
const FIELDS = [
  'fid',
  'highway',
  'name',
  'sidewalk',
  'footway',
  'way_id',
  'from_node_id',
  'to_node_id',
];
const encoder = new TextEncoder();
const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Cache-Control': 'no-store',
    },
  });
const fail = (message, status = 400) => json({ error: { code: status, message } }, status);
export async function digest(value) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
function lineHits(line, box) {
  for (let i = 1; i < line.length; i++) {
    const [x, y] = line[i - 1];
    const dx = line[i][0] - x;
    const dy = line[i][1] - y;
    let lo = 0;
    let hi = 1;
    let hit = true;
    for (const [p, q] of [
      [-dx, x - box[0]],
      [dx, box[2] - x],
      [-dy, y - box[1]],
      [dy, box[3] - y],
    ]) {
      if (p === 0) {
        if (q < 0) {
          hit = false;
          break;
        }
      } else {
        const r = q / p;
        if (p < 0) lo = Math.max(lo, r);
        else hi = Math.min(hi, r);
        if (lo > hi) {
          hit = false;
          break;
        }
      }
    }
    if (hit) return true;
  }
  return false;
}
export const intersects = (geometry, box) =>
  (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates).some((line) =>
    lineHits(line, box),
  );
function validFeature(f) {
  if (
    f?.type !== 'Feature' ||
    !Number.isSafeInteger(f.properties?.fid) ||
    f.properties.fid < 1 ||
    typeof f.properties.highway !== 'string'
  )
    return false;
  const lines =
    f.geometry?.type === 'LineString'
      ? [f.geometry.coordinates]
      : f.geometry?.type === 'MultiLineString'
        ? f.geometry.coordinates
        : null;
  return (
    Array.isArray(lines) &&
    lines.length > 0 &&
    lines.every(
      (line) =>
        Array.isArray(line) &&
        line.length >= 2 &&
        line.every(
          (p) =>
            Array.isArray(p) &&
            p.length === 2 &&
            p.every(Number.isFinite) &&
            Math.abs(p[0]) <= 180 &&
            Math.abs(p[1]) <= 90,
        ),
    )
  );
}
export function validManifest(m) {
  return (
    m?.schema === 'flm-network-host-v1' &&
    /^[a-z0-9-]{1,80}$/.test(m.release) &&
    m.cellSize === 0.025 &&
    m.crs === 'EPSG:4326' &&
    Array.isArray(m.bounds) &&
    m.bounds.length === 4 &&
    m.bounds.every(Number.isFinite) &&
    m.bounds[0] < m.bounds[2] &&
    m.bounds[1] < m.bounds[3] &&
    m.tiles &&
    typeof m.tiles === 'object' &&
    !Array.isArray(m.tiles) &&
    Object.values(m.tiles).every(
      (t) =>
        /^[a-f0-9]{64}$/.test(t.sha256) &&
        Number.isSafeInteger(t.bytes) &&
        t.bytes > 0 &&
        t.bytes <= 12000000,
    )
  );
}
const manifestCache = new WeakMap();
async function manifest(bucket, release) {
  const cached = manifestCache.get(bucket);
  if (cached?.release === release) return cached.value;
  const object = await bucket.get(`${release}/manifest.json`);
  if (!object) throw Error('Network release is unavailable');
  const m = await object.json();
  if (!validManifest(m) || m.release !== release) throw Error('Invalid network release');
  manifestCache.set(bucket, { release, value: m });
  return m;
}
async function admin(request, env, path) {
  if (!env.INGEST_KEY || request.headers.get('Authorization') !== `Bearer ${env.INGEST_KEY}`)
    return fail('Unauthorized', 401);
  if (request.method !== 'POST') return fail('POST required', 405);
  const text = await request.text();
  if (encoder.encode(text).length > 16000000) return fail('Upload exceeds 16 MB', 413);
  const body = JSON.parse(text);
  if (path === '/admin/import') {
    if (!Array.isArray(body.objects) || body.objects.length < 1 || body.objects.length > 24)
      return fail('Invalid upload batch');
    // Validate the complete batch before writing any object.
    for (const object of body.objects) {
      if (
        !/^[a-z0-9-]{1,80}\/(manifest\.json|tiles\/-?\d+_-?\d+\.json|packs\/\d+\.jsonl)$/.test(
          object.key,
        ) ||
        typeof object.value !== 'string' ||
        object.value.length > 12000000 ||
        (await digest(object.value)) !== object.sha256
      )
        return fail('Invalid object or checksum');
      const values = object.key.includes('/packs/')
        ? object.value
            .trimEnd()
            .split('\n')
            .map((line) => JSON.parse(line))
        : [JSON.parse(object.value)];
      if (
        object.key.endsWith('/manifest.json')
          ? !validManifest(values[0])
          : !values.every((value) => Array.isArray(value) && value.every(validFeature))
      )
        return fail('Invalid object content');
    }
    const existing = await Promise.all(body.objects.map((object) => env.NETWORK.head(object.key)));
    for (let i = 0; i < body.objects.length; i++) {
      const object = body.objects[i];
      const previous = existing[i];
      if (previous && previous.customMetadata?.sha256 !== object.sha256)
        return fail('Immutable release object already exists', 409);
    }
    await Promise.all(
      body.objects.map((object) =>
        env.NETWORK.put(object.key, object.value, {
          customMetadata: { sha256: object.sha256 },
          httpMetadata: { contentType: 'application/json' },
        }),
      ),
    );
    return json({ stored: body.objects.length });
  }
  if (path === '/admin/activate') {
    if (!/^[a-z0-9-]{1,80}$/.test(body.release)) return fail('Invalid release');
    const m = await manifest(env.NETWORK, body.release);
    if (body.manifestSha256 !== (await digest(JSON.stringify(m))))
      return fail('Manifest identity mismatch');
    let cursor;
    let verified = 0;
    const inventory = m.objects ?? m.tiles;
    do {
      const page = await env.NETWORK.list({
        prefix: `${m.release}/${m.objects ? 'packs' : 'tiles'}/`,
        limit: 1000,
        include: ['customMetadata'],
        ...(cursor ? { cursor } : {}),
      });
      for (const object of page.objects) {
        const expected = inventory[object.key.slice(m.release.length + 1)];
        if (
          !expected ||
          expected.sha256 !== object.customMetadata?.sha256 ||
          expected.bytes !== object.size
        )
          return fail('Release partition inventory mismatch', 409);
        verified++;
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    if (verified !== Object.keys(inventory).length) return fail('Release is incomplete', 409);
    await env.NETWORK.put('active.json', JSON.stringify({ release: body.release }));
    return json({ active: body.release, features: m.featureCount });
  }
  return fail('Unknown operation', 404);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (request.method === 'OPTIONS') return json({});
      if (!env.NETWORK) return fail('Object storage is unavailable', 503);
      if (url.pathname.startsWith('/admin/')) return await admin(request, env, url.pathname);
      if (request.method !== 'GET') return fail('Read-only service', 405);
      if (url.pathname === '/health') return json({ storage: true });
      const releasePath = url.pathname.match(
        /^\/arcgis\/rest\/services\/([a-z0-9-]+)\/FeatureServer(?:\/|$)/,
      );
      const active = releasePath ? null : await env.NETWORK.get('active.json');
      if (!releasePath && !active) return fail('No validated network release is active', 503);
      const release = releasePath ? releasePath[1] : (await active.json()).release;
      const m = await manifest(env.NETWORK, release);
      const prefix = releasePath ? PREFIX.replace('pedestrian_network', release) : PREFIX;
      if (url.pathname === '/' || url.pathname === '/release') return json(m);
      if (url.pathname === prefix || url.pathname === `${prefix}/0`)
        return json({
          currentVersion: 11.1,
          id: 0,
          name: 'pedestrian_edges',
          geometryType: 'esriGeometryPolyline',
          objectIdField: 'fid',
          fields: FIELDS.map((name) => ({
            name,
            type: name === 'fid' ? 'esriFieldTypeOID' : 'esriFieldTypeString',
          })),
          maxRecordCount: 2000,
          capabilities: 'Query',
          supportsPagination: true,
          advancedQueryCapabilities: { supportsPagination: true, supportsOrderBy: true },
          extent: {
            xmin: m.bounds[0],
            ymin: m.bounds[1],
            xmax: m.bounds[2],
            ymax: m.bounds[3],
            spatialReference: { wkid: 4326 },
          },
          copyrightText: m.attribution,
          description: `Experimental network ${m.release}; coverage ${m.coverage}`,
        });
      if (url.pathname !== `${prefix}/0/query`) return fail('Not found', 404);
      const p = url.searchParams;
      const box = (p.get('geometry') ?? '').split(',').map(Number);
      if (
        box.length !== 4 ||
        !box.every(Number.isFinite) ||
        box[0] >= box[2] ||
        box[1] >= box[3] ||
        box[2] - box[0] > 0.3 ||
        box[3] - box[1] > 0.3
      )
        return fail('A bounded envelope of at most 0.3 degrees per axis is required');
      if (
        box[0] < m.bounds[0] ||
        box[1] < m.bounds[1] ||
        box[2] > m.bounds[2] ||
        box[3] > m.bounds[3]
      )
        return fail('Requested area is outside this network release coverage', 422);
      for (const [key, expected] of [
        ['f', 'geojson'],
        ['where', '1=1'],
        ['inSR', '4326'],
        ['outSR', '4326'],
        ['geometryType', 'esriGeometryEnvelope'],
        ['spatialRel', 'esriSpatialRelIntersects'],
        ['orderByFields', 'fid'],
      ])
        if (p.has(key) && p.get(key) !== expected) return fail(`Unsupported ${key}`);
      const offset = Number(p.get('resultOffset') ?? 0);
      const count = Number(p.get('resultRecordCount') ?? 2000);
      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > 400000 ||
        !Number.isSafeInteger(count) ||
        count < 1 ||
        count > 2000
      )
        return fail('Invalid pagination');
      const requestedFields = p.get('outFields')?.split(',') ?? FIELDS;
      if (!requestedFields.every((f) => FIELDS.includes(f) || f === '*'))
        return fail('Unsupported field');
      const found = new Map();
      let totalBytes = 0;
      for (let x = Math.floor(box[0] / m.cellSize); x <= Math.floor(box[2] / m.cellSize); x++) {
        for (let y = Math.floor(box[1] / m.cellSize); y <= Math.floor(box[3] / m.cellSize); y++) {
          const key = `tiles/${x}_${y}.json`;
          const tile = m.tiles[key];
          if (!tile) continue;
          totalBytes += tile.bytes;
          if (totalBytes > 24000000) return fail('Query is too dense; use a smaller envelope', 413);
          const object = await env.NETWORK.get(
            `${m.release}/${tile.pack ?? key}`,
            tile.pack ? { range: { offset: tile.offset, length: tile.bytes } } : undefined,
          );
          if (!object) return fail('Network partition is missing', 503);
          const text = await object.text();
          if ((await digest(text)) !== tile.sha256)
            return fail('Network partition checksum mismatch', 503);
          const features = JSON.parse(text);
          if (!Array.isArray(features) || !features.every(validFeature))
            return fail('Invalid network partition', 503);
          for (const f of features)
            if (!found.has(f.properties.fid) && intersects(f.geometry, box))
              found.set(f.properties.fid, f);
        }
      }
      const all = [...found.values()].sort((a, b) => a.properties.fid - b.properties.fid);
      return json({
        type: 'FeatureCollection',
        features: all.slice(offset, offset + count),
        exceededTransferLimit: all.length > offset + count,
      });
    } catch {
      return fail('Network service could not complete the request', 503);
    }
  },
};
