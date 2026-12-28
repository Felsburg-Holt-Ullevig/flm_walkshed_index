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
  if (!developing) return null;
  const text = network.sourceConfigured
    ? 'Preparing the pedestrian network…'
    : 'Creating walksheds…';
  return (
    <div className="network-load-status" role="status" aria-live="polite" aria-atomic="true">
      <p>{text}</p>
      <div className="network-progress" role="progressbar" aria-label={text}>
        <span className="network-progress-indicator" />
      </div>
    </div>
  );
}
