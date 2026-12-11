/**
 * Bounded concurrency helpers for street downloads. No timers or I/O, so they
 * run in the worker and in tests alike.
 */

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
): Promise<(R | undefined)[]> {
  const width = Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 1));
  const results: (R | undefined)[] = new Array<R | undefined>(items.length).fill(undefined);
  let next = 0;
  let failed = false;
  let firstError: unknown;

  const worker = async (): Promise<void> => {
    while (!failed && !signal.aborted && next < items.length) {
      const index = next++;
      try {
        results[index] = await task(items[index] as T, index);
      } catch (error) {
        if (!failed) {
          failed = true;
          firstError = error;
        }
      }
    }
  };

  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(width, items.length); i++) workers.push(worker());
  await Promise.all(workers);
  if (failed) throw firstError;
  return results;
}

/**
 * Resolves with the promise's value, or with `null` as soon as `signal`
 * aborts. The abort listener is removed either way. A rejection of `promise`
 * is passed on.
 */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | null> {
  if (signal.aborted) return Promise.resolve(null);
  return new Promise<T | null>((resolve, reject) => {
    const onAbort = (): void => {
      signal.removeEventListener('abort', onAbort);
      resolve(null);
    };
    signal.addEventListener('abort', onAbort);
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
