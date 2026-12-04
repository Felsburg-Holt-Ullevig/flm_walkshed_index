import { parseLayerUrl } from '../featureserver/layer';

/**
 * Browser storage for the street layer address used by walkshed builds. Only the
 * address is kept; the street network itself is never stored.
 */
export const WALKSHED_SOURCE_STORAGE_KEY = 'flm-walkshed-index:walkshed-source';
export const WALKSHED_SOURCE_FORMAT_VERSION = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Returns the layer address (the parseLayerUrl base: the full address ending in
 * /FeatureServer/<n>, without a trailing slash) for a valid stored document. Returns
 * null for unreadable text, another format version, or an address that is not a
 * valid layer address.
 */
export function parseStoredSource(text: string | null): string | null {
  if (text === null) return null;
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(doc) || doc.version !== WALKSHED_SOURCE_FORMAT_VERSION) return null;
  const parsed = parseLayerUrl(doc.url);
  return parsed.ok ? parsed.base : null;
}

// Storage can be unavailable (private browsing, blocked site data); the app then works
// without a remembered address.
export function loadWalkshedSource(
  storage: Storage | undefined = globalThis.localStorage,
): string | null {
  try {
    return parseStoredSource(storage?.getItem(WALKSHED_SOURCE_STORAGE_KEY) ?? null);
  } catch {
    return null;
  }
}

/**
 * Stores the normalized layer address, or removes the entry when url is null. An
 * address that is not a valid layer address is not written. Returns false when it
 * was not written (invalid address, storage throws or is absent).
 */
export function saveWalkshedSource(
  url: string | null,
  storage: Storage | undefined = globalThis.localStorage,
): boolean {
  if (storage === undefined) return false;
  try {
    if (url === null) {
      storage.removeItem(WALKSHED_SOURCE_STORAGE_KEY);
      return true;
    }
    const parsed = parseLayerUrl(url);
    if (!parsed.ok) return false;
    storage.setItem(
      WALKSHED_SOURCE_STORAGE_KEY,
      JSON.stringify({ version: WALKSHED_SOURCE_FORMAT_VERSION, url: parsed.base }),
    );
    return true;
  } catch {
    return false;
  }
}
