import { expect, it } from 'vitest';
import { type MessageInput, selectMapMessages } from './messages';

const input: MessageInput = {
  addMode: false,
  notice: { text: 'Added Point 1.' },
  walkshedsStale: true,
  basemap: { kind: 'partial', text: 'A tile did not load.' },
};

it('orders messages and hides the notice in add mode', () => {
  expect(selectMapMessages(input).map(({ id }) => id)).toEqual(['stale', 'basemap', 'notice']);
  const messages = selectMapMessages({
    ...input,
    addMode: true,
    basemap: { kind: 'unavailable', text: 'Unavailable' },
  });
  expect(messages.map(({ kind }) => kind)).toEqual(['mode', 'error', 'warning']);
  expect(messages.at(-1)).not.toHaveProperty('action');
});

it('shows loading and announces ready without displaying it', () => {
  expect(
    selectMapMessages({ ...input, basemap: { kind: 'loading', text: 'Loading' } }).at(-1),
  ).not.toHaveProperty('hidden');
  expect(
    selectMapMessages({ ...input, basemap: { kind: 'ready', text: 'Ready' } }).at(-1),
  ).toMatchObject({ kind: 'status', hidden: true });
});
