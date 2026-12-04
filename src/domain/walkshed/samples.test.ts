import { describe, expect, it } from 'vitest';
import { buildGraph, nodeKey } from './graph';
import { contourSamples } from './samples';

const A: [number, number] = [-104.99, 39.75];
const B: [number, number] = [-104.99, 39.7509];
const g = buildGraph([
  {
    properties: { highway: 'residential', fsId: 1 },
    geometry: { type: 'LineString', coordinates: [A, B] },
  },
]);
const kA = nodeKey(A);
const kB = nodeKey(B);
const kx = 111.32 * Math.cos((A[1] * Math.PI) / 180);
const L = Math.sqrt(((B[0] - A[0]) * kx) ** 2 + ((B[1] - A[1]) * 110.574) ** 2);
const step = 0.025;
const n = Math.ceil(L / step);

describe('contourSamples', () => {
  it('returns node samples plus n - 1 interior samples', () => {
    const costs = new Map([
      [kA, 0],
      [kB, 0.1],
    ]);
    const out = contourSamples(g, costs, 10, step, 1, true);
    expect(L).toBeGreaterThan(0.09);
    expect(out.length).toBe(2 + n - 1);
  });

  it('samples a half-reached segment only with partialEdges', () => {
    const costs = new Map([[kA, 0.02]]);
    expect(contourSamples(g, costs, 10, step, 1, false).length).toBe(1);
    const out = contourSamples(g, costs, 10, step, 1, true);
    expect(out.length).toBe(1 + n - 1);
    const first = out[1];
    expect(first?.[2]).toBeCloseTo(0.02 + L / n, 12);
  });

  it('drops samples above maxCost', () => {
    const costs = new Map([
      [kA, 0],
      [kB, 0.1],
    ]);
    const out = contourSamples(g, costs, 0.05, step, 1, true);
    expect(out.every((s) => s[2] <= 0.05)).toBe(true);
    expect(out.length).toBeLessThan(2 + n - 1);
    expect(out.length).toBeGreaterThan(1);
  });
});
