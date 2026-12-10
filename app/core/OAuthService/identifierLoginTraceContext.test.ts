import type { TraceContext } from '../../util/trace';
import {
  getIdentifierLoginParentTraceContext,
  withIdentifierLoginParentTraceContext,
} from './identifierLoginTraceContext';

const createTraceContext = (name: string): TraceContext =>
  ({ _name: name }) as unknown as TraceContext;

describe('identifierLoginTraceContext', () => {
  it('has no parent trace context by default', () => {
    expect(getIdentifierLoginParentTraceContext()).toBeUndefined();
  });

  it('exposes the parent trace context while the login runs', async () => {
    const parentTraceContext = createTraceContext('parent');

    const seenDuringRun = await withIdentifierLoginParentTraceContext(
      parentTraceContext,
      async () => await Promise.resolve(getIdentifierLoginParentTraceContext()),
    );

    expect(seenDuringRun).toBe(parentTraceContext);
  });

  it('returns what the login resolves to', async () => {
    await expect(
      withIdentifierLoginParentTraceContext(
        createTraceContext('parent'),
        async () => await Promise.resolve('result'),
      ),
    ).resolves.toBe('result');
  });

  it('clears the parent trace context after the login finishes', async () => {
    await withIdentifierLoginParentTraceContext(
      createTraceContext('parent'),
      async () => await Promise.resolve(),
    );

    expect(getIdentifierLoginParentTraceContext()).toBeUndefined();
  });

  it('clears the parent trace context and rethrows when the login fails', async () => {
    const failure = new Error('login failed');

    await expect(
      withIdentifierLoginParentTraceContext(
        createTraceContext('parent'),
        async () => await Promise.reject(failure),
      ),
    ).rejects.toBe(failure);

    expect(getIdentifierLoginParentTraceContext()).toBeUndefined();
  });

  it('restores the previous parent trace context for nested runs', async () => {
    const outer = createTraceContext('outer');
    const inner = createTraceContext('inner');
    let seenInInner: TraceContext | undefined;
    let seenAfterInner: TraceContext | undefined;

    await withIdentifierLoginParentTraceContext(outer, async () => {
      await withIdentifierLoginParentTraceContext(inner, async () => {
        seenInInner = getIdentifierLoginParentTraceContext();
        return await Promise.resolve();
      });
      seenAfterInner = getIdentifierLoginParentTraceContext();
    });

    expect(seenInInner).toBe(inner);
    expect(seenAfterInner).toBe(outer);
  });
});
