import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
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
import type { MapViewport } from './MapView';

interface DisplayRequest {
  scope: NetworkScope;
  key: string;
}

export function useNetworkLayer(
  source: string | null,
  enabled: boolean,
  viewport: MapViewport | null,
  fills: readonly FillFeature[],
) {
  const loader = useRef<DisplayNetworkLoader | null>(null);
  const [ready, setReady] = useState<
    (DisplayRequest & { source: string; collection: StreetCollection }) | null
  >(null);
  const [failure, setFailure] = useState<(DisplayRequest & { message: string }) | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [developing, setDeveloping] = useState<DisplayRequest | null>(null);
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
      setDeveloping(null);
      loader.current ??= new DisplayNetworkLoader();
      loader.current
        .loadViews(source, JSON.parse(boundsKey), controller.signal)
        .then(async (collection) => {
          if (!active) return null;
          const cached = clipped.get(collection);
          if (cached) return cached;
          // Commit this stage before synchronous geometry work can batch it with readiness.
          flushSync(() => setDeveloping({ key, scope }));
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (!active) return null;
          const display = clipNetwork(collection, scope);
          clipped.set(collection, display);
          return display;
        })
        .then(
          (collection) => {
            if (active && collection) {
              setReady({ source, scope, key, collection });
              setFailure(null);
            }
          },
          (error: unknown) => {
            if (active)
              setFailure({
                key,
                scope,
                message: error instanceof Error ? error.message : String(error),
              });
          },
        );
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, boundsKey, eligible, source, scope, clipped]);
  const currentError = eligible && failure?.key === key && failure.scope === scope ? failure : null;
  const collection =
    eligible && ready?.source === source && ready.scope === scope ? ready.collection : null;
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
          ? 'Set a street source under Help > Developer Settings to view the pedestrian network.'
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
    (ready?.key !== key || ready?.scope !== scope || ready?.source !== source);
  return {
    kind,
    collection,
    message,
    loading,
    developing: developing?.key === key && developing.scope === scope,
    retry: () => setAttempt((value) => value + 1),
  };
}
