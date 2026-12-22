import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DisplayNetworkLoader,
  type NetworkBounds,
  NetworkDisplayLimitError,
  uncovered,
} from '../../adapters/featureserver/display-network';
import type { StreetCollection } from '../../adapters/featureserver/layer';
import {
  clipNetwork,
  type NetworkScope,
  networkScope,
  scopeViews,
} from '../../adapters/featureserver/network-scope';
import type { DisplayStreets, FillFeature } from '../../application/walkshed/protocol';
import { NETWORK_LAYER_DELAY_MS } from '../timing';
import type { MapViewport } from './MapView';

interface DisplayRequest {
  loader: DisplayNetworkLoader;
  scope: NetworkScope;
  key: string;
}

export function useNetworkLayer(
  source: string | null,
  enabled: boolean,
  viewport: MapViewport | null,
  fills: readonly FillFeature[],
  generation: number,
  readNetwork: (scope: NetworkScope) => Promise<DisplayStreets | null>,
  token?: string,
) {
  const loader = useMemo(() => new DisplayNetworkLoader(undefined, source, token), [source, token]);
  const [ready, setReady] = useState<
    (DisplayRequest & { source: string; collection: StreetCollection }) | null
  >(null);
  const [failure, setFailure] = useState<(DisplayRequest & { overLimit: boolean }) | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [dismissed, setDismissed] = useState<{ source: string | null; generation: number } | null>(
    null,
  );
  const prepared = useMemo(() => {
    // Reuse clipped data for cached queries. Weak keys follow the loader's cache lifetime.
    const clipped = new WeakMap<StreetCollection, StreetCollection>();
    try {
      return { scope: networkScope(fills), error: false, clipped };
    } catch {
      return { scope: null, error: true, clipped };
    }
  }, [fills]);
  const { scope, clipped } = prepared;
  const dismissInitialProgress = useCallback(() => {
    setDismissed((current) =>
      current?.source === source && current.generation === generation
        ? current
        : { source, generation },
    );
  }, [source, generation]);
  const views = scope && viewport ? scopeViews(viewport.bounds, scope) : [];
  const boundsKey = JSON.stringify(views);
  const eligible =
    enabled && source !== null && viewport !== null && views.length > 0 && scope !== null;
  const key = JSON.stringify([source, boundsKey, attempt]);
  const [base, setBase] = useState<{
    loader: DisplayNetworkLoader;
    scope: NetworkScope;
    network: DisplayStreets | null;
  } | null>(null);
  useEffect(() => {
    if (!enabled || !source || !scope) return;
    let active = true;
    // Restored projects and an unavailable worker use the independent display loader.
    readNetwork(scope)
      .catch(() => null)
      .then((network) => {
        if (active) setBase({ loader, scope, network });
      });
    return () => {
      active = false;
    };
  }, [enabled, source, loader, scope, readNetwork]);
  const snapshot = base?.loader === loader && base.scope === scope ? base : null;
  useEffect(() => {
    if (!eligible || !source || !scope || !snapshot) return;
    const network = snapshot.network;
    const views: NetworkBounds[] = JSON.parse(boundsKey);
    const coverage = network?.bounds.map((bounds) => ({ bounds })) ?? [];
    const gaps = views.flatMap((view) => uncovered(view, coverage));
    if (network && gaps.length === 0) {
      setReady({ loader, source, scope, key, collection: network.collection });
      setFailure(null);
      return;
    }
    const controller = new AbortController();
    let active = true;
    // Debounce view changes during repeated zooming, panning and panel resizing.
    const timer = setTimeout(() => {
      const prepare = (collection: StreetCollection) => {
        if (!active) return null;
        const cached = clipped.get(collection);
        if (cached) return cached;
        const display = clipNetwork(collection, scope);
        if (network) {
          const ids = new Set(
            network.collection.features.map((feature) => feature.properties.fsId),
          );
          display.features = network.collection.features.concat(
            display.features.filter((feature) => !ids.has(feature.properties.fsId)),
          );
        }
        clipped.set(collection, display);
        return display;
      };
      loader
        .loadViews(source, gaps, controller.signal, undefined, coverage.length === 0)
        .then(prepare)
        .then(
          (collection) => {
            if (active && collection) {
              setReady({ loader, source, scope, key, collection });
              setFailure(null);
            }
          },
          (error: unknown) => {
            if (!active) return;
            if (error instanceof NetworkDisplayLimitError) {
              const preview = prepare(error.preview);
              if (preview?.features.length)
                setReady({ loader, source, scope, key, collection: preview });
            }
            setFailure({
              loader,
              key,
              scope,
              overLimit: error instanceof NetworkDisplayLimitError,
            });
          },
        );
    }, NETWORK_LAYER_DELAY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, boundsKey, eligible, source, scope, clipped, loader, snapshot]);
  const currentError =
    eligible && failure?.loader === loader && failure.key === key && failure.scope === scope
      ? failure
      : null;
  const previous =
    eligible && ready?.loader === loader && ready.source === source && ready.scope === scope
      ? ready.collection
      : null;
  const reused = eligible ? snapshot?.network?.collection : null;
  const collection = previous ?? (reused?.features.length ? reused : null);
  const kind = !enabled
    ? 'off'
    : !source
      ? 'source'
      : prepared.error
        ? 'error'
        : !prepared.scope
          ? 'walkshed'
          : !viewport || !views.length
            ? 'outside'
            : currentError?.overLimit
              ? collection?.features.length
                ? 'limited'
                : 'paused'
              : currentError
                ? 'error'
                : previous
                  ? 'ready'
                  : 'loading';
  const message =
    kind === 'walkshed'
      ? 'Create a walkshed to see nearby pedestrian streets.'
      : kind === 'source'
        ? 'Pedestrian streets are unavailable for this map.'
        : kind === 'loading'
          ? 'Loading pedestrian network…'
          : kind === 'error'
            ? [
                'Pedestrian streets could not be loaded for this view.',
                collection?.features.length
                  ? 'Previously loaded streets are still shown.'
                  : 'Your walksheds are still available.',
              ].join(' ')
            : kind === 'ready' && ready?.key === key && collection?.features.length === 0
              ? 'There are no pedestrian streets to show in this view.'
              : '';
  const loading =
    eligible &&
    !currentError &&
    (ready?.loader !== loader ||
      ready.key !== key ||
      ready?.scope !== scope ||
      ready?.source !== source);
  const notice = useMemo(
    () => ({ message, currentError, viewport, prepared }),
    [message, currentError, viewport, prepared],
  );
  return {
    notice,
    kind,
    collection,
    message,
    loading,
    initialLoading:
      loading &&
      !(ready?.loader === loader && ready.source === source && ready.scope === scope) &&
      !(dismissed?.source === source && dismissed.generation === generation),
    progressDismissed: dismissed?.source === source && dismissed.generation === generation,
    sourceConfigured: source !== null,
    dismissInitialProgress,
    retry: () => setAttempt((value) => value + 1),
  };
}
