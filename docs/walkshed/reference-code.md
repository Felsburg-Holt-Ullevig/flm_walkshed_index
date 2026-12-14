# Walkshed engine: reference code

Purpose: Holds the JavaScript reference implementation of the walkshed engine and recorded outputs used as test expectations.
Status: Historical record
Read when: Porting or debugging a named function from the walkshed engine.
Skip when: Any other task.

Companion to [implementation-plan.md](implementation-plan.md). This file holds the
JavaScript reference implementation that the TypeScript port must reproduce, plus
recorded outputs used as test expectations. Agents implementing the plan have no
other copy of this code.

## How to use this file

- The reference is ES5 JavaScript that calls Turf through a global `turf`
  object. The port uses the individual `@turf/*` packages pinned at
  **7.5.1** (plan decision D6), imported by name:
  `import { union } from '@turf/union'`, and so on. GeoJSON types come from
  `geojson` (`@types/geojson`): `import type { Feature, Polygon } from 'geojson'`.
- Three Turf 7 functions take ONE FeatureCollection instead of two
  features. The code below is already written in the Turf 7 form:
  - `turf.union(turf.featureCollection([a, b]))` → `a ∪ b` (or `null`)
  - `turf.difference(turf.featureCollection([a, b]))` → `a − b` (or `null`)
  - `turf.intersect(turf.featureCollection([a, b]))` → `a ∩ b` (or `null`)

  `featureCollection` comes from `@turf/helpers`. Every other Turf call
  (`area`, `buffer`, `simplify`, `polygonSmooth`, `pointGrid`, `isobands`,
  `rewind`) keeps the arguments shown.
- `@turf/area` 7.x measures with an Earth radius of 6,371,008.8 m. Areas
  are therefore about 0.22 % smaller than an older Turf that used
  6,378,137 m would report for the same polygon. Hole filling (10 acres) and
  the speck limit (0.5 acre) are measured the same way.
- Keep every constant, every comparison (`<` vs `<=`), and the order of
  arithmetic operations. The recorded expectations in section R18 were
  produced by this exact code; a faithful port reproduces them.
- Module-level variables in the reference (`_graph`, `_segmentIndex`, ...)
  become fields of explicit objects in the port. Nothing in the port may be a
  module-level mutable singleton except where a task card says so.
- Code shown as "not ported" documents behavior that the FLM application
  deliberately leaves out.
- Comments in the port explain why, not what, and never name another
  application.

## R1. Units and constants

```js
var KM_PER_MILE = 1.609344;      // international mile
var FT_TO_KM = 0.0003048;        // international foot
var M2_PER_ACRE = 4046.86;

// Graph weights, budgets, snap and shape distances are all kilometres.
// budgetKm = walkSpeedMph * KM_PER_MILE * minutes / 60
// FLM product rule (decision 0011): origin snap limit 500 ft = 0.1524 km
// (the reference used 0.5 km; see R4).

// Shape settings (hidden in FLM; see plan D10):
var WALK_SHAPE_DEFAULT = { holeAcres: 10, gridFt: 80, offStreetFt: 330 };
// Engine form: offStreetKm = roundKm = 330 * FT_TO_KM = 0.100584
//              gridKm = 80 * FT_TO_KM = 0.024384
function walkShapeFor(ws) {
  var offKm = (+ws.offStreetFt || 330) * 0.0003048;
  return { holeAcres: (ws.holeAcres != null ? +ws.holeAcres : 10) || 0,
           roundKm: offKm, gridKm: (+ws.gridFt || 80) * 0.0003048, offStreetKm: offKm };
}
```

## R2. Distance between two positions (Turf `distance`, kilometres)

Graph edge weights and the temporary origin edges use this. The port
implements it directly (no Turf import in the graph code) with the identical
formula so weights match bit for bit.

```js
// Turf: degreesToRadians(d) = ((d % 360) * Math.PI) / 180
// earthRadius = 6371008.8 metres; kilometres factor = earthRadius / 1000
function distanceKm(from, to) {           // from, to: [lng, lat]
  var dLat = degreesToRadians(to[1] - from[1]);
  var dLon = degreesToRadians(to[0] - from[0]);
  var lat1 = degreesToRadians(from[1]);
  var lat2 = degreesToRadians(to[1]);
  var a = Math.pow(Math.sin(dLat / 2), 2) +
          Math.pow(Math.sin(dLon / 2), 2) * Math.cos(lat1) * Math.cos(lat2);
  return 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * (6371008.8 / 1000);
}
```

Recorded values (`@turf/distance` 7.5.1, `toFixed(12)`; older Turf gives
the same digits):

| from | to | km |
|---|---|---|
| [-104.99, 39.75] | [-104.9888, 39.75] | 0.102589715044 |
| [-104.99, 39.75] | [-104.99, 39.7509] | 0.100075572210 |
| [-105, 40] | [-104, 41] | 139.688827493027 |

## R3. Graph construction

Every line in the street layer is walkable (plan D8). The reference also
carried vehicle-routing flags (`pedBlocked`, `carBlocked`), user exclusions and
connector overlays; none of those are ported. Nodes are joined where
coordinates agree to six decimals.

```js
// 6-decimal key; two line ends join when their keys are equal.
function nodeKey(coord) {
  return coord[0].toFixed(6) + "," + coord[1].toFixed(6);
}
function keyToCoord(key) {
  var parts = key.split(",");
  return [parseFloat(parts[0]), parseFloat(parts[1])];
}

// Bidirectional edge.
function addGraphEdge(graph, fromKey, toKey, weight, coordPair, hwy) {
  hwy = hwy || "";
  if (!graph.has(fromKey)) graph.set(fromKey, []);
  graph.get(fromKey).push({ node: toKey, weight: weight, coords: coordPair, hwy: hwy });
  if (!graph.has(toKey)) graph.set(toKey, []);
  graph.get(toKey).push({ node: fromKey, weight: weight, coords: coordPair.slice().reverse(), hwy: hwy });
}

// geojson: FeatureCollection of LineString / MultiLineString features whose
// properties come from R12 toRoadGeoJSON ({highway, name, sidewalk, footway, wayId, fsId}).
function buildGraph(geojson) {
  var graph = new Map();
  var segments = [];
  var features = geojson.features || [];
  var minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;

  for (var i = 0; i < features.length; i++) {
    var f = features[i];
    var geom = f.geometry;
    if (!geom) continue;
    var props = f.properties || {};
    var hwy = props.highway || "";
    var name = props.name || "";
    var wayId = props.wayId != null ? props.wayId : null;

    var coordArrays = [];
    if (geom.type === "LineString" && geom.coordinates && geom.coordinates.length >= 2) {
      coordArrays.push(geom.coordinates);
    } else if (geom.type === "MultiLineString" && geom.coordinates) {
      for (var m = 0; m < geom.coordinates.length; m++) {
        if (geom.coordinates[m].length >= 2) coordArrays.push(geom.coordinates[m]);
      }
    }

    for (var a = 0; a < coordArrays.length; a++) {
      var coords = coordArrays[a];
      for (var j = 0; j < coords.length - 1; j++) {
        var c1 = coords[j];
        var c2 = coords[j + 1];
        var k1 = nodeKey(c1);
        var k2 = nodeKey(c2);
        var dist = distanceKm(c1, c2);                       // R2
        addGraphEdge(graph, k1, k2, dist, [c1, c2], hwy);
        segments.push({
          startKey: k1, endKey: k2, startCoord: c1, endCoord: c2,
          hwy: hwy, wayId: wayId, fsId: props.fsId, name: name
        });
        if (c1[0] < minLng) minLng = c1[0]; if (c1[0] > maxLng) maxLng = c1[0];
        if (c1[1] < minLat) minLat = c1[1]; if (c1[1] > maxLat) maxLat = c1[1];
        if (c2[0] < minLng) minLng = c2[0]; if (c2[0] > maxLng) maxLng = c2[0];
        if (c2[1] < minLat) minLat = c2[1]; if (c2[1] > maxLat) maxLat = c2[1];
      }
    }
  }

  _graph = graph;
  _segmentIndex = segments;
  _segGrid = buildSegGrid(segments, minLat, maxLat, minLng, maxLng);   // R4
  _nodeTier = buildNodeTierMap(_graph);                                 // R10
  _featureCount = features.length;
}
```

Port note: features must be sorted by `fsId` ascending before `buildGraph`
(plan D9), so segment order, and therefore snapping ties, never depends on
the order squares were downloaded.

## R4. Segment grid and origin snapping

```js
// ~0.5 km cells so the 3x3 neighbourhood of a cell covers the snap radius.
// Cell size must stay >= the snap limit. FLM keeps 0.5 km cells (its limit,
// 0.1524 km, is smaller, so the 3x3 query still covers it).
var _gridLatDeg = 0.5 / 110.574;
var _gridLngDeg = 0.5 / 111.32;   // recomputed per network from mid-latitude

function gridCellOf(lng, lat) {
  return [Math.floor(lng / _gridLngDeg), Math.floor(lat / _gridLatDeg)];
}
function gridKey(gx, gy) { return gx + "," + gy; }

function buildSegGrid(segments, minLat, maxLat, minLng, maxLng) {
  var grid = new Map();
  if (!segments.length) return grid;
  var midLat = (minLat + maxLat) / 2;
  _gridLatDeg = 0.5 / 110.574;
  _gridLngDeg = 0.5 / (111.32 * Math.cos(midLat * Math.PI / 180));
  for (var i = 0; i < segments.length; i++) {
    var seg = segments[i];
    var cellA = gridCellOf(seg.startCoord[0], seg.startCoord[1]);
    var cellB = gridCellOf(seg.endCoord[0], seg.endCoord[1]);
    var gxMin = Math.min(cellA[0], cellB[0]), gxMax = Math.max(cellA[0], cellB[0]);
    var gyMin = Math.min(cellA[1], cellB[1]), gyMax = Math.max(cellA[1], cellB[1]);
    for (var gx = gxMin; gx <= gxMax; gx++) {
      for (var gy = gyMin; gy <= gyMax; gy++) {
        var key = gridKey(gx, gy);
        var bucket = grid.get(key);
        if (!bucket) { bucket = []; grid.set(key, bucket); }
        bucket.push(i);
      }
    }
  }
  return grid;
}

// Nearest point on segment A-B to the query point in local km (equirectangular
// around the query point). The query point is the origin (0,0).
function nearestOnSegmentKm(queryLng, queryLat, kmPerDegLng, kmPerDegLat, aLng, aLat, bLng, bLat) {
  var ax = (aLng - queryLng) * kmPerDegLng, ay = (aLat - queryLat) * kmPerDegLat;
  var bx = (bLng - queryLng) * kmPerDegLng, by = (bLat - queryLat) * kmPerDegLat;
  var dx = bx - ax, dy = by - ay;
  var t;
  if (dx === 0 && dy === 0) {
    t = 0;
  } else {
    t = -(ax * dx + ay * dy) / (dx * dx + dy * dy);
    if (t < 0) t = 0; else if (t > 1) t = 1;
  }
  var nx = ax + t * dx, ny = ay + t * dy;
  return {
    distKm: Math.sqrt(nx * nx + ny * ny),
    lng: queryLng + nx / kmPerDegLng,
    lat: queryLat + ny / kmPerDegLat
  };
}

// Reference behaviour (walk mode; FLM has no blocked segments).
function snapToNetwork(lngLat) {
  if (!_segmentIndex || _segmentIndex.length === 0 || !_segGrid) return null;
  var queryLng = lngLat[0], queryLat = lngLat[1];
  var kmPerDegLat = 110.574;
  var kmPerDegLng = 111.32 * Math.cos(queryLat * Math.PI / 180);
  var cell = gridCellOf(queryLng, queryLat);
  var gx0 = cell[0], gy0 = cell[1];
  var seen = new Set();
  var bestDist = Infinity, bestSeg = null, bestLng = null, bestLat = null;

  for (var gx = gx0 - 1; gx <= gx0 + 1; gx++) {
    for (var gy = gy0 - 1; gy <= gy0 + 1; gy++) {
      var bucket = _segGrid.get(gridKey(gx, gy));
      if (!bucket) continue;
      for (var bi = 0; bi < bucket.length; bi++) {
        var idx = bucket[bi];
        if (seen.has(idx)) continue;
        seen.add(idx);
        var seg = _segmentIndex[idx];
        var np = nearestOnSegmentKm(queryLng, queryLat, kmPerDegLng, kmPerDegLat,
          seg.startCoord[0], seg.startCoord[1], seg.endCoord[0], seg.endCoord[1]);
        if (np.distKm < bestDist) {           // FLM changes this comparison, see below
          bestDist = np.distKm; bestSeg = seg; bestLng = np.lng; bestLat = np.lat;
        }
      }
    }
  }
  if (!bestSeg || bestDist > SNAP_MAX_KM) return null;
  var snappedCoord = [bestLng, bestLat];
  return {
    coord: snappedCoord,
    key: nodeKey(snappedCoord),
    segStartKey: bestSeg.startKey, segEndKey: bestSeg.endKey,
    segStartCoord: bestSeg.startCoord, segEndCoord: bestSeg.endCoord,
    dist: bestDist
  };
}
```

**FLM changes (decision 0011), required in the port:**

1. `SNAP_MAX_KM = 0.1524` (500 international feet). The limit is inclusive:
   `dist > 0.1524` rejects, `dist === 0.1524` accepts.
2. Candidate order: a candidate replaces the best when
   `d < bestDist`, or `d === bestDist && lat > bestLat` (northernmost snap
   point wins an exact tie), or `d === bestDist && lat === bestLat &&
   segmentIndex < bestIndex` (stable fallback). Visit order must not matter.
3. The result also carries `segmentIndex` and `fsId` of the chosen segment,
   for the debug report.
4. A null result means "no walkable street within 500 ft"; the location is
   rejected with that reason and other locations continue.

## R5. Priority queue and flood

```js
function MinHeap() { this.data = []; }
MinHeap.prototype.push = function (item) {
  this.data.push(item);
  this._bubbleUp(this.data.length - 1);
};
MinHeap.prototype.pop = function () {
  var top = this.data[0];
  var last = this.data.pop();
  if (this.data.length > 0) { this.data[0] = last; this._sinkDown(0); }
  return top;
};
MinHeap.prototype.size = function () { return this.data.length; };
MinHeap.prototype._bubbleUp = function (i) {
  while (i > 0) {
    var parent = (i - 1) >> 1;
    if (this.data[i].dist < this.data[parent].dist) {
      var tmp = this.data[i]; this.data[i] = this.data[parent]; this.data[parent] = tmp;
      i = parent;
    } else break;
  }
};
MinHeap.prototype._sinkDown = function (i) {
  var n = this.data.length;
  while (true) {
    var left = 2 * i + 1, right = 2 * i + 2, smallest = i;
    if (left < n && this.data[left].dist < this.data[smallest].dist) smallest = left;
    if (right < n && this.data[right].dist < this.data[smallest].dist) smallest = right;
    if (smallest === i) break;
    var tmp = this.data[i]; this.data[i] = this.data[smallest]; this.data[smallest] = tmp;
    i = smallest;
  }
};

// Budget-limited Dijkstra from one or more seeds. penaltyKm: optional
// { major, minor } added on arrival at a crossing-tier node (R10) BEFORE the
// budget check. Returns Map<nodeKey, distKm>.
function floodFromSeeds(seeds, budgetKm, penaltyKm) {
  var dist = new Map();
  var heap = new MinHeap();
  for (var s = 0; s < seeds.length; s++) {
    var sd = seeds[s];
    if (!(sd.dist <= budgetKm) || sd.dist >= (dist.has(sd.key) ? dist.get(sd.key) : Infinity)) continue;
    dist.set(sd.key, sd.dist);
    heap.push({ node: sd.key, dist: sd.dist });
  }
  while (heap.size() > 0) {
    var current = heap.pop();
    if (current.dist > (dist.get(current.node) || Infinity)) continue; // stale entry
    var neighbors = _graph.get(current.node);
    if (!neighbors) continue;
    for (var i = 0; i < neighbors.length; i++) {
      var nb = neighbors[i];
      var newDist = current.dist + nb.weight;
      if (penaltyKm) {
        var tier = _nodeTier.get(nb.node);
        if (tier) newDist += (tier === "major" ? penaltyKm.major : penaltyKm.minor);
      }
      if (newDist > budgetKm) continue;
      var known = dist.has(nb.node) ? dist.get(nb.node) : Infinity;
      if (newDist < known) {
        dist.set(nb.node, newDist);
        heap.push({ node: nb.node, dist: newDist });
      }
    }
  }
  return dist;
}
```

Port note: the reference's single-origin path read a settled distance with
`dist.get(k) || Infinity`, which treats a node settled at exactly 0 as
unsettled. The port uses the `has()` form shown above everywhere. On the
synthetic network in R18 both forms give identical results.

## R6. Connecting the origin and running the flood

The origin is joined to the graph by a temporary node at the snap point, with
two edges to the snapped segment's ends. Injection, flood and cleanup happen
in one synchronous call; nothing may run in between. No connection distance
is charged: the flood starts at the snap point with distance 0
(decision 0011).

```js
function runWalkFlood(lngLat, budgetKm, opts) {
  if (!_graph || !(budgetKm > 0)) return null;
  var t0 = now();
  var snap = snapToNetwork(lngLat);
  var tSnap = now();
  if (!snap) return null;

  var tempEdges = [];
  function injectSnapNode(s) {
    var k = s.key;
    if (_graph.has(k)) return; // the snap point is already a real node
    _graph.set(k, []);
    var d1 = distanceKm(s.coord, s.segStartCoord);
    var d2 = distanceKm(s.coord, s.segEndCoord);
    _graph.get(k).push({ node: s.segStartKey, weight: d1, coords: [s.coord, s.segStartCoord] });
    _graph.get(k).push({ node: s.segEndKey, weight: d2, coords: [s.coord, s.segEndCoord] });
    if (_graph.has(s.segStartKey)) {
      _graph.get(s.segStartKey).push({ node: k, weight: d1, coords: [s.segStartCoord, s.coord] });
      tempEdges.push({ mapKey: s.segStartKey, node: k });
    }
    if (_graph.has(s.segEndKey)) {
      _graph.get(s.segEndKey).push({ node: k, weight: d2, coords: [s.segEndCoord, s.coord] });
      tempEdges.push({ mapKey: s.segEndKey, node: k });
    }
    tempEdges.push({ mapKey: k, isNew: true });
  }
  function cleanupTempNodes() {
    for (var i = 0; i < tempEdges.length; i++) {
      var te = tempEdges[i];
      if (te.isNew) {
        _graph.delete(te.mapKey);
      } else {
        var edges = _graph.get(te.mapKey);
        if (edges) {
          for (var j = edges.length - 1; j >= 0; j--) {
            if (edges[j].node === te.node) { edges.splice(j, 1); break; }
          }
        }
      }
    }
  }

  var distMap;
  try {
    injectSnapNode(snap);
    distMap = floodFromSeeds([{ key: snap.key, dist: 0 }], budgetKm, opts && opts.crossingPenaltyKm);
  } finally {
    cleanupTempNodes();
  }
  var t1 = now();
  return { distMap: distMap, snap: snap,
           computeMs: Math.round(t1 - t0), snapMs: Math.round(tSnap - t0), floodMs: Math.round(t1 - tSnap) };
}
```

`now()` is injected by the caller in the port (domain code has no
`performance` global; see plan T3.6).

## R7. Contour samples

```js
// Every reached node is a sample; segments with a reached end get a sample
// every stepKm, cost min(cA + t, cB + (L - t)) * perKm. partialEdges true also
// samples segments with only ONE end reached (the walk partway down the last
// block). Samples above maxCost are dropped.
function contourSamples(costs, maxCost, stepKm, costPerKm, partialEdges) {
  var out = [];
  if (!_segmentIndex || !costs) return out;
  var get = function (k) { var v = costs.get(k); return (v == null) ? Infinity : v; };
  costs.forEach(function (v, k) {
    if (v <= maxCost) { var c = keyToCoord(k); out.push([c[0], c[1], v]); }
  });
  var step = stepKm > 0 ? stepKm : 0.025;
  var perKm = costPerKm > 0 ? costPerKm : 1;
  for (var i = 0; i < _segmentIndex.length; i++) {
    var seg = _segmentIndex[i];
    var cA = get(seg.startKey), cB = get(seg.endKey);
    if (cA === Infinity && cB === Infinity) continue;
    if (!partialEdges && (cA === Infinity || cB === Infinity)) continue;
    var a = seg.startCoord, b = seg.endCoord;
    var kx = 111.32 * Math.cos(a[1] * Math.PI / 180), ky = 110.574;
    var L = Math.sqrt(Math.pow((b[0] - a[0]) * kx, 2) + Math.pow((b[1] - a[1]) * ky, 2));
    var n = Math.ceil(L / step);
    for (var q = 1; q < n; q++) {
      var t = L * q / n;
      var cost = Math.min(cA + t * perKm, cB + (L - t) * perKm);
      if (cost <= maxCost) out.push([a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n, cost]);
    }
  }
  return out;
}
```

Note: the snap node's key is in `distMap` even after the temporary node is
removed from the graph, so it becomes a sample through `keyToCoord`.

## R8. One walkshed

```js
// options: { shape (R1 engine form), budgetsKm (ascending), crossingPenaltyKm }
function computeWalkshed(lngLat, budgetKm, options) {
  options = options || {};
  var flood = runWalkFlood(lngLat, budgetKm, options);
  if (!flood) return null;
  var distMap = flood.distMap;
  var snap = flood.snap;

  // Reachable streets: both ends settled within the budget.
  var segFeatures = [];
  for (var si = 0; si < _segmentIndex.length; si++) {
    var seg = _segmentIndex[si];
    if (distMap.has(seg.startKey) && distMap.has(seg.endKey)) {
      segFeatures.push(lineString([seg.startCoord, seg.endCoord]));
    }
  }
  // Stubs from the snap point to its segment ends, so the streets tie back to the origin.
  if (distMap.has(snap.segStartKey)) segFeatures.push(lineString([snap.coord, snap.segStartCoord]));
  if (distMap.has(snap.segEndKey)) segFeatures.push(lineString([snap.coord, snap.segEndCoord]));

  var shape = options.shape;
  var tc0 = now();
  var cBudgets = (options.budgetsKm && options.budgetsKm.length) ? options.budgetsKm.slice() : [];
  if (cBudgets.indexOf(budgetKm) === -1) cBudgets.push(budgetKm);
  var bandByBudget = {}, gridKmUsed = null, gridKmPlanned = null;
  // 1.25 km is the fixed reference distance for grid scaling (15 min at 3.1 mph).
  // Keep 1.25 exactly; do not recompute it from the FLM walking speed.
  var cGridKm = WalkShape.scaledGridKm(shape.gridKm, Math.max.apply(null, cBudgets) / 1.25);
  var cRes = WalkShape.contour(
    contourSamples(distMap, budgetKm, cGridKm * WalkShape.SAMPLE_STEP_CELLS, 1, true), cBudgets,
    { gridKm: cGridKm, offStreetKm: shape.offStreetKm, costPerKm: 1,
      holeAcres: shape.holeAcres, roundKm: shape.roundKm });
  cBudgets.forEach(function (b, k) { bandByBudget[b] = cRes.bands[k]; });
  gridKmUsed = cRes.gridKmUsed;
  gridKmPlanned = cRes.gridKmPlanned;
  var shapeMs = Math.round(now() - tc0);

  var result = {
    polygon: bandByBudget[budgetKm] || null,
    reachableSegments: featureCollection(segFeatures),
    reachableCount: distMap.size,
    snap: snap,
    computeMs: flood.computeMs, snapMs: flood.snapMs, floodMs: flood.floodMs,
    gridKmUsed: gridKmUsed, gridKmPlanned: gridKmPlanned, shapeMs: shapeMs
  };
  if (options.budgetsKm && options.budgetsKm.length) {
    var polygons = [];
    for (var bi = 0; bi < options.budgetsKm.length; bi++) {
      var b = options.budgetsKm[bi];
      var nodeCount = 0;
      distMap.forEach(function (d) { if (d <= b) nodeCount++; });
      polygons.push({ budgetKm: b, polygon: bandByBudget[b] || null, nodeCount: nodeCount });
    }
    result.polygons = polygons;
  }
  return result;
}
```

Caller rule from the reference: if the SMALLEST band's polygon is null, the
location failed with "no reachable area (sparse or disconnected network)".

FLM differences (plan D11): reachable streets are those with both ends at
`<= streetsBudgetKm` (the displayed budget) rather than merely present in
`distMap`; with a single budget this is the same set. Grid scaling uses the
largest computed budget, so enabling hidden budgets later will slightly change
the displayed band's outline (R18 cases A and B show this).

## R9. Boundary shape (contour tracing and cleanup)

Port this file whole into the shape module. Turf calls map to named imports
from `@turf/*@7.5.1`: `area`, `simplify`, `buffer`, `polygonSmooth`
(`@turf/polygon-smooth`), `pointGrid` (`@turf/point-grid`), `isobands`,
`union`, `rewind`, `intersect`, `featureCollection` (`@turf/helpers`).
`buffer` may return `undefined` in 7.x when nothing remains; the `step()`
guard below already treats a non-polygon result as a failed step.

```js
var M2_PER_ACRE = 4046.86;

function isAreal(f) {
  return !!(f && f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon") &&
    f.geometry.coordinates && f.geometry.coordinates.length);
}
function ringArea(ring) {
  return turf.area({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } });
}
function withProps(geom, src) {
  return { type: "Feature", properties: (src && src.properties) || {}, geometry: geom };
}

// Drops every interior ring smaller than holeAcres. holeAcres <= 0 / non-numeric
// keeps everything. Returns a new Feature; never mutates the input.
function fillHoles(feature, holeAcres) {
  if (!isAreal(feature) || !(holeAcres > 0)) return feature;
  var limit = holeAcres * M2_PER_ACRE;
  function keep(poly) {
    var out = [poly[0]];
    for (var i = 1; i < poly.length; i++) {
      var a;
      try { a = ringArea(poly[i]); } catch (e) { a = Infinity; }
      if (a >= limit) out.push(poly[i]);
    }
    return out;
  }
  var g = feature.geometry;
  var geom = (g.type === "Polygon")
    ? { type: "Polygon", coordinates: keep(g.coordinates) }
    : { type: "MultiPolygon", coordinates: g.coordinates.map(keep) };
  return withProps(geom, feature);
}

// Adds vertices along every edge longer than maxSegKm. Chaikin smoothing cuts
// each corner by a quarter of its adjacent edges; capping edge length first
// confines the rounding (an un-densified rectangle lost ~16% of its area).
function densify(feature, maxSegKm) {
  var kmLat = 110.574;
  function ring(r) {
    var out = [];
    for (var i = 0; i < r.length - 1; i++) {
      var a = r[i], b = r[i + 1];
      out.push(a);
      var kmLng = 111.32 * Math.cos(a[1] * Math.PI / 180);
      var len = Math.sqrt(Math.pow((b[0] - a[0]) * kmLng, 2) + Math.pow((b[1] - a[1]) * kmLat, 2));
      var n = Math.ceil(len / maxSegKm);
      for (var k = 1; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    out.push(r[r.length - 1]);
    return out;
  }
  var g = feature.geometry;
  var geom = (g.type === "Polygon")
    ? { type: "Polygon", coordinates: g.coordinates.map(ring) }
    : { type: "MultiPolygon", coordinates: g.coordinates.map(function (p) { return p.map(ring); }) };
  return withProps(geom, feature);
}

var KM_PER_DEG = 111.32;          // simplify tolerance is in degrees
var COARSE_ROUND_KM = 0.09;       // ~300 ft: the default 330 ft rounding is above this

// True when any two non-adjacent ring edges cross or touch. Grid-bucketed so
// only edges sharing a cell are compared. Pure arithmetic on lng/lat.
function selfIntersects(feature) {
  var g = feature && feature.geometry;
  if (!g) return false;
  var polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  var segs = []; // [ax, ay, bx, by, ringId, idxInRing, ringLen]
  var ringId = 0, totalLen = 0;
  polys.forEach(function (poly) {
    poly.forEach(function (ring) {
      var n = ring.length - 1; // closed ring: last == first
      for (var i = 0; i < n; i++) {
        var a = ring[i], b = ring[i + 1];
        segs.push([a[0], a[1], b[0], b[1], ringId, i, n]);
        totalLen += Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
      }
      ringId++;
    });
  });
  if (segs.length < 4) return false;
  var cell = Math.max(totalLen / segs.length, 1e-9);
  var H = new Map();
  for (var s = 0; s < segs.length; s++) {
    var q = segs[s];
    var x0 = Math.floor(Math.min(q[0], q[2]) / cell), x1 = Math.floor(Math.max(q[0], q[2]) / cell);
    var y0 = Math.floor(Math.min(q[1], q[3]) / cell), y1 = Math.floor(Math.max(q[1], q[3]) / cell);
    for (var x = x0; x <= x1; x++) {
      for (var y = y0; y <= y1; y++) {
        var k = x + ":" + y, arr = H.get(k);
        if (!arr) H.set(k, arr = []);
        arr.push(s);
      }
    }
  }
  var seen = new Set();
  var found = false;
  H.forEach(function (arr) {
    if (found) return;
    for (var i = 0; i < arr.length && !found; i++) {
      for (var j = i + 1; j < arr.length; j++) {
        var a = segs[arr[i]], b = segs[arr[j]];
        if (a[4] === b[4]) {
          var d = Math.abs(a[5] - b[5]);
          if (d === 1 || d === a[6] - 1) continue; // neighbours share a vertex by design
        }
        var pk = arr[i] < arr[j] ? arr[i] * 1e7 + arr[j] : arr[j] * 1e7 + arr[i];
        if (seen.has(pk)) continue;
        seen.add(pk);
        if (segmentsTouch(a, b)) { found = true; break; }
      }
    }
  });
  return found;
}
function orient(ax, ay, bx, by, cx, cy) {
  var v = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}
function onSeg(ax, ay, bx, by, cx, cy) {
  return Math.min(ax, bx) <= cx && cx <= Math.max(ax, bx) && Math.min(ay, by) <= cy && cy <= Math.max(ay, by);
}
function segmentsTouch(p, q) {
  var o1 = orient(p[0], p[1], p[2], p[3], q[0], q[1]), o2 = orient(p[0], p[1], p[2], p[3], q[2], q[3]);
  var o3 = orient(q[0], q[1], q[2], q[3], p[0], p[1]), o4 = orient(q[0], q[1], q[2], q[3], p[2], p[3]);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSeg(p[0], p[1], p[2], p[3], q[0], q[1])) return true;
  if (o2 === 0 && onSeg(p[0], p[1], p[2], p[3], q[2], q[3])) return true;
  if (o3 === 0 && onSeg(q[0], q[1], q[2], q[3], p[0], p[1])) return true;
  if (o4 === 0 && onSeg(q[0], q[1], q[2], q[3], p[2], p[3])) return true;
  return false;
}

// refine(polygonFeature, { holeAcres, roundKm }): fill holes, close (buffer out
// then in), simplify (~3 m), Chaikin smooth, validate (self-intersection falls
// back to the simplified shape), fill holes again. A throw or an invalid/empty
// result in any step keeps the previous step's output.
function refine(feature, opts) {
  if (!isAreal(feature)) return feature;
  opts = opts || {};
  var holeAcres = opts.holeAcres, roundKm = opts.roundKm;
  function step(cur, fn) {
    try {
      var next = fn(cur);
      return isAreal(next) ? next : cur;
    } catch (e) { return cur; }
  }
  var p = step(feature, function (c) { return fillHoles(c, holeAcres); });
  if (roundKm > 0) {
    // Large roundings erase anything finer than ~1/3 of the radius, so thin the
    // outline to a tenth of it first and draw buffer arcs coarsely (buffer cost
    // grows with vertex count). Small roundings keep the exact path.
    var coarse = roundKm >= COARSE_ROUND_KM;
    p = step(p, function (c) {
      var src = coarse ? turf.simplify(c, { tolerance: roundKm * 0.1 / KM_PER_DEG, highQuality: false }) : c;
      var bopts = coarse ? { units: "kilometers", steps: 4 } : { units: "kilometers" };
      var grown = turf.buffer(src, roundKm, bopts);
      return turf.buffer(grown, -roundKm, bopts);
    });
  }
  p = step(p, function (c) { return turf.simplify(c, { tolerance: 0.00003, highQuality: false }); });
  var simplified = p;
  p = step(p, function (c) {
    var dense = densify(c, Math.max(roundKm * 1.5, 0.02));
    var sm = turf.polygonSmooth(dense, { iterations: 2 }); // returns a FeatureCollection
    return sm && sm.features && sm.features[0];
  });
  if (p !== simplified) {
    var bad = false;
    try { bad = selfIntersects(p); } catch (e) { bad = true; }
    if (bad) p = simplified;
  }
  p = step(p, function (c) { return fillHoles(c, holeAcres); });
  p.properties = Object.assign({}, feature.properties || {}, p.properties || {});
  return p;
}

var MAX_CELLS = 250000;
var SPECK_M2 = 0.5 * M2_PER_ACRE;

// contour(samples, budgets, opts) -> { bands: [Feature|null] (one per budget,
//   same order), gridKmUsed, gridKmPlanned }
//   samples: [[lng, lat, cost], ...], cost in the SAME unit as budgets
//   opts: { gridKm, offStreetKm, costPerKm, holeAcres, roundKm }
// A grid point's cost is the cheapest sample within offStreetKm plus the
// straight-line walk to it; anything farther from every sample is unreachable,
// so disjoint clusters stay disjoint. The grid coarsens rather than exceed
// MAX_CELLS. Each band is cleaned with refine, then clipped to the next larger
// band so bands stay nested.
function contour(samples, budgets, opts) {
  opts = opts || {};
  var out = { bands: budgets.map(function () { return null; }), gridKmUsed: opts.gridKm, gridKmPlanned: opts.gridKm };
  if (!samples || !samples.length || !budgets.length) return out;
  var gridKm = opts.gridKm > 0 ? opts.gridKm : 0.025;
  var reach = opts.offStreetKm > 0 ? opts.offStreetKm : 0.1;
  var perKm = opts.costPerKm > 0 ? opts.costPerKm : 1;
  var maxB = Math.max.apply(null, budgets);

  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (var i = 0; i < samples.length; i++) {
    var s = samples[i];
    if (s[0] < minX) minX = s[0]; if (s[0] > maxX) maxX = s[0];
    if (s[1] < minY) minY = s[1]; if (s[1] > maxY) maxY = s[1];
  }
  var kx = 111.32 * Math.cos(((minY + maxY) / 2) * Math.PI / 180), ky = 110.574;
  function bboxFor(g) {
    var pad = reach + 2 * g;
    return [minX - pad / kx, minY - pad / ky, maxX + pad / kx, maxY + pad / ky];
  }
  var bbox = bboxFor(gridKm);
  while (((bbox[2] - bbox[0]) * kx / gridKm) * ((bbox[3] - bbox[1]) * ky / gridKm) > MAX_CELLS) {
    gridKm *= 1.25;
    bbox = bboxFor(gridKm);
  }
  out.gridKmUsed = gridKm;

  // Hash samples into reach-sized cells so each grid point checks a 3x3 block.
  var H = new Map();
  for (var j = 0; j < samples.length; j++) {
    var sm = samples[j];
    var hk = Math.floor((sm[0] - bbox[0]) * kx / reach) + ":" + Math.floor((sm[1] - bbox[1]) * ky / reach);
    var arr = H.get(hk);
    if (!arr) H.set(hk, arr = []);
    arr.push(sm);
  }

  // pointGrid's own ordering is what isobands expects.
  var grid = turf.pointGrid(bbox, gridKm, { units: "kilometers" });
  var FAR = maxB * 10;
  var feats = grid.features;
  for (var g = 0; g < feats.length; g++) {
    var p = feats[g].geometry.coordinates;
    var gx = Math.floor((p[0] - bbox[0]) * kx / reach), gy = Math.floor((p[1] - bbox[1]) * ky / reach);
    var best = FAR;
    for (var dx = -1; dx <= 1; dx++) {
      for (var dy = -1; dy <= 1; dy++) {
        var cell = H.get((gx + dx) + ":" + (gy + dy));
        if (!cell) continue;
        for (var c = 0; c < cell.length; c++) {
          var q = cell[c];
          var ex = (q[0] - p[0]) * kx, ey = (q[1] - p[1]) * ky;
          var e = Math.sqrt(ex * ex + ey * ey);
          if (e > reach) continue;
          var t = q[2] + e * perKm;
          if (t < best) best = t;
        }
      }
    }
    feats[g].properties.t = best;
  }

  // ONE isobands pass for every budget: one annulus per interval
  // ([-1,b1], [b1,b2], ...); each band is the running union of those.
  var sortedB = budgets.slice().sort(function (a, b) { return a - b; });
  var cumulative = {};
  try {
    var bandsFc = turf.isobands(grid, [-1].concat(sortedB), { zProperty: "t" });
    var running = null;
    sortedB.forEach(function (b, k) {
      var piece = bandsFc && bandsFc.features && bandsFc.features[k];
      if (isAreal(piece)) {
        if (!running) running = piece;
        else {
          try { running = turf.union(turf.featureCollection([running, piece])) || running; }
          catch (e) { /* keep the smaller band rather than lose it */ }
        }
      }
      cumulative[b] = running;
    });
  } catch (e) { /* every band stays null */ }

  var raw = budgets.map(function (b) {
    try {
      var f0 = cumulative[b];
      if (!isAreal(f0)) return null;
      // Drop specks, merge into one (Multi)Polygon, fix ring winding.
      var polys = (f0.geometry.type === "Polygon") ? [f0.geometry.coordinates] : f0.geometry.coordinates;
      polys = polys.filter(function (pp) {
        try { return ringArea(pp[0]) >= SPECK_M2; } catch (e) { return false; }
      });
      if (!polys.length) return null;
      var geom = polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys };
      return turf.rewind({ type: "Feature", properties: {}, geometry: geom });
    } catch (e) { return null; }
  });

  var cleaned = raw.map(function (f) {
    return f ? refine(f, { holeAcres: opts.holeAcres, roundKm: opts.roundKm }) : null;
  });

  // Nesting: clip each band to the smallest larger band that exists.
  var order = budgets.map(function (b, k) { return k; }).sort(function (a, b) { return budgets[a] - budgets[b]; });
  for (var oi = order.length - 2; oi >= 0; oi--) {
    var inner = cleaned[order[oi]], outer = null;
    for (var oj = oi + 1; oj < order.length && !outer; oj++) outer = cleaned[order[oj]];
    if (!inner || !outer) continue;
    try {
      var clipped = turf.intersect(turf.featureCollection([inner, outer]));
      if (isAreal(clipped)) cleaned[order[oi]] = clipped;
    } catch (e) { /* keep the unclipped band */ }
  }
  out.bands = cleaned;
  return out;
}

// Grid spacing grows with the square root of the walk size: ratio 1 keeps the
// set grid, 2 gives ~1.4x, 4 gives 2x. ratio = largest budget km / 1.25.
function scaledGridKm(gridKm, ratio) {
  return gridKm * Math.max(1, Math.sqrt(ratio > 0 ? ratio : 1));
}

// Street samples every 2 grid cells: each sample already reaches offStreetKm
// in every direction, so denser samples only add lookups, not shape.
var SAMPLE_STEP_CELLS = 2;
```

## R10. Crossing cost (hidden; FLM values are 0 seconds)

```js
// primary/secondary (+ _link) are "major"; everything else, including
// tertiary, is "minor". Unknown or empty class is "minor".
var MAJOR_HWY = { primary: true, primary_link: true, secondary: true, secondary_link: true };
function roadTier(hwy) { return MAJOR_HWY[hwy || ""] ? "major" : "minor"; }

// Fewer than 3 edges at a node = shape point or dead end, not an intersection.
function nodeTier(hwyList) {
  if (!hwyList || hwyList.length < 3) return null;
  for (var i = 0; i < hwyList.length; i++) {
    if (roadTier(hwyList[i]) === "major") return "major";
  }
  return "minor";
}

// A fixed S-second delay consumes speedKmh * S / 3600 km.
function penaltyKm(tier, settings) {
  if (!tier) return 0;
  settings = settings || {};
  var speedKmh = settings.speedKmh || 0;
  var sec = tier === "major" ? settings.majorSec : settings.minorSec;
  if (!sec || !speedKmh) return 0;
  return speedKmh * sec / 3600;
}

// Built once per graph. A node's adjacency length = its incident segment count.
function buildNodeTierMap(graph) {
  var map = new Map();
  graph.forEach(function (edges, key) {
    var hwyList = edges.map(function (e) { return e.hwy || ""; });
    var tier = nodeTier(hwyList);
    if (tier) map.set(key, tier);
  });
  return map;
}
// Caller: crossingPenaltyKm = { major: penaltyKm("major", s), minor: penaltyKm("minor", s) }
// with s = { majorSec, minorSec, speedKmh }. Zero seconds must give results
// identical to passing no penalty (R18 case D).
```

The tier map must be built from the base graph only, before any temporary
origin node is injected.

## R11. Display preparation and paint

```js
// Union of a list of polygon features, folded one at a time; a failing union
// skips that polygon.
function foldAnalysisUnion(polys) {
  if (!polys || !polys.length) return null;
  var union = polys[0];
  for (var i = 1; i < polys.length; i++) {
    try { union = turf.union(turf.featureCollection([union, polys[i]])); } catch (e) { /* skip */ }
  }
  return union;
}

// Default fill: one ring per band per location. Largest band first; each band
// minus the next smaller one so the inner band stays solid. A failed or null
// difference falls back to the un-differenced polygon.
function ringFeatures(entries) {
  var out = [];
  entries.forEach(function (e) {
    if (!e || e.failed) return;
    var bands = e.bands;
    for (var bi = bands.length - 1; bi >= 0; bi--) {
      var band = bands[bi];
      if (!band.polygon) continue;
      var ringPoly = band.polygon;
      if (bi > 0 && bands[bi - 1].polygon) {
        try {
          var diffed = turf.difference(turf.featureCollection([ringPoly, bands[bi - 1].polygon]));
          if (diffed) ringPoly = diffed;
        } catch (err) { /* keep the un-differenced polygon */ }
      }
      out.push({ type: "Feature",
        properties: { locationId: e.locationId, minutes: band.minutes, bandIdx: bi },
        geometry: ringPoly.geometry });
    }
  });
  return out;
}

// Per-tier unions across every location: [{minutes, tierIdx, union}] ascending.
function buildTierUnions(entries) {
  var byMinutes = {};
  entries.forEach(function (e) {
    if (!e || e.failed) return;
    e.bands.forEach(function (band) {
      if (!band.polygon) return;
      (byMinutes[band.minutes] = byMinutes[band.minutes] || []).push(band.polygon);
    });
  });
  var tiers = Object.keys(byMinutes).map(Number).sort(function (a, b) { return a - b; });
  var out = [];
  tiers.forEach(function (minutes, tierIdx) {
    var tierUnion = foldAnalysisUnion(byMinutes[minutes]);
    if (tierUnion) out.push({ minutes: minutes, tierIdx: tierIdx, union: tierUnion });
  });
  return out;
}

// "Flatten overlaps" (hidden in FLM, constant false): one polygon per distinct
// minutes value, unioned across locations, minus the union of every smaller
// value, so the shortest walk wins where locations overlap.
function buildFlattenedFillFeatures(entries) {
  var features = [];
  var smallerUnion = null;
  buildTierUnions(entries).forEach(function (t) {
    var ringPoly = t.union;
    if (smallerUnion) {
      try {
        var diffed = turf.difference(turf.featureCollection([ringPoly, smallerUnion]));
        if (diffed) ringPoly = diffed;
      } catch (err) { /* keep the un-differenced tier union */ }
    }
    features.push({ type: "Feature", properties: { minutes: t.minutes, bandIdx: t.tierIdx }, geometry: ringPoly.geometry });
    smallerUnion = smallerUnion ? foldAnalysisUnion([smallerUnion, t.union]) : t.union;
  });
  return features;
}
```

Paint (FLM single-polygon default, plan D12):

```js
var BAND_COLORS = ["#1e40af", "#3b82f6", "#93c5fd"];  // by bandIdx; last is the fallback
// fill layer:  "fill-color": ["match", ["get", "bandIdx"], 0, "#1e40af", 1, "#3b82f6", "#93c5fd"],
//              "fill-opacity": 0.30
// reachable streets layer (line): "line-color": "#16a34a", "line-width": 1.5,
//              "line-opacity": 0.85, layout { "line-cap": "round", "line-join": "round" }
```

Not ported: band outlines, band fade, palette switching, the floating legend,
the previous-shape comparison overlay, area tables, study-area substitution.

## R12. FeatureServer layer: pure functions

Port whole (rename the preset to `pedestrian-network`; field names unchanged).

```js
var WAYID_BASE = 30000000000;
var DEFAULT_PRESET = "pedestrian-network";
var FALLBACK_MAX_RECORD_COUNT = 1000;
var PRESETS = {
  "pedestrian-network": {
    required: ["highway"],
    fields: {
      highway: "highway", name: "name", sidewalk: "sidewalk", footway: "footway",
      wayId: "way_id", fromNode: "from_node_id", toNode: "to_node_id"
    }
  }
};
var LAYER_ADDRESS_ERROR = "Enter a layer address ending in /FeatureServer/<number>";
var LAYER_ADDRESS = /^https?:\/\/[^\/]+(\/.*)?\/FeatureServer\/([0-9]+)\/?$/;

function hasOwn(o, key) { return Object.prototype.hasOwnProperty.call(o, key); }
function isObject(x) { return x !== null && typeof x === "object" && !Array.isArray(x); }
function isFiniteNumber(x) { return typeof x === "number" && isFinite(x); }
function isPositiveInteger(x) { return isFiniteNumber(x) && x > 0 && Math.floor(x) === x; }
function text(v) { return v === null || v === undefined ? "" : String(v); }
function isBbox(bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return false;
  for (var k = 0; k < 4; k++) { if (!isFiniteNumber(bbox[k])) return false; }
  return true;
}

// Accepts only a plain http(s) address ending in /FeatureServer/<layer>; the
// trailing slash is dropped so the base can always take "/query" directly.
function parseLayerUrl(url) {
  if (typeof url !== "string") return { ok: false, error: LAYER_ADDRESS_ERROR };
  var s = url.trim();
  var m = LAYER_ADDRESS.exec(s);
  if (!m || s.indexOf("?") !== -1 || s.indexOf("#") !== -1) return { ok: false, error: LAYER_ADDRESS_ERROR };
  var base = s.charAt(s.length - 1) === "/" ? s.slice(0, -1) : s;
  return { ok: true, base: base, layerId: Number(m[2]) };
}

function hasFieldNamed(fields, name) {
  for (var i = 0; i < fields.length; i++) {
    if (isObject(fields[i]) && fields[i].name === name) return true;
  }
  return false;
}
// The layer's own objectIdField wins when it names a real field; otherwise the
// OID-typed field. "" when neither exists.
function findObjectIdField(meta, fields) {
  if (typeof meta.objectIdField === "string" && meta.objectIdField !== "" &&
      hasFieldNamed(fields, meta.objectIdField)) return meta.objectIdField;
  for (var i = 0; i < fields.length; i++) {
    var f = fields[i];
    if (isObject(f) && f.type === "esriFieldTypeOID" && typeof f.name === "string" && f.name !== "") return f.name;
  }
  return "";
}

// First failure is returned. A server error body comes first because it has no field list.
function checkMetadata(meta, presetName) {
  if (!isObject(meta)) return { ok: false, error: "layer metadata is not a JSON object" };
  if (isObject(meta.error)) {
    var code = meta.error.code;
    var details = meta.error.details;
    return { ok: false, error: "server error " +
      (code !== null && code !== undefined ? code + " " : "") +
      (meta.error.message || "") +
      (Array.isArray(details) && details.length > 0 ? " (" + details.join("; ") + ")" : "") };
  }
  if (!hasOwn(PRESETS, presetName)) return { ok: false, error: "unknown field preset " + presetName };
  var preset = PRESETS[presetName];
  if (meta.geometryType !== "esriGeometryPolyline") {
    return { ok: false, error: "layer is not a line layer (geometryType " + text(meta.geometryType) + ")" };
  }
  if (!Array.isArray(meta.fields)) return { ok: false, error: "layer metadata has no field list" };
  var fields = meta.fields;
  var objectIdField = findObjectIdField(meta, fields);
  if (objectIdField === "") return { ok: false, error: "layer has no object ID field" };
  var required = preset.required;
  for (var r = 0; r < required.length; r++) {
    var needed = preset.fields[required[r]];
    if (!hasFieldNamed(fields, needed)) return { ok: false, error: "service lacks field \"" + needed + "\"" };
  }
  var mrc = meta.maxRecordCount;
  var outFields = [objectIdField];
  var missingOptional = [];
  var roles = Object.keys(preset.fields);
  for (var k = 0; k < roles.length; k++) {
    var role = roles[k];
    var name = preset.fields[role];
    if (hasFieldNamed(fields, name)) outFields.push(name);
    else if (required.indexOf(role) === -1) missingOptional.push(name);
  }
  return { ok: true, objectIdField: objectIdField,
    maxRecordCount: isPositiveInteger(mrc) ? mrc : FALLBACK_MAX_RECORD_COUNT,
    outFields: outFields, missingOptional: missingOptional };
}

// Parameter order is fixed; tests compare the whole string. Throws on bad input.
function pageUrl(base, bbox, offset, objectIdField, outFields, pageSize) {
  if (!isBbox(bbox)) throw new Error("Invalid bbox");
  if (typeof base !== "string" || base === "") throw new Error("Invalid layer address");
  if (!isPositiveInteger(pageSize)) throw new Error("Invalid page size");
  var off = offset === undefined || offset === null ? 0 : offset;
  var geometry = bbox.map(function (v) { return v.toFixed(6); }).join(",");
  var params = [
    ["where", "1=1"], ["geometry", geometry], ["geometryType", "esriGeometryEnvelope"],
    ["inSR", "4326"], ["spatialRel", "esriSpatialRelIntersects"], ["outFields", outFields.join(",")],
    ["outSR", "4326"], ["returnGeometry", "true"], ["returnZ", "false"], ["returnM", "false"],
    ["orderByFields", objectIdField], ["resultOffset", String(off)],
    ["resultRecordCount", String(pageSize)], ["f", "geojson"]
  ];
  var query = params.map(function (pair) { return pair[0] + "=" + encodeURIComponent(pair[1]); }).join("&");
  return base + "/query?" + query;
}

// The flag may be top-level or under properties; either means another page follows.
function hasMore(page) {
  if (!isObject(page)) return false;
  if (page.exceededTransferLimit === true) return true;
  return isObject(page.properties) && page.properties.exceededTransferLimit === true;
}

// "" when every position is valid, otherwise "malformed" or "range".
// nesting 0 = LineString positions, 1 = MultiLineString lines.
function coordinateProblem(coords, nesting) {
  if (!Array.isArray(coords)) return "malformed";
  var i;
  if (nesting > 0) {
    for (i = 0; i < coords.length; i++) {
      var inner = coordinateProblem(coords[i], nesting - 1);
      if (inner !== "") return inner;
    }
    return "";
  }
  for (i = 0; i < coords.length; i++) {
    var p = coords[i];
    if (!Array.isArray(p) || !isFiniteNumber(p[0]) || !isFiniteNumber(p[1])) return "malformed";
    if (Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) return "range";
  }
  return "";
}

// Page-wide checks in this order: all geometry types, then all coordinates,
// then all object ids. A failing page is never loaded.
function validatePage(page, objectIdField) {
  if (!isObject(page) || page.type !== "FeatureCollection") return { ok: false, error: "not a FeatureCollection" };
  if (!Array.isArray(page.features)) return { ok: false, error: "features is not an array" };
  var i;
  for (i = 0; i < page.features.length; i++) {
    var geom = isObject(page.features[i]) ? page.features[i].geometry : null;
    var gt = isObject(geom) ? geom.type : undefined;
    if (gt !== "LineString" && gt !== "MultiLineString") return { ok: false, error: "feature " + i + " has geometry type " + text(gt) };
  }
  for (i = 0; i < page.features.length; i++) {
    var g = page.features[i].geometry;
    var problem = coordinateProblem(g.coordinates, g.type === "MultiLineString" ? 1 : 0);
    if (problem === "range") return { ok: false, error: "feature " + i + " has a coordinate outside longitude/latitude range" };
    if (problem === "malformed") return { ok: false, error: "feature " + i + " has malformed coordinates" };
  }
  for (i = 0; i < page.features.length; i++) {
    var props = page.features[i].properties;
    if (!isObject(props) || !isFiniteNumber(props[objectIdField])) return { ok: false, error: "feature " + i + " has no " + objectIdField };
  }
  return { ok: true };
}

// Digit string or whole number in range becomes the id; else WAYID_BASE + object id.
function wayIdOf(v, oid) {
  if (typeof v === "string" && /^[0-9]{1,15}$/.test(v)) return Number(v);
  if (isFiniteNumber(v) && Math.floor(v) === v && v >= 0 && v <= 999999999999999) return v;
  return WAYID_BASE + oid;
}
// Rounded to 6 decimals so two ends of one junction that differ only in
// floating-point noise still match.
function positionKey(p) {
  if (!Array.isArray(p) || p.length !== 2 || !isFiniteNumber(p[0]) || !isFiniteNumber(p[1])) return null;
  return p[0].toFixed(6) + "," + p[1].toFixed(6);
}
function lineEnds(geom) {
  var c = geom.coordinates;
  if (!Array.isArray(c) || c.length === 0) return null;
  if (geom.type === "LineString") return { first: c[0], last: c[c.length - 1] };
  if (geom.type === "MultiLineString") {
    var lastPart = c[c.length - 1];
    return { first: Array.isArray(c[0]) ? c[0][0] : undefined,
             last: Array.isArray(lastPart) && lastPart.length > 0 ? lastPart[lastPart.length - 1] : undefined };
  }
  return null;
}
function addPair(table, id, partner) {
  var entry = table[id];
  if (entry === undefined) { entry = { n: 0, seen: Object.create(null) }; table[id] = entry; }
  if (entry.seen[partner] !== true) { entry.seen[partner] = true; entry.n++; }
}
function countShared(table) {
  var n = 0;
  for (var k in table) { if (table[k].n > 1) n++; }
  return n;
}

// Input: every page's features concatenated. Not-an-object, no geometry or
// properties object, or no numeric object id -> skipped. A repeated object id
// -> kept once, counted as a duplicate. The node check is a diagnostic only:
// a node id at two positions (splits) or two node ids at one position (merges)
// means from/to fields disagree with geometry.
function toRoadGeoJSON(features, presetName, objectIdField) {
  var out = [];
  var report = { features: 0, duplicates: 0, skipped: 0, nodeCheck: false, splits: 0, merges: 0 };
  if (!hasOwn(PRESETS, presetName) || !Array.isArray(features)) {
    return { geojson: { type: "FeatureCollection", features: out }, report: report };
  }
  var fields = PRESETS[presetName].fields;
  var seen = Object.create(null);
  var keysByNode = Object.create(null);
  var nodesByKey = Object.create(null);
  for (var i = 0; i < features.length; i++) {
    var f = features[i];
    if (!isObject(f) || !isObject(f.geometry) || !isObject(f.properties) ||
        !isFiniteNumber(f.properties[objectIdField])) { report.skipped++; continue; }
    var p = f.properties;
    var oid = p[objectIdField];
    var idKey = String(oid);
    if (seen[idKey] === true) { report.duplicates++; continue; }
    seen[idKey] = true;
    var fromId = text(p[fields.fromNode]);
    var toId = text(p[fields.toNode]);
    out.push({ type: "Feature", geometry: f.geometry, properties: {
      highway: text(p[fields.highway]),
      name: text(p[fields.name]),
      sidewalk: text(p[fields.sidewalk]),
      footway: text(p[fields.footway]),
      wayId: wayIdOf(p[fields.wayId], oid),
      fsId: oid } });
    report.features++;
    if (fromId !== "") report.nodeCheck = true;
    var ends = lineEnds(f.geometry);
    if (ends) {
      var firstKey = positionKey(ends.first);
      var lastKey = positionKey(ends.last);
      if (fromId !== "" && firstKey !== null) { addPair(keysByNode, fromId, firstKey); addPair(nodesByKey, firstKey, fromId); }
      if (toId !== "" && lastKey !== null) { addPair(keysByNode, toId, lastKey); addPair(nodesByKey, lastKey, toId); }
    }
  }
  report.splits = countShared(keysByNode);
  report.merges = countShared(nodesByKey);
  return { geojson: { type: "FeatureCollection", features: out }, report: report };
}
```

Port note: the reference also set `foot: "yes"` on every output feature
because its graph builder blocked motorway/trunk by default. The FLM graph
never blocks a line, so `foot` is dropped.

## R13. FeatureServer requests

Messages are user text; keep them exactly. `FAILED` and `STOPPED` prefixes are
FLM wording (the reference named the source differently).

```js
var FAILED = "Street download failed: ";
var STOPPED = "Street download stopped: ";
var TIMEOUT_MS = 60000;     // per request, foreground
var MAX_PAGES = 500;        // per square, foreground

function messageOf(e) { return (e && e.message) || String(e) || "unknown error"; }
function hostOf(address) { try { return new URL(address).host; } catch (e) { return address; } }

// One request. Resolves { json } or { error }; never rejects. `what` names the
// request in messages: "metadata" or "page <n>". A caller signal aborting is
// reported as { error: "aborted", aborted: true }.
async function requestJson(requestUrl, what, signal, timeoutMs) {
  var controller = new AbortController();
  var timedOut = false;
  var onAbort = null;
  if (signal) {
    if (signal.aborted) return { error: "aborted", aborted: true };
    onAbort = function () { controller.abort(); };
    signal.addEventListener("abort", onAbort);
  }
  var seconds = Math.round(timeoutMs / 1000);
  var timeoutError = FAILED + what + " timed out after " + seconds + " s";
  var timer = setTimeout(function () { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    var resp;
    try {
      resp = await fetch(requestUrl, { signal: controller.signal });
    } catch (e) {
      if (timedOut) return { error: timeoutError };
      if (signal && signal.aborted) return { error: "aborted", aborted: true };
      return { error: FAILED + "could not reach " + hostOf(requestUrl) +
        " — is the street server running? (" + messageOf(e) + ")" };
    }
    if (!resp.ok) return { error: FAILED + what + " returned HTTP " + resp.status };
    var json;
    try {
      json = await resp.json();
    } catch (e2) {
      if (timedOut) return { error: timeoutError };
      if (signal && signal.aborted) return { error: "aborted", aborted: true };
      return { error: FAILED + what + ": response is not JSON" };
    }
    // ArcGIS reports many query errors as HTTP 200 with an error body.
    if (json && json.error && typeof json.error === "object") {
      var err = json.error;
      return { error: FAILED + what + ": server error " + (err.code != null ? err.code + " " : "") +
        (err.message || "") +
        (Array.isArray(err.details) && err.details.length ? " (" + err.details.join("; ") + ")" : "") };
    }
    return { json: json };
  } finally {
    clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}

// One grid square. Never rejects; stores nothing itself.
// Metadata is fetched once and reused until the layer address changes.
var _squareMeta = null; // { key: layerUrl, meta: checkMetadata result }
async function fetchSquare(layerUrl, rect, signal, opts) {
  var requests = 0, pages = 0;
  function fail(error, tooBig) {
    var out = { ok: false, error: error, requests: requests, pages: pages };
    if (tooBig) out.tooBig = true;
    return out;
  }
  try {
    var cap = opts && typeof opts.pageCap === "number" ? opts.pageCap : 25;
    if (!_squareMeta || _squareMeta.key !== layerUrl) {
      requests++;
      var m = await requestJson(layerUrl + "?f=json", "metadata", signal, opts.timeoutMs);
      if (m.aborted) return fail("aborted");
      if (m.error) return fail(m.error);
      var chk = checkMetadata(m.json, DEFAULT_PRESET);
      if (!chk.ok) return fail(FAILED + chk.error);
      _squareMeta = { key: layerUrl, meta: chk };
    }
    var meta = _squareMeta.meta;
    var oidField = meta.objectIdField;
    var seen = Object.create(null);
    var features = [];
    var offset = 0;
    var n = 1;
    for (;;) {
      if (n > cap) return fail("too big", true);
      requests++;
      pages++;
      var where = "page " + n;
      var r = await requestJson(pageUrl(layerUrl, rect, offset, oidField, meta.outFields, meta.maxRecordCount),
        where, signal, opts.timeoutMs);
      if (r.aborted) return fail("aborted");
      if (r.error) return fail(r.error);
      var page = r.json;
      var check = validatePage(page, oidField);
      if (!check.ok) return fail(FAILED + where + ": " + check.error);
      for (var i = 0; i < page.features.length; i++) {
        var f = page.features[i];
        var id = String(f.properties[oidField]);
        if (seen[id] === true) return fail(FAILED + where + ": object id " + id + " was sent twice");
        seen[id] = true;
        features.push(f);
      }
      if (!hasMore(page)) break;
      if (page.features.length === 0) return fail(FAILED + where + ": server reported more features but sent none");
      offset += page.features.length;
      n++;
    }
    return { ok: true, payload: { features: features, objectIdField: oidField }, requests: requests, pages: pages };
  } catch (e) {
    return fail(FAILED + messageOf(e));
  }
}
```

## R14. Prefetch grid (pure)

Port whole. Square size for this source: `SQUARE_DEG = 0.01`.

```js
var SCALE = 1e7;                     // grid units per degree (integer arithmetic)
var KM_PER_DEG_LAT = 110.574;
var KM_PER_DEG_LON_EQUATOR = 111.320;
var POLE_COS = 1e-6;

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function gridSize(sizeDeg) {
  if (!isFiniteNumber(sizeDeg) || sizeDeg <= 0) throw new Error("Invalid square size");
  var s = Math.round(sizeDeg * SCALE);
  if (s < 1) throw new Error("Invalid square size");
  return s;
}
// [w, s, e, n]; zero-width and zero-height boxes are valid.
function isBox(box) {
  if (!Array.isArray(box) || box.length !== 4) return false;
  for (var k = 0; k < 4; k++) { if (!isFiniteNumber(box[k])) return false; }
  return box[0] <= box[2] && box[1] <= box[3] &&
    box[0] >= -180 && box[2] <= 180 && box[1] >= -90 && box[3] <= 90;
}
function gridX(lon) { return Math.round((lon + 180) * SCALE); }
function gridY(lat) { return Math.round((lat + 90) * SCALE); }
// An upper edge exactly on a grid line does not claim the next cell.
function lastIndex(lo, hi, s) {
  if (hi > lo && hi % s === 0) return hi / s - 1;
  return Math.floor(hi / s);
}
function squareKey(col, row) { return String(col) + "_" + String(row); }

// Rows ascending, then columns ascending.
function squaresForBox(box, sizeDeg) {
  var s = gridSize(sizeDeg);
  if (!isBox(box)) return [];
  var x0 = gridX(box[0]), y0 = gridY(box[1]), x1 = gridX(box[2]), y1 = gridY(box[3]);
  var colMin = Math.floor(x0 / s), colMax = lastIndex(x0, x1, s);
  var rowMin = Math.floor(y0 / s), rowMax = lastIndex(y0, y1, s);
  var out = [];
  for (var row = rowMin; row <= rowMax; row++) {
    for (var col = colMin; col <= colMax; col++) out.push({ col: col, row: row, key: squareKey(col, row) });
  }
  return out;
}
// Size checked before the list, so a bad size throws even for an empty list.
function squaresForBoxes(boxes, sizeDeg) {
  gridSize(sizeDeg);
  if (!Array.isArray(boxes)) return [];
  var seen = Object.create(null);
  var out = [];
  for (var i = 0; i < boxes.length; i++) {
    var found = squaresForBox(boxes[i], sizeDeg);
    for (var j = 0; j < found.length; j++) {
      if (seen[found[j].key] !== true) { seen[found[j].key] = true; out.push(found[j]); }
    }
  }
  out.sort(function (a, b) { return (a.row - b.row) || (a.col - b.col); });
  return out;
}
function squareRect(col, row, sizeDeg) {
  var s = gridSize(sizeDeg);
  return [(col * s) / SCALE - 180, (row * s) / SCALE - 90, ((col + 1) * s) / SCALE - 180, ((row + 1) * s) / SCALE - 90];
}
// Box of km around a point. Near a pole, or where the span would exceed 180
// degrees, the whole longitude range is used.
function reachBox(lon, lat, km) {
  if (!isFiniteNumber(lon) || !isFiniteNumber(lat) || !isFiniteNumber(km) || km < 0) return null;
  var dLat = km / KM_PER_DEG_LAT;
  var cosLat = Math.cos(lat * Math.PI / 180);
  var dLon = km / (KM_PER_DEG_LON_EQUATOR * cosLat);
  var w = -180, e = 180;
  if (cosLat >= POLE_COS && dLon <= 180) { w = lon - dLon; e = lon + dLon; }
  return [clamp(w, -180, 180), clamp(lat - dLat, -90, 90), clamp(e, -180, 180), clamp(lat + dLat, -90, 90)];
}
// Distance from each square's centre to the point (east-west scaled by
// cos(lat)); ties by key. Input not changed.
function orderByDistance(squares, lon, lat, sizeDeg) {
  gridSize(sizeDeg);
  if (!Array.isArray(squares)) return [];
  var cosLat = Math.cos(lat * Math.PI / 180);
  var items = squares.map(function (sq) {
    var r = squareRect(sq.col, sq.row, sizeDeg);
    var dx = ((r[0] + r[2]) / 2 - lon) * cosLat;
    var dy = (r[1] + r[3]) / 2 - lat;
    return { sq: sq, key: sq.key, d2: dx * dx + dy * dy };
  });
  items.sort(function (a, b) {
    if (a.d2 !== b.d2) return a.d2 < b.d2 ? -1 : 1;
    if (a.key !== b.key) return a.key < b.key ? -1 : 1;
    return 0;
  });
  return items.map(function (it) { return it.sq; });
}
function isMarked(set, key) { return set !== null && set !== undefined && set[key] === true; }
// First max squares, in input order, neither ready nor bad. Non-positive-integer max = no limit.
function squaresToFetch(squares, readySet, badSet, max) {
  if (!Array.isArray(squares)) return [];
  var limit = isPositiveInteger(max) ? max : Infinity;
  var out = [];
  for (var i = 0; i < squares.length && out.length < limit; i++) {
    var key = squares[i].key;
    if (isMarked(readySet, key) || isMarked(badSet, key)) continue;
    out.push(squares[i]);
  }
  return out;
}
// Rectangle of all squares covering a box, edges rounded to grid precision.
// null for an invalid box.
function coverRect(box, sizeDeg) {
  var squares = squaresForBox(box, sizeDeg);
  if (!squares.length) return null;
  var first = squares[0], last = squares[squares.length - 1];
  var a = squareRect(first.col, first.row, sizeDeg);
  var b = squareRect(last.col, last.row, sizeDeg);
  function r(v) { return Math.round(v * SCALE) / SCALE; }
  return [r(a[0]), r(a[1]), r(b[2]), r(b[3])];
}
```

## R15. Square store and background downloads

Single source in FLM. Limits for this source (reference values; the
per-source overrides are already folded in):

```js
var LIMITS = {
  perMinute: 120,            // square downloads started per rolling minute
  maxSquaresPerPoint: 80,    // new squares queued per location per plan
  maxSquares: 4000,          // store cap; least recently used dropped first
  maxStoredFeatures: 400000, // memory guard
  debounceMs: 2000,          // after a location change
  pauseAfterErrorMs: 300000, // 5 min pause after any background error
  pageCapPerSquare: 25,      // background; a square past this is left for Build
  timeoutMs: 30000           // background request timeout
};
```

Store (Map keeps insertion order; re-inserting on read makes the first entry
the least recently used):

```js
var _store = new Map();          // fullKey -> { payload, n }
var _storedFeatures = 0;
function fullKey(storeKey, sq) { return storeKey + "|" + SQUARE_DEG + "|" + sq.key; }
function getPayload(storeKey, sq) {
  var k = fullKey(storeKey, sq);
  if (!_store.has(k)) return null;
  var entry = _store.get(k);
  _store.delete(k);
  _store.set(k, entry);
  return entry.payload;
}
function hasPayload(storeKey, sq) { return _store.has(fullKey(storeKey, sq)); }
function dropKey(k) {
  var entry = _store.get(k);
  if (!entry) return;
  _storedFeatures -= entry.n;
  _store.delete(k);
}
function putPayload(storeKey, sq, payload) {
  var k = fullKey(storeKey, sq);
  dropKey(k);
  var n = payload.features.length;
  _store.set(k, { payload: payload, n: n });
  _storedFeatures += n;
  // Never drops the square just stored: a build needs it this moment.
  while (_store.size > 1 && (_store.size > LIMITS.maxSquares || _storedFeatures > LIMITS.maxStoredFeatures)) {
    dropKey(_store.keys().next().value);
  }
}
```

Queue state and behaviour:

```js
// s = { queue: [], inFlight: null, ctrl: null, gen: 0, starts: [], bad: {},
//       lastKey: "", bgRequests: 0, bgErrors: 0, pausedUntil: 0, lastError: "",
//       hits: 0, misses: 0, timer: null }

// Rebuild the queue from the current locations: nearest squares first,
// location by location, at most maxSquaresPerPoint new squares per location.
function plan(s, points /* [{lng, lat}] */, reachKm /* number */) {
  if (!wanted()) { if (s.queue.length) { s.queue = []; emit(); } return; }
  var queue = [];
  var seen = Object.create(null);
  for (var i = 0; i < points.length; i++) {
    var box = reachBox(points[i].lng, points[i].lat, reachKm);
    if (!box) continue;
    var squares = orderByDistance(squaresForBox(box, SQUARE_DEG), points[i].lng, points[i].lat, SQUARE_DEG);
    var ready = Object.create(null);
    for (var j = 0; j < squares.length; j++) {
      if (seen[squares[j].key] || hasPayload(storeKey(), squares[j])) ready[squares[j].key] = true;
    }
    var pick = squaresToFetch(squares, ready, s.bad, LIMITS.maxSquaresPerPoint);
    for (var k = 0; k < pick.length; k++) { seen[pick[k].key] = true; queue.push(pick[k]); }
  }
  s.queue = queue;
  emit();
  pump(s);
}

function pump(s) {
  if (s.inFlight || !s.queue.length || !wanted() || hidden) return;
  var t = now();
  if (s.pausedUntil > t) { schedule(s, s.pausedUntil - t); return; }
  s.starts = s.starts.filter(function (x) { return t - x < 60000; });
  if (s.starts.length >= LIMITS.perMinute) { schedule(s, 60000 - (t - s.starts[0]) + 10); return; }
  var sq = s.queue.shift();
  if (hasPayload(storeKey(), sq) || s.bad[sq.key]) { pump(s); return; }
  s.starts.push(t);
  var gen = s.gen;
  var key = storeKey();
  var ctrl = new AbortController();
  s.ctrl = ctrl;
  s.inFlight = sq.key;
  var rect = squareRect(sq.col, sq.row, SQUARE_DEG);
  var timedOut = false;
  var timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, LIMITS.timeoutMs);
  emit();
  Promise.resolve()
    .then(function () { return fetchSquare(key, rect, ctrl.signal, { pageCap: LIMITS.pageCapPerSquare, timeoutMs: LIMITS.timeoutMs }); })
    .catch(function (e) { return { ok: false, error: (e && e.message) || String(e) }; })
    .then(function (r) {
      clearTimeout(timer);
      if (gen !== s.gen) return;          // reset or reconfigured meanwhile: discard
      s.inFlight = null;
      s.ctrl = null;
      if (key !== storeKey()) { emit(); pump(s); return; }
      r = r || { ok: false, error: "no result" };
      s.bgRequests += r.requests || 0;
      if (r.ok) {
        putPayload(key, sq, r.payload);
      } else if (r.tooBig) {
        s.bad[sq.key] = true;             // left for Build, which has the normal page limit
      } else {
        s.bgErrors++;
        s.lastError = timedOut ? "timed out" : (r.error || "error");
        s.pausedUntil = now() + LIMITS.pauseAfterErrorMs;
        s.queue.unshift(sq);              // retried only after the pause
      }
      emit();
      pump(s);
    });
}
function schedule(s, ms) {
  if (s.timer) return;
  s.timer = setTimeout(function () { s.timer = null; pump(s); }, Math.max(ms, 50));
}
// Drops the queue and abandons the download in flight.
function reset(s) {
  s.gen++;
  s.queue = [];
  if (s.ctrl) { try { s.ctrl.abort(); } catch (e) { /* already done */ } }
  s.ctrl = null;
  s.inFlight = null;
}
// Address changed or source cleared: reset, forget bad squares, clear the
// error pause. Squares stored under the old address stay (their keys include
// the address) until evicted.
// For Build: which squares cover these boxes, and which are already held.
function squaresFor(boxes) {
  var squares = squaresForBoxes(boxes, SQUARE_DEG);
  var ready = [], missing = [];
  for (var i = 0; i < squares.length; i++) {
    var sq = squares[i];
    var rect = squareRect(sq.col, sq.row, SQUARE_DEG);
    var payload = getPayload(storeKey(), sq);
    if (payload !== null) ready.push({ key: sq.key, col: sq.col, row: sq.row, rect: rect, payload: payload });
    else missing.push({ key: sq.key, col: sq.col, row: sq.row, rect: rect });
  }
  s.hits += ready.length;
  s.misses += missing.length;
  return { ready: ready, missing: missing };
}
// Foreground downloads are stored too, and clear a square's "bad" mark.
function store(sq, payload) { putPayload(storeKey(), sq, payload); delete s.bad[sq.key]; }
// Status line text:
//   no source:  "Background downloads wait until a street source is set."
//   otherwise:  "Background: <ready> squares ready, <queued+inFlight> queued."
//               + " Paused after an error (<lastError>) until HH:MM." when paused
//               + " Paused while this tab is hidden." when hidden
```

## R16. Loading streets for a build

```js
// Reach of one location: walk distance at the largest active budget plus the
// snap limit, so the street a location snaps to is always inside.
// reachKm = speedMph * KM_PER_MILE * (maxMinutes / 60) + SNAP_MAX_KM   (FLM: 0.1524)
// One box per location: reachBox(lng, lat, reachKm) (R14).

// True when every needed box lies inside one loaded rectangle.
function boxesContain(loaded, need) {
  if (!Array.isArray(loaded) || !loaded.length || !Array.isArray(need) || !need.length) return false;
  for (var n = 0; n < need.length; n++) {
    var b = need[n], inside = false;
    for (var j = 0; j < loaded.length && !inside; j++) {
      var L = loaded[j];
      inside = b[0] >= L[0] && b[1] >= L[1] && b[2] <= L[2] && b[3] <= L[3];
    }
    if (!inside) return false;
  }
  return true;
}

// Build flow (reference order):
// 1. boxes = one reachBox per location.
// 2. If a graph is loaded AND it came from the current layer address AND
//    boxesContain(loadedRects, boxes): reuse it (no download).
// 3. Otherwise:
//    plan = squaresFor(boxes); download each missing square in order with
//      fetchSquare(url, rect, signal, { pageCap: MAX_PAGES, timeoutMs: TIMEOUT_MS }),
//      progress text "Downloading streets… square <i> of <missing>".
//      A tooBig result fails the build:
//        STOPPED + "square <key> exceeded 500 pages; the area is too large."
//      Any other failure fails the build with its error text.
//      Each success is stored (store()).
//    payloads = ready payloads then fresh payloads; all must share one
//      objectIdField, else FAILED + "stored squares disagree on the object id field".
//    Merge features, dropping repeated object ids (squares overlap at edges).
//    conv = toRoadGeoJSON(all, preset, oidField); conv.report.skipped > 0 fails:
//      FAILED + <skipped> + " features had no usable geometry or object id".
//    Zero features fails: "No streets found in this area."
//    If the layer address changed while loading, fail:
//      "Street source changed while loading; nothing was loaded."
//    Sort features by fsId, buildGraph, then
//      loadedRects = boxes.map(b => coverRect(b, SQUARE_DEG))   (one per box, not per square:
//      a box usually spans several squares and coverage needs it inside ONE rectangle).
//    A failed load leaves the previous graph and loadedRects untouched.
// 4. Report: features, requests, pages, squaresReady, squaresTotal, downloadMs,
//    buildMs, nodeCheck/splits/merges, missingOptional fields.
```

## R17. Budgets

```js
var MAX_MINUTES = 60;
// Valid budgets only, ascending, deduplicated, each capped at MAX_MINUTES.
// Never empty: falls back to the visible default.
function activeBudgets(budgets /* (number|null)[] */, fallback) {
  var out = [];
  budgets.forEach(function (m) {
    var v = +m;
    if (v > 0) out.push(Math.min(v, MAX_MINUTES));
  });
  out = out.filter(function (v, i) { return out.indexOf(v) === i; });
  out.sort(function (a, b) { return a - b; });
  if (!out.length) out = [fallback];
  return out;
}
```

Note `+null === 0`, so a null hidden budget is dropped.

## R18. Synthetic network and recorded walkshed outputs

Recorded with the reference code above in its Turf 7 form and
`@turf/turf` 7.5.1 (shape defaults R1, walking speed 2.8 mph, origin snap
limit not applied by the reference). Two runs gave byte-identical output.

Network generator (port to TypeScript in the test helper exactly):

```js
const LON0 = -104.99 - 15 * 0.0012;   // -105.008
const LAT0 = 39.75 - 15 * 0.0009;     // 39.7365
const P = (i, j) => [+(LON0 + i * 0.0012).toFixed(6), +(LAT0 + j * 0.0009).toFixed(6)];
const features = [];
let oid = 1;
function line(coords, highway) {
  features.push({ type: 'Feature',
    properties: { highway, name: '', sidewalk: '', footway: '', wayId: 30000000000 + oid, fsId: oid++ },
    geometry: { type: 'LineString', coordinates: coords } });
}
for (let j = 0; j <= 30; j++) {                      // rows
  const hw = j % 10 === 0 ? 'primary' : 'residential';
  if (j === 15) {                                     // gap between columns 18 and 19
    line(Array.from({ length: 19 }, (_, i) => P(i, j)), hw);
    line(Array.from({ length: 12 }, (_, k) => P(19 + k, j)), hw);
  } else line(Array.from({ length: 31 }, (_, i) => P(i, j)), hw);
}
for (let i = 0; i <= 30; i++) {                      // columns
  const hw = i % 10 === 0 ? 'secondary' : 'residential';
  if (i === 10) {                                     // gap between rows 20 and 25
    line(Array.from({ length: 21 }, (_, j) => P(i, j)), hw);
    line(Array.from({ length: 6 }, (_, k) => P(i, 25 + k)), hw);
  } else line(Array.from({ length: 31 }, (_, j) => P(i, j)), hw);
}
line(Array.from({ length: 8 }, (_, k) => P(5 + k, 5 + k)), 'footway');   // diagonal path
// 65 features. Default origin O = [-104.9896, 39.7502].
```

Settings: `speedKmh = 2.8 * 1.609344`; `budgetKm(m) = speedKmh * m / 60`;
shape `{ holeAcres: 10, roundKm: 0.100584, gridKm: 0.024384, offStreetKm: 0.100584 }`.

| Case | Input | Snap | Nodes reached | Reachable street features | Grid km (planned = used) | Polygon |
|---|---|---|---|---|---|---|
| A | O, [15 min] (1.1265408 km) | [-104.9896, 39.75], key `-104.989600,39.750000`, 0.0221148 km | 246 | 451 | 0.024384 | Polygon, 1 part, 0 holes, 325 vertices, 2,685,477 m², bbox [-105.002736, 39.740253, -104.977645, 39.759793] |
| B | O, [15, 30, 45 min] | as A | 962 (bands: 246 / 832 / 962) | 1863 | 0.04009442902027576 | 15: 301 v, 2,660,048 m², bbox [-105.00273, 39.740235, -104.977632, 39.759776]; 30: 334 v, 8,847,495 m², bbox [-105.008997, 39.735774, -104.97102, 39.764226]; 45: 373 v, 10,274,224 m², bbox [-105.009014, 39.73577, -104.97101, 39.764243] |
| C | O, [15], crossing 30 s major / 10 s minor | as A | 187 | 337 | 0.024384 | 309 vertices, 2,059,248 m², bbox [-105.001057, 39.741494, -104.979245, 39.75855] |
| D | O, [15], crossing 0 s / 0 s | as A | identical to A in every column | | | |
| E | [-104.99, 39.75] (on a node) | same point, 0 km | 265 | 488 | 0.024384 | 369 vertices, 2,685,249 m², bbox [-105.003062, 39.739936, -104.978042, 39.760093] |
| G | [-105.011, 39.75] (257 m west of the grid) | reference snapped at 0.256762418 km | | | | FLM must REJECT: no walkable street within 500 ft |
| H | [-105.015, 39.75] (≈600 m west) | none | | | | rejected by both |
| T | O, budget 0.01 km | as A | 1 | | 0.024384 | null polygon (below the 0.5-acre speck limit) → FLM `no-reachable-area` |

All polygons are single-part with no holes. Areas are `@turf/area` 7.5.1
square metres rounded to the nearest whole number; bbox values are
`toFixed(6)`. A faithful port matches these exactly; tests allow ±0.05 % on
area and ±0.000002° on bbox so that harmless floating-point reordering
does not fail them, and require exact equality for snap key, node counts
and street counts.

For comparison with outputs made by older Turf releases: the same code on
Turf 6.5.0 reached identical nodes and streets in every case, and its
polygons measured 0.18–0.28 % larger. About 0.22 % of that is the area
formula's Earth radius alone; the outlines themselves differ by about
0.1 % of the area (case A: symmetric difference 3,190 m², largest offset
7 m).

## R19. Recorded outputs for pure helpers

Prefetch grid (`SQUARE_DEG = 0.01`):

| Call | Result |
|---|---|
| `reachBox(-104.99, 39.75, 1.2789)` | `[-105.00494260735783, 39.738433989907215, -104.97505739264216, 39.761566010092785]` |
| `squaresForBox([-105.0, 39.74, -104.98, 39.76], 0.01)` | keys `7500_12974, 7501_12974, 7500_12975, 7501_12975` (that order) |
| `squaresForBox([-105.0, 39.74, -104.99, 39.75], 0.01)` | `[{col: 7500, row: 12974, key: "7500_12974"}]` (exact edges claim one square) |
| `squaresForBox([-104.995, 39.745, -104.995, 39.745], 0.01)` | `[7500_12974]` (point box) |
| `squareRect(7500, 12974, 0.01)` | `[-105, 39.74000000000001, -104.99, 39.75]` |
| `orderByDistance(squaresForBox(reachBox(-104.99, 39.75, 1.2789)), -104.99, 39.75, 0.01)` keys | `7501_12974, 7501_12975, 7500_12974, 7500_12975, 7499_12974, 7499_12975, 7502_12974, 7502_12975, 7501_12973, 7501_12976, 7500_12973, 7500_12976, 7499_12973, 7499_12976, 7502_12973, 7502_12976` (16 squares) |
| `coverRect(reachBox(-104.99, 39.75, 1.2789), 0.01)` | `[-105.01, 39.73, -104.97, 39.77]` |
| `squaresToFetch([{key:"a"},{key:"b"},{key:"c"},{key:"d"}], {a:true}, {c:true, d:false}, 1)` | `[{key: "b"}]` |
| `squaresForBoxes([[-105.0, 39.74, -104.995, 39.745], [-104.996, 39.744, -104.985, 39.746]], 0.01)` | keys `7500_12974, 7501_12974` |
| `squaresForBox([0, 0, 1, 1], 0)` | throws `Invalid square size` |

FeatureServer pure functions:

| Call | Result |
|---|---|
| `parseLayerUrl(" http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0/ ")` | `{ok: true, base: "http://127.0.0.1:8086/arcgis/rest/services/CO_pedestrian_network_compact/FeatureServer/0", layerId: 0}` |
| `parseLayerUrl("http://x/FeatureServer/0?f=json")` and `parseLayerUrl("ftp://x/FeatureServer/0")` | `{ok: false, error: "Enter a layer address ending in /FeatureServer/<number>"}` |
| `checkMetadata(M, preset)` where M = `{geometryType: "esriGeometryPolyline", objectIdField: "fid", maxRecordCount: 2000, fields: [fid (esriFieldTypeOID), highway, name, way_id, from_node_id, to_node_id]}` | `{ok: true, objectIdField: "fid", maxRecordCount: 2000, outFields: ["fid","highway","name","way_id","from_node_id","to_node_id"], missingOptional: ["sidewalk","footway"]}` |
| M without `highway` | `{ok: false, error: "service lacks field \"highway\""}` |
| M with `geometryType: "esriGeometryPoint"` | `{ok: false, error: "layer is not a line layer (geometryType esriGeometryPoint)"}` |
| `{error: {code: 400, message: "Invalid", details: ["a","b"]}}` | `{ok: false, error: "server error 400 Invalid (a; b)"}` |
| M with `objectIdField: "nope"`, `maxRecordCount: 0` | ok, `objectIdField: "fid"` (from OID type), `maxRecordCount: 1000` |
| `pageUrl("http://127.0.0.1:8086/arcgis/rest/services/x/FeatureServer/0", [-105, 39.74, -104.99, 39.75], 2000, "fid", ["fid","highway","name"], 2000)` | `http://127.0.0.1:8086/arcgis/rest/services/x/FeatureServer/0/query?where=1%3D1&geometry=-105.000000%2C39.740000%2C-104.990000%2C39.750000&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=fid%2Chighway%2Cname&outSR=4326&returnGeometry=true&returnZ=false&returnM=false&orderByFields=fid&resultOffset=2000&resultRecordCount=2000&f=geojson` |
| `validatePage` with a Point feature | `{ok: false, error: "feature 0 has geometry type Point"}` |
| with coordinate `[200, 0]` | `{ok: false, error: "feature 0 has a coordinate outside longitude/latitude range"}` |
| with coordinate `[1, "a"]` | `{ok: false, error: "feature 0 has malformed coordinates"}` |
| with `properties: {fid: "1"}` | `{ok: false, error: "feature 0 has no fid"}` |

`toRoadGeoJSON(T, preset, "fid")` where T is, in order:
1. `fid 1`, `[[0,0],[1,0]]`, `highway "footway"`, `way_id "123"`, from `n1` to `n2`
2. `fid 2`, `[[1,0],[2,0]]`, `highway null`, `way_id 5.5`, from `n2` to `n3`
3. `fid 3`, `[[1.0000001,0],[3,0]]`, `highway "path"`, from `n2` to `n4`
4. `fid 2` again, `[[5,5],[6,6]]` (duplicate)
5. `fid 9`, `geometry null` (skipped)
6. `fid 4`, `[[2,0],[2,1]]`, from `n3` to `n2`

Result: 4 features with properties
`{highway: "footway", name: "", sidewalk: "", footway: "", wayId: 123, fsId: 1}`,
`{highway: "", …, wayId: 30000000002, fsId: 2}`,
`{highway: "path", …, wayId: 30000000003, fsId: 3}`,
`{highway: "", …, wayId: 30000000004, fsId: 4}`;
report `{features: 4, duplicates: 1, skipped: 1, nodeCheck: true, splits: 1, merges: 0}`.

Crossing cost: `roadTier("primary_link")` → `major`; `roadTier("tertiary")` →
`minor`; `roadTier(undefined)` → `minor`; `nodeTier(["a","b"])` → `null`;
`nodeTier(["residential","residential","residential"])` → `minor`;
`nodeTier(["residential","secondary","footway"])` → `major`;
`penaltyKm("major", {majorSec: 30, minorSec: 10, speedKmh: 4.5061632})` →
`0.03755135999999999`; same for `minor` → `0.01251712`;
`penaltyKm(null, …)` → `0`; `penaltyKm("major", {majorSec: 0, speedKmh: 4})` → `0`.
