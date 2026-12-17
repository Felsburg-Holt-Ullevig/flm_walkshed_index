import { inBounds, type Location, type LocationSet, MAX_LOCATIONS } from '../../domain/locations';

/** Browser storage for the user's stops. Undo history is not kept across reloads. */
export const LOCATIONS_STORAGE_KEY = 'flm-walkshed-index:locations';
export const LOCATIONS_FORMAT_VERSION = 2;

const MAX_NAME_LENGTH = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStopNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function migrateLocations(locations: Location[], nextNumber: number): LocationSet {
  const candidates = locations.map(({ name }) => {
    const match = /^(?:Point|Stop) ([1-9][0-9]*)$/.exec(name);
    const number = Number(match?.[1]);
    return isStopNumber(number) && number < nextNumber ? number : null;
  });
  const used = new Set(
    candidates.filter((n) => n !== null && candidates.indexOf(n) === candidates.lastIndexOf(n)),
  );
  let nextUnused = 1;
  for (const [index, location] of locations.entries()) {
    const candidate = candidates[index];
    if (candidate && used.has(candidate)) {
      location.number = candidate;
    } else if (nextNumber < Number.MAX_SAFE_INTEGER) {
      location.number = nextNumber++;
    } else {
      // A legacy counter at the integer limit still needs to preserve saved stops.
      while (used.has(nextUnused)) nextUnused++;
      location.number = nextUnused++;
    }
  }
  return { locations, nextNumber };
}

/** Validates a stored document and upgrades the legacy format without changing stop names. */
export function parseStoredLocations(text: string | null): LocationSet | null {
  if (text === null) return null;
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(doc) || (doc.version !== 1 && doc.version !== LOCATIONS_FORMAT_VERSION))
    return null;
  return doc.version === 1 ? readLocationSet(doc, true) : validateLocationSet(doc);
}

/** Validates numbered stops and copies only the fields supported by the current format. */
export function validateLocationSet(value: unknown): LocationSet | null {
  return isRecord(value) ? readLocationSet(value, false) : null;
}

function readLocationSet(value: Record<string, unknown>, legacy: boolean): LocationSet | null {
  const { locations, nextNumber } = value;
  if (!Array.isArray(locations) || locations.length > MAX_LOCATIONS) return null;
  if (!isStopNumber(nextNumber)) return null;
  const ids = new Set<string>();
  const numbers = new Set<number>();
  const stops: Location[] = [];
  for (const item of locations) {
    if (!isRecord(item)) return null;
    const { id, name, lng, lat, sourceId } = item;
    if (typeof id !== 'string' || id === '' || ids.has(id)) return null;
    if (typeof name !== 'string' || name.trim() === '' || name.length > MAX_NAME_LENGTH)
      return null;
    if (typeof lng !== 'number' || typeof lat !== 'number' || !inBounds(lng, lat)) return null;
    if (
      sourceId !== undefined &&
      (typeof sourceId !== 'string' || sourceId.length > MAX_NAME_LENGTH)
    )
      return null;
    let number = 0;
    if (!legacy) {
      const stored = item.number;
      if (!isStopNumber(stored) || stored >= nextNumber || numbers.has(stored)) return null;
      number = stored;
      numbers.add(number);
    }
    ids.add(id);
    stops.push({ ...(sourceId === undefined ? {} : { sourceId }), id, number, name, lng, lat });
  }
  return legacy ? migrateLocations(stops, nextNumber) : { locations: stops, nextNumber };
}

export function serializeLocations(set: LocationSet): string {
  return JSON.stringify({ version: LOCATIONS_FORMAT_VERSION, ...set });
}

// Storage can be unavailable (private browsing, blocked site data); the app then works unsaved.
export function loadLocations(
  storage: Storage | undefined = globalThis.localStorage,
): LocationSet | null {
  try {
    return parseStoredLocations(storage?.getItem(LOCATIONS_STORAGE_KEY) ?? null);
  } catch {
    return null;
  }
}

export function saveLocations(
  set: LocationSet,
  storage: Storage | undefined = globalThis.localStorage,
): boolean {
  try {
    storage?.setItem(LOCATIONS_STORAGE_KEY, serializeLocations(set));
    return storage !== undefined;
  } catch {
    return false;
  }
}
