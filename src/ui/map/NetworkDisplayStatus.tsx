import type { useNetworkLayer } from './use-network-layer';

export function NetworkDisplayStatus({ network }: { network: ReturnType<typeof useNetworkLayer> }) {
  if (!network.loading && (network.kind !== 'ready' || !network.collection?.features.length))
    return null;
  const text = network.loading
    ? network.developing
      ? 'Developing walkshed pedestrian network'
      : 'Loading pedestrian network'
    : 'Walkshed pedestrian network ready';
  return (
    <div className="network-load-status" role="status" aria-live="polite" aria-atomic="true">
      <p>{text}</p>
      {network.loading ? (
        <progress aria-label={text} />
      ) : (
        <progress aria-label={text} max={1} value={1} />
      )}
    </div>
  );
}
