import { describe, expect, it } from 'vitest';
import { buildGraph, type GraphInputFeature, keyToCoord, nodeKey } from './graph';
import { syntheticNetwork } from './synthetic-network';

function line(fsId: number, coordinates: [number, number][], highway = 'residential') {
  return {
    properties: { highway, fsId },
    geometry: { type: 'LineString', coordinates },
  } satisfies GraphInputFeature;
}

describe('buildGraph', () => {
  it('builds the synthetic network', () => {
    const g = buildGraph(syntheticNetwork());
    expect(g.featureCount).toBe(65);
    expect(g.adjacency.size).toBe(961);
  });

  it('joins coordinates equal to six decimals', () => {
    const g = buildGraph([
      line(1, [
        [0, 0],
        [1.0000001, 1],
      ]),
      line(2, [
        [1.0000002, 1],
        [2, 2],
      ]),
    ]);
    expect(g.adjacency.size).toBe(3);
    expect(g.adjacency.get('1.000000,1.000000')?.length).toBe(2);
  });

  it('adds segments for each MultiLineString part and none between parts', () => {
    const g = buildGraph([
      {
        properties: { fsId: 1 },
        geometry: {
          type: 'MultiLineString',
          coordinates: [
            [
              [0, 0],
              [1, 0],
            ],
            [
              [5, 5],
              [6, 5],
            ],
          ],
        },
      },
    ]);
    expect(g.segments).toHaveLength(2);
    expect(g.adjacency.size).toBe(4);
    expect(g.adjacency.get(nodeKey([1, 0]))?.map((e) => e.node)).toEqual([nodeKey([0, 0])]);
  });

  it('counts features with null geometry or one position without adding segments', () => {
    const g = buildGraph([{ properties: { fsId: 1 }, geometry: null }, line(2, [[0, 0]])]);
    expect(g.featureCount).toBe(2);
    expect(g.segments).toHaveLength(0);
    expect(g.adjacency.size).toBe(0);
  });

  it('orders segments by fsId regardless of input order and leaves the input alone', () => {
    const input = syntheticNetwork();
    const reversed = [...input].reverse();
    const before = reversed.map((f) => f.properties.fsId);
    const a = buildGraph(input);
    const b = buildGraph(reversed);
    expect(b.segments).toEqual(a.segments);
    expect(reversed.map((f) => f.properties.fsId)).toEqual(before);
  });

  it('assigns tiers to intersections only', () => {
    const g = buildGraph(syntheticNetwork());
    expect(g.nodeTier.get(nodeKey([-105.008 + 10 * 0.0012, 39.7365 + 10 * 0.0009]))).toBe('major');
    expect(g.nodeTier.get(nodeKey([-105.008 + 1 * 0.0012, 39.7365 + 1 * 0.0009]))).toBe('minor');
    expect(g.nodeTier.get(nodeKey([-105.008, 39.7365]))).toBeUndefined();
  });
});

describe('node keys', () => {
  it('round trips', () => {
    expect(nodeKey([-104.99, 39.75])).toBe('-104.990000,39.750000');
    expect(keyToCoord('-104.990000,39.750000')).toEqual([-104.99, 39.75]);
  });
});
