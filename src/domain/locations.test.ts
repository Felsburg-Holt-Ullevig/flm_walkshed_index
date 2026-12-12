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
  it('loads a project with its numbering and resets undo and redo history', () => {
    const previous = run([add('a'), add('b'), { type: 'undo' }]);
    expect(undoChange(previous)).toBeDefined();
    expect(redoChange(previous)).toBeDefined();
    const set = {
      nextNumber: 12,
      locations: [{ id: 'saved', number: 7, name: 'Saved point', lng: -105, lat: 39.75 }],
    };
    const loaded = run([{ type: 'load', set }], previous);
    expect(loaded).toEqual(initialState(set));
    expect(run([{ type: 'undo' }, { type: 'redo' }], loaded)).toBe(loaded);
    expect(run([add('new')], loaded).present.locations.at(-1)?.number).toBe(12);
  });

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

describe('point file import', () => {
  const point = { lng: -105, lat: 39.75 };
  const prior = run([add('a'), add('b'), { type: 'remove', id: 'a' }]);
  const points = [
    { ...point, id: 'new', name: ' Union ' },
    { ...point, id: 'second', name: ' ' },
  ];
  const batch = (replace: boolean): LocationsAction => ({
    type: 'addMany',
    change: 'import 2 points from stops.csv',
    points,
    replace,
  });

  it('appends points in order as one undoable change', () => {
    const imported = run([batch(false)], prior);
    expect(imported.present.locations.map(({ number, name }) => [number, name])).toEqual([
      [2, 'Point 2'],
      [3, 'Union'],
      [4, 'Point 4'],
    ]);
    expect(undoChange(imported)).toBe('import 2 points from stops.csv');
    const undone = run([{ type: 'undo' }], imported);
    expect(undone.present.locations).toEqual(prior.present.locations);
    expect(undone.present.nextNumber).toBe(5);
    expect(run([{ type: 'redo' }], undone).present).toEqual(imported.present);
  });

  it('restarts replacement numbering and restores both sequences on undo and redo', () => {
    const imported = run([batch(true)], prior);
    expect(imported.present.locations.map(({ id, number }) => [id, number])).toEqual([
      ['new', 1],
      ['second', 2],
    ]);
    const longer = run([add('n3'), add('n4'), { type: 'undo' }, { type: 'undo' }], imported);
    const undone = run([{ type: 'undo' }], longer);
    expect(undone.present).toEqual(prior.present);
    const redone = run([{ type: 'redo' }], undone);
    expect(redone.present.locations).toEqual(imported.present.locations);
    expect(redone.present.nextNumber).toBe(5);
    expect(run([{ type: 'undo' }], redone).present).toEqual(prior.present);
  });

  it('rejects each invalid batch without changing state or history', () => {
    const invalid = [
      [],
      [{ ...point, id: 'b' }],
      [points[0], points[0]],
      [points[0], { ...point, id: 'outside', lng: -120 }],
      Array.from({ length: MAX_LOCATIONS }, (_, i) => ({ ...point, id: String(i) })),
    ].map((batchPoints) => batchPoints.filter((entry) => entry !== undefined));
    for (const batchPoints of invalid) {
      expect(
        run(
          [
            {
              ...batch(false),
              type: 'addMany',
              points: batchPoints,
              replace: false,
              change: 'import',
            },
          ],
          prior,
        ),
      ).toBe(prior);
    }
    const exhausted = initialState({ locations: [], nextNumber: Number.MAX_SAFE_INTEGER });
    expect(run([batch(false)], exhausted)).toBe(exhausted);
  });
});
