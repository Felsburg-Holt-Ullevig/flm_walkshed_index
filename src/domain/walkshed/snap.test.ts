import { describe, expect, it } from 'vitest';
import { buildGraph, type GraphInputFeature } from './graph';
import { SNAP_MAX_KM } from './settings';
import { snapToNetwork } from './snap';
import { SYNTHETIC_ORIGIN, syntheticNetwork } from './synthetic-network';

function seg(fsId: number, lat: number): GraphInputFeature {
  return {
    properties: { fsId },
    geometry: {
      type: 'LineString',
      coordinates: [
        [-0.001, lat],
        [0.001, lat],
      ],
    },
  };
}

describe('snapToNetwork', () => {
  const g = buildGraph(syntheticNetwork());

  it('case A: origin snaps onto a street', () => {
    const r = snapToNetwork(g, SYNTHETIC_ORIGIN, SNAP_MAX_KM);
    expect(r?.key).toBe('-104.989600,39.750000');
    expect(Math.abs((r?.distKm ?? 0) - 0.0221148)).toBeLessThan(1e-9);
  });

  it('case E: a point on a node has zero distance', () => {
    const r = snapToNetwork(g, [-104.99, 39.75], SNAP_MAX_KM);
    expect(r?.distKm).toBe(0);
    expect(r?.key).toBe('-104.990000,39.750000');
  });

  it('case G: rejected at the product limit, accepted with a wider one', () => {
    expect(snapToNetwork(g, [-105.011, 39.75], SNAP_MAX_KM)).toBeNull();
    const r = snapToNetwork(g, [-105.011, 39.75], 0.5);
    expect(Math.abs((r?.distKm ?? 0) - 0.256762418)).toBeLessThan(1e-9);
  });

  it('case H: far from the network', () => {
    expect(snapToNetwork(g, [-105.015, 39.75], SNAP_MAX_KM)).toBeNull();
    expect(snapToNetwork(g, [-105.015, 39.75], 0.5)).toBeNull();
  });

  it('prefers the northernmost snap point on an exact tie in either input order', () => {
    const north = seg(2, 0.0005);
    const south = seg(1, -0.0005);
    for (const order of [
      [north, south],
      [south, north],
    ]) {
      const r = snapToNetwork(buildGraph(order), [0, 0], SNAP_MAX_KM);
      expect(r?.coord[1]).toBeCloseTo(0.0005, 9);
      expect(r?.fsId).toBe(2);
    }
  });

  it('falls back to the lowest fsId when segments are identical', () => {
    const r = snapToNetwork(buildGraph([seg(7, 0.0005), seg(3, 0.0005)]), [0, 0], SNAP_MAX_KM);
    expect(r?.fsId).toBe(3);
  });

  it('treats the limit as inclusive', () => {
    const q = [-104.9896, 39.7502] as const;
    const d = snapToNetwork(g, q, 0.5)?.distKm ?? Number.NaN;
    expect(snapToNetwork(g, q, d)).not.toBeNull();
    expect(snapToNetwork(g, q, d * (1 - 1e-12))).toBeNull();
  });

  it('returns null for an empty network', () => {
    expect(snapToNetwork(buildGraph([]), [0, 0], SNAP_MAX_KM)).toBeNull();
  });
});
