import { expect, it } from 'vitest';
import { buildFailure } from './use-walkshed';

it('offers a smaller walkshed instead of an issue link when street retrieval hits the area limit', () => {
  const failure = buildFailure(
    'Street download stopped: square 1 exceeded 500 pages; the area is too large.',
    true,
  );
  expect(failure).toMatchObject({
    kind: 'error',
    text: expect.stringContaining('Try a shorter walk time or distance.'),
  });
  expect(failure).not.toHaveProperty('report');
  expect(failure).not.toHaveProperty('retry');
});
