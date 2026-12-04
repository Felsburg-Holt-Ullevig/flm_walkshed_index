import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SquarePayload, SquareResult } from '../../adapters/featureserver/client';
import { SquareStore } from './square-store';

const URL_A = 'http://127.0.0.1:8086/arcgis/rest/services/x/FeatureServer/0';
const URL_B = 'http://127.0.0.1:8087/arcgis/rest/services/y/FeatureServer/0';
const POINT = { lng: -104.995, lat: 39.745 };

function payload(n = 1): SquarePayload {
  return { features: Array.from({ length: n }, (_, i) => ({ i })), objectIdField: 'fid' };
}

function okResult(n = 1): SquareResult {
  return { ok: true, payload: payload(n), requests: 1, pages: 1 };
}

type Call = { url: string; rect: readonly number[]; signal: AbortSignal };

function setup(
  impl: (call: Call) => Promise<SquareResult> = () => Promise.resolve(okResult()),
  limits: Parameters<typeof makeStore>[1] = {},
) {
  const calls: Call[] = [];
  const fetchSquare = vi.fn((url: string, rect: readonly number[], signal: AbortSignal) => {
    const call = { url, rect, signal };
    calls.push(call);
    return impl(call);
  });
  const store = makeStore(fetchSquare, limits);
  return { store, calls, fetchSquare };
}

function makeStore(
  fetchSquare: ConstructorParameters<typeof SquareStore>[0]['fetchSquare'],
  limits: ConstructorParameters<typeof SquareStore>[0]['limits'],
) {
  return new SquareStore({ fetchSquare, ...(limits ? { limits } : {}) });
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('SquareStore queue', () => {
  it('waits for the debounce, then fetches the square nearest the point', async () => {
    const { store, calls } = setup();
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(1999);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0]?.url).toBe(URL_A);
    expect(calls[0]?.rect).toEqual([-105, 39.74000000000001, -104.99, 39.75]);
    store.dispose();
  });

  it('runs one request at a time', async () => {
    let release: (r: SquareResult) => void = () => {};
    const { store, calls } = setup(
      () =>
        new Promise<SquareResult>((resolve) => {
          release = resolve;
        }),
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(1);
    expect(store.stats().inFlight).toBe(1);
    release(okResult());
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(2);
    store.dispose();
  });

  it('waits 60 s after the first start once the per-minute limit is reached', async () => {
    const { store, calls } = setup(undefined, { perMinute: 2 });
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(2);
    // The first start was at 2,000 ms, so the window reopens at 62,000 ms.
    await vi.advanceTimersByTimeAsync(59990);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20);
    expect(calls.length).toBeGreaterThan(2);
    store.dispose();
  });

  it('pauses after an error and retries the same square first', async () => {
    let fail = true;
    const { store, calls } = setup(() =>
      Promise.resolve(fail ? { ok: false, error: 'boom', requests: 1, pages: 0 } : okResult()),
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(1);
    expect(store.statusLine()).toContain('Paused after an error (boom)');
    expect(store.stats().bgErrors).toBe(1);
    fail = false;
    await vi.advanceTimersByTimeAsync(299000);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls.length).toBeGreaterThan(1);
    expect(calls[1]?.rect).toEqual(calls[0]?.rect);
    store.dispose();
  });

  it('marks a too-big square bad until a foreground store clears it', async () => {
    const { store, calls } = setup(() =>
      Promise.resolve({ ok: false, error: 'big', tooBig: true, requests: 25, pages: 25 }),
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 0.1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(1);
    expect(store.stats().bgRequests).toBe(25);
    expect(store.stats().bgErrors).toBe(0);
    store.setPoints([POINT], 0.1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(1);

    store.store({ key: '7500_12974', col: 7500, row: 12974 }, payload());
    expect(store.squaresFor([[-104.999, 39.741, -104.991, 39.749]]).ready).toHaveLength(1);
    store.dispose();
  });

  it('does not start requests while hidden and resumes when shown', async () => {
    const { store, calls } = setup();
    store.setSource(URL_A);
    store.setHidden(true);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(0);
    expect(store.statusLine()).toContain('Paused while this tab is hidden.');
    store.setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.length).toBeGreaterThan(0);
    store.dispose();
  });

  it('discards a late result after the source changes', async () => {
    let release: (r: SquareResult) => void = () => {};
    const { store, calls } = setup(
      () =>
        new Promise<SquareResult>((resolve) => {
          release = resolve;
        }),
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 0.1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(1);
    const first = calls[0];
    store.setSource(URL_B);
    expect(first?.signal.aborted).toBe(true);
    release(okResult());
    await vi.advanceTimersByTimeAsync(0);
    expect(store.stats().storedSquares).toBe(0);
    expect(store.stats().inFlight).toBe(1);
    expect(calls[1]?.url).toBe(URL_B);
    store.dispose();
  });

  it('limits the queue to maxSquaresPerPoint per point', async () => {
    let release: (r: SquareResult) => void = () => {};
    const { store } = setup(
      () =>
        new Promise<SquareResult>((resolve) => {
          release = resolve;
        }),
      { maxSquaresPerPoint: 3 },
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 5);
    await vi.advanceTimersByTimeAsync(2000);
    // One square is in flight and the rest wait in the queue.
    expect(store.stats().queued + store.stats().inFlight).toBe(3);
    release(okResult());
    store.dispose();
  });

  it('queues nothing without a source and says so', async () => {
    const { store, calls } = setup();
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(0);
    expect(store.stats().queued).toBe(0);
    expect(store.statusLine()).toBe('Background downloads wait until a street source is set.');
    store.dispose();
  });

  it('formats the status line with ready and queued counts', async () => {
    const { store } = setup(() => new Promise<SquareResult>(() => {}));
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.statusLine()).toMatch(/^Background: 0 squares ready, \d+ queued\.$/);
    store.dispose();
  });
});

describe('SquareStore storage', () => {
  it('evicts the least recently read square, counting squaresFor as a read', () => {
    const { store } = setup(undefined, { maxSquares: 2 });
    store.setSource(URL_A);
    const a = { key: '7500_12974', col: 7500, row: 12974 };
    const b = { key: '7501_12974', col: 7501, row: 12974 };
    const c = { key: '7502_12974', col: 7502, row: 12974 };
    store.store(a, payload());
    store.store(b, payload());
    store.squaresFor([[-105, 39.74, -104.99, 39.75]]); // reads a
    store.store(c, payload());
    const keys = store
      .squaresFor([[-105, 39.74, -104.97, 39.75]])
      .ready.map((s) => s.key)
      .sort();
    expect(keys).toEqual(['7500_12974', '7502_12974']);
    expect(store.stats().storedSquares).toBe(2);
    store.dispose();
  });

  it('reports ready and missing squares and counts hits and misses', () => {
    const { store } = setup();
    store.setSource(URL_A);
    store.store({ key: '7500_12974', col: 7500, row: 12974 }, payload(3));
    const r = store.squaresFor([[-105, 39.74, -104.98, 39.75]]);
    expect(r.ready.map((s) => s.key)).toEqual(['7500_12974']);
    expect(r.missing.map((s) => s.key)).toEqual(['7501_12974']);
    expect(r.ready[0]?.payload.features).toHaveLength(3);
    expect(r.missing[0]?.rect).toEqual([-104.99, 39.74000000000001, -104.98, 39.75]);
    const st = store.stats();
    expect([st.hits, st.misses, st.storedFeatures]).toEqual([1, 1, 3]);
    store.dispose();
  });

  it('never returns squares stored under another source', () => {
    const { store } = setup();
    store.setSource(URL_A);
    store.store({ key: '7500_12974', col: 7500, row: 12974 }, payload());
    store.setSource(URL_B);
    expect(store.squaresFor([[-105, 39.74, -104.99, 39.75]]).ready).toHaveLength(0);
    expect(store.stats().storedSquares).toBe(1);
    store.setSource(URL_A);
    expect(store.squaresFor([[-105, 39.74, -104.99, 39.75]]).ready).toHaveLength(1);
    store.dispose();
  });
});
