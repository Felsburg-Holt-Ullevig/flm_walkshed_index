import { describe, expect, it } from 'vitest';
import type { SquareResult } from '../../adapters/featureserver/client';
import type { MetadataCheck } from '../../adapters/featureserver/layer';
import { DEFAULT_WORKSPACE_SETTINGS, geometryInputs } from '../../domain/walkshed/input-mode';
import { budgetKm, KM_PER_MILE } from '../../domain/walkshed/settings';
import { SYNTHETIC_ORIGIN, syntheticNetwork } from '../../domain/walkshed/synthetic-network';
import { type StreetClient, WalkshedEngine } from './engine';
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
function fakeClient(opts: { gate?: Promise<void> } = {}): StreetClient & { fetches: number } {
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
    async checkLayer(): Promise<MetadataCheck> {
      return META;
    },
    async fetchSquare(
      _url: string,
      rect: readonly number[],
      signal: AbortSignal | null,
    ): Promise<SquareResult> {
      client.fetches++;
      if (opts.gate) await opts.gate;
      if (signal?.aborted) return { ok: false, error: 'aborted', requests: 1, pages: 0 };
      const [w = 0, s = 0, e = 0, n = 0] = rect;
      const features = lines
        .filter((l) => l.bbox[0] <= e && l.bbox[2] >= w && l.bbox[1] <= n && l.bbox[3] >= s)
        .map((l) => l.feature);
      return { ok: true, payload: { features, objectIdField: 'OBJECTID' }, requests: 1, pages: 1 };
    },
    lastMetadata(): MetadataCheck {
      return META;
    },
  };
  return client;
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

function setup(client: StreetClient) {
  const posted: FromWorker[] = [];
  const engine = new WalkshedEngine({
    post: (m) => posted.push(m),
    client,
    now: () => 0,
    yieldNow: () => Promise.resolve(),
  });
  const built = (runId: number): BuildReply | undefined =>
    posted.find((m): m is BuildReply => m.type === 'built' && m.runId === runId);
  return { engine, posted, built };
}

const A = { id: 'A', lng: SYNTHETIC_ORIGIN[0], lat: SYNTHETIC_ORIGIN[1] };
const G = { id: 'G', lng: -105.011, lat: 39.75 };

describe('WalkshedEngine', () => {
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
      posted.some(
        (m) => m.type === 'progress' && m.text.startsWith('Downloading streets… square 1 of'),
      ),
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
    expect(built(2)).toMatchObject({ ok: false, cancelled: true, error: 'Build cancelled.' });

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
});
