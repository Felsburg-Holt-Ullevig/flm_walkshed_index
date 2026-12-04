const EARTH_RADIUS_M = 6371008.8;
const KM_PER_M = 1000;
const KM_FACTOR = EARTH_RADIUS_M / KM_PER_M;

function degreesToRadians(degrees: number): number {
  return ((degrees % 360) * Math.PI) / 180;
}

// Great-circle (haversine) distance in kilometres between [lng, lat] positions.
// The operation order is fixed: it reproduces the recorded edge weights to the
// last digit, and reordering the arithmetic shifts walk costs at the margin.
export function distanceKm(from: readonly [number, number], to: readonly [number, number]): number {
  const dLat = degreesToRadians(to[1] - from[1]);
  const dLon = degreesToRadians(to[0] - from[0]);
  const lat1 = degreesToRadians(from[1]);
  const lat2 = degreesToRadians(to[1]);
  const a = Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * KM_FACTOR;
}
