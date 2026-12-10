import { inBounds } from './locations';

/** Decimal degrees for the prototype's existing Colorado-with-margin envelope. */
export function parseCoordinates(
  latText: string,
  lngText: string,
): { ok: true; lat: number; lng: number } | { ok: false; error: string } {
  const lat = latText.trim().replace('\u2212', '-');
  const lng = lngText.trim().replace('\u2212', '-');
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
  if (!decimal.test(lat) || !decimal.test(lng))
    return {
      ok: false,
      error: 'Enter latitude and longitude in decimal degrees, for example 39.753 and -105.000.',
    };
  if (!inBounds(Number(lng), Number(lat)))
    return {
      ok: false,
      error: 'Enter a latitude and longitude in or near Colorado. Longitude must be negative.',
    };
  return { ok: true, lat: Number(lat), lng: Number(lng) };
}
