import { distanceKm } from './distance';
import type { Edge, Position, WalkGraph } from './graph';
import { type SnapResult, snapToNetwork } from './snap';

export class MinHeap<T extends { dist: number }> {
  private data: T[] = [];

  push(item: T): void {
    this.data.push(item);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): T | undefined {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last !== undefined) {
      this.data[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  size(): number {
    return this.data.length;
  }

  private bubbleUp(start: number): void {
    let i = start;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const item = this.data[i];
      const up = this.data[parent];
      if (item && up && item.dist < up.dist) {
        this.data[i] = up;
        this.data[parent] = item;
        i = parent;
      } else break;
    }
  }

  private sinkDown(start: number): void {
    const n = this.data.length;
    let i = start;
    while (true) {
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      let smallest = i;
      const leftItem = this.data[left];
      const rightItem = this.data[right];
      if (left < n && leftItem && leftItem.dist < (this.data[smallest]?.dist ?? 0)) smallest = left;
      if (right < n && rightItem && rightItem.dist < (this.data[smallest]?.dist ?? 0)) {
        smallest = right;
      }
      if (smallest === i) break;
      const a = this.data[i];
      const b = this.data[smallest];
      if (!a || !b) break;
      this.data[i] = b;
      this.data[smallest] = a;
      i = smallest;
    }
  }
}

export interface Penalty {
  major: number;
  minor: number;
}

interface HeapEntry {
  node: string;
  dist: number;
}

// Budget-limited Dijkstra from one or more seeds. The crossing penalty is added
// on arrival at an intersection node before the budget check, so a node whose
// penalised distance exceeds the budget is never reached.
export function floodFromSeeds(
  graph: WalkGraph,
  seeds: readonly { key: string; dist: number }[],
  budgetKm: number,
  penaltyKm: Penalty | null,
): Map<string, number> {
  const dist = new Map<string, number>();
  const heap = new MinHeap<HeapEntry>();
  for (const sd of seeds) {
    if (!(sd.dist <= budgetKm) || sd.dist >= (dist.get(sd.key) ?? Number.POSITIVE_INFINITY)) {
      continue;
    }
    dist.set(sd.key, sd.dist);
    heap.push({ node: sd.key, dist: sd.dist });
  }
  while (heap.size() > 0) {
    const current = heap.pop();
    if (!current) break;
    // A node settled at exactly 0 must still count as settled, so presence is
    // tested rather than truthiness.
    if (current.dist > (dist.get(current.node) ?? Number.POSITIVE_INFINITY)) continue;
    const neighbors = graph.adjacency.get(current.node);
    if (!neighbors) continue;
    for (const nb of neighbors) {
      let newDist = current.dist + nb.weight;
      if (penaltyKm) {
        const tier = graph.nodeTier.get(nb.node);
        if (tier) newDist += tier === 'major' ? penaltyKm.major : penaltyKm.minor;
      }
      if (newDist > budgetKm) continue;
      const known = dist.get(nb.node) ?? Number.POSITIVE_INFINITY;
      if (newDist < known) {
        dist.set(nb.node, newDist);
        heap.push({ node: nb.node, dist: newDist });
      }
    }
  }
  return dist;
}

export interface FloodResult {
  distMap: Map<string, number>;
  snap: SnapResult;
  snapMs: number;
  floodMs: number;
}

// The origin joins the graph through a temporary node at the snap point, with
// two edges to the snapped segment's ends. No connection distance is charged:
// the flood starts at the snap point with distance 0.
export function runWalkFlood(
  graph: WalkGraph,
  lngLat: Position,
  budgetKm: number,
  opts: { penaltyKm: Penalty | null; snapMaxKm: number; now?: () => number },
): FloodResult | null {
  if (graph.segments.length === 0 || !(budgetKm > 0)) return null;
  const now = opts.now ?? (() => 0);
  const t0 = now();
  const snap = snapToNetwork(graph, lngLat, opts.snapMaxKm);
  const tSnap = now();
  if (!snap) return null;

  const tempEdges: { mapKey: string; node?: string; isNew?: boolean }[] = [];
  const adjacency = graph.adjacency;

  const injectSnapNode = (s: SnapResult): void => {
    const k = s.key;
    if (adjacency.has(k)) return; // the snap point is already a real node
    const hwy = graph.segments[s.segmentIndex]?.hwy ?? '';
    const d1 = distanceKm(s.coord, s.segStartCoord);
    const d2 = distanceKm(s.coord, s.segEndCoord);
    adjacency.set(k, [
      { node: s.segStartKey, weight: d1, hwy },
      { node: s.segEndKey, weight: d2, hwy },
    ]);
    const startEdges = adjacency.get(s.segStartKey);
    if (startEdges) {
      startEdges.push({ node: k, weight: d1, hwy });
      tempEdges.push({ mapKey: s.segStartKey, node: k });
    }
    const endEdges = adjacency.get(s.segEndKey);
    if (endEdges) {
      endEdges.push({ node: k, weight: d2, hwy });
      tempEdges.push({ mapKey: s.segEndKey, node: k });
    }
    tempEdges.push({ mapKey: k, isNew: true });
  };

  const cleanupTempNodes = (): void => {
    for (const te of tempEdges) {
      if (te.isNew) {
        adjacency.delete(te.mapKey);
      } else {
        const edges: Edge[] | undefined = adjacency.get(te.mapKey);
        if (edges) {
          for (let j = edges.length - 1; j >= 0; j--) {
            if (edges[j]?.node === te.node) {
              edges.splice(j, 1);
              break;
            }
          }
        }
      }
    }
  };

  let distMap: Map<string, number>;
  try {
    injectSnapNode(snap);
    distMap = floodFromSeeds(graph, [{ key: snap.key, dist: 0 }], budgetKm, opts.penaltyKm);
  } finally {
    cleanupTempNodes();
  }
  const t1 = now();
  return { distMap, snap, snapMs: Math.round(tSnap - t0), floodMs: Math.round(t1 - tSnap) };
}
