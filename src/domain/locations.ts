/** User-placed stops with undo history. Pure: no React, DOM, map or storage access. */

export const MAX_LOCATIONS = 100;
export const MAX_HISTORY = 50;
const CLEAR_STOPS_CHANGE = 'clear all stops';

/** Matches the map's movement limits (Colorado with a margin). */
export const LOCATION_BOUNDS = { west: -112.5, south: 34.5, east: -97.5, north: 43.5 } as const;

/** A user-defined origin, called a "stop" in the interface (decision 0033). */
export interface Location {
  sourceId?: string;
  id: string;
  /** Stable stop number shown on the list badge. Never reused within one numbering sequence. */
  number: number;
  name: string;
  /** WGS 84 decimal degrees. */
  lng: number;
  lat: number;
}

/** A stop before the reducer assigns its number, for example from an uploaded file. */
export type NewLocation = Omit<Location, 'number'>;

export interface LocationSet {
  locations: Location[];
  /** Number to assign to the next stop in the current numbering sequence. */
  nextNumber: number;
}

interface HistoryEntry {
  set: LocationSet;
  /** The change between this entry and the next state, e.g. "delete Stop 2". */
  change: string;
  /** Clearing or replacing all stops starts a new numbering sequence. */
  resetsNumbering?: true;
}

export interface LocationsState {
  present: LocationSet;
  past: HistoryEntry[];
  future: HistoryEntry[];
}

export type LocationsAction =
  | { type: 'restore'; set: LocationSet }
  | { type: 'import'; locations: readonly NewLocation[]; mode: 'append' | 'replace' }
  | {
      type: 'replace-test-stations';
      locations: readonly NewLocation[];
      presetIds: ReadonlySet<string>;
    }
  | { type: 'add'; id: string; lng: number; lat: number; name?: string }
  | { type: 'move'; id: string; lng: number; lat: number }
  | { type: 'rename'; id: string; name: string }
  | { type: 'remove'; id: string }
  | { type: 'clear' }
  | { type: 'undo' }
  | { type: 'redo' };

export const EMPTY_SET: LocationSet = { locations: [], nextNumber: 1 };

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

export function defaultStopName(number: number): string {
  return `Stop ${number}`;
}

/** Names a stop in messages; a renamed stop keeps its number visible, e.g. "Union (Stop 2)". */
export function stopReference(stop: Pick<Location, 'number' | 'name'>): string {
  const label = defaultStopName(stop.number);
  return stop.name === label ? label : `${stop.name} (${label})`;
}

/** Validate and number an import before making one atomic history entry. */
export function importLocations(
  current: LocationSet,
  incoming: readonly NewLocation[],
  mode: 'append' | 'replace',
): LocationSet | null {
  const base = mode === 'append' ? current : EMPTY_SET;
  if (
    !incoming.length ||
    base.locations.length + incoming.length > MAX_LOCATIONS ||
    base.nextNumber + incoming.length > Number.MAX_SAFE_INTEGER
  )
    return null;
  const ids = new Set(base.locations.map((row) => row.id));
  const added: Location[] = [];
  for (const row of incoming) {
    if (!inBounds(row.lng, row.lat) || !row.id || ids.has(row.id) || row.name.length > 200)
      return null;
    ids.add(row.id);
    const number = base.nextNumber + added.length;
    added.push({ ...row, number, name: row.name.trim() || defaultStopName(number) });
  }
  return { locations: [...base.locations, ...added], nextNumber: base.nextNumber + added.length };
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

/** Undo and redo never hand out a number twice, except across a reset of the sequence. */
function restoreSet(entry: HistoryEntry, present: LocationSet): LocationSet {
  if (entry.resetsNumbering) return entry.set;
  return { ...entry.set, nextNumber: Math.max(present.nextNumber, entry.set.nextNumber) };
}

function find(set: LocationSet, id: string): Location | undefined {
  return set.locations.find((location) => location.id === id);
}

const count = (n: number) => `${n} ${n === 1 ? 'stop' : 'stops'}`;

export function locationsReducer(state: LocationsState, action: LocationsAction): LocationsState {
  const { present } = state;
  switch (action.type) {
    case 'restore':
      return initialState(action.set);
    case 'import': {
      const next = importLocations(present, action.locations, action.mode);
      if (!next) return state;
      const n = count(action.locations.length);
      return action.mode === 'append'
        ? commit(state, next, `append ${n}`)
        : commit(state, next, `replace with ${n}`, true);
    }
    case 'replace-test-stations': {
      const retained = present.locations.filter((station) => !action.presetIds.has(station.id));
      const next = importLocations({ ...present, locations: retained }, action.locations, 'append');
      return next ? commit(state, next, 'replace test stops') : state;
    }
    case 'add': {
      if (
        present.locations.length >= MAX_LOCATIONS ||
        present.nextNumber >= Number.MAX_SAFE_INTEGER ||
        !inBounds(action.lng, action.lat) ||
        find(present, action.id)
      )
        return state;
      const number = present.nextNumber;
      const stop: Location = {
        id: action.id,
        number,
        name: action.name?.trim() || defaultStopName(number),
        lng: action.lng,
        lat: action.lat,
      };
      return commit(
        state,
        { locations: [...present.locations, stop], nextNumber: number + 1 },
        `add ${stopReference(stop)}`,
      );
    }
    case 'move': {
      const stop = find(present, action.id);
      if (!stop || !inBounds(action.lng, action.lat)) return state;
      if (stop.lng === action.lng && stop.lat === action.lat) return state;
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
        `move ${stopReference(stop)}`,
      );
    }
    case 'rename': {
      const stop = find(present, action.id);
      const name = action.name.trim();
      if (!stop || name === '' || name.length > 200 || name === stop.name) return state;
      return commit(
        state,
        {
          ...present,
          locations: present.locations.map((location) =>
            location.id === action.id ? { ...location, name } : location,
          ),
        },
        `rename ${stopReference(stop)}`,
      );
    }
    case 'remove': {
      const stop = find(present, action.id);
      if (!stop) return state;
      return commit(
        state,
        { ...present, locations: present.locations.filter((l) => l.id !== action.id) },
        `delete ${stopReference(stop)}`,
      );
    }
    case 'clear':
      if (present.locations.length === 0) return state;
      return commit(state, EMPTY_SET, CLEAR_STOPS_CHANGE, true);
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

export function stopsBeforeClear(state: LocationsState): LocationSet | undefined {
  const lastChange = state.past.at(-1);
  return lastChange?.change === CLEAR_STOPS_CHANGE ? lastChange.set : undefined;
}

export const willRedoClearStops = (state: LocationsState) =>
  redoChange(state) === CLEAR_STOPS_CHANGE;
