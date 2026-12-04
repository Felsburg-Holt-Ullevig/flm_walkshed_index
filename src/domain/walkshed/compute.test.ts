import { area } from '@turf/area';
import { describe, expect, it } from 'vitest';
import { computeWalkshed, REASON_TEXT, type WalkshedRequest } from './compute';
import { crossingPenaltyKm } from './crossing-cost';
import { buildGraph } from './graph';
import { budgetKm, KM_PER_MILE, SNAP_MAX_KM, shapeKm, WALKSHED_DEFAULTS } from './settings';
import type { PolygonFeature } from './shape';
import { SYNTHETIC_ORIGIN, syntheticNetwork } from './synthetic-network';

const graph = buildGraph(syntheticNetwork());
const SHAPE = shapeKm(WALKSHED_DEFAULTS.shape);
const SPEED = 2.8;
const B15 = budgetKm(15, SPEED);

function request(
  over: Partial<WalkshedRequest> & Pick<WalkshedRequest, 'origin'>,
): WalkshedRequest {
  const budgetsKm = over.budgetsKm ?? [B15];
  return {
    budgetsKm,
    streetsBudgetKm: budgetsKm[0] ?? B15,
    shape: SHAPE,
    penaltyKm: null,
    snapMaxKm: SNAP_MAX_KM,
    ...over,
  };
}

function outerRing(p: PolygonFeature): number[][] {
  const g = p.geometry;
  const ring = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0]?.[0];
  return (ring ?? []) as number[][];
}

function bboxOf(p: PolygonFeature): [number, number, number, number] {
  const b: [number, number, number, number] = [180, 90, -180, -90];
  for (const c of outerRing(p)) {
    const x = c[0] ?? 0;
    const y = c[1] ?? 0;
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x);
    b[3] = Math.max(b[3], y);
  }
  return b;
}

function expectBbox(p: PolygonFeature, expected: number[]): void {
  const got = bboxOf(p);
  expected.forEach((v, i) => {
    expect(Math.abs((got[i] ?? 0) - v)).toBeLessThanOrEqual(0.000002);
  });
}

function expectArea(p: PolygonFeature | null, expected: number): void {
  if (!p) throw new Error('expected a polygon');
  expect(Math.abs(area(p) - expected) / expected).toBeLessThanOrEqual(0.0005);
}

function ok(r: ReturnType<typeof computeWalkshed>) {
  if (!r.ok) throw new Error(`failed: ${r.reason}`);
  return r;
}

describe('computeWalkshed', () => {
  it('case A: one 15-minute band', () => {
    expect(B15).toBeCloseTo(1.1265408, 10);
    const r = ok(computeWalkshed(graph, request({ origin: SYNTHETIC_ORIGIN })));
    expect(r.reachableCount).toBe(246);
    expect(r.reachableStreets.length).toBe(451);
    expect(r.gridKmPlanned).toBe(0.024384);
    expect(r.gridKmUsed).toBe(0.024384);
    expect(r.snap.key).toBe('-104.989600,39.750000');
    expect(r.bands.length).toBe(1);
    const poly = r.bands[0]?.polygon ?? null;
    expect(poly?.geometry.type).toBe('Polygon');
    if (poly?.geometry.type === 'Polygon') expect(poly.geometry.coordinates.length).toBe(1);
    expectArea(poly, 2685477);
    if (poly) expectBbox(poly, [-105.002736, 39.740253, -104.977645, 39.759793]);
  });

  it('case B: three budgets', () => {
    const budgets = [15, 30, 45].map((m) => budgetKm(m, SPEED));
    // The recorded street count covers everything the flood reached, which is the
    // streets of the largest budget; the displayed 15-minute streets are case A's 451.
    const r = ok(
      computeWalkshed(
        graph,
        request({ origin: SYNTHETIC_ORIGIN, budgetsKm: budgets, streetsBudgetKm: budgets[2] ?? 0 }),
      ),
    );
    const shown = ok(
      computeWalkshed(graph, request({ origin: SYNTHETIC_ORIGIN, budgetsKm: budgets })),
    );
    expect(shown.reachableStreets.length).toBe(451);
    expect(r.reachableCount).toBe(962);
    expect(r.bands.map((b) => b.nodeCount)).toEqual([246, 832, 962]);
    expect(r.reachableStreets.length).toBe(1863);
    expect(Math.abs(r.gridKmUsed - 0.04009442902027576)).toBeLessThanOrEqual(1e-12);
    const expected = [
      { area: 2660048, bbox: [-105.00273, 39.740235, -104.977632, 39.759776] },
      { area: 8847495, bbox: [-105.008997, 39.735774, -104.97102, 39.764226] },
      { area: 10274224, bbox: [-105.009014, 39.73577, -104.97101, 39.764243] },
    ];
    expected.forEach((e, i) => {
      const poly = r.bands[i]?.polygon ?? null;
      expectArea(poly, e.area);
      if (poly) expectBbox(poly, e.bbox);
    });
  });

  it('case C: crossing delays shrink the shape', () => {
    const penalty = crossingPenaltyKm({ majorSec: 30, minorSec: 10 }, SPEED * KM_PER_MILE);
    const r = ok(computeWalkshed(graph, request({ origin: SYNTHETIC_ORIGIN, penaltyKm: penalty })));
    expect(r.reachableCount).toBe(187);
    expect(r.reachableStreets.length).toBe(337);
    const poly = r.bands[0]?.polygon ?? null;
    expectArea(poly, 2059248);
    if (poly) expectBbox(poly, [-105.001057, 39.741494, -104.979245, 39.75855]);
  });

  it('case D: zero delays equal no delays', () => {
    const zero = crossingPenaltyKm({ majorSec: 0, minorSec: 0 }, SPEED * KM_PER_MILE);
    const a = computeWalkshed(graph, request({ origin: SYNTHETIC_ORIGIN }));
    const d = computeWalkshed(graph, request({ origin: SYNTHETIC_ORIGIN, penaltyKm: zero }));
    const strip = (r: ReturnType<typeof computeWalkshed>) =>
      JSON.stringify({ ...r, timings: null });
    expect(strip(d)).toBe(strip(a));
  });

  it('case E: origin on a node', () => {
    const r = ok(computeWalkshed(graph, request({ origin: [-104.99, 39.75] })));
    expect(r.snap.distKm).toBe(0);
    expect(r.reachableCount).toBe(265);
    expect(r.reachableStreets.length).toBe(488);
    const poly = r.bands[0]?.polygon ?? null;
    expectArea(poly, 2685249);
    if (poly) expectBbox(poly, [-105.003062, 39.739936, -104.978042, 39.760093]);
  });

  it('cases G and H: no street within 500 ft', () => {
    for (const origin of [
      [-105.011, 39.75],
      [-105.015, 39.75],
    ] as const) {
      const r = computeWalkshed(graph, request({ origin }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe('no-street-within-500-ft');
    }
  });

  it('reports no reachable area when the smallest band is below the speck limit', () => {
    const r = computeWalkshed(
      graph,
      request({ origin: SYNTHETIC_ORIGIN, budgetsKm: [0.01], streetsBudgetKm: 0.01 }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('no-reachable-area');
  });

  it('has reason texts', () => {
    expect(REASON_TEXT['no-street-within-500-ft']).toBe('No walkable street within 500 ft');
    expect(REASON_TEXT['no-reachable-area']).toBe(
      'No reachable area (sparse or disconnected streets)',
    );
  });
});
