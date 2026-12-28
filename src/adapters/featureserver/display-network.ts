import { FeatureServerClient, type FetchLike, type SquarePayload } from './client';
import { DEFAULT_PRESET, parseLayerUrl, type StreetCollection, toStreetFeatures } from './layer';

export type NetworkBounds = readonly [west: number, south: number, east: number, north: number];
// Display safeguards only; these do not limit walkshed retrieval or define network coverage.
export interface NetworkLoadProgress {
  pages: number;
  features: number;
}
export const NETWORK_DISPLAY_OPTIONS = {
  pageCap: 16,
  maxPageSize: 2000,
  maxFeatures: 30000,
  timeoutMs: 15000,
};
const CACHE_FEATURES = 50000;
const CACHE_VIEWS = 24;

export class NetworkDisplayLimitError extends Error {
  constructor(readonly preview: StreetCollection) {
    super('Too many streets to display in this view.');
  }
}

function validatedCollection(payload: SquarePayload) {
  const { collection, report } = toStreetFeatures(
    payload.features,
    DEFAULT_PRESET,
    payload.objectIdField,
  );
  const invalidLines = collection.features.some((feature) => {
    const lines =
      feature.geometry.type === 'LineString'
        ? [feature.geometry.coordinates]
        : feature.geometry.coordinates;
    return lines.length === 0 || lines.some((line) => line.length < 2);
  });
  if (report.skipped || invalidLines || collection.features.length !== payload.features.length)
    throw new Error('The street response could not be displayed completely.');
  return collection;
}

interface CachedView {
  source: string;
  bounds: NetworkBounds;
  collection: StreetCollection;
}
function overlaps(a: NetworkBounds, b: NetworkBounds): boolean {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}
/** Subtract complete cached rectangles; never treat a bounding-box union as coverage. */
export function uncovered(
  bounds: NetworkBounds,
  views: readonly { bounds: NetworkBounds }[],
): NetworkBounds[] {
  let remaining = [bounds];
  for (const { bounds: cover } of views) {
    remaining = remaining.flatMap((box): NetworkBounds[] => {
      const west = Math.max(box[0], cover[0]);
      const south = Math.max(box[1], cover[1]);
      const east = Math.min(box[2], cover[2]);
      const north = Math.min(box[3], cover[3]);
      if (west >= east || south >= north) return [box];
      const parts: NetworkBounds[] = [
        [box[0], box[1], west, box[3]],
        [east, box[1], box[2], box[3]],
        [west, box[1], east, south],
        [west, north, east, box[3]],
      ];
      return parts.filter((part) => part[0] < part[2] && part[1] < part[3]);
    });
  }
  return remaining;
}
function padded(bounds: NetworkBounds): NetworkBounds {
  const dx = (bounds[2] - bounds[0]) * 0.15;
  const dy = (bounds[3] - bounds[1]) * 0.15;
  return [
    Math.max(-180, Math.floor((bounds[0] - dx) * 1e6) / 1e6),
    Math.max(-90, Math.floor((bounds[1] - dy) * 1e6) / 1e6),
    Math.min(180, Math.ceil((bounds[2] + dx) * 1e6) / 1e6),
    Math.min(90, Math.ceil((bounds[3] + dy) * 1e6) / 1e6),
  ];
}

/** Independent, bounded display queries. Never reads or changes the analysis worker's cache. */
export class DisplayNetworkLoader {
  private readonly client: FeatureServerClient;
  private cache: CachedView[] = [];
  private merged: { source: string; collection: StreetCollection } | null = null;
  constructor(fetchImpl?: FetchLike, source?: string | null, token?: string) {
    this.client = new FeatureServerClient(fetchImpl);
    if (source && token) this.client.setCredentials(source, token);
  }

  async load(
    address: string,
    bounds: NetworkBounds,
    signal: AbortSignal,
  ): Promise<StreetCollection> {
    return this.loadViews(address, [bounds], signal);
  }

  async loadViews(
    address: string,
    views: readonly NetworkBounds[],
    signal: AbortSignal,
    onProgress?: (progress: NetworkLoadProgress) => void,
    pad = true,
  ): Promise<StreetCollection> {
    const parsed = parseLayerUrl(address);
    if (!parsed.ok) throw new Error(parsed.error);
    if (
      !views.length ||
      views.some(
        (bounds) =>
          !bounds.every(Number.isFinite) ||
          bounds[0] >= bounds[2] ||
          bounds[1] >= bounds[3] ||
          bounds[0] < -180 ||
          bounds[2] > 180 ||
          bounds[1] < -90 ||
          bounds[3] > 90,
      )
    )
      throw new Error('Invalid map extent.');
    if (signal.aborted) throw new Error('Network display request cancelled.');
    const available = this.cache.filter((entry) => entry.source === parsed.base);
    if (views.every((bounds) => !uncovered(bounds, available).length)) {
      const touched = available.filter((entry) =>
        views.some((bounds) => overlaps(entry.bounds, bounds)),
      );
      this.cache = [...this.cache.filter((entry) => !touched.includes(entry)), ...touched];
      return this.collection(parsed.base);
    }
    const queries: NetworkBounds[] = [];
    for (const bounds of views) {
      const queryBounds = pad ? padded(bounds) : bounds;
      const covered = [...available, ...queries.map((bounds) => ({ bounds }))];
      const missing = uncovered(queryBounds, covered);
      // Limit fragmentation within each station area without joining distant areas.
      queries.push(...(missing.length > 8 ? [queryBounds] : missing));
    }
    const additions: CachedView[] = [];
    const completedCache = () => {
      const touched = available.filter((entry) =>
        views.some((bounds) => overlaps(entry.bounds, bounds)),
      );
      const next = [
        ...this.cache.filter((entry) => !touched.includes(entry)),
        ...touched,
        ...additions,
      ];
      while (
        next.length > CACHE_VIEWS ||
        next.reduce((total, entry) => total + entry.collection.features.length, 0) > CACHE_FEATURES
      )
        next.shift();
      return next;
    };
    const keep = (next: CachedView[]) => {
      this.cache = next;
      this.merged = null;
    };
    // Cache complete rectangles only. Part of a paginated rectangle is display-only.
    const limit = (partial?: StreetCollection) => {
      const features = new Map<number, StreetCollection['features'][number]>();
      for (const entry of [...available, ...additions])
        for (const street of entry.collection.features)
          features.set(street.properties.fsId, street);
      for (const street of partial?.features ?? []) features.set(street.properties.fsId, street);
      keep(completedCache());
      return new NetworkDisplayLimitError({
        type: 'FeatureCollection',
        features: [...features.values()],
      });
    };
    let pages = 0;
    let features = 0;
    onProgress?.({ pages, features });
    for (const query of queries) {
      if (pages >= NETWORK_DISPLAY_OPTIONS.pageCap) throw limit();
      let preview: StreetCollection | undefined;
      const reply = await this.client.fetchSquare(parsed.base, query, signal, {
        ...NETWORK_DISPLAY_OPTIONS,
        onDisplayLimit: (payload) => {
          preview = validatedCollection(payload);
        },
        pageCap: NETWORK_DISPLAY_OPTIONS.pageCap - pages,
        maxFeatures: NETWORK_DISPLAY_OPTIONS.maxFeatures - features,
        onPage: (progress) => {
          if (!signal.aborted)
            onProgress?.({ pages: pages + progress.pages, features: features + progress.features });
        },
      });
      if (signal.aborted) throw new Error('Network display request cancelled.');
      if (!reply.ok) {
        if (reply.tooBig) throw limit(preview);
        throw new Error(reply.error);
      }
      const collection = validatedCollection(reply.payload);
      pages += reply.pages;
      features += collection.features.length;
      additions.push({ source: parsed.base, bounds: query, collection });
    }
    if (signal.aborted) throw new Error('Network display request cancelled.');
    const next = completedCache();
    const retained = next.filter((entry) => entry.source === parsed.base);
    if (views.some((bounds) => uncovered(bounds, retained).length)) throw limit();
    keep(next);
    return this.collection(parsed.base);
  }

  /** Stable on cache hits, so returning to loaded areas does not rebuild the map source. */
  private collection(source: string): StreetCollection {
    if (this.merged?.source === source) return this.merged.collection;
    const features = new Map<number, StreetCollection['features'][number]>();
    for (const entry of this.cache)
      if (entry.source === source)
        for (const feature of entry.collection.features)
          features.set(feature.properties.fsId, feature);
    const collection: StreetCollection = {
      type: 'FeatureCollection',
      features: [...features.values()].sort((a, b) => a.properties.fsId - b.properties.fsId),
    };
    this.merged = { source, collection };
    return collection;
  }
}
