import { describe, expect, it } from 'vitest';
import {
  activeBudgets,
  budgetKm,
  locationSignature,
  parseCrossingSeconds,
  parseMinutes,
  parseSpeed,
  reachKm,
  shapeKm,
  WALKSHED_DEFAULTS,
} from './settings';

describe('activeBudgets', () => {
  it('drops empty hidden budgets', () => {
    expect(activeBudgets(15, [null, null])).toEqual([15]);
  });

  it('merges visible and hidden budgets in ascending order', () => {
    expect(activeBudgets(45, [15, 30])).toEqual([15, 30, 45]);
  });

  it('removes duplicates', () => {
    expect(activeBudgets(30, [30, null])).toEqual([30]);
  });

  it('caps each budget at 60 minutes', () => {
    expect(activeBudgets(90, [null])).toEqual([60]);
  });
});

describe('distance and budget arithmetic', () => {
  it('converts a budget to kilometres exactly', () => {
    expect(budgetKm(15, 2.8)).toBe(1.1265408);
  });

  it('adds the origin snap limit to the reach', () => {
    expect(reachKm(15, 2.8)).toBeCloseTo(1.2789408, 12);
  });

  it('converts shape settings from feet to kilometres', () => {
    const shape = shapeKm({ holeAcres: 10, gridFt: 80, offStreetFt: 330 });
    expect(shape.holeAcres).toBe(10);
    expect(shape.roundKm).toBeCloseTo(0.100584, 12);
    expect(shape.gridKm).toBeCloseTo(0.024384, 12);
    expect(shape.offStreetKm).toBeCloseTo(0.100584, 12);
  });

  it('keeps a zero hole size as zero', () => {
    expect(shapeKm({ holeAcres: 0, gridFt: 80, offStreetFt: 330 }).holeAcres).toBe(0);
  });
});

describe('parseMinutes', () => {
  it('accepts whole minutes from 1 to 60, ignoring surrounding spaces', () => {
    expect(parseMinutes('15')).toEqual({ ok: true, value: 15 });
    expect(parseMinutes(' 60 ')).toEqual({ ok: true, value: 60 });
    expect(parseMinutes('1')).toEqual({ ok: true, value: 1 });
  });

  it('rejects anything else with the fixed message', () => {
    for (const text of ['', '0', '61', '15.5', '-5', 'abc', '1e1']) {
      expect(parseMinutes(text)).toEqual({
        ok: false,
        error: 'Enter whole minutes from 1 to 60.',
      });
    }
  });
});

describe('parseSpeed', () => {
  it('accepts speeds from 0.5 to 6 mph', () => {
    expect(parseSpeed('2.8')).toEqual({ ok: true, value: 2.8 });
    expect(parseSpeed('0.5')).toEqual({ ok: true, value: 0.5 });
    expect(parseSpeed('6')).toEqual({ ok: true, value: 6 });
  });

  it('rejects anything else with the fixed message', () => {
    for (const text of ['', '0.4', '6.1', 'abc', 'Infinity']) {
      expect(parseSpeed(text)).toEqual({
        ok: false,
        error: 'Enter a walking speed from 0.5 to 6 mph.',
      });
    }
  });
});

describe('parseCrossingSeconds', () => {
  it('accepts whole seconds from 0 to 60, ignoring surrounding spaces', () => {
    expect(parseCrossingSeconds('0')).toEqual({ ok: true, value: 0 });
    expect(parseCrossingSeconds(' 60 ')).toEqual({ ok: true, value: 60 });
  });

  it('rejects anything else with the fixed message', () => {
    for (const text of ['', '61', '2.5', '-1', 'abc']) {
      expect(parseCrossingSeconds(text)).toEqual({
        ok: false,
        error: 'Enter crossing delay from 0 to 60 seconds.',
      });
    }
  });
});

describe('locationSignature', () => {
  it('joins every input that changes a result, with fixed precision', () => {
    const signature = locationSignature(
      { lng: -104.9896, lat: 39.7502 },
      {
        visibleMinutes: WALKSHED_DEFAULTS.visibleMinutes,
        hiddenMinutes: WALKSHED_DEFAULTS.hiddenMinutes,
        walkSpeedMph: WALKSHED_DEFAULTS.walkSpeedMph,
        sourceUrl: 'u',
        shape: WALKSHED_DEFAULTS.shape,
        crossing: WALKSHED_DEFAULTS.crossing,
      },
    );
    expect(signature).toBe('-104.989600|39.750200|10|2.8|u|10:80:330|0:0');
  });
});
