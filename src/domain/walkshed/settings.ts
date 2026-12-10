/** Walkshed constants, defaults, budget rules and input validation. Pure: no React, DOM or storage access. */

export const KM_PER_MILE = 1.609344; // international mile
export const FT_TO_KM = 0.0003048; // international foot
export const M2_PER_ACRE = 4046.86;
export const MAX_MINUTES = 60;
export const MIN_DISTANCE_MILES = 0.25;
export const MAX_DISTANCE_MILES = 5;
export type BudgetMode = 'time' | 'distance';
export const SNAP_MAX_FT = 500;
// Written as a literal rather than SNAP_MAX_FT * FT_TO_KM so the snap limit is the
// documented constant itself, not a product of two floating-point factors.
export const SNAP_MAX_KM = 0.1524;
export const GRID_REFERENCE_KM = 1.25;

const MIN_SPEED_MPH = 0.5;
const MAX_SPEED_MPH = 6;
const MINUTES_ERROR = 'Enter whole minutes from 1 to 60.';
const SPEED_ERROR = 'Enter a walking speed from 0.5 to 6 mph.';

export interface ShapeSettingsFt {
  holeAcres: number;
  gridFt: number;
  offStreetFt: number;
}

export interface ShapeSettingsKm {
  holeAcres: number;
  roundKm: number;
  gridKm: number;
  offStreetKm: number;
}

export interface CrossingSettings {
  majorSec: number;
  minorSec: number;
}

export const WALKSHED_DEFAULTS: {
  readonly visibleMinutes: 10;
  readonly hiddenMinutes: readonly (number | null)[];
  readonly walkSpeedMph: 2.8;
  readonly shape: Readonly<ShapeSettingsFt>;
  readonly crossing: Readonly<CrossingSettings>;
  readonly flattenOverlaps: false;
} = {
  visibleMinutes: 10,
  hiddenMinutes: [null, null],
  walkSpeedMph: 2.8,
  shape: { holeAcres: 10, gridFt: 80, offStreetFt: 330 },
  crossing: { majorSec: 0, minorSec: 0 },
  flattenOverlaps: false,
};

export const BAND_COLORS: readonly string[] = ['#1e40af', '#3b82f6', '#93c5fd'];
export const FILL_OPACITY = 0.3;
export const STREETS_COLOR = '#16a34a';

/** The worker represents distance budgets as equivalent minutes at the default speed. */
export function maxBudgetMinutes(mode: BudgetMode = 'time'): number {
  return mode === 'distance'
    ? (MAX_DISTANCE_MILES / WALKSHED_DEFAULTS.walkSpeedMph) * 60
    : MAX_MINUTES;
}

/**
 * Budgets in use for a build: the visible one plus any hidden ones, valid values only,
 * ascending and without duplicates. A missing or zero value in the list is ignored so an
 * empty hidden slot never adds a budget. If nothing valid remains, the visible budget is
 * used, capped at the maximum, so a build always has at least one budget.
 */
export function activeBudgets(
  visible: number,
  hidden: readonly (number | null)[],
  mode?: BudgetMode,
): number[] {
  const max = maxBudgetMinutes(mode);
  const values: number[] = [];
  for (const minutes of [visible, ...hidden]) {
    if (minutes !== null && minutes > 0) values.push(Math.min(minutes, max));
  }
  const unique = [...new Set(values)].sort((a, b) => a - b);
  if (unique.length === 0) return [Math.min(visible, max)];
  return unique;
}

/** Walking distance in kilometres covered in the given minutes at the given speed. */
export function budgetKm(minutes: number, speedMph: number): number {
  return speedMph * KM_PER_MILE * (minutes / 60);
}

/** Street reach needed around a location: the largest budget plus the origin snap limit. */
export function reachKm(maxMinutes: number, speedMph: number): number {
  return speedMph * KM_PER_MILE * (maxMinutes / 60) + SNAP_MAX_KM;
}

/**
 * Converts shape settings from feet to kilometres. A zero or missing value falls back to
 * the default so an empty setting never produces a zero-width reach or grid.
 */
export function shapeKm(shape: ShapeSettingsFt): ShapeSettingsKm {
  const offStreetKm = (shape.offStreetFt || 330) * FT_TO_KM;
  return {
    holeAcres: shape.holeAcres || 0,
    roundKm: offStreetKm,
    gridKm: (shape.gridFt || 80) * FT_TO_KM,
    offStreetKm,
  };
}

/** Accepts only whole minutes in the allowed range; surrounding spaces are ignored. */
export function parseMinutes(
  text: string,
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = text.trim();
  const value = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || value < 1 || value > MAX_MINUTES) {
    return { ok: false, error: MINUTES_ERROR };
  }
  return { ok: true, value };
}

export function parseDistance(text: string): number | null {
  const value = Number(text);
  return value >= MIN_DISTANCE_MILES && value <= MAX_DISTANCE_MILES ? value : null;
}

/**
 * Accepts a finite walking speed in the allowed range. The empty string is rejected
 * explicitly because Number('') is 0 and would otherwise rely on the range check alone.
 */
export function parseSpeed(
  text: string,
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = text.trim();
  const value = trimmed === '' ? Number.NaN : Number(trimmed);
  if (!Number.isFinite(value) || value < MIN_SPEED_MPH || value > MAX_SPEED_MPH) {
    return { ok: false, error: SPEED_ERROR };
  }
  return { ok: true, value };
}

export interface SignatureInput {
  mode?: BudgetMode;
  visibleMinutes: number;
  hiddenMinutes: readonly (number | null)[];
  walkSpeedMph: number;
  sourceUrl: string;
  shape: ShapeSettingsFt;
  crossing: CrossingSettings;
}

/**
 * Identifies every input that changes a location's result. Coordinates are rounded to six
 * decimals, the same precision used to join street nodes, so a sub-precision change does
 * not mark a result out of date.
 */
export function locationSignature(
  location: { lng: number; lat: number },
  s: SignatureInput,
): string {
  return [
    location.lng.toFixed(6),
    location.lat.toFixed(6),
    activeBudgets(s.visibleMinutes, s.hiddenMinutes, s.mode).join(','),
    String(s.walkSpeedMph),
    s.sourceUrl,
    `${s.shape.holeAcres}:${s.shape.gridFt}:${s.shape.offStreetFt}`,
    `${s.crossing.majorSec}:${s.crossing.minorSec}`,
  ].join('|');
}
