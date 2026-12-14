import type { BuildReply, BuildRequest } from '../../application/walkshed/protocol';

/** Wireframe-style display fixtures only. This is not network reachability or a buffer fallback. */
export function illustrativeReply(
  runId: number,
  request: BuildRequest,
): Extract<BuildReply, { ok: true }> {
  const offsets = [
    [-0.9, -0.5],
    [-0.45, -0.9],
    [0.2, -0.8],
    [0.35, -0.45],
    [0.95, -0.3],
    [0.8, 0.4],
    [0.35, 0.85],
    [-0.25, 0.65],
    [-0.8, 0.8],
    [-0.9, -0.5],
  ];
  return {
    type: 'built',
    runId,
    ok: true,
    entries: request.locations.map((location) => ({
      locationId: location.id,
      status: 'ok',
      reason: null,
      snap: null,
      nodeCount: 0,
      gridFtPlanned: null,
      gridFtUsed: null,
      timings: { snapMs: 0, floodMs: 0, shapeMs: 0 },
    })),
    fill: request.locations.map((location) => ({
      type: 'Feature',
      properties: { locationId: location.id, minutes: request.visibleMinutes, bandIdx: 0 },
      geometry: {
        type: 'Polygon',
        coordinates: [
          offsets.map(([x, y]) => [
            location.lng + (x ?? 0) * 0.006,
            location.lat + (y ?? 0) * 0.0045,
          ]),
        ],
      },
    })),
    timings: { workerMs: 0, streetsMs: 0, networkMs: 0, walkshedsMs: 0 },
    streets: {
      reused: false,
      features: 0,
      requests: 0,
      pages: 0,
      bytes: 0,
      transferBytes: null,
      squaresReady: 0,
      squaresTotal: 0,
      downloadMs: 0,
      buildMs: 0,
      nodeCheck: false,
      splits: 0,
      merges: 0,
      missingOptional: [],
    },
  };
}
