import { expect, it } from 'vitest';
import { REASON_TEXT } from '../../domain/walkshed/reasons';
import { resultsSummary } from './results-summary';

it('restores a previous summary when generation is cancelled', () => {
  expect(
    resultsSummary({
      status: 'idle',
      hasResults: true,
      rows: [
        { status: 'Built', detail: '' },
        { status: 'Rejected', detail: REASON_TEXT['no-street-within-500-ft'] },
      ],
    }),
  ).toBe('1 walkshed generated. 1 point rejected.');
});

it('shows the empty summary after cancellation without prior results', () => {
  expect(resultsSummary({ status: 'idle', hasResults: false, rows: [] })).toBe(
    'Appear here after you generate walksheds.',
  );
});

it('explains how to address a shared rejection reason when all points fail', () => {
  expect(
    resultsSummary({
      status: 'error',
      hasResults: true,
      rows: [{ status: 'Rejected', detail: REASON_TEXT['no-street-within-500-ft'] }],
    }),
  ).toBe(
    'Walksheds could not be generated. No walkable street was found within 500 ft of any point. Move the points closer to walkable streets and try again.',
  );
});

it('directs users to Results for mixed rejection reasons', () => {
  expect(
    resultsSummary({
      status: 'error',
      hasResults: true,
      rows: [
        { status: 'Rejected', detail: REASON_TEXT['no-street-within-500-ft'] },
        { status: 'Rejected', detail: REASON_TEXT['no-reachable-area'] },
      ],
    }),
  ).toBe('Walksheds could not be generated. Open Results to see why each point was rejected.');
});

it('labels current sample values as placeholders in the drawer summary', () => {
  expect(
    resultsSummary({
      status: 'done',
      hasResults: true,
      rows: [{ status: 'Built', detail: '' }],
      index: 'current',
    }),
  ).toBe('1 walkshed generated. Sample index values shown; not a scoring method.');
});

it('keeps the stale sample notice even if walkshed regeneration fails', () => {
  expect(
    resultsSummary({
      status: 'error',
      hasResults: true,
      rows: [{ status: 'Rejected', detail: REASON_TEXT['no-reachable-area'] }],
      index: 'stale',
    }),
  ).toBe(
    'Walksheds could not be generated. Nearby streets are too sparse or disconnected. Try moving the points near connected walkable streets. Sample index values are out of date.',
  );
});
