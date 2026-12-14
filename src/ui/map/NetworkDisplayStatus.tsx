import type { useNetworkLayer } from './use-network-layer';

export function NetworkDisplayStatus({ network }: { network: ReturnType<typeof useNetworkLayer> }) {
  if (!network.initialLoading && (network.kind !== 'ready' || !network.collection?.features.length))
    return null;
  const text = network.initialLoading
    ? 'Developing pedestrian network'
    : 'Walkshed pedestrian network ready';
  return (
    <div className="network-load-status" role="status" aria-live="polite" aria-atomic="true">
      <p>{text}</p>
      {network.initialLoading && (
        <div className="network-progress" role="progressbar" aria-label={text}>
          <span className="network-progress-indicator" />
        </div>
      )}
    </div>
  );
}
