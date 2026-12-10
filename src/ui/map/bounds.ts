export function pointsBounds(
  points: readonly { lng: number; lat: number }[],
): [[number, number], [number, number]] {
  const first = points[0];
  if (!first) throw new Error('At least one point is required.');
  let west = first.lng;
  let east = first.lng;
  let south = first.lat;
  let north = first.lat;
  for (const { lng, lat } of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}
