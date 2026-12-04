/**
 * Street-square store and background download queue for one street source.
 * Downloads are injected, so this runs anywhere timers and AbortController exist.
 */
import type { SquarePayload, SquareResult } from '../../adapters/featureserver/client';
import {
  orderByDistance,
  reachBox,
  type Square,
  squareRect,
  squaresForBox,
  squaresForBoxes,
  squaresToFetch,
} from '../../domain/prefetch-grid';

export const SQUARE_DEG = 0.01;

export interface StoreLimits {
  perMinute: number;
  maxSquaresPerPoint: number;
  maxSquares: number;
  maxStoredFeatures: number;
  debounceMs: number;
  pauseAfterErrorMs: number;
  pageCapPerSquare: number;
  timeoutMs: number;
}

export const DEFAULT_LIMITS: StoreLimits = {
  perMinute: 120,
  maxSquaresPerPoint: 80,
  maxSquares: 4000,
  maxStoredFeatures: 400000,
  debounceMs: 2000,
  pauseAfterErrorMs: 300000,
  pageCapPerSquare: 25,
  timeoutMs: 30000,
};

export interface PlannedSquare {
  key: string;
  col: number;
  row: number;
  rect: [number, number, number, number];
}

export interface StoreStats {
  ready: number;
  queued: number;
  inFlight: number;
  bgRequests: number;
  bgErrors: number;
  pausedUntil: number;
  lastError: string;
  hits: number;
  misses: number;
  storedSquares: number;
  storedFeatures: number;
}

interface Point {
  lng: number;
  lat: number;
}

interface Entry {
  payload: SquarePayload;
  n: number;
}

type FetchSquare = (
  url: string,
  rect: readonly number[],
  signal: AbortSignal,
  opts: { pageCap: number; timeoutMs: number },
) => Promise<SquareResult>;

const MINUTE_MS = 60000;
// Keeps a rate-limit wake-up from firing a hair before the oldest start leaves the window.
const WINDOW_SLACK_MS = 10;
const MIN_WAKE_MS = 50;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export class SquareStore {
  private readonly fetchSquare: FetchSquare;
  private readonly now: () => number;
  private readonly limits: StoreLimits;
  private readonly onChange: () => void;

  private url: string | null = null;
  private hidden = false;
  private points: readonly Point[] | null = null;
  private reachKm = 0;

  // Map keeps insertion order; re-inserting on read makes the first entry the least recently used.
  private readonly squares = new Map<string, Entry>();
  private storedFeatures = 0;

  private queue: Square[] = [];
  private inFlight: string | null = null;
  private ctrl: AbortController | null = null;
  // Bumped on every reset so a result from an abandoned request can be recognised and dropped.
  private gen = 0;
  private starts: number[] = [];
  private bad = new Set<string>();
  private bgRequests = 0;
  private bgErrors = 0;
  private pausedUntil = 0;
  private lastError = '';
  private hits = 0;
  private misses = 0;
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  private planTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: {
    fetchSquare: FetchSquare;
    now?: () => number;
    limits?: Partial<StoreLimits>;
    onChange?: () => void;
  }) {
    this.fetchSquare = deps.fetchSquare;
    this.now = deps.now ?? (() => Date.now());
    this.limits = { ...DEFAULT_LIMITS, ...deps.limits };
    this.onChange = deps.onChange ?? (() => {});
  }

  setSource(url: string | null): void {
    if (url === this.url) return;
    this.url = url;
    this.reset();
    this.bad = new Set();
    this.pausedUntil = 0;
    this.lastError = '';
    this.emit();
    if (this.points !== null) this.plan();
  }

  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.emit();
    if (!hidden) this.pump();
  }

  setPoints(points: readonly Point[], reachKm: number): void {
    this.points = points.map((p) => ({ lng: p.lng, lat: p.lat }));
    this.reachKm = reachKm;
    if (this.planTimer !== null) clearTimeout(this.planTimer);
    this.planTimer = setTimeout(() => {
      this.planTimer = null;
      this.plan();
    }, this.limits.debounceMs);
  }

  squaresFor(boxes: readonly (readonly number[])[]): {
    ready: (PlannedSquare & { payload: SquarePayload })[];
    missing: PlannedSquare[];
  } {
    const ready: (PlannedSquare & { payload: SquarePayload })[] = [];
    const missing: PlannedSquare[] = [];
    for (const sq of squaresForBoxes(boxes, SQUARE_DEG)) {
      const planned: PlannedSquare = {
        key: sq.key,
        col: sq.col,
        row: sq.row,
        rect: squareRect(sq.col, sq.row, SQUARE_DEG),
      };
      const payload = this.getPayload(sq.key);
      if (payload !== null) ready.push({ ...planned, payload });
      else missing.push(planned);
    }
    this.hits += ready.length;
    this.misses += missing.length;
    return { ready, missing };
  }

  // Foreground downloads are stored too, and clear a square's "bad" mark.
  store(sq: { key: string; col: number; row: number }, payload: SquarePayload): void {
    this.putPayload(sq.key, payload);
    this.bad.delete(sq.key);
  }

  stats(): StoreStats {
    return {
      ready: this.readyCount(),
      queued: this.queue.length,
      inFlight: this.inFlight === null ? 0 : 1,
      bgRequests: this.bgRequests,
      bgErrors: this.bgErrors,
      pausedUntil: this.pausedUntil,
      lastError: this.lastError,
      hits: this.hits,
      misses: this.misses,
      storedSquares: this.squares.size,
      storedFeatures: this.storedFeatures,
    };
  }

  statusLine(): string {
    if (this.url === null) return 'Background downloads wait until a street source is set.';
    const st = this.stats();
    let line = `Background: ${st.ready} squares ready, ${st.queued + st.inFlight} queued.`;
    if (this.pausedUntil > this.now()) {
      const d = new Date(this.pausedUntil);
      line += ` Paused after an error (${this.lastError}) until ${pad2(d.getHours())}:${pad2(d.getMinutes())}.`;
    }
    if (this.hidden) line += ' Paused while this tab is hidden.';
    return line;
  }

  dispose(): void {
    this.reset();
    if (this.planTimer !== null) clearTimeout(this.planTimer);
    this.planTimer = null;
  }

  private emit(): void {
    this.onChange();
  }

  private fullKey(key: string): string {
    return `${this.prefix()}${key}`;
  }

  private prefix(): string {
    return `${this.url ?? ''}|${SQUARE_DEG}|`;
  }

  private readyCount(): number {
    const prefix = this.prefix();
    let n = 0;
    for (const k of this.squares.keys()) if (k.startsWith(prefix)) n++;
    return n;
  }

  private getPayload(key: string): SquarePayload | null {
    const k = this.fullKey(key);
    const entry = this.squares.get(k);
    if (entry === undefined) return null;
    this.squares.delete(k);
    this.squares.set(k, entry);
    return entry.payload;
  }

  private hasPayload(key: string): boolean {
    return this.squares.has(this.fullKey(key));
  }

  private dropKey(k: string): void {
    const entry = this.squares.get(k);
    if (entry === undefined) return;
    this.storedFeatures -= entry.n;
    this.squares.delete(k);
  }

  private putPayload(key: string, payload: SquarePayload): void {
    const k = this.fullKey(key);
    this.dropKey(k);
    const n = payload.features.length;
    this.squares.set(k, { payload, n });
    this.storedFeatures += n;
    // Never drops the square just stored: a build needs it this moment.
    while (
      this.squares.size > 1 &&
      (this.squares.size > this.limits.maxSquares ||
        this.storedFeatures > this.limits.maxStoredFeatures)
    ) {
      const oldest = this.squares.keys().next();
      if (oldest.done) break;
      this.dropKey(oldest.value);
    }
  }

  // Drops the queue and abandons the download in flight.
  private reset(): void {
    this.gen++;
    this.queue = [];
    if (this.ctrl !== null) this.ctrl.abort();
    this.ctrl = null;
    this.inFlight = null;
    if (this.wakeTimer !== null) clearTimeout(this.wakeTimer);
    this.wakeTimer = null;
  }

  // Nearest squares first, location by location, at most maxSquaresPerPoint new squares each.
  private plan(): void {
    if (this.url === null || this.points === null) {
      if (this.queue.length > 0) {
        this.queue = [];
        this.emit();
      }
      return;
    }
    const queue: Square[] = [];
    const seen = new Set<string>();
    for (const p of this.points) {
      const box = reachBox(p.lng, p.lat, this.reachKm);
      if (box === null) continue;
      const squares = orderByDistance(squaresForBox(box, SQUARE_DEG), p.lng, p.lat, SQUARE_DEG);
      const ready: Record<string, boolean> = Object.create(null) as Record<string, boolean>;
      const bad: Record<string, boolean> = Object.create(null) as Record<string, boolean>;
      for (const sq of squares) {
        if (seen.has(sq.key) || this.hasPayload(sq.key)) ready[sq.key] = true;
        if (this.bad.has(sq.key)) bad[sq.key] = true;
      }
      for (const sq of squaresToFetch(squares, ready, bad, this.limits.maxSquaresPerPoint)) {
        seen.add(sq.key);
        queue.push(sq);
      }
    }
    this.queue = queue;
    this.emit();
    this.pump();
  }

  private pump(): void {
    if (this.inFlight !== null || this.queue.length === 0 || this.url === null || this.hidden) {
      return;
    }
    const t = this.now();
    if (this.pausedUntil > t) {
      this.wake(this.pausedUntil - t);
      return;
    }
    this.starts = this.starts.filter((x) => t - x < MINUTE_MS);
    const oldest = this.starts[0];
    if (this.starts.length >= this.limits.perMinute && oldest !== undefined) {
      this.wake(MINUTE_MS - (t - oldest) + WINDOW_SLACK_MS);
      return;
    }
    const sq = this.queue.shift();
    if (sq === undefined) return;
    if (this.hasPayload(sq.key) || this.bad.has(sq.key)) {
      this.pump();
      return;
    }
    this.starts.push(t);
    const gen = this.gen;
    const url = this.url;
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    this.inFlight = sq.key;
    const rect = squareRect(sq.col, sq.row, SQUARE_DEG);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, this.limits.timeoutMs);
    this.emit();
    Promise.resolve()
      .then(() =>
        this.fetchSquare(url, rect, ctrl.signal, {
          pageCap: this.limits.pageCapPerSquare,
          timeoutMs: this.limits.timeoutMs,
        }),
      )
      .catch(
        (e: unknown): SquareResult => ({
          ok: false,
          error: e instanceof Error && e.message !== '' ? e.message : String(e),
          requests: 0,
          pages: 0,
        }),
      )
      .then((r) => {
        clearTimeout(timer);
        if (gen !== this.gen) return; // reset or reconfigured meanwhile: discard
        this.inFlight = null;
        this.ctrl = null;
        this.bgRequests += r.requests;
        if (r.ok) {
          this.putPayload(sq.key, r.payload);
        } else if (r.tooBig) {
          this.bad.add(sq.key); // left for the foreground build, which has the normal page limit
        } else {
          this.bgErrors++;
          this.lastError = timedOut ? 'timed out' : r.error || 'error';
          this.pausedUntil = this.now() + this.limits.pauseAfterErrorMs;
          this.queue.unshift(sq); // retried only after the pause
        }
        this.emit();
        this.pump();
      });
  }

  private wake(ms: number): void {
    if (this.wakeTimer !== null) return;
    this.wakeTimer = setTimeout(
      () => {
        this.wakeTimer = null;
        this.pump();
      },
      Math.max(ms, MIN_WAKE_MS),
    );
  }
}
