/**
 * FeatureServer requests: metadata check and paged square downloads. Uses only
 * fetch, AbortController and timers, so it runs inside a worker. Nothing here
 * rejects; every failure comes back as a result carrying user-facing text.
 */
import {
  checkMetadata,
  DEFAULT_PRESET,
  hasMore,
  type MetadataCheck,
  pageUrl,
  validatePage,
} from './layer';

export const FAILED = 'Street download failed: ';
export const STOPPED = 'Street download stopped: ';

export type FetchLike = (
  url: string,
  init: RequestInit & { signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

export interface SquarePayload {
  features: unknown[];
  objectIdField: string;
}

/** `bytes`: response bodies received for this square, uncompressed, including a metadata request it started. */
export type SquareResult =
  | { ok: true; payload: SquarePayload; requests: number; pages: number; bytes?: number }
  | {
      ok: false;
      error: string;
      tooBig?: true;
      requests: number;
      pages: number;
      bytes?: number;
    };

/** Requests sent and response-body bytes received (uncompressed). */
export interface StreetUsage {
  requests: number;
  bytes: number;
}

interface Tally {
  bytes: number;
}

type RequestOutcome = { json: unknown } | { error: string; aborted?: true };

const ABORTED = 'aborted';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function messageOf(e: unknown): string {
  if (isRecord(e) && typeof e.message === 'string' && e.message !== '') return e.message;
  return String(e) || 'unknown error';
}

function hostOf(address: string): string {
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
}

function serverErrorMessage(what: string, err: Record<string, unknown>): string {
  const code = err.code === null || err.code === undefined ? '' : `${String(err.code)} `;
  const message = err.message ? String(err.message) : '';
  const details = Array.isArray(err.details) ? err.details : [];
  const detailPart = details.length > 0 ? ` (${details.join('; ')})` : '';
  return `${FAILED}${what}: server error ${code}${message}${detailPart}`;
}

function arcgisAccessError(code: unknown): string | null {
  switch (code) {
    case 498:
      return `${FAILED}ArcGIS rejected the token (498). Enter a fresh token that can access this layer and is valid for this app address.`;
    case 499:
      return `${FAILED}ArcGIS requires a token (499). Enter an access token in Street Source and save.`;
    case 403:
      return `${FAILED}the server denied access (403). Verify that your account or token can query this layer.`;
    default:
      return null;
  }
}

/** Resolves with the promise's value, or null as soon as `signal` aborts. */
function orAborted<T>(promise: Promise<T>, signal: AbortSignal | null): Promise<T | null> {
  if (signal === null) return promise;
  if (signal.aborted) return Promise.resolve(null);
  return new Promise<T | null>((resolve, reject) => {
    const onAbort = (): void => resolve(null);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

export class FeatureServerClient {
  private readonly fetchImpl: FetchLike;
  private readonly metadata = new Map<string, MetadataCheck>();
  /** Metadata requests in progress, shared by concurrent square downloads. */
  private readonly metadataPending = new Map<
    string,
    Promise<{ check: MetadataCheck; bytes: number }>
  >();

  private credentials: { url: string; token: string } | null = null;
  private sessionUsage: StreetUsage = { requests: 0, bytes: 0 };
  private credentialRevision = 0;

  setCredentials(url: string | null, token?: string): boolean {
    const next = url?.startsWith('https://') && token ? { url, token } : null;
    if (this.credentials?.url === next?.url && this.credentials?.token === next?.token)
      return false;
    this.credentials = next;
    this.credentialRevision++;
    this.metadata.clear();
    this.metadataPending.clear();
    return true;
  }

  constructor(fetchImpl?: FetchLike) {
    this.fetchImpl = fetchImpl ?? ((url, init) => fetch(url, init));
  }

  /** Totals since construction or the last resetUsage. */
  usage(): StreetUsage {
    return { ...this.sessionUsage };
  }

  resetUsage(): void {
    this.sessionUsage = { requests: 0, bytes: 0 };
  }

  lastMetadata(url: string): MetadataCheck | null {
    return this.metadata.get(url) ?? null;
  }

  checkLayer(url: string, signal: AbortSignal | null, timeoutMs: number): Promise<MetadataCheck> {
    return this.measuredCheck(url, signal, timeoutMs).then((m) => m.check);
  }

  private async measuredCheck(
    url: string,
    signal: AbortSignal | null,
    timeoutMs: number,
  ): Promise<{ check: MetadataCheck; bytes: number }> {
    const revision = this.credentialRevision;
    const tally: Tally = { bytes: 0 };
    const outcome = await this.requestJson(`${url}?f=json`, 'metadata', signal, timeoutMs, tally);
    let check: MetadataCheck;
    if ('error' in outcome) check = { ok: false, error: outcome.error };
    else {
      check = checkMetadata(outcome.json, DEFAULT_PRESET);
      if (!check.ok) check = { ok: false, error: FAILED + check.error };
    }
    if (revision === this.credentialRevision) this.metadata.set(url, check);
    return { check, bytes: tally.bytes };
  }

  /**
   * The cached successful check, the request already in progress for `url`,
   * or a new request. `started` is true only for a new request. The request
   * takes no caller signal: one caller cancelling must not fail the others
   * sharing it. The timeout still applies.
   */
  private sharedMetadata(
    url: string,
    timeoutMs: number,
  ): { check: Promise<{ check: MetadataCheck; bytes: number }>; started: boolean } {
    const cached = this.metadata.get(url);
    if (cached?.ok) return { check: Promise.resolve({ check: cached, bytes: 0 }), started: false };
    const pending = this.metadataPending.get(url);
    if (pending) return { check: pending, started: false };
    const check = this.measuredCheck(url, null, timeoutMs);
    this.metadataPending.set(url, check);
    const forget = (): void => {
      if (this.metadataPending.get(url) === check) this.metadataPending.delete(url);
    };
    check.then(forget, forget);
    return { check, started: true };
  }

  async fetchSquare(
    url: string,
    rect: readonly number[],
    signal: AbortSignal | null,
    opts: {
      pageCap: number;
      timeoutMs: number;
      maxPageSize?: number;
      maxFeatures?: number;
      /** Display only. An incomplete response is still a failed square. */
      onDisplayLimit?: (partial: SquarePayload) => void;
      onPage?: (progress: { pages: number; features: number }) => void;
    },
  ): Promise<SquareResult> {
    let requests = 0;
    let pages = 0;
    const tally: Tally = { bytes: 0 };
    const fail = (error: string, tooBig?: true): SquareResult =>
      tooBig
        ? { ok: false, error, tooBig: true, requests, pages, bytes: tally.bytes }
        : { ok: false, error, requests, pages, bytes: tally.bytes };
    try {
      if (signal?.aborted) return fail(ABORTED);
      const shared = this.sharedMetadata(url, opts.timeoutMs);
      if (shared.started) requests++;
      // The shared request keeps running for other callers; this caller stops waiting on abort.
      const measured = await orAborted(shared.check, signal);
      if (measured === null || signal?.aborted) return fail(ABORTED);
      // The metadata bytes belong to the call that started the request.
      if (shared.started) tally.bytes += measured.bytes;
      const meta = measured.check;
      if (!meta.ok) return fail(meta.error);
      const oidField = meta.objectIdField;
      const seen = new Set<string>();
      const features: unknown[] = [];
      const overLimit = () => {
        if (features.length) opts.onDisplayLimit?.({ features, objectIdField: oidField });
        return fail('too big', true);
      };
      let offset = 0;
      for (let n = 1; ; n++) {
        if (n > opts.pageCap) return overLimit();
        requests++;
        pages++;
        const what = `page ${n}`;
        const outcome = await this.requestJson(
          pageUrl(
            url,
            rect,
            offset,
            oidField,
            meta.outFields,
            Math.min(meta.maxRecordCount, opts.maxPageSize ?? meta.maxRecordCount),
          ),
          what,
          signal,
          opts.timeoutMs,
          tally,
        );
        if ('error' in outcome) return fail(outcome.error);
        const page = outcome.json;
        const check = validatePage(page, oidField);
        if (!check.ok) return fail(`${FAILED}${what}: ${check.error}`);
        const pageFeatures = isRecord(page) && Array.isArray(page.features) ? page.features : [];
        if (
          opts.maxFeatures !== undefined &&
          features.length + pageFeatures.length > opts.maxFeatures
        )
          return overLimit();
        for (const feature of pageFeatures) {
          const properties = isRecord(feature) ? feature.properties : undefined;
          const id = String(isRecord(properties) ? properties[oidField] : '');
          if (seen.has(id)) return fail(`${FAILED}${what}: object id ${id} was sent twice`);
          seen.add(id);
          features.push(feature);
        }
        if (signal?.aborted) return fail(`${STOPPED}cancelled`);
        opts.onPage?.({ pages, features: features.length });
        if (!hasMore(page)) break;
        if (pageFeatures.length === 0) {
          return fail(`${FAILED}${what}: server reported more features but sent none`);
        }
        offset += pageFeatures.length;
      }
      return {
        ok: true,
        payload: { features, objectIdField: oidField },
        requests,
        pages,
        bytes: tally.bytes,
      };
    } catch (e) {
      return fail(FAILED + messageOf(e));
    }
  }

  /** `what` names the request in messages: "metadata" or "page <n>". */
  private async requestJson(
    requestUrl: string,
    what: string,
    signal: AbortSignal | null,
    timeoutMs: number,
    tally?: Tally,
  ): Promise<RequestOutcome> {
    const credentials = this.credentials;
    const token =
      credentials &&
      (requestUrl.startsWith(`${credentials.url}?`) ||
        requestUrl.startsWith(`${credentials.url}/query?`))
        ? credentials.token
        : null;
    const query = token ? new URL(requestUrl) : null;
    // ArcGIS Online rejects browser preflights for some query URLs with parameters.
    const postQuery = query?.pathname.endsWith('/query') === true;
    const endpoint = postQuery && query ? query.origin + query.pathname : requestUrl;
    const aborted: RequestOutcome = { error: ABORTED, aborted: true };
    if (signal?.aborted) return aborted;
    const controller = new AbortController();
    const onAbort = (): void => controller.abort();
    signal?.addEventListener('abort', onAbort);
    let timedOut = false;
    const seconds = Math.round(timeoutMs / 1000);
    const timeoutError: RequestOutcome = {
      error: `${FAILED}${what} timed out after ${seconds} s`,
    };
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      let resp: Awaited<ReturnType<FetchLike>>;
      // A request still running after resetUsage counts toward the discarded totals.
      const usage = this.sessionUsage;
      usage.requests++;
      try {
        resp = await this.fetchImpl(endpoint, {
          signal: controller.signal,
          ...(postQuery && query ? { method: 'POST', body: query.searchParams } : {}),
          ...(token
            ? {
                headers: { 'X-Esri-Authorization': `Bearer ${token}` },
                redirect: 'error',
                cache: 'no-store',
              }
            : {}),
        });
      } catch (e) {
        if (timedOut) return timeoutError;
        if (signal?.aborted) return aborted;
        return {
          error: token
            ? `${FAILED}the browser could not complete the ${what === 'metadata' ? 'layer check' : 'street query'} at ${hostOf(requestUrl)}. Check the Network tab for a blocked or failed request.`
            : `${FAILED}could not reach ${hostOf(requestUrl)}. Check the layer URL and whether the server is running. (${messageOf(e)})`,
        };
      }
      if (!resp.ok) {
        return {
          error:
            arcgisAccessError(resp.status) ??
            `${FAILED}${what} returned HTTP ${resp.status} from ${hostOf(requestUrl)}.`,
        };
      }
      let json: unknown;
      try {
        const body = await resp.arrayBuffer();
        usage.bytes += body.byteLength;
        if (tally) tally.bytes += body.byteLength;
        json = JSON.parse(new TextDecoder().decode(body));
      } catch {
        if (timedOut) return timeoutError;
        if (signal?.aborted) return aborted;
        return { error: `${FAILED}${what}: response is not JSON` };
      }
      // ArcGIS reports many query errors as HTTP 200 with an error body.
      if (isRecord(json) && isRecord(json.error)) {
        const accessError = arcgisAccessError(json.error.code);
        if (accessError) return { error: accessError };
        const code = typeof json.error.code === 'number' ? ` (code ${json.error.code})` : '';
        return {
          error: token
            ? `${FAILED}${what}: ArcGIS rejected the authenticated request${code}.`
            : serverErrorMessage(what, json.error),
        };
      }
      return { json };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
}
