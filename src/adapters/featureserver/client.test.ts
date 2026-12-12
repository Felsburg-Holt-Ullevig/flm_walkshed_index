import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeatureServerClient, type FetchLike } from './client';

const LAYER = 'http://127.0.0.1:8086/arcgis/rest/services/net/FeatureServer/0';
const RECT = [-105.1, 39.7, -105.0, 39.8];

const METADATA = {
  geometryType: 'esriGeometryPolyline',
  objectIdField: 'fid',
  maxRecordCount: 2,
  fields: [
    { name: 'fid', type: 'esriFieldTypeOID' },
    { name: 'highway', type: 'esriFieldTypeString' },
  ],
};

function feature(fid: number) {
  return {
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [-105.05, 39.75],
        [-105.04, 39.76],
      ],
    },
    properties: { fid, highway: 'footway' },
  };
}

function page(fids: number[], more = false) {
  return {
    type: 'FeatureCollection',
    features: fids.map(feature),
    ...(more ? { exceededTransferLimit: true } : {}),
  };
}

type Reply = { ok?: boolean; status?: number; body?: unknown; notJson?: true };

/** Serves metadata for "?f=json" and the queued replies, in order, for page queries. */
function fakeFetch(metadata: unknown, pages: Reply[]): { fetchImpl: FetchLike; calls: string[] } {
  const calls: string[] = [];
  const queue = [...pages];
  const fetchImpl: FetchLike = async (url) => {
    calls.push(url);
    const reply: Reply = url.endsWith('?f=json') ? { body: metadata } : (queue.shift() ?? {});
    return {
      ok: reply.ok ?? true,
      status: reply.status ?? 200,
      arrayBuffer: async () =>
        new TextEncoder().encode(reply.notJson ? '<html>' : JSON.stringify(reply.body)).buffer,
    };
  };
  return { fetchImpl, calls };
}

function bodyOf(value: unknown): ArrayBuffer {
  return new TextEncoder().encode(JSON.stringify(value)).buffer;
}

const OPTS = { pageCap: 5, timeoutMs: 30000 };

afterEach(() => {
  vi.useRealTimers();
});

describe('FeatureServerClient.fetchSquare', () => {
  it.each([
    [498, 'ArcGIS rejected the token (498)'],
    [499, 'ArcGIS requires a token (499)'],
    [403, 'the server denied access (403)'],
  ])('gives a specific access error for ArcGIS code %i', async (code, message) => {
    const { fetchImpl } = fakeFetch({ error: { code, message: 'server detail' } }, []);
    const result = await new FeatureServerClient(fetchImpl).checkLayer(LAYER, null, 1000);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining(message) });
  });

  it('authenticates metadata and posts page parameters for only the configured HTTPS layer', async () => {
    const layer = LAYER.replace('http:', 'https:');
    const { fetchImpl } = fakeFetch(METADATA, [{ body: page([1]) }]);
    const request = vi.fn(fetchImpl);
    const client = new FeatureServerClient(request);
    client.setCredentials(layer, 'synthetic-test-token');
    expect((await client.fetchSquare(layer, RECT, null, OPTS)).ok).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0]?.[0]).toBe(`${layer}?f=json`);
    expect(request.mock.calls[1]?.[0]).toBe(`${layer}/query`);
    const pageRequest = request.mock.calls[1]?.[1];
    expect(pageRequest?.method).toBe('POST');
    expect(pageRequest?.body).toBeInstanceOf(URLSearchParams);
    expect(String(pageRequest?.body)).toContain('resultOffset=0');
    expect(String(pageRequest?.body)).toContain('f=geojson');
    expect(String(pageRequest?.body)).not.toContain('synthetic-test-token');
    for (const [url, init] of request.mock.calls) {
      expect(url).not.toContain('synthetic-test-token');
      expect(init).toMatchObject({
        headers: { 'X-Esri-Authorization': 'Bearer synthetic-test-token' },
        cache: 'no-store',
        redirect: 'error',
      });
    }
    await client.checkLayer(LAYER, null, 1000);
    expect(request.mock.lastCall?.[1].headers).toBeUndefined();
    client.setCredentials(layer);
    expect(client.lastMetadata(layer)).toBeNull();
    await client.checkLayer(layer, null, 1000);
    expect(request.mock.lastCall?.[1].headers).toBeUndefined();
  });

  it('collects two pages and reuses cached metadata on the next square', async () => {
    const { fetchImpl } = fakeFetch(METADATA, [
      { body: page([1, 2], true) },
      { body: page([3]) },
      { body: page([1, 2], true) },
      { body: page([3]) },
    ]);
    const client = new FeatureServerClient(fetchImpl);
    const first = await client.fetchSquare(LAYER, RECT, null, OPTS);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.payload.features).toHaveLength(3);
      expect(first.payload.objectIdField).toBe('fid');
      expect(first.requests).toBe(3);
      expect(first.pages).toBe(2);
    }
    const second = await client.fetchSquare(LAYER, RECT, null, OPTS);
    expect(second.requests).toBe(2);
    expect(second.pages).toBe(2);
    expect(client.lastMetadata(LAYER)?.ok).toBe(true);
  });

  it('counts only the page request when metadata is already cached', async () => {
    const { fetchImpl } = fakeFetch(METADATA, [{ body: page([1]) }, { body: page([2]) }]);
    const client = new FeatureServerClient(fetchImpl);
    await client.checkLayer(LAYER, null, 1000);
    const result = await client.fetchSquare(LAYER, RECT, null, OPTS);
    expect(result.requests).toBe(1);
  });

  it('reports tooBig when the page cap is reached', async () => {
    const { fetchImpl } = fakeFetch(METADATA, [{ body: page([1, 2], true) }, { body: page([3]) }]);
    const client = new FeatureServerClient(fetchImpl);
    const result = await client.fetchSquare(LAYER, RECT, null, { pageCap: 1, timeoutMs: 1000 });
    expect(result).toMatchObject({ ok: false, tooBig: true });
  });

  it('reports an HTTP error status', async () => {
    const { fetchImpl } = fakeFetch(METADATA, [{ ok: false, status: 500 }]);
    const result = await new FeatureServerClient(fetchImpl).fetchSquare(LAYER, RECT, null, OPTS);
    expect(result).toMatchObject({
      ok: false,
      error: 'Street download failed: page 1 returned HTTP 500 from 127.0.0.1:8086.',
    });
  });

  it('reports a server error body sent with HTTP 200', async () => {
    const body = { error: { code: 400, message: 'Bad', details: ['x'] } };
    const { fetchImpl } = fakeFetch(METADATA, [{ body }]);
    const result = await new FeatureServerClient(fetchImpl).fetchSquare(LAYER, RECT, null, OPTS);
    expect(result).toMatchObject({
      ok: false,
      error: 'Street download failed: page 1: server error 400 Bad (x)',
    });
  });

  it('reports a response that is not JSON', async () => {
    const { fetchImpl } = fakeFetch(METADATA, [{ notJson: true }]);
    const result = await new FeatureServerClient(fetchImpl).fetchSquare(LAYER, RECT, null, OPTS);
    expect(result).toMatchObject({
      ok: false,
      error: 'Street download failed: page 1: response is not JSON',
    });
  });

  it('names the host when the request cannot be sent', async () => {
    const fetchImpl: FetchLike = async () => {
      throw new TypeError('Failed to fetch');
    };
    const result = await new FeatureServerClient(fetchImpl).fetchSquare(LAYER, RECT, null, OPTS);
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.error).toContain('could not reach 127.0.0.1:8086');
    expect(!result.ok && result.error).toContain('(Failed to fetch)');
  });

  it('times out a request that never answers', async () => {
    vi.useFakeTimers();
    const fetchImpl: FetchLike = (url, init) =>
      url.endsWith('?f=json')
        ? Promise.resolve({ ok: true, status: 200, arrayBuffer: async () => bodyOf(METADATA) })
        : new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () =>
              reject(new Error('The operation was aborted')),
            );
          });
    const pending = new FeatureServerClient(fetchImpl).fetchSquare(LAYER, RECT, null, OPTS);
    await vi.advanceTimersByTimeAsync(30000);
    expect(await pending).toMatchObject({
      ok: false,
      error: 'Street download failed: page 1 timed out after 30 s',
    });
  });

  it('reports aborted when the caller aborts', async () => {
    const controller = new AbortController();
    const fetchImpl: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted by caller')));
      });
    const pending = new FeatureServerClient(fetchImpl).fetchSquare(
      LAYER,
      RECT,
      controller.signal,
      OPTS,
    );
    controller.abort();
    expect(await pending).toMatchObject({ ok: false, error: 'aborted' });
  });

  it('rejects an object id repeated within a square', async () => {
    const { fetchImpl } = fakeFetch(METADATA, [{ body: page([4, 5], true) }, { body: page([5]) }]);
    const result = await new FeatureServerClient(fetchImpl).fetchSquare(LAYER, RECT, null, OPTS);
    expect(result).toMatchObject({
      ok: false,
      error: 'Street download failed: page 2: object id 5 was sent twice',
    });
  });

  it('rejects a continuation flag on an empty page', async () => {
    const { fetchImpl } = fakeFetch(METADATA, [{ body: page([], true) }]);
    const result = await new FeatureServerClient(fetchImpl).fetchSquare(LAYER, RECT, null, OPTS);
    expect(result).toMatchObject({
      ok: false,
      error: 'Street download failed: page 1: server reported more features but sent none',
    });
  });

  it('rejects metadata that lacks the highway field', async () => {
    const meta = { ...METADATA, fields: [{ name: 'fid', type: 'esriFieldTypeOID' }] };
    const { fetchImpl } = fakeFetch(meta, []);
    const result = await new FeatureServerClient(fetchImpl).fetchSquare(LAYER, RECT, null, OPTS);
    expect(result).toMatchObject({
      ok: false,
      error: 'Street download failed: service lacks field "highway"',
    });
  });
});

describe('FeatureServerClient shared metadata', () => {
  it('makes one metadata request for two squares started together', async () => {
    const { fetchImpl, calls } = fakeFetch(METADATA, [{ body: page([1]) }, { body: page([2]) }]);
    const client = new FeatureServerClient(fetchImpl);
    const [a, b] = await Promise.all([
      client.fetchSquare(LAYER, RECT, null, OPTS),
      client.fetchSquare(LAYER, RECT, null, OPTS),
    ]);
    expect(calls.filter((c) => c.endsWith('?f=json'))).toHaveLength(1);
    expect(a.ok && b.ok).toBe(true);
    // The request is counted once, by the call that started it.
    expect(a.requests + b.requests).toBe(3);
  });

  it('fails both calls with the same error when the shared request fails', async () => {
    const meta = { ...METADATA, fields: [{ name: 'fid', type: 'esriFieldTypeOID' }] };
    const { fetchImpl, calls } = fakeFetch(meta, []);
    const client = new FeatureServerClient(fetchImpl);
    const [a, b] = await Promise.all([
      client.fetchSquare(LAYER, RECT, null, OPTS),
      client.fetchSquare(LAYER, RECT, null, OPTS),
    ]);
    expect(calls).toHaveLength(1);
    const error = 'Street download failed: service lacks field "highway"';
    expect(a).toMatchObject({ ok: false, error });
    expect(b).toMatchObject({ ok: false, error });
  });

  it('requests metadata again after the credentials change', async () => {
    const layer = LAYER.replace('http:', 'https:');
    const { fetchImpl, calls } = fakeFetch(METADATA, [{ body: page([1]) }, { body: page([2]) }]);
    const client = new FeatureServerClient(fetchImpl);
    await client.fetchSquare(layer, RECT, null, OPTS);
    expect(client.setCredentials(layer, 'token-a')).toBe(true);
    await client.fetchSquare(layer, RECT, null, OPTS);
    expect(calls.filter((c) => c.endsWith('?f=json'))).toHaveLength(2);
  });
});

describe('FeatureServerClient usage', () => {
  it('counts body bytes per square, including a metadata request it started', async () => {
    const pages = [{ body: page([1, 2], true) }, { body: page([3]) }, { body: page([4]) }];
    const { fetchImpl } = fakeFetch(METADATA, pages);
    const size = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).byteLength;
    const client = new FeatureServerClient(fetchImpl);
    const first = await client.fetchSquare(LAYER, RECT, null, OPTS);
    expect(first.bytes).toBe(size(METADATA) + size(page([1, 2], true)) + size(page([3])));
    const second = await client.fetchSquare(LAYER, RECT, null, OPTS);
    expect(second.bytes).toBe(size(page([4])));
    expect(client.usage()).toEqual({
      requests: 4,
      bytes: (first.bytes ?? 0) + (second.bytes ?? 0),
    });
    client.resetUsage();
    expect(client.usage()).toEqual({ requests: 0, bytes: 0 });
  });

  it('counts a shared metadata request once', async () => {
    const { fetchImpl } = fakeFetch(METADATA, [{ body: page([1]) }, { body: page([2]) }]);
    const size = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).byteLength;
    const client = new FeatureServerClient(fetchImpl);
    const [a, b] = await Promise.all([
      client.fetchSquare(LAYER, RECT, null, OPTS),
      client.fetchSquare(LAYER, RECT, null, OPTS),
    ]);
    expect((a.bytes ?? 0) + (b.bytes ?? 0)).toBe(
      size(METADATA) + size(page([1])) + size(page([2])),
    );
    expect(client.usage().requests).toBe(3);
  });
});

describe('FeatureServerClient.checkLayer', () => {
  it('returns a failed check instead of rejecting on a network error', async () => {
    const fetchImpl: FetchLike = async () => {
      throw new TypeError('Failed to fetch');
    };
    const client = new FeatureServerClient(fetchImpl);
    const check = await client.checkLayer(LAYER, null, 1000);
    expect(check.ok).toBe(false);
    expect(client.lastMetadata(LAYER)).toEqual(check);
    expect(client.lastMetadata('http://other/FeatureServer/0')).toBeNull();
  });
});
