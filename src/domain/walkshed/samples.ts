import { keyToCoord, type WalkGraph } from './graph';

export type Sample = [number, number, number];

// Every reached node is a sample; segments with a reached end get a sample every
// stepKm. With partialEdges, segments with only one reached end are sampled too,
// so the contour continues partway down the last block. Samples above maxCost
// are dropped. The snap node's key is in `costs` after its temporary graph node
// is gone, so it becomes a sample through its key.
export function contourSamples(
  graph: WalkGraph,
  costs: ReadonlyMap<string, number>,
  maxCost: number,
  stepKm: number,
  costPerKm: number,
  partialEdges: boolean,
): Sample[] {
  const out: Sample[] = [];
  for (const [k, v] of costs) {
    if (v <= maxCost) {
      const c = keyToCoord(k);
      out.push([c[0], c[1], v]);
    }
  }
  const step = stepKm > 0 ? stepKm : 0.025;
  const perKm = costPerKm > 0 ? costPerKm : 1;
  for (const seg of graph.segments) {
    const cA = costs.get(seg.startKey) ?? Number.POSITIVE_INFINITY;
    const cB = costs.get(seg.endKey) ?? Number.POSITIVE_INFINITY;
    if (cA === Number.POSITIVE_INFINITY && cB === Number.POSITIVE_INFINITY) continue;
    if (!partialEdges && (cA === Number.POSITIVE_INFINITY || cB === Number.POSITIVE_INFINITY)) {
      continue;
    }
    const a = seg.startCoord;
    const b = seg.endCoord;
    const kx = 111.32 * Math.cos((a[1] * Math.PI) / 180);
    const ky = 110.574;
    const L = Math.sqrt(((b[0] - a[0]) * kx) ** 2 + ((b[1] - a[1]) * ky) ** 2);
    const n = Math.ceil(L / step);
    for (let q = 1; q < n; q++) {
      const t = (L * q) / n;
      const cost = Math.min(cA + t * perKm, cB + (L - t) * perKm);
      if (cost <= maxCost) {
        out.push([a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n, cost]);
      }
    }
  }
  return out;
}
