# Faster street downloads: implementation brief

Purpose: Specifies parallel Run downloads and faster background downloads of walkshed street squares.
Status: Implemented. Both phases are in the code (decision 0028); ArcGIS Online measurements and quota confirmation remain pending
Read when: Tracing why street downloads use these concurrency and retry limits.
Skip when: Making unrelated changes; use [decision 0028](../decisions/0028-parallel-street-downloads.md) for the current limits.

Base: `main` at 6a71bcc
Scope: walkshed street downloads only. No change to the walkshed method, results, interface layout or the street source.

## 1. Summary

A walkshed run spends almost all of its time downloading street squares. A measured run against the ArcGIS Online test layer gave:

| Part of the run | Time |
|---|---|
| Street loading | 11.7 s |
| Build network | 0.3 s |
| Build walksheds | 0.2 s |
| Drawing and messages | 0.4 s |
| **Total** | **12.6 s** |

29 of 88 squares were already downloaded. The other 59 took 59 requests, one page each, which is about 0.2 s per square. The time is spent on round trips, not data volume.

The causes, from the code on `main`:

1. **Run downloads one square at a time.** `WalkshedEngine.streetsFor` awaits each square before starting the next ([`engine.ts` lines 440–467](../../src/application/walkshed/engine.ts)).
2. **The background download is held back by its own limits.** It allows one request in flight and 120 starts a minute, and pauses 5 minutes after any single error ([`square-store.ts` lines 29–38 and 319–387](../../src/application/walkshed/square-store.ts)). At 0.2 s per square it could fetch about 5 squares a second; its limit allows 2.
3. **Run and the background do not share work.** A square the background is downloading when Run starts is downloaded a second time. The original plan listed this as accepted duplication ([`implementation-plan.md` §7, "Prefetch and Build overlap"](implementation-plan.md)).
4. **Every parallel request would fetch the layer metadata separately** when none is cached, because `FeatureServerClient.fetchSquare` calls `checkLayer` itself ([`client.ts` lines 129–134](../../src/adapters/featureserver/client.ts)).

The change, in two phases:

| Phase | Branch | Change | Expected effect |
|---|---|---|---|
| 1 | `codex/parallel-run-downloads` | Run downloads up to 4 squares at once; concurrent requests share one metadata request | Street loading for the measured case drops from about 11.7 s to about 3 s |
| 2 | `codex/faster-background-downloads` | Background allows 2 requests at once and 300 starts a minute; errors back off in steps; the background waits while Run downloads; Run reuses a square the background is already fetching | Most squares are ready before Run, so Run often takes about 1 s |
| 3 | either branch's PR | Documentation and decision record | — |

Phases 1 and 2 are separate pull requests. Phase 2 starts from `main` after phase 1 merges. Phase 3's edits go in whichever PR changes the behaviour they describe.

### 1.1 Settled decisions

- **No change to results.** The same points and settings must give identical walkshed polygons, reachable streets, entry reports and inspection output, whether squares arrive in order or not. Payloads are merged in the same order as today (§4.3), and the graph already sorts features by object id ([decision 0017](../decisions/0017-experimental-browser-walkshed-polygons.md), "Walking cost").
- **Run concurrency is 4.** This is a module constant, `BUILD_CONCURRENCY`, not a user setting.
- **Background concurrency is 2, at most 300 starts a minute.** These are `StoreLimits` values, so tests and later tuning can change them.
- **Run and the background never download at the same time.** While Run is downloading, the background starts no new requests. At most 4 requests reach the server from one tab at any time.
- **No automatic retries during Run.** A failed square fails the run as it does today. Squares downloaded before the failure are kept, so pressing Run again continues from where it stopped.
- **No quiet walkshed calculation.** Calculation is about 0.5 s of a 12.6 s run, so calculating walksheds ahead of Run is out of scope.
- **No persistent cache.** Squares are still held in worker memory only and are lost on reload.

### 1.2 Out of scope

- Calculating walksheds before Run is pressed.
- Keeping downloaded squares across page reloads (IndexedDB or the service worker).
- More than one worker.
- Fetching pages of one square in parallel: the measured squares were one page each.
- Changing square size, reach, per-point square limits or memory limits (`maxSquaresPerPoint`, `maxSquares`, `maxStoredFeatures`).
- Interface changes other than the progress text and the background status line in §4.5 and §5.6.

## 2. Working rules

- Read `AGENTS.md`, `architecture_overview.md`, `DEVELOPER.md` and [decision 0017](../decisions/0017-experimental-browser-walkshed-polygons.md) before starting.
- Work in a new worktree from `origin/main`. Stage paths explicitly.
- Checks for each phase, all from the repository root:
  - `pnpm lint`
  - `pnpm build` (includes typechecking)
  - `pnpm test`
  - `pnpm test:browser` (needs Python 3.9 or newer; see `DEVELOPER.md`)
- Do not edit existing expected values in tests to make them pass unless this brief names the change. If an existing test fails for another reason, stop and report it.
- Report pass, fail and not-run separately in each PR, with the measurement table from §6.
- Do not put the ArcGIS Online test layer's address or any token in commits, PRs or screenshots.

## 3. Phase 0: setup

1. `git fetch origin`
2. `git worktree add .worktrees/parallel-run-downloads -b codex/parallel-run-downloads origin/main`
3. Copy this file into the new worktree at `docs/walkshed/faster-street-downloads.md`; it is committed in the phase 1 PR.
4. `pnpm install` in the worktree.

## 4. Phase 1: parallel downloads during Run

### 4.1 A bounded concurrency helper

New file `src/application/walkshed/pool.ts`:

```ts
/**
 * Runs `task` for every item with at most `limit` tasks running at once,
 * starting them in item order. Results are returned in item order.
 *
 * After the first task rejects, or after `signal` aborts, no new task starts.
 * The helper waits for every running task to settle, then rejects with the
 * first rejection (or resolves if the signal aborted without any rejection,
 * leaving undefined results for tasks that never started; callers check the
 * signal).
 */
export async function runLimited<T, R>(
  items: readonly T[],
  limit: number,
  signal: AbortSignal,
  task: (item: T, index: number) => Promise<R>,
): Promise<(R | undefined)[]>;
```

Rules:

- `limit` below 1 is treated as 1. A non-integer `limit` is floored.
- Never more than `limit` tasks pending at once.
- It must not leave a task running after it returns or rejects. The engine depends on this so a cancelled run has no requests still running when the next run starts (`build` awaits `previous.done`).
- The first rejection, by time, is the one reported. Later rejections are ignored.

New file `src/application/walkshed/pool.test.ts`, covering:

1. With 10 items and limit 3, at most 3 tasks are pending at any moment (track a counter inside the task; use deferred promises).
2. Results come back in item order when tasks finish in reverse order.
3. When item 2 rejects, items that had not started never start, running tasks are awaited, and the call rejects with item 2's error.
4. When two tasks reject, the first to reject is reported.
5. Aborting the signal stops new starts; the call settles only after running tasks settle.
6. Limit 0 behaves as limit 1.

### 4.2 One shared metadata request

In `src/adapters/featureserver/client.ts`, `FeatureServerClient`:

- Add `private readonly metadataPending = new Map<string, Promise<MetadataCheck>>();`.
- Add a private method `sharedMetadata(url, timeoutMs)`. It returns the cached successful check if there is one. Otherwise it returns the pending promise for `url`, or starts `this.checkLayer(url, null, timeoutMs)`, stores the promise, and removes it from the map when it settles.
  - It passes `null` as the signal on purpose: one caller cancelling must not fail the other callers sharing the request. The timeout still applies.
- In `fetchSquare`, replace the block at lines 129–134 so that `meta` comes from `sharedMetadata`. It still counts one request when this call started the metadata request, and none when it reused a pending one. After the metadata await, check `signal?.aborted` and return the existing aborted failure if so.
- `setCredentials` must clear `metadataPending` when it returns true, as it clears `metadata`.

Add to `client.test.ts`:

1. Two `fetchSquare` calls started together with no cached metadata make exactly one `?f=json` request, and both succeed.
2. A failed shared metadata request fails both calls with the same error.
3. After `setCredentials` changes the credentials, the next `fetchSquare` makes a new metadata request.

### 4.3 Parallel downloads in the engine

In `src/application/walkshed/engine.ts`:

- Export `BUILD_CONCURRENCY = 4`.
- Add `buildConcurrency?: number` to `EngineDeps`, defaulting to `BUILD_CONCURRENCY`. Tests use it to compare 1 against 4.
- Replace the sequential loop in `streetsFor` (lines 437–467) with:

```ts
const missing = plan.missing;
const downloads = new AbortController();
const stopDownloads = (): void => downloads.abort();
signal.addEventListener('abort', stopDownloads);
if (signal.aborted) downloads.abort();
let done = 0;
let requests = 0;
let pages = 0;
const postProgress = (): void =>
  this.post({
    type: 'progress',
    runId,
    text: `Downloading streets… ${done} of ${missing.length} squares`,
  });
let fresh: SquarePayload[];
try {
  if (missing.length > 0) postProgress();
  const results = await runLimited(missing, this.buildConcurrency, downloads.signal, async (square) => {
    try {
      const result = await this.client.fetchSquare(url, square.rect, downloads.signal, {
        pageCap: BUILD_PAGE_CAP,
        timeoutMs: BUILD_TIMEOUT_MS,
      });
      requests += result.requests;
      pages += result.pages;
      if (!result.ok) {
        if (signal.aborted) throw new BuildStopped(CANCELLED, true);
        if (result.tooBig) {
          throw new BuildStopped(
            `${STOPPED}square ${square.key} exceeded ${BUILD_PAGE_CAP} pages; the area is too large.`,
            false,
          );
        }
        throw new BuildStopped(result.error, false);
      }
      this.store.store(square, result.payload);
      done++;
      postProgress();
      return result.payload;
    } catch (error) {
      // Stops the other running requests at once; runLimited reports only the first error.
      downloads.abort();
      throw error;
    }
  });
  if (signal.aborted) throw new BuildStopped(CANCELLED, true);
  fresh = results.map((payload, i) => {
    if (payload === undefined) throw new Error(`square ${missing[i]?.key} was not downloaded`);
    return payload;
  });
} catch (error) {
  downloads.abort();
  throw error;
} finally {
  signal.removeEventListener('abort', stopDownloads);
}
```

Notes for the implementer:

- The task's own `catch` aborts `downloads`, so one failed square stops the other running requests at once. `runLimited` still waits for them to settle before it rejects.
- A square stopped because another square failed returns an aborted result and throws. That is harmless: `runLimited` reports only the first rejection, so the original error is the one the user sees.
- `fresh` stays in `plan.missing` order regardless of finishing order. This keeps the merged feature list (lines 472–489), and therefore every result, identical to today.
- Keep the `downloadMs`, `requests`, `pages`, `squaresReady` and `squaresTotal` reporting as it is.
- The progress text changes from `Downloading streets… square i of n` (which named the square being started) to `Downloading streets… d of n squares` (squares finished). It is shown as the running status in the Walksheds section ([`use-walkshed.ts` line 130](../../src/ui/walkshed/use-walkshed.ts)).

### 4.4 Engine tests

In `engine.test.ts`:

1. Update the progress assertion in "builds case A, then reuses the loaded streets" (line 122) to look for a message starting with `Downloading streets… 0 of`.
2. New test: **parallel and sequential downloads give identical results.**
   - Build the same request twice, with two engines: `buildConcurrency: 1` and `buildConcurrency: 4`. Use point A plus a second point inside the synthetic network, e.g. `{ id: 'B', lng: -104.996, lat: 39.748 }`. Confirm B's entry has status `ok`; if it does not, move B closer to `SYNTHETIC_ORIGIN`.
   - The fake client for the parallel engine resolves squares in reverse order of request: hold each response behind a deferred promise and release them last-first.
   - Assert the two `built` replies' `entries` and `fill` are deep-equal, and the `streets.features` counts are equal.
3. New test: **at most 4 requests are in flight.** Count pending `fetchSquare` calls in a gated fake client; the maximum observed is 4 when more than 4 squares are missing. Use a point and walk time that need more than 4 squares (check `streets.squaresTotal` in the reply).
4. New test: **one failed square fails the run and stops the others.** The fake client fails the second square with `{ ok: false, error: 'Street download failed: boom', requests: 1, pages: 1 }`. The others wait on a gate. The reply is `ok: false, cancelled: false` with that error. The signals passed to the waiting requests are aborted. No further `fetchSquare` calls start after the failure.
5. New test: **squares downloaded before a failure are kept.** After the failing run in test 4, a run with the failure removed makes fewer `fetchSquare` calls than the first run attempted.
6. The existing cancel tests must pass unchanged.

### 4.5 Phase 1 interface check

- Run `pnpm dev`. Set the source to a local server started with a delay to imitate the test layer:
  `py -3 tools\featureserver\gpkg_featureserver.py <file.gpkg> --port 8086 --delay-ms 200`
- Place points, press Run before the background status shows `0 queued`, and confirm that:
  - the running status counts squares up to the total;
  - Cancel stops the run within about one request time;
  - Run Information reports the same feature count as a run of the same points on `main`.
- Check the Walksheds section at 1440 px and 390 px. Only the status text changed; confirm it wraps without overlapping at 390 px.

### 4.6 Phase 1 documentation

Done in the phase 1 PR:

- `docs/validation.md` line 188: add "download pool" to the list of `src/application/walkshed/` suites.
- Draft the decision record in §7 with the phase 1 rows filled in.
- `architecture_overview.md` needs no change: the data flow is the same.

## 5. Phase 2: faster background downloads that share work with Run

Start from `main` after phase 1 merges: `git worktree add .worktrees/faster-background-downloads -b codex/faster-background-downloads origin/main`.

### 5.1 New limits

In `src/application/walkshed/square-store.ts`, change `StoreLimits` and `DEFAULT_LIMITS`:

| Field | Before | After |
|---|---|---|
| `perMinute` | 120 | 300 |
| `maxInFlight` (new) | — (always 1) | 2 |
| `pauseAfterErrorMs` | 300000 | removed |
| `retryDelaysMs` (new) | — | `[30000, 60000, 120000, 300000]` |

`retryDelaysMs[k]` is the pause after the (k+1)th consecutive error; errors beyond the list's length use the last value. A successful download resets the consecutive error count to 0.

### 5.2 Several requests in flight

Replace `inFlight: string | null` and `ctrl: AbortController | null` with:

```ts
private readonly running = new Map<
  string,
  { ctrl: AbortController; result: Promise<SquarePayload | null> }
>();
private consecutiveErrors = 0;
private held = false;
```

- `pump()` starts requests in a loop while all of these hold: `running.size < limits.maxInFlight`, the queue is not empty, a source is set, the tab is not hidden, `held` is false, the pause has passed, and the per-minute window has room. Each start follows the existing steps (shift from the queue, skip ready or bad squares, record the start time, start the request with its own timeout).
- Each started request's `result` promise resolves to the payload on success and `null` on any failure, abort or discarded result. It never rejects.
- On settle, if `gen` still matches: delete the key from `running`, then handle the result as today:
  - success stores the payload and resets `consecutiveErrors`;
  - too big marks the square bad;
  - any other error increments `consecutiveErrors`, sets `pausedUntil` from `retryDelaysMs`, and puts the square back at the front of the queue.
  
  Then `emit()` and `pump()`. A request still running when another fails is allowed to finish; the pause only stops new starts.
- `reset()` aborts every running request and clears `running`.
- `stats().inFlight` becomes `running.size`.

### 5.3 Waiting while Run downloads

Add to `SquareStore`:

```ts
/** While held, no background request starts; running ones finish. */
holdBackground(held: boolean): void;

/** The background download of this square, if one is running, or null. */
pending(key: string): Promise<SquarePayload | null> | null;
```

- `holdBackground(false)` calls `pump()`. Both call `emit()` when the value changes.
- `pending` returns the `result` promise from `running` for the current source's key.
- `statusLine()` appends ` Waiting while Run downloads streets.` when held. The status line appears in Developer Settings only.

### 5.4 Run uses squares the background is fetching

In `WalkshedEngine.streetsFor`:

- When `plan.missing` is not empty, call `this.store.holdBackground(true)` before the downloads, and `this.store.holdBackground(false)` in `finally`.
- In the `runLimited` task, before calling `fetchSquare`:

```ts
const shared = this.store.pending(square.key);
if (shared) {
  const payload = await untilAborted(shared, downloads.signal);
  if (payload) {
    done++;
    postProgress();
    return payload;
  }
  if (downloads.signal.aborted) throw new BuildStopped(CANCELLED, true);
  // The background attempt failed: fall through and download it here.
}
```

- `untilAborted(promise, signal)` resolves with the promise's value, or with `null` as soon as the signal aborts, and removes its abort listener either way. Put it in `pool.ts` and add two tests to `pool.test.ts`: it resolves with the value; it resolves `null` on abort while the promise is still pending.
- A shared square counts no requests or pages for this run. The background stores it itself, so the task must not call `store.store` for it.
- `downloads.signal` aborts either because the user cancelled or because another square failed. Throwing `CANCELLED` is correct in both cases: after a cancel it is the message the user should see, and after a failure `runLimited` has already recorded the failure as the first error.

### 5.5 Square-store and engine tests

Update `square-store.test.ts`. Each change below follows from §5.1–5.3; other expected values stay as they are.

1. "runs one request at a time" becomes "runs at most `maxInFlight` requests at a time": with gated responses, 2 calls start by default; with `{ maxInFlight: 1 }`, 1 call starts and the next starts only after the first is released.
2. "pauses after an error and retries the same square first": use `{ maxInFlight: 1 }`. The first error pauses 30 s (`advanceTimersByTimeAsync(29000)` gives no new call; another 2000 ms gives the retry, with the same rectangle).
3. New: consecutive errors pause 30 s, then 60 s, then 120 s; a success in between resets the next pause to 30 s.
4. New: a request still running when another fails finishes and its payload is stored.
5. New: while held, no request starts; `statusLine()` ends with `Waiting while Run downloads streets.`; releasing the hold starts requests.
6. New: `pending(key)` returns a promise for a running square that resolves to its payload; it returns `null` for a square that is not running; the promise resolves to `null` when the source changes during the request.
7. "discards a late result after the source changes": update the `inFlight` expectation only if 2 squares are now queued for the new source; explain the change in a comment.

Add to `engine.test.ts`:

8. **Run reuses a background download.** Send `configure`, then `setPoints`, with `storeLimits: { debounceMs: 0 }` injected. Wait one timer tick (`await new Promise((r) => setTimeout(r, 0))`) so the background starts a square. Then start a build that needs that square while its response is gated. Release it. The square is fetched once in total, and the build succeeds.
9. **Run falls back when the shared download fails.** Same as 8, but the background response fails. The build downloads the square itself and succeeds.
10. **The background is held during Run.** While a build's downloads are gated, `fetchSquare` calls from the background do not increase.

### 5.6 Phase 2 interface check

- With the delayed local server from §4.5, place 5–10 points and wait. Developer Settings → Walksheds status line should reach `0 queued` noticeably faster than on `main`. Record both times.
- Press Run while the background is still downloading. The status line shows `Waiting while Run downloads streets.` during the run, and Run Information reports the run's street loading time.
- Hide the tab during background downloading and confirm the status line says it is paused while hidden.
- Keyboard: no new controls; confirm the Run and Cancel buttons are still reachable and work by keyboard during a download.

### 5.7 Phase 2 documentation

In the phase 2 PR:

- Finish the decision record (§7) with the phase 2 rows and both measurements, and move it into `docs/decisions/` with the next free number. That is 0028 if brief 0002's records 0024–0027 have merged first; otherwise use the next unused number and update the link in [`docs/decisions/README.md`](../decisions/README.md).
- [Decision 0017](../decisions/0017-experimental-browser-walkshed-polygons.md): add to the Status line `; background download limits in Runtime are superseded by [00NN](00NN-parallel-street-downloads.md)`. Do not edit 0017's body.
- [`implementation-plan.md`](implementation-plan.md) is the record of the original plan; do not edit it.

## 6. Measurement

Record this table in each PR description. Use the same points and settings for every row.

| Setup | Case | Squares downloaded during Run | Street loading | Seconds per downloaded square |
|---|---|---|---|---|
| Local server, `--delay-ms 200` | `main` | | | |
| Local server, `--delay-ms 200` | this branch | | | |
| ArcGIS Online test layer | `main` | | | |
| ArcGIS Online test layer | this branch | | | |

How to measure:

- **Street loading** and the square counts come from Run Information after the run.
- **Seconds per downloaded square** = street loading ÷ (total squares − squares already downloaded).
- To measure Run alone, reload the page, then press Run within 2 seconds of the last point change, before background downloads start. For phase 2, also record the time from the last point change until the status line shows `0 queued`.
- The ArcGIS Online rows need the test layer's address and token. Ask the project lead to run them if you do not have access, and say in the PR which rows were not run.

Targets, for the measured case (59 squares at about 0.2 s each):

- Phase 1: street loading at or below 4 s on the ArcGIS Online test layer.
- Phase 2: with a 20-second wait after placing the points, every square is already downloaded when Run starts.

If the test layer gets slower per square under 4 parallel requests (seconds per downloaded square above 0.1 s), report it rather than raising the concurrency.

Before merging phase 2, the project lead should confirm with the ArcGIS Online account owner that 300 query requests a minute from one tab causes no cost or quota problem.

## 7. Decision record draft

File: `docs/decisions/00NN-parallel-street-downloads.md`, using the repository's template.

- **Context:** the measured run in §1; downloads are 93 % of run time; the causes in §1.
- **Decision:**
  - Run downloads up to 4 squares at once.
  - Background downloads allow 2 requests at once and 300 starts a minute.
  - Retries after errors wait 30 s, 60 s, 120 s, then 300 s.
  - The background starts nothing while Run downloads.
  - Run waits for a square the background is already fetching instead of requesting it again.
  - Concurrent requests share one metadata request.
  - Results are unchanged; payloads are merged in a fixed order.
- **Alternatives considered:**
  - Calculating walksheds before Run: calculation is about 4 % of run time.
  - Unlimited parallel requests: risks throttling and errors from the street server.
  - Parallel pages within a square: squares are one page each in practice.
  - A persistent cache: needs a data-version rule for the street layer; deferred.
- **Consequences:**
  - Up to 4 simultaneous requests from one tab to the street server.
  - The server sees the same areas as before, sooner.
  - Error behaviour during Run is unchanged.
  - The measurement table from §6.
- **Revisit when:**
  - the street server throttles or errors under these limits;
  - a production street server is chosen;
  - calculation time becomes a large share of run time;
  - prepared network packages replace the FeatureServer source.

## 8. Acceptance checklist

Phase 1:

- [ ] `pool.ts` and its tests (§4.1)
- [ ] Shared metadata request and tests (§4.2)
- [ ] Engine downloads up to `BUILD_CONCURRENCY` squares at once; results merged in plan order (§4.3)
- [ ] Engine tests 1–6, including identical results for concurrency 1 and 4 (§4.4)
- [ ] Interface check at 1440 px and 390 px; cancel works (§4.5)
- [ ] Measurement table rows for phase 1 (§6)
- [ ] `docs/validation.md` updated; decision draft started (§4.6)
- [ ] `pnpm lint`, `pnpm build`, `pnpm test`, `pnpm test:browser` reported

Phase 2:

- [ ] New limits; stepped retry delays (§5.1)
- [ ] Up to `maxInFlight` background requests (§5.2)
- [ ] `holdBackground` and `pending` (§5.3)
- [ ] Run reuses or falls back from background downloads; background held during Run (§5.4)
- [ ] Square-store tests 1–7 and engine tests 8–10 (§5.5)
- [ ] Interface and keyboard check (§5.6)
- [ ] Measurement rows for phase 2; ArcGIS Online quota confirmation noted (§6)
- [ ] Decision record numbered and linked; 0017 status line updated (§5.7)
- [ ] `pnpm lint`, `pnpm build`, `pnpm test`, `pnpm test:browser` reported

## 9. Open items

- Whether the ArcGIS Online test layer keeps about 0.2 s per square under 4 parallel requests. Phase 1's measurement settles it.
- Whether 300 requests a minute is acceptable to the account owner (§6).
- A smaller CDOT-hosted server may need lower limits. Both values are constants or `StoreLimits` fields, so lowering them needs no structural change.
