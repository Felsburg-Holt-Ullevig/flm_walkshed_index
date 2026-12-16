import { describe, expect, it } from 'vitest';
import { type RunRecord, resultView } from './results';
import { locationSignature, type SignatureInput, WALKSHED_DEFAULTS } from './settings';

const input: SignatureInput = {
  visibleMinutes: WALKSHED_DEFAULTS.visibleMinutes,
  hiddenMinutes: WALKSHED_DEFAULTS.hiddenMinutes,
  walkSpeedMph: WALKSHED_DEFAULTS.walkSpeedMph,
  sourceUrl: 'u',
  shape: WALKSHED_DEFAULTS.shape,
  crossing: WALKSHED_DEFAULTS.crossing,
};

const A = { id: 'A', lng: -105, lat: 39.75 };
const B = { id: 'B', lng: -104.9, lat: 39.7 };
const C = { id: 'C', lng: -105.2, lat: 39.8 };

/** A run in which A succeeded and B was rejected, both recorded with the current input. */
const run: RunRecord = {
  runId: 1,
  entries: [
    { locationId: 'A', signature: locationSignature(A, input), status: 'ok' },
    { locationId: 'B', signature: locationSignature(B, input), status: 'rejected' },
  ],
};

describe('resultView', () => {
  it('shows nothing and is not stale before any build', () => {
    expect(resultView(null, [A, B], input)).toEqual({ shownIds: [], stale: false });
  });

  it('shows successful locations and is current when nothing changed', () => {
    expect(resultView(run, [A, B], input)).toEqual({ shownIds: ['A'], stale: false });
  });

  it('drops a deleted location without making the view stale', () => {
    expect(resultView(run, [B], input)).toEqual({ shownIds: [], stale: false });
  });

  it('keeps a stop with a deleted walkshed out of the automatic rebuild', () => {
    const partial = {
      ...run,
      entries: run.entries.filter((entry) => entry.locationId !== A.id),
      excludedIds: [A.id],
    };
    expect(resultView(partial, [A, B], input)).toEqual({ shownIds: [], stale: false });
    expect(resultView(partial, [{ ...A, lng: -104.8 }, B], input)).toEqual({
      shownIds: [],
      stale: false,
    });
    expect(resultView(partial, [A, B, C], input)).toEqual({ shownIds: [], stale: true });
  });

  it('marks the view stale when a location is added, keeping the others shown', () => {
    expect(resultView(run, [A, B, C], input)).toEqual({ shownIds: ['A'], stale: true });
  });

  it('marks the view stale when a location is moved', () => {
    expect(resultView(run, [A, { ...B, lng: -104.8 }], input)).toEqual({
      shownIds: ['A'],
      stale: true,
    });
  });

  it('marks the view stale when the walking speed changes', () => {
    expect(resultView(run, [A, B], { ...input, walkSpeedMph: 3 })).toEqual({
      shownIds: ['A'],
      stale: true,
    });
  });
});
