import { describe, expect, it } from 'vitest';
import {
  initialState,
  type LocationsAction,
  type LocationsState,
  locationsReducer,
  MAX_HISTORY,
  MAX_LOCATIONS,
  redoChange,
  undoChange,
} from './locations';

const run = (actions: LocationsAction[], state: LocationsState = initialState()) =>
  actions.reduce(locationsReducer, state);
const add = (id: string, lng = -105, lat = 39.75): LocationsAction => ({
  type: 'add',
  id,
  lng,
  lat,
});

describe('locationsReducer', () => {
  it('continues numbering after an individual deletion', () => {
    const state = run([add('a'), add('b'), { type: 'remove', id: 'a' }, add('c')]);
    expect(state.present.locations.map(({ number, name }) => [number, name])).toEqual([
      [2, 'Point 2'],
      [3, 'Point 3'],
    ]);
  });

  it('rejects additions beyond the limit, outside the map area or with a duplicate ID', () => {
    let state = initialState();
    for (let i = 0; i < MAX_LOCATIONS + 1; i++) state = locationsReducer(state, add(`p${i}`));
    expect(state.present.locations).toHaveLength(MAX_LOCATIONS);
    expect(run([add('x', -120, 39)]).present.locations).toHaveLength(0);
    expect(run([add('x'), add('x')]).present.locations).toHaveLength(1);
  });

  it('undoes and redoes each change and describes it', () => {
    let state = run([add('a'), { type: 'move', id: 'a', lng: -104.9, lat: 39.7 }]);
    expect(undoChange(state)).toBe('move Point 1');
    state = locationsReducer(state, { type: 'undo' });
    expect(state.present.locations[0]?.lng).toBe(-105);
    expect(redoChange(state)).toBe('move Point 1');
    state = locationsReducer(state, { type: 'redo' });
    expect(state.present.locations[0]?.lng).toBe(-104.9);
  });

  it('resets numbering on clear and restores the previous sequence on undo', () => {
    const cleared = run([add('a'), add('b'), { type: 'clear' }]);
    expect(cleared.present).toEqual({ locations: [], nextNumber: 1 });
    expect(run([add('c')], cleared).present.locations[0]?.name).toBe('Point 1');

    const restored = run([{ type: 'undo' }], cleared);
    expect(restored.present.locations.map(({ number }) => number)).toEqual([1, 2]);
    expect(run([add('c')], restored).present.locations[2]?.name).toBe('Point 3');
    expect(run([{ type: 'redo' }, add('c')], restored).present.locations[0]?.name).toBe('Point 1');
  });

  it('keeps numbers consumed by ordinary undo within each numbering sequence', () => {
    const state = run([
      add('a'),
      { type: 'clear' },
      add('b'),
      add('c'),
      { type: 'undo' },
      { type: 'undo' },
    ]);
    const restored = run([{ type: 'undo' }], state);
    expect(restored.present.nextNumber).toBe(2);
    expect(run([{ type: 'redo' }, add('d')], restored).present.locations[0]?.name).toBe('Point 3');
  });

  it('discards redo history after a new change', () => {
    const state = run([add('a'), { type: 'undo' }, add('b')]);
    expect(redoChange(state)).toBeUndefined();
  });

  it('edits name and position as one step and ignores unchanged edits', () => {
    let state = run([add('a')]);
    const before = state;
    state = locationsReducer(state, {
      type: 'edit',
      id: 'a',
      name: 'Point 1',
      lng: -105,
      lat: 39.75,
    });
    expect(state).toBe(before);
    state = locationsReducer(state, {
      type: 'edit',
      id: 'a',
      name: ' Union ',
      lng: -105.1,
      lat: 39.7,
    });
    expect(state.present.locations[0]).toMatchObject({ name: 'Union', lng: -105.1, lat: 39.7 });
    expect(undoChange(state)).toBe('edit Point 1');
    expect(locationsReducer(state, { type: 'edit', id: 'a', name: '', lng: -105, lat: 39 })).toBe(
      state,
    );
  });

  it('keeps a bounded history', () => {
    let state = initialState();
    for (let i = 0; i < MAX_HISTORY + 10; i++) state = locationsReducer(state, add(`p${i}`));
    expect(state.past).toHaveLength(MAX_HISTORY);
  });
});

it('keeps numbering after undo and consumes a number for a named point', () => {
  const state = run([
    add('a'),
    { type: 'undo' },
    { type: 'add', id: 'b', lng: -105, lat: 39.75, name: '  Station  ' },
    { type: 'add', id: 'c', lng: -105, lat: 39.75, name: '  ' },
  ]);
  expect(state.present.locations.map(({ number, name }) => [number, name])).toEqual([
    [2, 'Station'],
    [3, 'Point 3'],
  ]);
});

it('keeps numbers through rename, delete, undo and redo', () => {
  const state = run([
    add('a'),
    add('b'),
    add('c'),
    { type: 'edit', id: 'b', name: 'Union Station', lng: -105, lat: 39.75 },
    { type: 'remove', id: 'b' },
  ]);
  expect(undoChange(state)).toBe('delete Union Station (Point 2)');
  expect(state.present.locations.map(({ number }) => number)).toEqual([1, 3]);
  const restored = run([{ type: 'undo' }], state);
  expect(restored.present.locations[1]).toMatchObject({ number: 2, name: 'Union Station' });
  const next = run([{ type: 'redo' }, add('d')], restored);
  expect(next.present.locations.map(({ number }) => number)).toEqual([1, 3, 4]);
});
