import { FeatureServerClient, type FetchLike } from './client';
import { DEFAULT_PRESET, parseLayerUrl, type StreetCollection, toStreetFeatures } from './layer';

export type NetworkBounds = readonly [west: number, south: number, east: number, north: number];
// Display safeguards only; these do not limit walkshed retrieval or define network coverage.
export const NETWORK_MIN_ZOOM = 13;
export const NETWORK_DISPLAY_OPTIONS = {
  pageCap: 16,
  maxPageSize: 2000,
  maxFeatures: 30000,
  timeoutMs: 15000,
};
const CACHE_FEATURES = 50000;
const CACHE_VIEWS = 6;

interface CachedView {
  source: string;
  bounds: NetworkBounds;
  collection: StreetCollection;
}
function contains(outer: NetworkBounds, inner: NetworkBounds): boolean {
  return (
    outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3]
  );
}
function padded(bounds: NetworkBounds): NetworkBounds {
  const dx = (bounds[2] - bounds[0]) * 0.15;
  const dy = (bounds[3] - bounds[1]) * 0.15;
  return [
    Math.max(-180, bounds[0] - dx),
    Math.max(-90, bounds[1] - dy),
    Math.min(180, bounds[2] + dx),
    Math.min(90, bounds[3] + dy),
  ];
}

/** Independent, bounded display queries. Never reads or changes the analysis worker's cache. */
export class DisplayNetworkLoader {
  private readonly client: FeatureServerClient;
  private cache: CachedView[] = [];
  constructor(fetchImpl?: FetchLike) {
    this.client = new FeatureServerClient(fetchImpl);
  }

  async load(
    address: string,
    bounds: NetworkBounds,
    signal: AbortSignal,
  ): Promise<StreetCollection> {
    const parsed = parseLayerUrl(address);
    if (!parsed.ok) throw new Error(parsed.error);
    if (
      !bounds.every(Number.isFinite) ||
      bounds[0] >= bounds[2] ||
      bounds[1] >= bounds[3] ||
      bounds[0] < -180 ||
      bounds[2] > 180 ||
      bounds[1] < -90 ||
      bounds[3] > 90
    )
      throw new Error('Invalid map extent.');
    if (signal.aborted) throw new Error('Network display request cancelled.');
    const found = this.cache.find(
      (entry) => entry.source === parsed.base && contains(entry.bounds, bounds),
    );
    if (found) {
      this.cache = [...this.cache.filter((entry) => entry !== found), found];
      return found.collection;
    }
    const queryBounds = padded(bounds);
    const reply = await this.client.fetchSquare(
      parsed.base,
      queryBounds,
      signal,
      NETWORK_DISPLAY_OPTIONS,
    );
    if (signal.aborted) throw new Error('Network display request cancelled.');
    if (!reply.ok)
      throw new Error(
        reply.tooBig
          ? 'Too many streets to display at this scale. Zoom in and try again.'
          : reply.error,
      );
    const { collection, report } = toStreetFeatures(
      reply.payload.features,
      DEFAULT_PRESET,
      reply.payload.objectIdField,
    );
    const invalidLines = collection.features.some((feature) => {
      const lines =
        feature.geometry.type === 'LineString'
          ? [feature.geometry.coordinates]
          : feature.geometry.coordinates;
      return lines.length === 0 || lines.some((line) => line.length < 2);
    });
    if (
      report.skipped ||
      invalidLines ||
      collection.features.length !== reply.payload.features.length
    )
      throw new Error('The street response could not be displayed completely.');
    this.cache.push({ source: parsed.base, bounds: queryBounds, collection });
    while (
      this.cache.length > CACHE_VIEWS ||
      this.cache.reduce((total, entry) => total + entry.collection.features.length, 0) >
        CACHE_FEATURES
    )
      this.cache.shift();
    return collection;
  }
}
