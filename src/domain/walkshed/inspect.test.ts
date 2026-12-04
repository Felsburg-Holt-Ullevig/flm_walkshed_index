import { describe, expect, it } from 'vitest';
import { runWalkFlood } from './flood';
import { buildGraph, type GraphInputFeature, type Position } from './graph';
import { componentLabels, describeStreet, type LocationFlood } from './inspect';

const line = (fsId: number, coordinates: Position[]): GraphInputFeature => ({
  properties: { highway: 'residential', name: `Street ${fsId}`, wayId: null, fsId },
  geometry: { type: 'LineString', coordinates },
});

// Streets along the equator: 1 then 2 run east; 5 turns north from 2's end; 4 starts 0.34 m
// from that end without joining it; 3 lies apart.
const graph = buildGraph([
  line(1, [
    [0, 0],
    [0.001, 0],
    [0.002, 0],
  ]),
  line(2, [
    [0.002, 0],
    [0.003, 0],
  ]),
  line(3, [
    [0, 0.01],
    [0.001, 0.01],
  ]),
  line(4, [
    [0.003004, 0],
    [0.004, 0],
  ]),
  line(5, [
    [0.003, 0],
    [0.003, 0.001],
  ]),
]);
const LIMIT_KM = 0.25;
const flood = runWalkFlood(graph, [0, 0.0001], LIMIT_KM, { penaltyKm: null, snapMaxKm: 0.1524 });
if (!flood) throw new Error('flood failed');
const floods: LocationFlood[] = [
  { locationId: 'a', distMap: flood.distMap, snap: flood.snap, limitKm: LIMIT_KM },
];
const components = componentLabels(graph);
const SOURCE = {
  objectIdField: 'OBJECTID',
  fields: [['OBJECTID', 1]] as [string, unknown][],
  missingOptional: [],
};

const describe1 = (fsId: number) =>
  describeStreet(graph, fsId, floods, components, 0.075, SOURCE, 0.01);

describe('componentLabels', () => {
  it('labels joined streets alike and separate streets apart', () => {
    expect(components.get('0.000000,0.000000')).toBe(components.get('0.003000,0.001000'));
    expect(components.get('0.000000,0.010000')).not.toBe(components.get('0.000000,0.000000'));
    expect(components.get('0.003004,0.000000')).not.toBe(components.get('0.003000,0.000000'));
  });
});

describe('describeStreet', () => {
  it('returns null for an unknown object id', () => {
    expect(describe1(99)).toBeNull();
  });

  it('reports a fully reached street with minutes at both ends', () => {
    const d = describe1(1);
    expect(d?.locations[0]).toMatchObject({
      locationId: 'a',
      reach: 'reached',
      reachedVertices: 3,
      vertexCount: 3,
      snapped: true,
    });
    expect(d?.locations[0]?.startMinutes).toBeCloseTo(0, 6);
    expect(d?.locations[0]?.endMinutes).toBeCloseTo(0.2223901 / 0.075, 3);
    expect(d?.lengthFt).toBeCloseTo(0.2223901 / 0.0003048, 0);
    expect(d?.segmentCount).toBe(2);
    expect(d?.start).toEqual({ key: '0.000000,0.000000', degree: 1, nearbyKeys: [] });
    expect(d?.squares).toEqual(['18000_9000']);
    expect(d?.fields).toEqual([['OBJECTID', 1]]);
  });

  it('separates partly reached, too far and unconnected streets', () => {
    expect(describe1(2)?.locations[0]).toMatchObject({ reach: 'partly', reachedVertices: 1 });
    expect(describe1(5)?.locations[0]).toMatchObject({
      reach: 'beyond-budget',
      startMinutes: null,
    });
    expect(describe1(3)?.locations[0]?.reach).toBe('not-connected');
    expect(describe1(4)?.locations[0]?.reach).toBe('not-connected');
  });

  it('lists nearby nodes that are not joined', () => {
    const d = describe1(4);
    expect(d?.start).toEqual({
      key: '0.003004,0.000000',
      degree: 1,
      nearbyKeys: ['0.003000,0.000000'],
    });
    expect(describe1(2)?.end.nearbyKeys).toEqual(['0.003004,0.000000']);
    expect(describe1(2)?.end.degree).toBe(2);
  });
});
