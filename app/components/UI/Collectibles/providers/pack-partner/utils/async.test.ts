import { createDeferredPromise } from '@metamask/utils';
import { createLimiter } from './async';

interface HeldCall {
  started: Promise<void>;
  resolve: () => void;
  reject: (error: Error) => void;
  run: () => Promise<string>;
}

const heldCalls = (
  names: string[],
): { calls: HeldCall[]; started: string[] } => {
  const started: string[] = [];
  const calls = names.map((name): HeldCall => {
    const start = createDeferredPromise();
    const result = createDeferredPromise<string>();
    return {
      started: start.promise,
      resolve: () => result.resolve(name),
      reject: result.reject,
      run: async () => {
        started.push(name);
        start.resolve();
        return result.promise;
      },
    };
  });
  return { calls, started };
};

describe('createLimiter', () => {
  it('returns the result of the limited call', async () => {
    const limit = createLimiter(2);

    const result = await limit(async () => 'result');

    expect(result).toBe('result');
  });

  it.each([
    [2, 2],
    [1, 1],
    [0, 1],
  ])(
    'admits queued calls in order with concurrency %i and %i active slots',
    async (concurrency, slots) => {
      const limit = createLimiter(concurrency);
      const names = ['a', 'b', 'c'];
      const { calls, started } = heldCalls(names);
      const results = Promise.all(calls.map(async (call) => limit(call.run)));

      for (const [index, call] of calls.entries()) {
        const count = Math.min(index + slots, calls.length);
        await calls[count - 1].started;
        expect(started).toEqual(names.slice(0, count));
        call.resolve();
      }
      await expect(results).resolves.toEqual(names);
    },
  );

  it('reserves a released slot for the queued call before admitting a new arrival', async () => {
    const limit = createLimiter(1);
    const firstGate = createDeferredPromise<string>();
    const secondGate = createDeferredPromise<string>();
    const secondStarted = createDeferredPromise();
    const started: string[] = [];
    const firstTask = jest
      .fn<Promise<string>, []>()
      .mockReturnValue(firstGate.promise);
    const first = limit(firstTask);
    const second = limit(async () => {
      started.push('second');
      secondStarted.resolve();
      return secondGate.promise;
    });

    firstGate.resolve('first');
    const third = Promise.resolve().then(async () =>
      limit(async () => {
        started.push('third');
        return 'third';
      }),
    );
    await Promise.all([first, secondStarted.promise]);
    const startedBeforeSecondCompletes = [...started];
    secondGate.resolve('second');
    const results = await Promise.all([first, second, third]);

    expect(firstTask).toHaveBeenCalledTimes(1);
    expect(startedBeforeSecondCompletes).toEqual(['second']);
    expect(started).toEqual(['second', 'third']);
    expect(results).toEqual(['first', 'second', 'third']);
  });

  it('frees the slot of a call that rejects and rejects with its error', async () => {
    const limit = createLimiter(1);
    const {
      calls: [first, second],
      started,
    } = heldCalls(['a', 'b']);
    const error = new Error('Call failed');
    const failing = limit(first.run);
    const next = limit(second.run);

    await first.started;
    first.reject(error);
    await expect(failing).rejects.toBe(error);
    await second.started;
    expect(started).toEqual(['a', 'b']);
    second.resolve();
    await expect(next).resolves.toBe('b');
  });

  it('frees the slot of a call that throws before returning a promise', async () => {
    const limit = createLimiter(1);
    const error = new Error('Call threw');
    const failing = limit(() => {
      throw error;
    });
    failing.catch(() => undefined);

    const result = await limit(async () => 'next');

    await expect(failing).rejects.toBe(error);
    expect(result).toBe('next');
  });

  it('keeps the slots of separate limiters apart', async () => {
    const {
      calls: [first, second],
    } = heldCalls(['first', 'second']);
    const results = Promise.all([
      createLimiter(1)(first.run),
      createLimiter(1)(second.run),
    ]);

    await Promise.all([first.started, second.started]);
    first.resolve();
    second.resolve();

    await expect(results).resolves.toEqual(['first', 'second']);
  });
});
