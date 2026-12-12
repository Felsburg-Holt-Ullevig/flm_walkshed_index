/**
 * Text for street-server data amounts in Developer Settings. Sizes use decimal
 * units (1 KB = 1,000 bytes) with one decimal place.
 */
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
