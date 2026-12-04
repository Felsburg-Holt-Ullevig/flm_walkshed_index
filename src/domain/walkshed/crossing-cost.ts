export type Tier = 'major' | 'minor';

export interface CrossingSettings {
  majorSec?: number;
  minorSec?: number;
  speedKmh?: number;
}

// Link classes are included so that ramps and slip roads take the same tier as
// the road they serve. Anything not listed, including tertiary and unknown
// classes, is minor: an unclassified road should not carry a major-road delay.
const MAJOR_HWY: ReadonlySet<string> = new Set([
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
]);

export function roadTier(hwy: string | null | undefined): Tier {
  return MAJOR_HWY.has(hwy ?? '') ? 'major' : 'minor';
}

// A node with fewer than three incident segments is a shape point or a dead end,
// not an intersection, so it never takes a crossing delay.
export function nodeTier(hwyList: readonly string[] | null | undefined): Tier | null {
  if (!hwyList || hwyList.length < 3) return null;
  for (const hwy of hwyList) {
    if (roadTier(hwy) === 'major') return 'major';
  }
  return 'minor';
}

// A fixed delay of S seconds costs the distance walked in S seconds at the given
// speed. Zero seconds or zero speed yields no penalty, so a disabled delay leaves
// the walk costs exactly as if no penalty existed.
export function penaltyKm(tier: Tier | null, settings: CrossingSettings): number {
  if (!tier) return 0;
  const speedKmh = settings.speedKmh || 0;
  const sec = tier === 'major' ? settings.majorSec : settings.minorSec;
  if (!sec || !speedKmh) return 0;
  return (speedKmh * sec) / 3600;
}

export function crossingPenaltyKm(
  c: { majorSec: number; minorSec: number },
  speedKmh: number,
): { major: number; minor: number } {
  const settings: CrossingSettings = { majorSec: c.majorSec, minorSec: c.minorSec, speedKmh };
  return {
    major: penaltyKm('major', settings),
    minor: penaltyKm('minor', settings),
  };
}
