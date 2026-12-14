import { describe, expect, it } from 'vitest';
import { addBasemapDelta, EMPTY_BASEMAP_USAGE } from './usage';

const delta = (over: Record<string, unknown> = {}) => ({
  type: 'basemap-usage',
  delta: {
    requests: 3,
    fromCache: 1,
    bytes: 2000,
    refreshBytes: 500,
    transferBytes: 0,
    reported: false,
    ...over,
  },
});

describe('addBasemapDelta', () => {
  it('adds increments and keeps the transfer size unreported until a server reports it', () => {
    let usage = addBasemapDelta(EMPTY_BASEMAP_USAGE, delta());
    expect(usage).toEqual({
      requests: 3,
      fromCache: 1,
      bytes: 2000,
      refreshBytes: 500,
      transferBytes: null,
    });
    usage = addBasemapDelta(usage, delta({ transferBytes: 700, reported: true }));
    expect(usage).toMatchObject({ requests: 6, bytes: 4000, transferBytes: 700 });
    usage = addBasemapDelta(usage, delta());
    expect(usage.transferBytes).toBe(700);
  });

  it('ignores other and malformed messages', () => {
    expect(addBasemapDelta(EMPTY_BASEMAP_USAGE, { type: 'other' })).toBe(EMPTY_BASEMAP_USAGE);
    expect(addBasemapDelta(EMPTY_BASEMAP_USAGE, delta({ bytes: -1 }))).toBe(EMPTY_BASEMAP_USAGE);
    expect(addBasemapDelta(EMPTY_BASEMAP_USAGE, delta({ reported: 'yes' }))).toBe(
      EMPTY_BASEMAP_USAGE,
    );
    expect(addBasemapDelta(EMPTY_BASEMAP_USAGE, null)).toBe(EMPTY_BASEMAP_USAGE);
  });
});
