/**
 * Page-side wrapper around the walkshed worker. Imports protocol types only,
 * so the geometry library stays in the worker bundle.
 */
import type {
  BuildReply,
  BuildRequest,
  DisplayStreets,
  FillFeature,
  FromWorker,
  LineFeature,
  SourceCheck,
  StreetDetail,
  ToWorker,
} from './protocol';

export type WalkshedEvent = Extract<FromWorker, { type: 'progress' } | { type: 'squares' }>;

export interface WorkerLike {
  postMessage(message: ToWorker): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export interface WalkshedClient {
  configure(url: string | null, token?: string): void;
  setPoints(points: { lng: number; lat: number }[], reachKm: number): void;
  setHidden(hidden: boolean): void;
  checkSource(url: string): Promise<SourceCheck>;
  build(runId: number, request: BuildRequest): Promise<BuildReply>;
  cancel(runId: number): void;
  display(runId: number, locationIds: string[]): Promise<FillFeature[]>;
  streets(runId: number, locationIds: string[]): Promise<LineFeature[]>;
  network(
    runId: number,
    scope: import('../../adapters/featureserver/network-scope').NetworkScope,
  ): Promise<DisplayStreets | null>;
  downloaded(runId: number): Promise<LineFeature[]>;
  inspect(runId: number, fsId: number): Promise<StreetDetail | null>;
  onEvent(listener: (event: WalkshedEvent) => void): () => void;
  dispose(): void;
}

interface Pending {
  resolve: (value: never) => void;
  reject: (error: Error) => void;
}

function defaultWorker(): WorkerLike {
  return new Worker(new URL('../../workers/walkshed.ts', import.meta.url), {
    type: 'module',
  }) as unknown as WorkerLike;
}

export function createWalkshedClient(makeWorker: () => WorkerLike = defaultWorker): WalkshedClient {
  let worker: WorkerLike | null = null;
  let nextRequestId = 1;
  const requests = new Map<number, Pending>();
  const builds = new Map<number, Pending>();
  const listeners = new Set<(event: WalkshedEvent) => void>();
  // Background state the worker needs again after it is recreated.
  let configured: { url: string | null; token?: string } | null = null;
  let points: { points: { lng: number; lat: number }[]; reachKm: number } | null = null;
  let hidden: boolean | null = null;

  const settle = (map: Map<number, Pending>, id: number | null, value: unknown): void => {
    if (id === null) return;
    const pending = map.get(id);
    if (!pending) return;
    map.delete(id);
    (pending.resolve as (value: unknown) => void)(value);
  };
  const fail = (map: Map<number, Pending>, id: number | null, error: string): void => {
    if (id === null) return;
    const pending = map.get(id);
    if (!pending) return;
    map.delete(id);
    pending.reject(new Error(error));
  };

  const receive = (message: FromWorker): void => {
    switch (message.type) {
      case 'built':
        settle(builds, message.runId, message);
        return;
      case 'sourceChecked':
        settle(requests, message.requestId, message.result);
        return;
      case 'networkReady':
        settle(requests, message.requestId, message.network);
        return;
      case 'displayed':
        settle(requests, message.requestId, message.fill);
        return;
      case 'streetsReady':
      case 'downloadedReady':
        settle(requests, message.requestId, message.streets);
        return;
      case 'inspected':
        settle(requests, message.requestId, message.detail);
        return;
      case 'failed':
        fail(requests, message.requestId, message.error);
        fail(builds, message.runId, message.error);
        return;
      case 'progress':
      case 'squares':
        for (const listener of listeners) listener(message);
        return;
    }
  };

  const stopped = (reason: string): void => {
    worker?.terminate();
    worker = null;
    const error = new Error(`Walkshed worker stopped: ${reason}`);
    for (const map of [requests, builds]) {
      for (const pending of map.values()) pending.reject(error);
      map.clear();
    }
  };

  const ensure = (): WorkerLike => {
    if (worker) return worker;
    const created = makeWorker();
    created.onmessage = (event) => receive(event.data);
    created.onerror = (event) => {
      event.preventDefault();
      stopped(event.message || 'unknown error');
    };
    worker = created;
    if (configured) created.postMessage({ type: 'configure', ...configured });
    if (points) created.postMessage({ type: 'setPoints', ...points });
    if (hidden !== null) created.postMessage({ type: 'setHidden', hidden });
    return created;
  };

  const request = <T>(make: (requestId: number) => ToWorker): Promise<T> => {
    const requestId = nextRequestId++;
    return new Promise<T>((resolve, reject) => {
      requests.set(requestId, { resolve: resolve as (value: never) => void, reject });
      ensure().postMessage(make(requestId));
    });
  };

  return {
    configure(url, token) {
      configured = { url, ...(token ? { token } : {}) };
      ensure().postMessage({ type: 'configure', ...configured });
    },
    setPoints(list, reachKm) {
      points = { points: list, reachKm };
      ensure().postMessage({ type: 'setPoints', points: list, reachKm });
    },
    setHidden(value) {
      hidden = value;
      ensure().postMessage({ type: 'setHidden', hidden: value });
    },
    checkSource(url) {
      return request<SourceCheck>((requestId) => ({ type: 'checkSource', requestId, url }));
    },
    build(runId, buildRequest) {
      return new Promise<BuildReply>((resolve, reject) => {
        builds.set(runId, { resolve: resolve as (value: never) => void, reject });
        ensure().postMessage({ type: 'build', runId, request: buildRequest });
      });
    },
    cancel(runId) {
      worker?.postMessage({ type: 'cancel', runId });
    },
    display(runId, locationIds) {
      return request<FillFeature[]>((requestId) => ({
        type: 'display',
        requestId,
        runId,
        locationIds,
      }));
    },
    streets(runId, locationIds) {
      return request<LineFeature[]>((requestId) => ({
        type: 'streets',
        requestId,
        runId,
        locationIds,
      }));
    },
    network(runId, scope) {
      return request<DisplayStreets | null>((requestId) => ({
        type: 'network',
        requestId,
        runId,
        scope,
      }));
    },
    downloaded(runId) {
      return request<LineFeature[]>((requestId) => ({ type: 'downloaded', requestId, runId }));
    },
    inspect(runId, fsId) {
      return request<StreetDetail | null>((requestId) => ({
        type: 'inspect',
        requestId,
        runId,
        fsId,
      }));
    },
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      listeners.clear();
      stopped('closed');
    },
  };
}
