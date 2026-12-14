import type { useNetworkLayer } from './use-network-layer';

export function NetworkDisplayStatus({ network }: { network: ReturnType<typeof useNetworkLayer> }) {
  if (['off', 'source', 'walkshed'].includes(network.kind)) return null;
  const text = network.loading
    ? network.collection
      ? 'Updating pedestrian network…'
      : 'Loading pedestrian network…'
    : network.kind === 'ready'
      ? network.collection?.features.length
        ? 'Pedestrian network ready.'
        : 'No pedestrian-network streets in this view.'
      : network.message;
  return (
    <div className="network-load-status" role="status" aria-live="polite" aria-atomic="true">
      <p>{text}</p>
      {network.loading ? (
        <>
          <progress aria-label="Pedestrian network loading" />
          <p className="hint">
            {network.progress?.pages
              ? `Street records downloaded: ${network.progress.features.toLocaleString('en-US')} · Pages: ${network.progress.pages}`
              : 'Waiting for street data…'}
            {network.collection && ' Previously loaded streets remain visible.'}
          </p>
        </>
      ) : network.kind === 'ready' ? (
        <progress aria-label="Pedestrian network loaded" max={1} value={1} />
      ) : null}
    </div>
  );
}
