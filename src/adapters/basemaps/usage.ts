/**
 * Basemap traffic for this page session, added up from increments the service
 * worker (public/sw.js) posts. Only production builds register the service
 * worker, so development builds report that traffic is not measured.
 */

export interface BasemapUsage {
  /** Basemap requests made by the map. */
  requests: number;
  /** Of those, answered from the service worker cache. */
  fromCache: number;
  /** Bytes received from the network, as delivered (uncompressed), including background refreshes. */
  bytes: number;
  /** Of `bytes`, background refreshes of cached responses. */
  refreshBytes: number;
  /** Compressed bytes transferred; null when the server does not report sizes. */
  transferBytes: number | null;
}

export type BasemapMeasurement =
  | { state: 'measured'; usage: BasemapUsage }
  | { state: 'development' }
  | { state: 'unavailable' };

interface Delta {
  requests: number;
  fromCache: number;
  bytes: number;
  refreshBytes: number;
  transferBytes: number;
  reported: boolean;
}

function isDelta(value: unknown): value is Delta {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    ['requests', 'fromCache', 'bytes', 'refreshBytes', 'transferBytes'].every(
      (k) => typeof v[k] === 'number' && Number.isFinite(v[k] as number) && (v[k] as number) >= 0,
    ) && typeof v.reported === 'boolean'
  );
}

/** Adds a service worker message to the totals; returns the totals unchanged for other messages. */
export function addBasemapDelta(usage: BasemapUsage, message: unknown): BasemapUsage {
  if (typeof message !== 'object' || message === null) return usage;
  const m = message as { type?: unknown; delta?: unknown };
  if (m.type !== 'basemap-usage' || !isDelta(m.delta)) return usage;
  const d = m.delta;
  return {
    requests: usage.requests + d.requests,
    fromCache: usage.fromCache + d.fromCache,
    bytes: usage.bytes + d.bytes,
    refreshBytes: usage.refreshBytes + d.refreshBytes,
    transferBytes:
      usage.transferBytes === null && !d.reported
        ? null
        : (usage.transferBytes ?? 0) + d.transferBytes,
  };
}

export const EMPTY_BASEMAP_USAGE: BasemapUsage = {
  requests: 0,
  fromCache: 0,
  bytes: 0,
  refreshBytes: 0,
  transferBytes: null,
};

let measurement: BasemapMeasurement = { state: 'development' };
const listeners = new Set<(m: BasemapMeasurement) => void>();

function publish(next: BasemapMeasurement): void {
  measurement = next;
  for (const listener of listeners) listener(next);
}

/**
 * Starts listening for service worker increments. `registered` is the
 * registration promise, or null when no service worker is registered.
 */
export function startBasemapUsage(registered: Promise<unknown> | null): void {
  if (registered === null || typeof navigator === 'undefined' || !navigator.serviceWorker) {
    publish({ state: 'development' });
    return;
  }
  let usage = EMPTY_BASEMAP_USAGE;
  publish({ state: 'measured', usage });
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    const next = addBasemapDelta(usage, event.data);
    if (next === usage) return;
    usage = next;
    publish({ state: 'measured', usage });
  });
  navigator.serviceWorker.startMessages();
  registered.catch(() => publish({ state: 'unavailable' }));
}

export function basemapMeasurement(): BasemapMeasurement {
  return measurement;
}

export function onBasemapMeasurement(listener: (m: BasemapMeasurement) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
