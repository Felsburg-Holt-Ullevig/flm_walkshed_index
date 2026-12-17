import { useCallback, useEffect, useMemo, useState } from 'react';
import { DisplayNetworkLoader } from '../../adapters/featureserver/display-network';
import type { StreetCollection } from '../../adapters/featureserver/layer';
import {
  clipNetwork,
  NETWORK_CONTEXT_FEET,
  type NetworkScope,
  networkScope,
  scopeViews,
} from '../../adapters/featureserver/network-scope';
import type { FillFeature } from '../../application/walkshed/protocol';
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
  token?: string,
) {
  const loader = useMemo(() => new DisplayNetworkLoader(undefined, source, token), [source, token]);
  const [ready, setReady] = useState<
    (DisplayRequest & { source: string; collection: StreetCollection }) | null
  >(null);
  const [failure, setFailure] = useState<(DisplayRequest & { message: string }) | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [dismissed, setDismissed] = useState<{ source: string | null; generation: number } | null>(
    null,
  );
  const prepared = useMemo(() => {
    // Reuse clipped data for cached queries. Weak keys follow the loader's cache lifetime.
    const clipped = new WeakMap<StreetCollection, StreetCollection>();
    try {
      return { scope: networkScope(fills), error: null, clipped };
    } catch (error) {
      return {
        scope: null,
        error: error instanceof Error ? error.message : String(error),
        clipped,
      };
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
  useEffect(() => {
    if (!eligible || !source || !scope) return;
    const controller = new AbortController();
    let active = true;
    // Debounce view changes during repeated zooming, panning and panel resizing.
    const timer = setTimeout(() => {
      loader
        .loadViews(source, JSON.parse(boundsKey), controller.signal)
        .then((collection) => {
          if (!active) return null;
          const cached = clipped.get(collection);
          if (cached) return cached;
          const display = clipNetwork(collection, scope);
          clipped.set(collection, display);
          return display;
        })
        .then(
          (collection) => {
            if (active && collection) {
              setReady({ loader, source, scope, key, collection });
              setFailure(null);
            }
          },
          (error: unknown) => {
            if (active)
              setFailure({
                loader,
                key,
                scope,
                message: error instanceof Error ? error.message : String(error),
              });
          },
        );
    }, NETWORK_LAYER_DELAY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, boundsKey, eligible, source, scope, clipped, loader]);
  const currentError =
    eligible && failure?.loader === loader && failure.key === key && failure.scope === scope
      ? failure
      : null;
  const collection =
    eligible && ready?.loader === loader && ready.source === source && ready.scope === scope
      ? ready.collection
      : null;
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
            : currentError
              ? 'error'
              : collection
                ? 'ready'
                : 'loading';
  const message =
    kind === 'walkshed'
      ? `Generate a walkshed to view the pedestrian network within it and ${NETWORK_CONTEXT_FEET.toLocaleString('en-US')} feet beyond.`
      : kind === 'outside'
        ? 'Pan back to a generated walkshed to view the pedestrian network.'
        : kind === 'source'
          ? 'Set a street source in the sidebar’s Developer Settings to view the pedestrian network.'
          : kind === 'loading'
            ? 'Loading pedestrian network…'
            : kind === 'error'
              ? `${collection?.features.length ? 'Could not refresh the pedestrian network. Previously loaded streets are shown.' : 'Pedestrian network display unavailable.'} ${prepared.error ?? currentError?.message ?? ''}`
              : kind === 'ready' && ready?.key === key && collection?.features.length === 0
                ? 'No street-network features were returned for this view.'
                : '';
  const loading =
    eligible &&
    !currentError &&
    (ready?.loader !== loader ||
      ready.key !== key ||
      ready?.scope !== scope ||
      ready?.source !== source);
  return {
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
