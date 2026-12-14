import { describe, expect, it } from 'vitest';
import type { SquareResult } from '../../adapters/featureserver/client';
import type { MetadataCheck } from '../../adapters/featureserver/layer';
import { RecordingTransferMeter } from '../../adapters/featureserver/transfer-meter';
import { DEFAULT_WORKSPACE_SETTINGS, geometryInputs } from '../../domain/walkshed/input-mode';
import { budgetKm, KM_PER_MILE } from '../../domain/walkshed/settings';
import { SYNTHETIC_ORIGIN, syntheticNetwork } from '../../domain/walkshed/synthetic-network';
import { type EngineDeps, type StreetClient, WalkshedEngine } from './engine';
import type { BuildReply, BuildRequest, FromWorker } from './protocol';

const URL_A = 'http://127.0.0.1:8086/arcgis/rest/services/test/FeatureServer/0';
const META: MetadataCheck = {
  ok: true,
  objectIdField: 'OBJECTID',
  maxRecordCount: 2000,
  outFields: ['OBJECTID', 'highway'],
  missingOptional: ['sidewalk'],
};

// Serves the synthetic network: a square returns every line whose bounding box
// overlaps it, as a FeatureServer GeoJSON page would.
function fakeClient(
  opts: { gate?: Promise<void> } = {},
): StreetClient & { fetches: number; used: { requests: number; bytes: number } } {
  const lines = syntheticNetwork().map((f) => {
    const coords = f.geometry?.type === 'LineString' ? f.geometry.coordinates : [];
    const bbox: [number, number, number, number] = [
      Math.min(...coords.map((c) => c[0])),
      Math.min(...coords.map((c) => c[1])),
      Math.max(...coords.map((c) => c[0])),
      Math.max(...coords.map((c) => c[1])),
    ];
    return {
      bbox,
      feature: {
        type: 'Feature',
        properties: { OBJECTID: f.properties.fsId, highway: f.properties.highway ?? '' },
        geometry: f.geometry,
      },
    };
  });
  const client = {
    fetches: 0,
    used: { requests: 0, bytes: 0 },
    async checkLayer(): Promise<MetadataCheck> {
      return META;
    },
    async fetchSquare(
      _url: string,
      rect: readonly number[],
      signal: AbortSignal | null,
    ): Promise<SquareResult> {
      client.fetches++;
      client.used.requests++;
      if (opts.gate) await opts.gate;
      if (signal?.aborted) return { ok: false, error: 'aborted', requests: 1, pages: 0 };
      const [w = 0, s = 0, e = 0, n = 0] = rect;
      const features = lines
        .filter((l) => l.bbox[0] <= e && l.bbox[2] >= w && l.bbox[1] <= n && l.bbox[3] >= s)
        .map((l) => l.feature);
      // Each feature stands for 100 bytes of response body.
      const bytes = features.length * 100;
      client.used.bytes += bytes;
      return {
        ok: true,
        payload: { features, objectIdField: 'OBJECTID' },
        requests: 1,
        pages: 1,
        bytes,
      };
    },
    usage() {
      return { ...client.used };
    },
    resetUsage() {
      client.used = { requests: 0, bytes: 0 };
    },
    setCredentials: () => false,
    lastMetadata(): MetadataCheck {
      return META;
    },
  };
  return client;
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

interface HeldCall {
  rect: readonly number[];
  signal: AbortSignal | null;
  release: () => void;
  settled: boolean;
}

/**
 * Wraps the synthetic client so that every square waits until released, or
 * until its signal aborts. `failAt` (1-based call number) fails that call
 * after two timer ticks instead.
 */
function heldClient(opts: { failAt?: number; failBackground?: boolean } = {}) {
  const base = fakeClient();
  const calls: HeldCall[] = [];
  let pending = 0;
  let maxPending = 0;
  let callsAtFailure = -1;
  const client = {
    ...base,
    get fetches() {
      return calls.length;
    },
    calls,
    get pending() {
      return pending;
    },
    get maxPending() {
      return maxPending;
    },
    get callsAtFailure() {
      return callsAtFailure;
    },
    async fetchSquare(
      url: string,
      rect: readonly number[],
      signal: AbortSignal | null,
      o: { pageCap: number; timeoutMs: number },
    ): Promise<SquareResult> {
      const n = calls.length + 1;
      pending++;
      maxPending = Math.max(maxPending, pending);
      let release = (): void => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
        signal?.addEventListener('abort', () => resolve());
      });
      const call: HeldCall = { rect, signal, release, settled: false };
      calls.push(call);
      try {
        if (n === opts.failAt) {
          // Two ticks: the test releases the first square before this fails.
          await tick();
          await tick();
          callsAtFailure = calls.length;
          return { ok: false, error: 'Street download failed: boom', requests: 1, pages: 1 };
        }
        await gate;
        if (opts.failBackground && n === 1) {
          return { ok: false, error: 'Street download failed: background', requests: 1, pages: 1 };
        }
        return await base.fetchSquare(url, rect, signal, o);
      } finally {
        pending--;
        call.settled = true;
      }
    },
  };
  return client;
}

/** Releases held calls, newest first, until `done` settles. */
async function releaseLastFirst(client: { calls: HeldCall[] }, done: Promise<unknown>) {
  let finished = false;
  void done.then(() => {
    finished = true;
  });
  while (!finished) {
    await tick();
    const open = client.calls.filter((c) => !c.settled);
    for (const call of open.reverse()) {
      call.release();
      await tick();
    }
  }
}

function request(points: { id: string; lng: number; lat: number }[]): BuildRequest {
  return {
    locations: points.map((p) => ({ ...p, name: p.id })),
    visibleMinutes: 15,
    hiddenMinutes: [null, null],
    walkSpeedMph: 2.8,
    shape: { holeAcres: 10, gridFt: 80, offStreetFt: 330 },
    crossing: { majorSec: 0, minorSec: 0 },
    flattenOverlaps: false,
  };
}

function setup(client: StreetClient, extra: Partial<EngineDeps> = {}) {
  const posted: FromWorker[] = [];
  const engine = new WalkshedEngine({
    post: (m) => posted.push(m),
    client,
    now: () => 0,
    yieldNow: () => Promise.resolve(),
    ...extra,
  });
  const built = (runId: number): BuildReply | undefined =>
    posted.find((m): m is BuildReply => m.type === 'built' && m.runId === runId);
  return { engine, posted, built };
}

const A = { id: 'A', lng: SYNTHETIC_ORIGIN[0], lat: SYNTHETIC_ORIGIN[1] };
const G = { id: 'G', lng: -105.011, lat: 39.75 };

describe('WalkshedEngine', () => {
  it('uses the full five-mile distance budget for the displayed network walkshed', async () => {
    const { engine, built } = setup(fakeClient());
    const geometry = geometryInputs({
      ...DEFAULT_WORKSPACE_SETTINGS,
      mode: 'distance',
      distanceMiles: 5,
    });
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({
      type: 'build',
      runId: 1,
      request: { ...request([A]), mode: 'distance', visibleMinutes: geometry.visibleMinutes },
    });
    const result = built(1);
    if (!result?.ok) throw new Error('build failed');
    expect(result.entries[0]?.status).toBe('ok');
    const displayedMinutes = result.fill[0]?.properties.minutes;
    expect(displayedMinutes).toBe(geometry.visibleMinutes);
    expect(budgetKm(displayedMinutes ?? 0, geometry.speedMph)).toBeCloseTo(5 * KM_PER_MILE);
    engine.dispose();
  });
  it('needs a source and at least one location', async () => {
    const { engine, built } = setup(fakeClient());
    await engine.handle({ type: 'build', runId: 1, request: request([A]) });
    expect(built(1)).toMatchObject({
      ok: false,
      cancelled: false,
      error: 'No street source is set.',
    });
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'build', runId: 2, request: request([]) });
    expect(built(2)).toMatchObject({ ok: false, error: 'Add at least one location.' });
    engine.dispose();
  });

  it('builds case A, then reuses the loaded streets', async () => {
    const client = fakeClient();
    const { engine, built, posted } = setup(client);
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'build', runId: 1, request: request([A]) });
    const first = built(1);
    if (!first?.ok) throw new Error(`build failed: ${JSON.stringify(first)}`);
    expect(first.entries).toHaveLength(1);
    expect(first.entries[0]).toMatchObject({ locationId: 'A', status: 'ok', nodeCount: 246 });
    expect(first.entries[0]?.snap?.distFt).toBeCloseTo(0.0221148 / 0.0003048, 6);
    expect(first.fill).toHaveLength(1);
    expect(first.fill[0]?.properties).toMatchObject({ locationId: 'A', minutes: 15, bandIdx: 0 });
    expect(first.streets).toMatchObject({ reused: false, missingOptional: ['sidewalk'] });
    expect(
      posted.some((m) => m.type === 'progress' && m.text.startsWith('Downloading streets… 0 of')),
    ).toBe(true);

    const fetches = client.fetches;
    await engine.handle({ type: 'build', runId: 2, request: request([A]) });
    const second = built(2);
    expect(second).toMatchObject({ ok: true, streets: { reused: true } });
    expect(client.fetches).toBe(fetches);
    engine.dispose();
  });

  it('rejects a location with no street within 500 ft and keeps the others', async () => {
    const { engine, built } = setup(fakeClient());
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'build', runId: 1, request: request([A, G]) });
    const reply = built(1);
    if (!reply?.ok) throw new Error('build failed');
    expect(reply.entries.map((e) => e.status)).toEqual(['ok', 'rejected']);
    expect(reply.entries[1]?.reason).toBe('No walkable street within 500 ft');
    expect(reply.fill.map((f) => f.properties.locationId)).toEqual(['A']);
    engine.dispose();
  });

  it('cancels during download and keeps the previous graph', async () => {
    let release = (): void => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const client = fakeClient();
    const { engine, built } = setup(client);
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'build', runId: 1, request: request([A]) });
    expect(built(1)?.ok).toBe(true);

    // A location far east needs new squares; hold its download, then cancel.
    const gated = fakeClient({ gate });
    const far = { id: 'F', lng: -104.95, lat: 39.75 };
    Object.assign(client, { fetchSquare: gated.fetchSquare });
    const running = engine.handle({ type: 'build', runId: 2, request: request([far]) });
    await Promise.resolve();
    await engine.handle({ type: 'cancel', runId: 2 });
    release();
    await running;
    expect(built(2)).toMatchObject({
      ok: false,
      cancelled: true,
      error: 'Walkshed generation cancelled.',
    });

    await engine.handle({ type: 'build', runId: 3, request: request([A]) });
    expect(built(3)).toMatchObject({ ok: true, streets: { reused: true } });
    engine.dispose();
  });

  it('a new build cancels the one running', async () => {
    let release = (): void => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { engine, built } = setup(fakeClient({ gate }));
    await engine.handle({ type: 'configure', url: URL_A });
    const first = engine.handle({ type: 'build', runId: 1, request: request([A]) });
    await Promise.resolve();
    const second = engine.handle({ type: 'build', runId: 2, request: request([A]) });
    release();
    await Promise.all([first, second]);
    expect(built(1)).toMatchObject({ ok: false, cancelled: true });
    expect(built(2)).toMatchObject({ ok: true });
    engine.dispose();
  });

  it('answers display and streets from the last run only', async () => {
    const { engine, posted } = setup(fakeClient());
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'build', runId: 1, request: request([A]) });
    await engine.handle({ type: 'display', requestId: 7, runId: 1, locationIds: ['A'] });
    await engine.handle({ type: 'display', requestId: 8, runId: 1, locationIds: [] });
    await engine.handle({ type: 'display', requestId: 9, runId: 99, locationIds: ['A'] });
    await engine.handle({ type: 'streets', requestId: 10, runId: 1, locationIds: ['A'] });
    const reply = (id: number) =>
      posted.find((m) => 'requestId' in m && m.requestId === id) as
        | { fill?: unknown[]; streets?: unknown[] }
        | undefined;
    expect(reply(7)?.fill).toHaveLength(1);
    expect(reply(8)?.fill).toEqual([]);
    expect(reply(9)?.fill).toEqual([]);
    expect(reply(10)?.streets).toHaveLength(451);
    engine.dispose();
  });

  it('lists downloaded streets and inspects one street for the last run only', async () => {
    const { engine, posted } = setup(fakeClient());
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'build', runId: 1, request: request([A]) });
    await engine.handle({ type: 'downloaded', requestId: 1, runId: 1 });
    await engine.handle({ type: 'inspect', requestId: 2, runId: 1, fsId: 1 });
    await engine.handle({ type: 'inspect', requestId: 3, runId: 1, fsId: 9999 });
    await engine.handle({ type: 'inspect', requestId: 4, runId: 99, fsId: 1 });
    const reply = (id: number) => posted.find((m) => 'requestId' in m && m.requestId === id);
    const lines = reply(1);
    if (lines?.type !== 'downloadedReady') throw new Error('no downloaded reply');
    expect(lines.streets.length).toBe(syntheticNetwork().length);
    expect(lines.streets[0]?.properties).toEqual({ fsId: 1 });

    const inspected = reply(2);
    if (inspected?.type !== 'inspected' || !inspected.detail) throw new Error('no detail');
    expect(inspected.detail.fields).toEqual([
      ['OBJECTID', 1],
      ['highway', 'primary'],
    ]);
    expect(inspected.detail.missingOptional).toEqual(['sidewalk']);
    expect(inspected.detail.locations).toHaveLength(1);
    expect(inspected.detail.locations[0]?.locationId).toBe('A');
    expect(reply(3)).toMatchObject({ type: 'inspected', detail: null });
    expect(reply(4)).toMatchObject({ type: 'inspected', detail: null });
    engine.dispose();
  });

  it('gives identical results for sequential and parallel downloads', async () => {
    const B = { id: 'B', lng: -104.996, lat: 39.748 };
    const one = setup(fakeClient(), { buildConcurrency: 1 });
    await one.engine.handle({ type: 'configure', url: URL_A });
    await one.engine.handle({ type: 'build', runId: 1, request: request([A, B]) });
    const sequential = one.built(1);
    if (!sequential?.ok) throw new Error('sequential build failed');
    expect(sequential.entries.map((e) => e.status)).toEqual(['ok', 'ok']);

    const client = heldClient();
    const four = setup(client, { buildConcurrency: 4 });
    await four.engine.handle({ type: 'configure', url: URL_A });
    const running = four.engine.handle({ type: 'build', runId: 1, request: request([A, B]) });
    await releaseLastFirst(client, running);
    const parallel = four.built(1);
    if (!parallel?.ok) throw new Error(`parallel build failed: ${JSON.stringify(parallel)}`);
    expect(client.maxPending).toBeGreaterThan(1);
    expect(parallel.entries).toEqual(sequential.entries);
    expect(parallel.fill).toEqual(sequential.fill);
    expect(parallel.streets.features).toBe(sequential.streets.features);
    one.engine.dispose();
    four.engine.dispose();
  });

  it('keeps at most 4 square requests in flight', async () => {
    const client = heldClient();
    const { engine, built } = setup(client);
    await engine.handle({ type: 'configure', url: URL_A });
    const running = engine.handle({ type: 'build', runId: 1, request: request([A]) });
    await releaseLastFirst(client, running);
    const reply = built(1);
    if (!reply?.ok) throw new Error('build failed');
    expect(reply.streets.squaresTotal).toBeGreaterThan(4);
    expect(client.maxPending).toBe(4);
    engine.dispose();
  });

  it('fails the run on one failed square and stops the others', async () => {
    const client = heldClient({ failAt: 2 });
    const { engine, built } = setup(client);
    await engine.handle({ type: 'configure', url: URL_A });
    const running = engine.handle({ type: 'build', runId: 1, request: request([A]) });
    // The first square arrives; the others wait until the failure aborts them.
    await tick();
    client.calls[0]?.release();
    await running;
    expect(built(1)).toMatchObject({
      ok: false,
      cancelled: false,
      error: 'Street download failed: boom',
    });
    const waiting = client.calls.slice(2);
    expect(waiting.length).toBeGreaterThan(0);
    for (const call of waiting) expect(call.signal?.aborted).toBe(true);
    expect(client.calls.length).toBe(client.callsAtFailure);

    // Squares downloaded before the failure are kept: the next run skips them.
    const attempted = client.calls.length;
    const retry = fakeClient();
    Object.assign(client, { fetchSquare: retry.fetchSquare });
    await engine.handle({ type: 'build', runId: 2, request: request([A]) });
    const second = built(2);
    if (!second?.ok) throw new Error('retry failed');
    expect(second.streets.squaresReady).toBeGreaterThan(0);
    expect(retry.fetches).toBe(second.streets.squaresTotal - second.streets.squaresReady);
    expect(retry.fetches).toBeLessThan(second.streets.squaresTotal);
    expect(attempted).toBeGreaterThan(1);
    engine.dispose();
  });

  it('reuses a square the background is already downloading', async () => {
    const client = heldClient();
    const { engine, built } = setup(client, { storeLimits: { debounceMs: 0 } });
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'setPoints', points: [A], reachKm: 1.3 });
    await tick();
    expect(client.calls).toHaveLength(2);
    const backgroundRects = client.calls.map((c) => c.rect.join());
    const running = engine.handle({ type: 'build', runId: 1, request: request([A]) });
    await releaseLastFirst(client, running);
    expect(built(1)?.ok).toBe(true);
    const rects = client.calls.map((c) => c.rect.join());
    for (const rect of backgroundRects) expect(rects.filter((r) => r === rect)).toHaveLength(1);
    expect(new Set(rects).size).toBe(rects.length);
    engine.dispose();
  });

  it('downloads a square itself when the shared background download fails', async () => {
    const client = heldClient({ failBackground: true });
    const { engine, built } = setup(client, { storeLimits: { debounceMs: 0 } });
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'setPoints', points: [A], reachKm: 1.3 });
    await tick();
    const failedRect = client.calls[0]?.rect.join();
    const running = engine.handle({ type: 'build', runId: 1, request: request([A]) });
    await releaseLastFirst(client, running);
    expect(built(1)?.ok).toBe(true);
    expect(client.calls.filter((c) => c.rect.join() === failedRect)).toHaveLength(2);
    engine.dispose();
  });

  it('holds the background while a build downloads', async () => {
    const client = heldClient();
    const { engine, built } = setup(client, { storeLimits: { debounceMs: 0 } });
    await engine.handle({ type: 'configure', url: URL_A });
    const running = engine.handle({ type: 'build', runId: 1, request: request([A]) });
    await tick();
    const buildCalls = client.calls.length;
    expect(buildCalls).toBe(4);
    // Points arrive mid-build; the background must not add requests.
    await engine.handle({
      type: 'setPoints',
      points: [A, { lng: -104.95, lat: 39.75 }],
      reachKm: 1.3,
    });
    await tick();
    await tick();
    expect(client.calls.length).toBe(buildCalls);
    await releaseLastFirst(client, running);
    expect(built(1)?.ok).toBe(true);
    engine.dispose();
  });

  it('reports the bytes received for a run, and none when streets are reused', async () => {
    const meter = new RecordingTransferMeter();
    const { engine, built } = setup(fakeClient(), { transferMeter: meter });
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'build', runId: 1, request: request([A]) });
    const first = built(1);
    if (!first?.ok) throw new Error('build failed');
    expect(first.streets.bytes).toBeGreaterThan(first.streets.features * 100 - 1);
    // No timing entries: the compressed size is not reported, rather than 0.
    expect(first.streets.transferBytes).toBeNull();
    await engine.handle({ type: 'build', runId: 2, request: request([A]) });
    expect(built(2)).toMatchObject({ ok: true, streets: { reused: true, bytes: 0 } });
    engine.dispose();
  });

  it('reports compressed bytes for the requests made during the download', async () => {
    let clock = 0;
    const meter = new RecordingTransferMeter();
    const client = fakeClient();
    const fetchSquare = client.fetchSquare;
    client.fetchSquare = async (url, rect, signal, o) => {
      clock += 10;
      meter.record({
        name: `${URL_A}/query`,
        initiatorType: 'fetch',
        startTime: clock,
        transferSize: 40,
        encodedBodySize: 30,
      });
      return fetchSquare(url, rect, signal, o);
    };
    const posted: FromWorker[] = [];
    const engine = new WalkshedEngine({
      post: (m) => posted.push(m),
      client,
      now: () => clock,
      yieldNow: () => Promise.resolve(),
      transferMeter: meter,
    });
    await engine.handle({ type: 'configure', url: URL_A });
    // Traffic to another host is not counted.
    meter.record({
      name: 'https://tiles.example.com/1.pbf',
      initiatorType: 'fetch',
      startTime: 1,
      transferSize: 999,
      encodedBodySize: 999,
    });
    await engine.handle({ type: 'build', runId: 1, request: request([A]) });
    const reply = posted.find((m): m is BuildReply => m.type === 'built');
    if (!reply?.ok) throw new Error('build failed');
    expect(reply.streets.transferBytes).toBe(40 * client.fetches);
    engine.dispose();
  });

  it('posts session usage and resets it when the source changes', async () => {
    const client = fakeClient();
    const { engine, posted } = setup(client, { transferMeter: new RecordingTransferMeter() });
    await engine.handle({ type: 'configure', url: URL_A });
    await engine.handle({ type: 'build', runId: 1, request: request([A]) });
    await new Promise((r) => setTimeout(r, 600));
    const usage = () =>
      posted.filter((m) => m.type === 'squares').at(-1) as Extract<FromWorker, { type: 'squares' }>;
    expect(usage().usage).toEqual({
      requests: client.fetches,
      bytes: client.used.bytes,
      transferBytes: null,
    });
    expect(usage().usage.bytes).toBeGreaterThan(0);
    await engine.handle({ type: 'configure', url: `${URL_A.slice(0, -1)}1` });
    await new Promise((r) => setTimeout(r, 600));
    expect(usage().usage).toEqual({ requests: 0, bytes: 0, transferBytes: null });
    engine.dispose();
  });
});
