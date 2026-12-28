import { describe, expect, it } from 'vitest';
import type { FetchLike } from './client';
import { DisplayNetworkLoader } from './display-network';

const SOURCE = 'http://localhost:8086/streets/FeatureServer/0';
const BOUNDS = [-105.01, 39.99, -104.99, 40.01] as const;
const METADATA = {
  geometryType: 'esriGeometryPolyline',
  objectIdField: 'fid',
  maxRecordCount: 2000,
  fields: [{ name: 'fid', type: 'esriFieldTypeOID' }, { name: 'highway' }],
};
const feature = (fid: number) => ({
  type: 'Feature',
  properties: { fid, highway: 'footway' },
  geometry: {
    type: 'LineString',
    coordinates: [
      [-105, 40],
      [-104.999, 40.001],
    ],
  },
});
const page = (...ids: number[]) => ({ type: 'FeatureCollection', features: ids.map(feature) });
const response = (body: unknown) => ({
  ok: true,
  status: 200,
  arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer,
});

describe('independent viewport network loading', () => {
  it('reports actual page counts and loads separate areas atomically without querying their gap', async () => {
    const queries: URL[] = [];
    let fail = true;
    const loader = new DisplayNetworkLoader(async (url) => {
      if (url.endsWith('?f=json')) return response(METADATA);
      const query = new URL(url);
      queries.push(query);
      const west = Number(query.searchParams.get('geometry')?.split(',')[0]);
      if (west < -106) {
        if (fail) return { ...response({}), ok: false, status: 503 };
        return response(page(3));
      }
      return response(
        query.searchParams.get('resultOffset') === '0'
          ? { ...page(1), exceededTransferLimit: true }
          : page(2),
      );
    });
    const other = [-108.01, 38.99, -107.99, 39.01] as const;
    const updates: { pages: number; features: number }[] = [];
    const signal = new AbortController().signal;
    await expect(
      loader.loadViews(SOURCE, [BOUNDS, other], signal, (p) => updates.push(p)),
    ).rejects.toThrow('HTTP 503');
    expect(updates).toEqual([
      { pages: 0, features: 0 },
      { pages: 1, features: 1 },
      { pages: 2, features: 2 },
    ]);
    fail = false;
    updates.length = 0;
    queries.length = 0;
    const result = await loader.loadViews(SOURCE, [BOUNDS, other], signal, (p) => updates.push(p));
    expect(result.features.map((f) => f.properties.fsId)).toEqual([1, 2, 3]);
    // The failed batch cached neither area: both pages of the first area are fetched again.
    expect(queries).toHaveLength(3);
    expect(queries.map((q) => q.searchParams.get('geometry'))).toEqual([
      '-105.013000,39.987000,-104.987000,40.013000',
      '-105.013000,39.987000,-104.987000,40.013000',
      '-108.013000,38.987000,-107.987000,39.013000',
    ]);
    expect(updates.at(-1)).toEqual({ pages: 3, features: 3 });
    expect(await loader.loadViews(SOURCE, [BOUNDS, other], signal)).toBe(result);
    expect(queries).toHaveLength(3);
  });

  it('deduplicates overlapping area requests and shares the page budget across areas', async () => {
    let count = 0;
    const loader = new DisplayNetworkLoader(async (url) => {
      if (url.endsWith('?f=json')) return response(METADATA);
      count++;
      return response(page(count));
    });
    const signal = new AbortController().signal;
    await loader.loadViews(SOURCE, [BOUNDS, BOUNDS], signal);
    expect(count).toBe(1);
    const many = Array.from(
      { length: 17 },
      (_, i) => [-109 + i * 0.1, 38, -108.99 + i * 0.1, 38.01] as const,
    );
    await expect(loader.loadViews(SOURCE, many, signal)).rejects.toThrow('Too many streets');
    expect(count).toBe(17); // one initial cached query plus the 16-page batch limit
    const result = await loader.loadViews(SOURCE, many, signal);
    expect(count).toBe(18); // only the remaining rectangle needed a request
    expect(result.features).toHaveLength(18);
  });
  it('rejects empty line geometry rather than counting it as visible network', async () => {
    const loader = new DisplayNetworkLoader(async (url) =>
      response(
        url.endsWith('?f=json')
          ? METADATA
          : {
              type: 'FeatureCollection',
              features: [{ ...feature(1), geometry: { type: 'LineString', coordinates: [] } }],
            },
      ),
    );
    await expect(loader.load(SOURCE, BOUNDS, new AbortController().signal)).rejects.toThrow(
      'displayed completely',
    );
  });
  it('loads source lines without analysis, caches containing views, and separates sources', async () => {
    const calls: string[] = [];
    const fetcher: FetchLike = async (url) => {
      calls.push(url);
      return response(url.endsWith('?f=json') ? METADATA : page(1, 2));
    };
    const loader = new DisplayNetworkLoader(fetcher);
    const first = await loader.load(SOURCE, BOUNDS, new AbortController().signal);
    expect(first.features.map((line) => line.properties.fsId)).toEqual([1, 2]);
    const query = new URL(calls[1] ?? '');
    expect(query.searchParams.get('geometry')).toBe('-105.013000,39.987000,-104.987000,40.013000');
    expect(query.searchParams.get('outSR')).toBe('4326');
    expect(
      await loader.load(SOURCE, [-105.005, 39.995, -104.995, 40.005], new AbortController().signal),
    ).toBe(first);
    expect(calls).toHaveLength(2);
    await loader.load(SOURCE.replace('/streets/', '/other/'), BOUNDS, new AbortController().signal);
    expect(calls).toHaveLength(4);
  });
  it('rejects malformed service geometry and retries failures instead of caching them', async () => {
    let valid = false;
    let queries = 0;
    const loader = new DisplayNetworkLoader(async (url) => {
      if (url.endsWith('?f=json')) return response(METADATA);
      queries++;
      return response(
        valid
          ? page(1)
          : {
              type: 'FeatureCollection',
              features: [{ ...feature(1), geometry: { type: 'Point', coordinates: [-105, 40] } }],
            },
      );
    });
    await expect(loader.load(SOURCE, BOUNDS, new AbortController().signal)).rejects.toThrow(
      'geometry type Point',
    );
    valid = true;
    expect((await loader.load(SOURCE, BOUNDS, new AbortController().signal)).features).toHaveLength(
      1,
    );
    expect(queries).toBe(2);
  });
  it('does not cache a late response after cancellation', async () => {
    let complete: (() => void) | undefined;
    let begin: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      begin = resolve;
    });
    let queries = 0;
    const controller = new AbortController();
    const loader = new DisplayNetworkLoader(async (url) => {
      if (url.endsWith('?f=json')) return response(METADATA);
      queries++;
      if (queries === 1) {
        begin?.();
        await new Promise<void>((resolve) => {
          complete = resolve;
        });
      }
      return response(page(1));
    });
    const pending = loader.load(SOURCE, BOUNDS, controller.signal);
    await started;
    controller.abort();
    complete?.();
    await expect(pending).rejects.toThrow('cancelled');
    await loader.load(SOURCE, BOUNDS, new AbortController().signal);
    expect(queries).toBe(2);
  });
  it('rejects reversed bounds and invalid source addresses before requesting anything', async () => {
    let calls = 0;
    const loader = new DisplayNetworkLoader(async () => {
      calls++;
      return response(page());
    });
    await expect(
      loader.load(SOURCE, [-104, 40, -105, 41], new AbortController().signal),
    ).rejects.toThrow('extent');
    await expect(loader.load('invalid', BOUNDS, new AbortController().signal)).rejects.toThrow(
      'layer URL',
    );
    expect(calls).toBe(0);
  });
  it('does not retain unbounded cached view histories', async () => {
    let queries = 0;
    const loader = new DisplayNetworkLoader(async (url) => {
      if (url.endsWith('?f=json')) return response(METADATA);
      queries++;
      return response(page(1));
    });
    for (let i = 0; i < 25; i++)
      await loader.load(
        SOURCE,
        [-105 + i, 39.99, -104.99 + i, 40.01],
        new AbortController().signal,
      );
    await loader.load(SOURCE, [-105, 39.99, -104.99, 40.01], new AbortController().signal);
    expect(queries).toBe(26);
  });

  it('retains both visited areas and reuses combined coverage without duplicate streets', async () => {
    const queries: URL[] = [];
    const loader = new DisplayNetworkLoader(async (url) => {
      if (url.endsWith('?f=json')) return response(METADATA);
      queries.push(new URL(url));
      return response(queries.length === 1 ? page(1, 2) : page(2, 3));
    });
    await loader.load(SOURCE, BOUNDS, new AbortController().signal);
    const joined = await loader.load(
      SOURCE,
      [-105, 39.99, -104.98, 40.01],
      new AbortController().signal,
    );
    expect(joined.features.map((f) => f.properties.fsId)).toEqual([1, 2, 3]);
    const extension = queries[1]?.searchParams.get('geometry')?.split(',').map(Number);
    expect(extension?.[0]).toBeGreaterThanOrEqual(-104.987);
    expect(extension?.[2]).toBeLessThanOrEqual(-104.976999);
    // Neither single response covers this whole view; their verified union does.
    expect(
      await loader.load(SOURCE, [-105.01, 39.99, -104.98, 40.01], new AbortController().signal),
    ).toBe(joined);
    expect(await loader.load(SOURCE, BOUNDS, new AbortController().signal)).toBe(joined);
    expect(queries).toHaveLength(2);
  });

  it('fetches a gap between cached areas rather than assuming their bounding box is complete', async () => {
    let queries = 0;
    const loader = new DisplayNetworkLoader(async (url) => {
      if (url.endsWith('?f=json')) return response(METADATA);
      queries++;
      return response(page(Math.min(queries, 3)));
    });
    await loader.load(SOURCE, [-105.03, 39.99, -105.02, 40.01], new AbortController().signal);
    await loader.load(SOURCE, [-104.98, 39.99, -104.97, 40.01], new AbortController().signal);
    const joined = await loader.load(
      SOURCE,
      [-105.025, 39.995, -104.975, 40.005],
      new AbortController().signal,
    );
    expect(queries).toBeGreaterThan(2);
    expect(joined.features.map((f) => f.properties.fsId)).toEqual([1, 2, 3]);
  });

  it('keeps the prior complete snapshot when one part of an extension fails', async () => {
    let queries = 0;
    const loader = new DisplayNetworkLoader(async (url) => {
      if (url.endsWith('?f=json')) return response(METADATA);
      queries++;
      if (queries === 3)
        return { ok: false, status: 503, arrayBuffer: async () => new ArrayBuffer(0) };
      return response(page(queries));
    });
    const first = await loader.load(SOURCE, BOUNDS, new AbortController().signal);
    const wider = [-105.02, 39.99, -104.98, 40.01] as const;
    await expect(loader.load(SOURCE, wider, new AbortController().signal)).rejects.toThrow('503');
    expect(await loader.load(SOURCE, BOUNDS, new AbortController().signal)).toBe(first);
    expect(first.features.map((f) => f.properties.fsId)).toEqual([1]);
    const complete = await loader.load(SOURCE, wider, new AbortController().signal);
    expect(complete.features.map((f) => f.properties.fsId)).toEqual([1, 4, 5]);
  });
});
