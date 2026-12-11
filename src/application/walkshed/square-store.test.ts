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

  it('runs at most maxInFlight requests at a time', async () => {
    const releases: ((r: SquareResult) => void)[] = [];
    const gated = () =>
      new Promise<SquareResult>((resolve) => {
        releases.push(resolve);
      });
    const two = setup(gated);
    two.store.setSource(URL_A);
    two.store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(two.calls).toHaveLength(2);
    expect(two.store.stats().inFlight).toBe(2);
    two.store.dispose();

    releases.length = 0;
    const one = setup(gated, { maxInFlight: 1 });
    one.store.setSource(URL_A);
    one.store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(one.calls).toHaveLength(1);
    expect(one.store.stats().inFlight).toBe(1);
    releases[0]?.(okResult());
    await vi.advanceTimersByTimeAsync(0);
    expect(one.calls).toHaveLength(2);
    one.store.dispose();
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
    const { store, calls } = setup(
      () =>
        Promise.resolve(fail ? { ok: false, error: 'boom', requests: 1, pages: 0 } : okResult()),
      { maxInFlight: 1 },
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(1);
    expect(store.statusLine()).toContain('Paused after an error (boom)');
    expect(store.stats().bgErrors).toBe(1);
    fail = false;
    await vi.advanceTimersByTimeAsync(29000);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls.length).toBeGreaterThan(1);
    expect(calls[1]?.rect).toEqual(calls[0]?.rect);
    store.dispose();
  });

  it('pauses 30 s, 60 s, then 120 s after consecutive errors; a success resets it', async () => {
    // Errors on calls 1-3, success on 4, error on 5, then successes.
    const outcomes: boolean[] = [false, false, false, true, false];
    const times: number[] = [];
    const { store } = setup(
      () => {
        times.push(Date.now());
        const ok = outcomes.shift() ?? true;
        return Promise.resolve(
          ok ? okResult() : { ok: false, error: 'boom', requests: 1, pages: 0 },
        );
      },
      { maxInFlight: 1 },
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(2000 + 30000 + 60000 + 120000 + 30000 + 1000);
    const gaps = times.slice(1, 6).map((t, i) => t - (times[i] ?? 0));
    // After a success the next square starts at once; after the error that follows, 30 s again.
    expect(gaps).toEqual([30000, 60000, 120000, 0, 30000]);
    store.dispose();
  });

  it('lets a running request finish and stores it when another fails', async () => {
    let releaseFirst: (r: SquareResult) => void = () => {};
    let n = 0;
    const { store, calls } = setup(() => {
      n++;
      if (n === 1) {
        return new Promise<SquareResult>((resolve) => {
          releaseFirst = resolve;
        });
      }
      return Promise.resolve({ ok: false, error: 'boom', requests: 1, pages: 0 });
    });
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.signal.aborted).toBe(false);
    expect(store.stats().bgErrors).toBe(1);
    releaseFirst(okResult(4));
    await vi.advanceTimersByTimeAsync(0);
    expect(store.stats().storedSquares).toBe(1);
    expect(store.stats().storedFeatures).toBe(4);
    store.dispose();
  });

  it('starts nothing while held and resumes when released', async () => {
    const { store, calls } = setup();
    store.setSource(URL_A);
    store.holdBackground(true);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(0);
    expect(store.statusLine()).toMatch(/Waiting while Run downloads streets\.$/);
    store.holdBackground(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.length).toBeGreaterThan(0);
    expect(store.statusLine()).not.toContain('Waiting while Run');
    store.dispose();
  });

  it('shares a running square through pending()', async () => {
    const releases: ((r: SquareResult) => void)[] = [];
    const { store, calls } = setup(
      () =>
        new Promise<SquareResult>((resolve) => {
          releases.push(resolve);
        }),
      { maxInFlight: 1 },
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 1.3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(1);
    const key = '7500_12974';
    expect(store.pending('7501_12975')).toBeNull();
    const shared = store.pending(key);
    expect(shared).not.toBeNull();
    releases[0]?.(okResult(2));
    expect((await shared)?.features).toHaveLength(2);

    store.dispose();
  });

  it('resolves a shared square to null when the source changes', async () => {
    const { store } = setup(
      ({ signal }) =>
        new Promise<SquareResult>((resolve) => {
          signal.addEventListener('abort', () =>
            resolve({ ok: false, error: 'aborted', requests: 1, pages: 0 }),
          );
        }),
      { maxInFlight: 1 },
    );
    store.setSource(URL_A);
    store.setPoints([POINT], 0.1);
    await vi.advanceTimersByTimeAsync(2000);
    const shared = store.pending('7500_12974');
    expect(shared).not.toBeNull();
    store.setSource(URL_B);
    expect(await shared).toBeNull();
    expect(store.stats().storedSquares).toBe(0);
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
