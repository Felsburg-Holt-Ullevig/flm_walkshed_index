/**
 * Compressed transfer sizes of street-server requests, from the browser's
 * resource timing entries (`transferSize`). A server on another origin must
 * send `Timing-Allow-Origin` for the browser to report sizes; without it every
 * size reads 0, and this meter reports `null` ("not reported") instead of 0.
 * A size is also 0 for a response served from the browser's cache.
 */

export interface TransferMeter {
  /** Only requests to this host are counted. Clears what was recorded. */
  setHost(host: string | null): void;
  /** Bytes transferred since the last setHost, or null when the server reports no sizes. */
  total(): number | null;
  /** Bytes for requests that started within [from, to] (performance.now() time). */
  between(from: number, to: number): number | null;
}

interface Entry {
  start: number;
  transfer: number;
}

/** Entries older than the newest this many are dropped from `between`; the total keeps them. */
const MAX_ENTRIES = 5000;

export interface TimingEntry {
  name: string;
  initiatorType: string;
  startTime: number;
  transferSize: number;
  encodedBodySize: number;
}

/** Counts entries pushed to it; the browser feed is attached by `browserTransferMeter`. */
export class RecordingTransferMeter implements TransferMeter {
  private host: string | null = null;
  private entries: Entry[] = [];
  private sum = 0;
  private reported = false;
  private readonly flush: () => void;

  constructor(flush: () => void = () => {}) {
    this.flush = flush;
  }

  setHost(host: string | null): void {
    this.flush();
    this.host = host;
    this.entries = [];
    this.sum = 0;
    this.reported = false;
  }

  record(entry: TimingEntry): void {
    if (this.host === null || entry.initiatorType !== 'fetch') return;
    let host: string;
    try {
      host = new URL(entry.name).host;
    } catch {
      return;
    }
    if (host !== this.host) return;
    // Either size is non-zero only when the server allows timing details.
    if (entry.transferSize > 0 || entry.encodedBodySize > 0) this.reported = true;
    this.sum += entry.transferSize;
    this.entries.push({ start: entry.startTime, transfer: entry.transferSize });
    if (this.entries.length > MAX_ENTRIES)
      this.entries.splice(0, this.entries.length - MAX_ENTRIES);
  }

  total(): number | null {
    this.flush();
    return this.reported ? this.sum : null;
  }

  between(from: number, to: number): number | null {
    this.flush();
    if (!this.reported) return null;
    let n = 0;
    for (const e of this.entries) if (e.start >= from && e.start <= to) n += e.transfer;
    return n;
  }
}

/** A meter fed by a PerformanceObserver, or one that always reports null where none exists. */
export function browserTransferMeter(): TransferMeter {
  if (typeof PerformanceObserver === 'undefined') return new RecordingTransferMeter();
  let observer: PerformanceObserver | null = null;
  const meter = new RecordingTransferMeter(() => {
    for (const entry of observer?.takeRecords() ?? [])
      meter.record(entry as PerformanceResourceTiming);
  });
  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) meter.record(entry as PerformanceResourceTiming);
    });
    observer.observe({ type: 'resource', buffered: true });
  } catch {
    observer = null;
  }
  return meter;
}
