/**
 * Limits how many calls run at once: extra calls wait in order for a slot.
 *
 * @param concurrency - Max concurrent calls (at least 1).
 * @returns A function running a call within the limit.
 */
export const createLimiter = (concurrency: number) => {
  let running = 0;
  const waiting: (() => void)[] = [];
  const release = (): void => {
    const next = waiting.shift();
    if (next) {
      // Transfer the occupied slot; a new arrival cannot take it first.
      next();
    } else {
      running -= 1;
    }
  };
  return async <Result>(call: () => Promise<Result>): Promise<Result> => {
    if (running >= Math.max(1, concurrency)) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      running += 1;
    }
    try {
      return await call();
    } finally {
      release();
    }
  };
};
