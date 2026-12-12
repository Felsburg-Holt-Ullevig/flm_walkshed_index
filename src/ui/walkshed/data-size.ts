/**
 * Text for street-server and basemap data amounts in Developer Settings. Sizes use decimal
 * units (1 KB = 1,000 bytes) with one decimal place.
 */
import type { BasemapMeasurement } from '../../adapters/basemaps/usage';
import type { SessionUsage } from '../../application/walkshed/protocol';

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** "4.2 MB received (uncompressed), 0.9 MB transferred" or "… transfer size not reported". */
export function dataText(bytes: number, transferBytes: number | null): string {
  const transfer =
    transferBytes === null
      ? 'transfer size not reported by the server'
      : `${formatBytes(transferBytes)} transferred`;
  return `${formatBytes(bytes)} received (uncompressed), ${transfer}`;
}

export function sessionUsageLine(usage: SessionUsage): string {
  const requests = `${usage.requests.toLocaleString('en-US')} ${usage.requests === 1 ? 'request' : 'requests'}`;
  return `Street source this session: ${requests}, ${dataText(usage.bytes, usage.transferBytes)}.`;
}

export function basemapUsageLine(m: BasemapMeasurement): string {
  if (m.state === 'development') return 'Basemap traffic is measured only in production builds.';
  if (m.state === 'unavailable')
    return 'Basemap traffic is not measured: the basemap cache could not start.';
  const u = m.usage;
  const n = (v: number) => v.toLocaleString('en-US');
  const requests = `${n(u.requests)} ${u.requests === 1 ? 'request' : 'requests'}`;
  const refresh =
    u.refreshBytes > 0 ? `, including ${formatBytes(u.refreshBytes)} of background refreshes` : '';
  return (
    `Basemap this session: ${requests}, ${n(u.fromCache)} from cache; ` +
    `${dataText(u.bytes, u.transferBytes)}${refresh}.`
  );
}
