/** User-placed locations with undo history. Pure: no React, DOM, map or storage access. */

export const MAX_LOCATIONS = 100;
export const MAX_HISTORY = 50;

/** Matches the map's movement limits (Colorado with a margin). */
export const LOCATION_BOUNDS = { west: -112.5, south: 34.5, east: -97.5, north: 43.5 } as const;

export interface Location {
  id: string;
  number: number;
  name: string;
  /** WGS 84 decimal degrees. */
  lng: number;
  lat: number;
}

export interface LocationSet {
  locations: Location[];
  /** Number to assign to the next point in the current numbering sequence. */
  nextNumber: number;
}

interface HistoryEntry {
  set: LocationSet;
  /** The change between this entry and the next state, e.g. "delete Point 2". */
  change: string;
  resetsNumbering?: true;
}

export interface LocationsState {
  present: LocationSet;
  past: HistoryEntry[];
  future: HistoryEntry[];
}

export type LocationsAction =
  | { type: 'add'; id: string; lng: number; lat: number; name?: string }
  | {
      type: 'addMany';
      points: readonly { id: string; lng: number; lat: number; name?: string }[];
      replace: boolean;
      change: string;
    }
  | { type: 'move'; id: string; lng: number; lat: number }
  | { type: 'edit'; id: string; name: string; lng: number; lat: number }
  | { type: 'remove'; id: string }
  | { type: 'clear' }
  | { type: 'load'; set: LocationSet }
  | { type: 'undo' }
  | { type: 'redo' };

export const EMPTY_SET: LocationSet = { locations: [], nextNumber: 1 };
const CLEAR_CHANGE = 'clear all points';

export function initialState(set: LocationSet = EMPTY_SET): LocationsState {
  return { present: set, past: [], future: [] };
}

export function inBounds(lng: number, lat: number): boolean {
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= LOCATION_BOUNDS.west &&
    lng <= LOCATION_BOUNDS.east &&
    lat >= LOCATION_BOUNDS.south &&
    lat <= LOCATION_BOUNDS.north
  );
}

function commit(
  state: LocationsState,
  set: LocationSet,
  change: string,
  resetsNumbering = false,
): LocationsState {
  const entry: HistoryEntry = { set: state.present, change };
  if (resetsNumbering) entry.resetsNumbering = true;
  const past = [...state.past, entry].slice(-MAX_HISTORY);
  return { present: set, past, future: [] };
}

function restoreSet(entry: HistoryEntry, present: LocationSet): LocationSet {
  // Clearing or replacing points starts a new numbering sequence.
  if (entry.resetsNumbering) return entry.set;
  return { ...entry.set, nextNumber: Math.max(present.nextNumber, entry.set.nextNumber) };
}

export function defaultPointName(number: number): string {
  return `Point ${number}`;
}

export function pointReference(point: Pick<Location, 'number' | 'name'>): string {
  const label = defaultPointName(point.number);
  return point.name === label ? label : `${point.name} (${label})`;
}

function nameOf(set: LocationSet, id: string): string | undefined {
  return set.locations.find((location) => location.id === id)?.name;
}

export function locationsReducer(state: LocationsState, action: LocationsAction): LocationsState {
  const { present } = state;
  switch (action.type) {
    case 'load':
      return initialState(action.set);
    case 'add': {
      if (
        present.locations.length >= MAX_LOCATIONS ||
        present.nextNumber >= Number.MAX_SAFE_INTEGER ||
        !inBounds(action.lng, action.lat)
      )
        return state;
      if (nameOf(present, action.id) !== undefined) return state;
      const number = present.nextNumber;
      const point = {
        id: action.id,
        number,
        name: action.name?.trim() || defaultPointName(number),
        lng: action.lng,
        lat: action.lat,
      };
      return commit(
        state,
        {
          locations: [...present.locations, point],
          nextNumber: number + 1,
        },
        `add ${pointReference(point)}`,
      );
    }
    case 'addMany': {
      const base = action.replace ? EMPTY_SET : present;
      if (
        action.points.length === 0 ||
        base.locations.length + action.points.length > MAX_LOCATIONS ||
        base.nextNumber + action.points.length > Number.MAX_SAFE_INTEGER
      )
        return state;
      const ids = new Set(base.locations.map((point) => point.id));
      const imported: Location[] = [];
      for (const { id, lng, lat, name } of action.points) {
        if (!inBounds(lng, lat) || ids.has(id)) return state;
        ids.add(id);
        const number = base.nextNumber + imported.length;
        imported.push({ id, lng, lat, number, name: name?.trim() || defaultPointName(number) });
      }
      return commit(
        state,
        {
          locations: [...base.locations, ...imported],
          nextNumber: base.nextNumber + imported.length,
        },
        action.change,
        action.replace,
      );
    }
    case 'move': {
      const name = nameOf(present, action.id);
      if (name === undefined || !inBounds(action.lng, action.lat)) return state;
      return commit(
        state,
        {
          ...present,
          locations: present.locations.map((location) =>
            location.id === action.id
              ? { ...location, lng: action.lng, lat: action.lat }
              : location,
          ),
        },
        `move ${name}`,
      );
    }
    case 'edit': {
      const name = nameOf(present, action.id);
      const next = action.name.trim();
      if (name === undefined || next === '' || !inBounds(action.lng, action.lat)) return state;
      const current = present.locations.find((l) => l.id === action.id);
      if (current?.name === next && current.lng === action.lng && current.lat === action.lat)
        return state;
      return commit(
        state,
        {
          ...present,
          locations: present.locations.map((location) =>
            location.id === action.id
              ? { ...location, name: next, lng: action.lng, lat: action.lat }
              : location,
          ),
        },
        `edit ${name}`,
      );
    }
    case 'remove': {
      const point = present.locations.find((location) => location.id === action.id);
      if (!point) return state;
      return commit(
        state,
        { ...present, locations: present.locations.filter((l) => l.id !== action.id) },
        `delete ${pointReference(point)}`,
      );
    }
    case 'clear':
      if (present.locations.length === 0) return state;
      return commit(state, EMPTY_SET, CLEAR_CHANGE, true);
    case 'undo': {
      const entry = state.past.at(-1);
      if (!entry) return state;
      return {
        present: restoreSet(entry, present),
        past: state.past.slice(0, -1),
        future: [{ ...entry, set: present }, ...state.future],
      };
    }
    case 'redo': {
      const entry = state.future[0];
      if (!entry) return state;
      return {
        present: restoreSet(entry, present),
        past: [...state.past, { ...entry, set: present }],
        future: state.future.slice(1),
      };
    }
  }
}

export const undoChange = (state: LocationsState) => state.past.at(-1)?.change;
export const redoChange = (state: LocationsState) => state.future[0]?.change;
