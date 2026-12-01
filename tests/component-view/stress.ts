/**
 * Optional load for component-view tests.
 *
 * On an idle runner the Engine messenger and fetch mocks settle so fast that
 * a test can pass while it reads async content with a synchronous `getBy*`
 * right after awaiting a sibling element; the same test fails on a loaded CI
 * shard, where that read settles milliseconds later. Setting
 * `CV_FLAKINESS_STRESS=1` reproduces that load in isolation: every thenable
 * answer the Engine mocks (messenger and controller services) and the
 * component-view fetch stub hand out settles after a random 0..max delay, so
 * awaiting one element no longer implies a sibling's read has settled.
 *
 * The delay applies to the RESULT of a mock call, never to the call itself:
 * call recording, synchronous return values, and call-order assertions are
 * unchanged, and non-thenable returns stay synchronous so tests keep their
 * exact semantics. Rejections stay rejections — the wrapper attaches to the
 * promise immediately, so a delayed rejection is never reported as unhandled.
 *
 * Everything here is inert unless `CV_FLAKINESS_STRESS=1`: normal component
 * view runs, the component view gate, and unit tests are untouched. The
 * flakiness detection job opts in through its workflow environment, and a
 * local `CV_FLAKINESS_STRESS=1 yarn test:view:repeat` runs the same load.
 */

const STRESS_ENV = 'CV_FLAKINESS_STRESS';
const MAX_DELAY_ENV = 'CV_FLAKINESS_STRESS_MAX_DELAY_MS';
const DEFAULT_MAX_DELAY_MS = 150;

const stressEnabled = process.env[STRESS_ENV] === '1';

const maxDelayMs = (() => {
  const parsed = Number(process.env[MAX_DELAY_ENV] || DEFAULT_MAX_DELAY_MS);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_MAX_DELAY_MS;
})();

/** Whether this run injects stress delays. */
export const isStressEnabled = (): boolean => stressEnabled;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const isThenable = (value: unknown): value is Promise<unknown> =>
  Boolean(value) && typeof (value as { then?: unknown }).then === 'function';

const nextDelay = (): number => Math.random() * maxDelayMs;

/** Marker so an implementation is never wrapped twice (double delays). */
const WRAP_TAG = '__componentViewStressWrapped';

const isStressWrapped = (value: unknown): boolean =>
  Boolean(value) && Boolean((value as { [WRAP_TAG]?: boolean })[WRAP_TAG]);

const tagWrapped = <F extends (...args: never[]) => unknown>(wrapped: F): F => {
  try {
    Object.defineProperty(wrapped, WRAP_TAG, { value: true });
  } catch {
    // A frozen implementation cannot carry the tag; it stays single-wrapped
    // because wrapImpl returns the input whenever the tag is present.
  }
  return wrapped;
};

/**
 * Settle a mock call's result under the stress delay. Thenable results are
 * delayed; anything else (including `undefined` and synchronous values) is
 * returned as-is. The promise is adopted immediately, so a rejection during
 * the delay window is never unhandled.
 */
export const stressSettleResult = <T>(result: T): T => {
  if (!stressEnabled || !isThenable(result)) {
    return result;
  }
  const settled = Promise.resolve(result);
  const ms = nextDelay();
  if (ms <= 0) {
    return result;
  }
  return settled.then(
    (value) => delay(ms).then(() => value),
    (error) =>
      delay(ms).then(() => {
        throw error;
      }),
  ) as unknown as T;
};

/**
 * Wrap a mock implementation so its thenable results settle under the stress
 * delay. The call itself (arguments, recording, synchronous returns) is
 * unchanged; `undefined` implementations pass through so
 * `mockImplementation(undefined)` keeps clearing. Idempotent.
 */
export const stressWrapImplementation = <A extends unknown[], R>(
  implementation: ((...args: A) => R) | undefined,
): ((...args: A) => R) | undefined => {
  if (!stressEnabled || !implementation || isStressWrapped(implementation)) {
    return implementation;
  }
  const wrapped = (...args: A): R =>
    stressSettleResult(implementation(...args));
  return tagWrapped(wrapped);
};

/** The implementation setters a jest mock exposes, loosely typed. */
interface ImplementationSettingMock {
  mockImplementation: (implementation: unknown) => unknown;
  mockImplementationOnce: (implementation: unknown) => unknown;
  mockReturnValue: (value: unknown) => unknown;
  mockReturnValueOnce: (value: unknown) => unknown;
  mockResolvedValue: (value: unknown) => unknown;
  mockResolvedValueOnce: (value: unknown) => unknown;
  mockRejectedValue: (value: unknown) => unknown;
  mockRejectedValueOnce: (value: unknown) => unknown;
  getMockImplementation: () => unknown;
  [key: string]: unknown;
}

/**
 * Redirect the implementation setters of one jest mock through the stress
 * wrapper, so implementations installed later (`mockImplementation`,
 * `mockResolvedValue`, ...) settle the same way as the base one. `mockReset`
 * / `mockClear` and the matcher state stay native; resets clear the
 * implementation as usual, after which the (wrapped) base one answers again.
 * Inert when stress is disabled.
 */
export const stressWrapMockImplementationSetters = (
  mock: ImplementationSettingMock,
): void => {
  if (!stressEnabled) {
    return;
  }
  const original = {
    mockImplementation: mock.mockImplementation.bind(mock),
    mockImplementationOnce: mock.mockImplementationOnce.bind(mock),
  };
  const wrapImpl = (value: unknown) =>
    stressWrapImplementation(value as (...args: never[]) => unknown);
  // jest sets the value/resolve/reject shorthands in terms of implementations,
  // so routing every setter through the wrapped implementations keeps one
  // wrapping path. Each original setter returns the mock, keeping chaining.
  const replacements: [string, (implementation: unknown) => unknown][] = [
    ['mockImplementation', original.mockImplementation],
    ['mockImplementationOnce', original.mockImplementationOnce],
    ['mockReturnValue', (value) => original.mockImplementation(() => value)],
    [
      'mockReturnValueOnce',
      (value) => original.mockImplementationOnce(() => value),
    ],
    [
      'mockResolvedValue',
      (value) => original.mockImplementation(() => Promise.resolve(value)),
    ],
    [
      'mockResolvedValueOnce',
      (value) => original.mockImplementationOnce(() => Promise.resolve(value)),
    ],
    [
      'mockRejectedValue',
      (value) => original.mockImplementation(() => Promise.reject(value)),
    ],
    [
      'mockRejectedValueOnce',
      (value) => original.mockImplementationOnce(() => Promise.reject(value)),
    ],
  ];
  for (const [name, setter] of replacements) {
    Object.defineProperty(mock, name, {
      value: (value: unknown) => setter(wrapImpl(value)),
      writable: true,
      configurable: true,
    });
  }
  // An implementation installed before this call settles through the same
  // path; the wrap tag keeps an already-wrapped one single-wrapped.
  const current = mock.getMockImplementation();
  if (current) {
    original.mockImplementation(wrapImpl(current));
  }
};

const isJestMock = (value: unknown): value is ImplementationSettingMock =>
  Boolean(value) &&
  Boolean((value as { _isMockFunction?: boolean })._isMockFunction);

/**
 * Wrap the implementation setters of every jest mock reachable from `root`
 * (one level of nesting is enough for `Engine.context`), so controller
 * service mocks added later settle under the stress delay too. Values that
 * are not jest mocks (real services, plain functions) pass through.
 */
export const stressWrapDeepImplementationSetters = (root: unknown): void => {
  if (!stressEnabled) {
    return;
  }
  const visited = new Set<unknown>();
  const walk = (value: unknown, depth: number): void => {
    if (
      !value ||
      typeof value !== 'object' ||
      visited.has(value) ||
      depth > 2
    ) {
      return;
    }
    visited.add(value);
    if (isJestMock(value)) {
      stressWrapMockImplementationSetters(value);
      return;
    }
    for (const child of Object.values(value as Record<string, unknown>)) {
      walk(child, depth + 1);
    }
  };
  walk(root, 0);
};
