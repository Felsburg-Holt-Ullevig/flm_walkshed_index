import type { useNetworkLayer } from './use-network-layer';

export function NetworkDisplayStatus({
  network,
  generating,
}: {
  network: ReturnType<typeof useNetworkLayer>;
  generating: boolean;
}) {
  if (generating && network.progressDismissed) return null;
  const developing = generating || network.initialLoading;
  if (!developing && (network.kind !== 'ready' || !network.collection?.features.length))
    return null;
  const text = developing
    ? network.sourceConfigured
      ? 'Developing pedestrian network'
      : 'Developing walksheds'
    : 'Walkshed pedestrian network ready';
  return (
    <div className="network-load-status" role="status" aria-live="polite" aria-atomic="true">
      <p>{text}</p>
      {developing && (
        <div className="network-progress" role="progressbar" aria-label={text}>
          <span className="network-progress-indicator" />
        </div>
      )}
    </div>
  );
}
