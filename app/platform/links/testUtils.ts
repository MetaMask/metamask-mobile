interface Deferred<Value> {
  promise: Promise<Value>;
  resolve: (value: Value) => void;
}

export const createDeferred = <Value>(): Deferred<Value> => {
  let resolve!: Deferred<Value>['resolve'];
  const promise = new Promise<Value>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
};

export const flushPromises = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
