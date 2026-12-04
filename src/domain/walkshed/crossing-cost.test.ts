import { describe, expect, it } from 'vitest';
import { crossingPenaltyKm, nodeTier, penaltyKm, roadTier } from './crossing-cost';

describe('roadTier', () => {
  it('classes primary and secondary links as major', () => {
    expect(roadTier('primary_link')).toBe('major');
  });
  it('classes tertiary and missing classes as minor', () => {
    expect(roadTier('tertiary')).toBe('minor');
    expect(roadTier(undefined)).toBe('minor');
    expect(roadTier(null)).toBe('minor');
  });
});

describe('nodeTier', () => {
  it('ignores nodes with fewer than three incident segments', () => {
    expect(nodeTier(['a', 'b'])).toBeNull();
    expect(nodeTier(null)).toBeNull();
    expect(nodeTier(undefined)).toBeNull();
  });
  it('is minor for a three-way node of minor roads', () => {
    expect(nodeTier(['residential', 'residential', 'residential'])).toBe('minor');
  });
  it('is major when any incident segment is major', () => {
    expect(nodeTier(['residential', 'secondary', 'footway'])).toBe('major');
  });
});

describe('penaltyKm', () => {
  it('costs the distance walked in the delay time', () => {
    expect(penaltyKm('major', { majorSec: 30, minorSec: 10, speedKmh: 4.5061632 })).toBe(
      0.03755135999999999,
    );
    expect(penaltyKm('minor', { majorSec: 30, minorSec: 10, speedKmh: 4.5061632 })).toBe(
      0.01251712,
    );
  });
  it('is zero without a tier, a delay or a speed', () => {
    expect(penaltyKm(null, { majorSec: 30, minorSec: 10, speedKmh: 4.5061632 })).toBe(0);
    expect(penaltyKm('major', { majorSec: 0, speedKmh: 4 })).toBe(0);
    expect(penaltyKm('major', { majorSec: 30, speedKmh: 0 })).toBe(0);
  });
});

describe('crossingPenaltyKm', () => {
  it('gives both tier penalties for one speed', () => {
    expect(crossingPenaltyKm({ majorSec: 30, minorSec: 10 }, 4.5061632)).toEqual({
      major: 0.03755135999999999,
      minor: 0.01251712,
    });
  });
  it('is zero for both tiers when the delays are zero', () => {
    expect(crossingPenaltyKm({ majorSec: 0, minorSec: 0 }, 4.5061632)).toEqual({
      major: 0,
      minor: 0,
    });
  });
});
