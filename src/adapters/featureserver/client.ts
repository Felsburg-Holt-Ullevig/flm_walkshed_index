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
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface SquarePayload {
  features: unknown[];
  objectIdField: string;
}

export type SquareResult =
  | { ok: true; payload: SquarePayload; requests: number; pages: number }
  | { ok: false; error: string; tooBig?: true; requests: number; pages: number };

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

export class FeatureServerClient {
  private readonly fetchImpl: FetchLike;
  private readonly metadata = new Map<string, MetadataCheck>();

  private credentials: { url: string; token: string } | null = null;
  private credentialRevision = 0;

  setCredentials(url: string | null, token?: string): boolean {
    const next = url?.startsWith('https://') && token ? { url, token } : null;
    if (this.credentials?.url === next?.url && this.credentials?.token === next?.token)
      return false;
    this.credentials = next;
    this.credentialRevision++;
    this.metadata.clear();
    return true;
  }

  constructor(fetchImpl?: FetchLike) {
    this.fetchImpl = fetchImpl ?? ((url, init) => fetch(url, init));
  }

  lastMetadata(url: string): MetadataCheck | null {
    return this.metadata.get(url) ?? null;
  }

  async checkLayer(
    url: string,
    signal: AbortSignal | null,
    timeoutMs: number,
  ): Promise<MetadataCheck> {
    const revision = this.credentialRevision;
    const outcome = await this.requestJson(`${url}?f=json`, 'metadata', signal, timeoutMs);
    let check: MetadataCheck;
    if ('error' in outcome) check = { ok: false, error: outcome.error };
    else {
      check = checkMetadata(outcome.json, DEFAULT_PRESET);
      if (!check.ok) check = { ok: false, error: FAILED + check.error };
    }
    if (revision === this.credentialRevision) this.metadata.set(url, check);
    return check;
  }

  async fetchSquare(
    url: string,
    rect: readonly number[],
    signal: AbortSignal | null,
    opts: { pageCap: number; timeoutMs: number },
  ): Promise<SquareResult> {
    let requests = 0;
    let pages = 0;
    const fail = (error: string, tooBig?: true): SquareResult =>
      tooBig
        ? { ok: false, error, tooBig: true, requests, pages }
        : { ok: false, error, requests, pages };
    try {
      let meta = this.metadata.get(url);
      if (meta === undefined || !meta.ok) {
        requests++;
        meta = await this.checkLayer(url, signal, opts.timeoutMs);
        if (!meta.ok) return fail(meta.error);
      }
      const oidField = meta.objectIdField;
      const seen = new Set<string>();
      const features: unknown[] = [];
      let offset = 0;
      for (let n = 1; ; n++) {
        if (n > opts.pageCap) return fail('too big', true);
        requests++;
        pages++;
        const what = `page ${n}`;
        const outcome = await this.requestJson(
          pageUrl(url, rect, offset, oidField, meta.outFields, meta.maxRecordCount),
          what,
          signal,
          opts.timeoutMs,
        );
        if ('error' in outcome) return fail(outcome.error);
        const page = outcome.json;
        const check = validatePage(page, oidField);
        if (!check.ok) return fail(`${FAILED}${what}: ${check.error}`);
        const pageFeatures = isRecord(page) && Array.isArray(page.features) ? page.features : [];
        for (const feature of pageFeatures) {
          const properties = isRecord(feature) ? feature.properties : undefined;
          const id = String(isRecord(properties) ? properties[oidField] : '');
          if (seen.has(id)) return fail(`${FAILED}${what}: object id ${id} was sent twice`);
          seen.add(id);
          features.push(feature);
        }
        if (!hasMore(page)) break;
        if (pageFeatures.length === 0) {
          return fail(`${FAILED}${what}: server reported more features but sent none`);
        }
        offset += pageFeatures.length;
      }
      return { ok: true, payload: { features, objectIdField: oidField }, requests, pages };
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
          error: `${FAILED}could not reach ${hostOf(requestUrl)} — is the street server running? (${token ? 'request failed' : messageOf(e)})`,
        };
      }
      if (!resp.ok) return { error: `${FAILED}${what} returned HTTP ${resp.status}` };
      let json: unknown;
      try {
        json = await resp.json();
      } catch {
        if (timedOut) return timeoutError;
        if (signal?.aborted) return aborted;
        return { error: `${FAILED}${what}: response is not JSON` };
      }
      // ArcGIS reports many query errors as HTTP 200 with an error body.
      if (isRecord(json) && isRecord(json.error)) {
        if (json.error.code === 498 || json.error.code === 499) {
          return { error: `${FAILED}enter a valid ArcGIS access token in Street Source.` };
        }
        return {
          error: token
            ? `${FAILED}${what}: ArcGIS rejected the authenticated request`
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
