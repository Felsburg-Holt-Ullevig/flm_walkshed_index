import { LOCATION_BOUNDS } from './locations';

export type CoordinateField = 'lat' | 'lng';
export type CoordinateResult =
  | { ok: true; lat: number; lng: number }
  | { ok: false; errors: Partial<Record<CoordinateField, string>> };

const within = (value: number, min: number, max: number) => value >= min && value <= max;

function decimal(text: string): number {
  return /^[+-]?\d+(?:\.\d+)?$/.test(text) ? Number(text) : NaN;
}

export function parseCoordinates(latText: string, lngText: string): CoordinateResult {
  const latitude = latText.trim().replace(/^−/, '-');
  const longitude = lngText.trim().replace(/^−/, '-');
  const lat = decimal(latitude);
  const lng = decimal(longitude);
  const { west, south, east, north } = LOCATION_BOUNDS;
  const errors: Partial<Record<CoordinateField, string>> = {};

  if (!latitude) errors.lat = 'Enter a latitude.';
  else if (Number.isNaN(lat))
    errors.lat = 'Enter latitude in decimal degrees, for example 39.75330.';
  else if (within(lat, west, east) && within(lng, south, north))
    errors.lat =
      'Latitude and longitude look swapped. Latitude comes first in Colorado, around 37 to 41.';
  else if (!within(lat, south, north))
    errors.lat = 'Latitude must be between 34.5 and 43.5 (in or near Colorado).';

  if (!longitude) errors.lng = 'Enter a longitude.';
  else if (Number.isNaN(lng))
    errors.lng = 'Enter longitude in decimal degrees, for example -104.99000.';
  else if (lng > 0 && within(-lng, west, east))
    errors.lng = `Longitude must be negative in Colorado. Did you mean ${(-lng).toFixed(5)}?`;
  else if (!within(lng, west, east))
    errors.lng = 'Longitude must be between -112.5 and -97.5 (in or near Colorado).';

  return errors.lat || errors.lng ? { ok: false, errors } : { ok: true, lat, lng };
}
