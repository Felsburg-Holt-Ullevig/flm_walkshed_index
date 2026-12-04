import { describe, expect, it } from 'vitest';
import { distanceKm } from './distance';

describe('distanceKm (haversine kilometres)', () => {
  it('matches the recorded distances to twelve decimal places', () => {
    expect(distanceKm([-104.99, 39.75], [-104.9888, 39.75]).toFixed(12)).toBe('0.102589715044');
    expect(distanceKm([-104.99, 39.75], [-104.99, 39.7509]).toFixed(12)).toBe('0.100075572210');
    expect(distanceKm([-105, 40], [-104, 41]).toFixed(12)).toBe('139.688827493027');
  });

  it('is zero between identical positions', () => {
    expect(distanceKm([-104.99, 39.75], [-104.99, 39.75])).toBe(0);
  });
});
