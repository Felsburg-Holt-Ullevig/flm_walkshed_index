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
  it('keeps trimmed explicit names and advances defaults after named additions', () => {
    const state = run([
      { type: 'add', id: 'named', name: ' Union ', lng: -105, lat: 39.75 },
      add('default'),
    ]);
    expect(state.present.locations.map((station) => station.name)).toEqual(['Union', 'Stop 2']);
  });
  it('names new locations with numbers that are never reused', () => {
    const state = run([add('a'), add('b'), { type: 'remove', id: 'a' }, add('c')]);
    expect(state.present.locations.map((l) => l.name)).toEqual(['Stop 2', 'Stop 3']);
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
    expect(undoChange(state)).toBe('move Stop 1');
    state = locationsReducer(state, { type: 'undo' });
    expect(state.present.locations[0]?.lng).toBe(-105);
    expect(redoChange(state)).toBe('move Stop 1');
    state = locationsReducer(state, { type: 'redo' });
    expect(state.present.locations[0]?.lng).toBe(-104.9);
  });

  it('replaces stations from earlier test presets in one undoable operation', () => {
    const initial = run([add('manual'), add('test-granby-1'), add('test-steamboat-downtown')]);
    const replacement: LocationsAction = {
      type: 'replace-test-stations',
      locations: [
        { id: 'test-denver-colorado-1', name: 'Colorado Boulevard 1', lng: -105, lat: 39 },
      ],
      presetIds: new Set(['test-granby-1', 'test-steamboat-downtown', 'test-denver-colorado-1']),
    };
    const updated = locationsReducer(initial, replacement);
    expect(updated.present.locations.map(({ id }) => id)).toEqual([
      'manual',
      'test-denver-colorado-1',
    ]);
    expect(updated.present.locations[0]).toBe(initial.present.locations[0]);
    // Every stop takes the next number, named or not.
    expect(updated.present.locations[1]?.number).toBe(initial.present.nextNumber);
    expect(updated.present.nextNumber).toBe(initial.present.nextNumber + 1);
    const undone = locationsReducer(updated, { type: 'undo' });
    expect(undone.present.locations).toBe(initial.present.locations);
    expect(locationsReducer(undone, { type: 'redo' }).present).toEqual(updated.present);
    expect(locationsReducer(initial, { ...replacement, locations: [] })).toBe(initial);
  });

  it('restores everything cleared in one undo step', () => {
    let state = run([add('a'), add('b'), { type: 'clear' }]);
    expect(state.present.locations).toHaveLength(0);
    state = locationsReducer(state, { type: 'undo' });
    expect(state.present.locations).toHaveLength(2);
  });

  it('discards redo history after a new change', () => {
    const state = run([add('a'), { type: 'undo' }, add('b')]);
    expect(redoChange(state)).toBeUndefined();
  });

  it('renames a stop as one step and ignores blank or unchanged names', () => {
    let state = run([add('a')]);
    const before = state;
    expect(locationsReducer(state, { type: 'rename', id: 'a', name: ' Stop 1 ' })).toBe(before);
    expect(locationsReducer(state, { type: 'rename', id: 'a', name: '  ' })).toBe(before);
    state = locationsReducer(state, { type: 'rename', id: 'a', name: ' Union ' });
    expect(state.present.locations[0]).toMatchObject({ name: 'Union', number: 1, lng: -105 });
    expect(undoChange(state)).toBe('rename Stop 1');
    state = locationsReducer(state, { type: 'remove', id: 'a' });
    expect(undoChange(state)).toBe('delete Union (Stop 1)');
  });

  it('keeps stop numbers stable through deletes, renames and undo', () => {
    let state = run([add('a'), add('b'), add('c'), { type: 'remove', id: 'b' }]);
    expect(state.present.locations.map((l) => l.number)).toEqual([1, 3]);
    state = run([{ type: 'undo' }, { type: 'undo' }, add('d')], state);
    // Undoing an addition does not free its number for reuse.
    expect(state.present.locations.map((l) => [l.id, l.number])).toEqual([
      ['a', 1],
      ['b', 2],
      ['d', 4],
    ]);
  });

  it('starts numbering again after clearing or replacing all stops, and undo restores it', () => {
    let state = run([add('a'), add('b'), { type: 'clear' }, add('c')]);
    expect(state.present.locations).toEqual([expect.objectContaining({ id: 'c', number: 1 })]);
    state = run([{ type: 'undo' }, { type: 'undo' }], state);
    expect(state.present).toEqual({
      locations: [
        expect.objectContaining({ id: 'a', number: 1 }),
        expect.objectContaining({ id: 'b', number: 2 }),
      ],
      nextNumber: 3,
    });
    state = locationsReducer(state, {
      type: 'import',
      mode: 'replace',
      locations: [{ id: 'x', name: '', lng: -105, lat: 39.7 }],
    });
    expect(state.present.locations).toEqual([
      expect.objectContaining({ id: 'x', number: 1, name: 'Stop 1' }),
    ]);
    expect(locationsReducer(state, { type: 'undo' }).present.nextNumber).toBe(3);
  });

  it('keeps a bounded history', () => {
    let state = initialState();
    for (let i = 0; i < MAX_HISTORY + 10; i++) state = locationsReducer(state, add(`p${i}`));
    expect(state.past).toHaveLength(MAX_HISTORY);
  });
});
