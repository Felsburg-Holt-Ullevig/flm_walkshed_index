import { describe, expect, it } from 'vitest';
import { crossingPenaltyKm } from './crossing-cost';
import { floodFromSeeds, MinHeap, runWalkFlood } from './flood';
import { buildGraph, type GraphInputFeature, nodeKey, type WalkGraph } from './graph';
import { budgetKm, KM_PER_MILE, SNAP_MAX_KM } from './settings';
import { SYNTHETIC_ORIGIN, syntheticNetwork } from './synthetic-network';

function line(fsId: number, coordinates: [number, number][], highway = 'residential') {
  return {
    properties: { highway, fsId },
    geometry: { type: 'LineString', coordinates },
  } satisfies GraphInputFeature;
}

function copyAdjacency(g: WalkGraph) {
  return new Map([...g.adjacency].map(([k, v]) => [k, v.map((e) => ({ ...e }))]));
}

const A: [number, number] = [0, 0];
const B: [number, number] = [0.001, 0];
const C: [number, number] = [0.002, 0];
const D: [number, number] = [0.001, 0.001];

function weightOf(g: WalkGraph, from: string, to: string): number {
  const w = g.adjacency.get(from)?.find((e) => e.node === to)?.weight;
  if (w === undefined) throw new Error('missing edge');
  return w;
}

describe('MinHeap', () => {
  it('pops in ascending order', () => {
    const h = new MinHeap<{ dist: number }>();
    for (const d of [5, 1, 4, 2, 3, 0, 9]) h.push({ dist: d });
    expect(h.size()).toBe(7);
    const out: number[] = [];
    for (let x = h.pop(); x; x = h.pop()) out.push(x.dist);
    expect(out).toEqual([0, 1, 2, 3, 4, 5, 9]);
    expect(h.pop()).toBeUndefined();
  });
});

describe('floodFromSeeds', () => {
  const g = buildGraph([line(1, [A, B]), line(2, [B, C])]);
  const kA = nodeKey(A);
  const kB = nodeKey(B);
  const kC = nodeKey(C);

  it('keeps a node at exactly the budget and prunes beyond it', () => {
    const wAB = weightOf(g, kA, kB);
    const dist = floodFromSeeds(g, [{ key: kA, dist: 0 }], wAB, null);
    expect([...dist.keys()].sort()).toEqual([kA, kB].sort());
    expect(dist.has(kC)).toBe(false);
  });

  it('assigns a node the distance from its nearest seed', () => {
    const dist = floodFromSeeds(
      g,
      [
        { key: kA, dist: 0.05 },
        { key: kC, dist: 0 },
      ],
      10,
      null,
    );
    expect(dist.get(kB)).toBeCloseTo(weightOf(g, kB, kC), 12);
  });

  it('adds the crossing penalty at an intersection node', () => {
    const t = buildGraph([line(1, [A, B]), line(2, [B, C]), line(3, [B, D], 'primary')]);
    const pen = { major: 0.05, minor: 0.01 };
    const base = floodFromSeeds(t, [{ key: kA, dist: 0 }], 10, null);
    const withPen = floodFromSeeds(t, [{ key: kA, dist: 0 }], 10, pen);
    expect(withPen.get(kB)).toBeCloseTo((base.get(kB) ?? 0) + 0.05, 12);
    const zero = floodFromSeeds(t, [{ key: kA, dist: 0 }], 10, { major: 0, minor: 0 });
    expect(zero).toEqual(base);
  });
});

describe('runWalkFlood on the synthetic network', () => {
  const g = buildGraph(syntheticNetwork());
  const budget = budgetKm(15, 2.8);
  const opts = { penaltyKm: null, snapMaxKm: SNAP_MAX_KM };

  it('case A reaches 246 nodes and leaves the adjacency unchanged', () => {
    const before = copyAdjacency(g);
    const r = runWalkFlood(g, SYNTHETIC_ORIGIN, budget, opts);
    expect(r?.distMap.size).toBe(246);
    expect(copyAdjacency(g)).toEqual(before);
    expect([...g.adjacency.keys()]).toEqual([...before.keys()]);
  });

  it('case C reaches 187 nodes with crossing penalties', () => {
    const penaltyKm = crossingPenaltyKm({ majorSec: 30, minorSec: 10 }, 2.8 * KM_PER_MILE);
    const r = runWalkFlood(g, SYNTHETIC_ORIGIN, budget, { ...opts, penaltyKm });
    expect(r?.distMap.size).toBe(187);
  });

  it('case E reaches 265 nodes and leaves the adjacency unchanged when snapping to a node', () => {
    const before = copyAdjacency(g);
    const r = runWalkFlood(g, [-104.99, 39.75], budget, opts);
    expect(r?.distMap.size).toBe(265);
    expect(copyAdjacency(g)).toEqual(before);
  });

  it('returns null for a bad budget, an empty graph or a failed snap', () => {
    expect(runWalkFlood(g, SYNTHETIC_ORIGIN, 0, opts)).toBeNull();
    expect(runWalkFlood(g, SYNTHETIC_ORIGIN, Number.NaN, opts)).toBeNull();
    expect(runWalkFlood(buildGraph([]), SYNTHETIC_ORIGIN, budget, opts)).toBeNull();
    expect(runWalkFlood(g, [-105.015, 39.75], budget, opts)).toBeNull();
  });
});
