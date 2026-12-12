import { describe, expect, it } from 'vitest';
import { runLimited, untilAborted } from './pool';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('runLimited', () => {
  it('keeps at most `limit` tasks pending', async () => {
    const gates = Array.from({ length: 10 }, () => deferred<number>());
    let pending = 0;
    let maxPending = 0;
    const run = runLimited(gates, 3, new AbortController().signal, async (gate, i) => {
      pending++;
      maxPending = Math.max(maxPending, pending);
      const value = await gate.promise;
      pending--;
      return value + i;
    });
    for (const [i, gate] of gates.entries()) {
      await tick();
      expect(pending).toBeLessThanOrEqual(3);
      gate.resolve(i);
    }
    expect(await run).toEqual(gates.map((_, i) => 2 * i));
    expect(maxPending).toBe(3);
  });

  it('returns results in item order when tasks finish in reverse order', async () => {
    const gates = Array.from({ length: 4 }, () => deferred<string>());
    const run = runLimited(gates, 4, new AbortController().signal, (gate) => gate.promise);
    await tick();
    for (let i = gates.length - 1; i >= 0; i--) {
      gates[i]?.resolve(`r${i}`);
      await tick();
    }
    expect(await run).toEqual(['r0', 'r1', 'r2', 'r3']);
  });

  it('stops starting after a rejection, awaits running tasks and reports it', async () => {
    const gates = Array.from({ length: 6 }, () => deferred<number>());
    const started: number[] = [];
    let settled = false;
    const run = runLimited(gates, 3, new AbortController().signal, (gate, i) => {
      started.push(i);
      return gate.promise;
    }).finally(() => {
      settled = true;
    });
    const caught = run.catch((e: unknown) => e);
    await tick();
    expect(started).toEqual([0, 1, 2]);
    gates[2]?.reject(new Error('item 2'));
    await tick();
    expect(started).toEqual([0, 1, 2]);
    expect(settled).toBe(false);
    gates[0]?.resolve(0);
    gates[1]?.resolve(1);
    expect(await caught).toEqual(new Error('item 2'));
    expect(started).toEqual([0, 1, 2]);
  });

  it('reports the first rejection by time', async () => {
    const gates = Array.from({ length: 2 }, () => deferred<number>());
    const run = runLimited(gates, 2, new AbortController().signal, (gate) => gate.promise);
    const caught = run.catch((e: unknown) => e);
    await tick();
    gates[1]?.reject(new Error('second item, first to fail'));
    await tick();
    gates[0]?.reject(new Error('first item, later'));
    expect(await caught).toEqual(new Error('second item, first to fail'));
  });

  it('stops new starts on abort and settles only after running tasks', async () => {
    const gates = Array.from({ length: 5 }, () => deferred<number>());
    const ctrl = new AbortController();
    const started: number[] = [];
    let settled = false;
    const run = runLimited(gates, 2, ctrl.signal, (gate, i) => {
      started.push(i);
      return gate.promise;
    }).then((r) => {
      settled = true;
      return r;
    });
    await tick();
    ctrl.abort();
    gates[0]?.resolve(10);
    await tick();
    expect(settled).toBe(false);
    gates[1]?.resolve(11);
    expect(await run).toEqual([10, 11, undefined, undefined, undefined]);
    expect(started).toEqual([0, 1]);
  });

  it('treats limit 0 as 1', async () => {
    const gates = Array.from({ length: 3 }, () => deferred<number>());
    let pending = 0;
    let maxPending = 0;
    const run = runLimited(gates, 0, new AbortController().signal, async (gate) => {
      pending++;
      maxPending = Math.max(maxPending, pending);
      const v = await gate.promise;
      pending--;
      return v;
    });
    for (const [i, gate] of gates.entries()) {
      await tick();
      gate.resolve(i);
    }
    expect(await run).toEqual([0, 1, 2]);
    expect(maxPending).toBe(1);
  });
});

describe('untilAborted', () => {
  it('resolves with the value', async () => {
    expect(await untilAborted(Promise.resolve(7), new AbortController().signal)).toBe(7);
  });

  it('resolves null on abort while the promise is still pending', async () => {
    const ctrl = new AbortController();
    const waiting = untilAborted(new Promise<number>(() => {}), ctrl.signal);
    ctrl.abort();
    expect(await waiting).toBeNull();
  });
});
