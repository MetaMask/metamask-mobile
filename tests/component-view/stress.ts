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

// Reads that gate app plumbing rather than asserted UI content. Delaying
// them only pushes the requests that depend on them past the test boundary
// (a fetch dispatched after nock teardown reads as unmocked), so they settle
// immediately under stress.
const EXEMPT_ACTIONS = new Set(['AuthenticationController:getBearerToken']);

// Read per call rather than at import: the env is fixed for the whole Jest
// run either way, and a per-call read keeps the helpers testable without
// re-importing the module.
const stressEnabled = (): boolean => process.env[STRESS_ENV] === '1';

const maxDelayMs = (): number => {
  const parsed = Number(process.env[MAX_DELAY_ENV] ?? DEFAULT_MAX_DELAY_MS);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_MAX_DELAY_MS;
};

/** Whether this run injects stress delays. */
export const isStressEnabled = stressEnabled;

const delay = async (ms: number): Promise<void> => {
  await new Promise<void>((resolve) => {
    // eslint-disable-next-line component-view/no-restricted-syntax -- the delay is the stress mechanism itself, not a test sleeping
    setTimeout(resolve, ms);
  });
};

const isThenable = (value: unknown): value is Promise<unknown> =>
  Boolean(value) && typeof (value as { then?: unknown }).then === 'function';

const nextDelay = (): number => Math.random() * maxDelayMs();

/** Marker so an implementation is never wrapped twice (double delays). */
const WRAP_TAG = '__componentViewStressWrapped';

/** Marker on a promise that already carries this run's stress delay, so a
 * layered implementation (a test capturing `getMockImplementation()` and
 * wrapping it) delays a call once, not once per layer. */
const DELAYED_TAG = '__componentViewStressDelayed';

const isStressWrapped = (value: unknown): boolean =>
  Boolean(value) && Boolean((value as { [WRAP_TAG]?: boolean })[WRAP_TAG]);

const isStressDelayed = (value: unknown): boolean =>
  Boolean(value) &&
  Boolean((value as { [DELAYED_TAG]?: boolean })[DELAYED_TAG]);

const tagWrapped = <Wrap extends (...args: never[]) => unknown>(
  wrapped: Wrap,
): Wrap => {
  try {
    Object.defineProperty(wrapped, WRAP_TAG, { value: true });
  } catch {
    // A frozen implementation cannot carry the tag; it stays single-wrapped
    // because wrapImpl returns the input whenever the tag is present.
  }
  return wrapped;
};

const tagDelayed = <Pending extends Promise<unknown>>(
  promise: Pending,
): Pending => {
  try {
    (promise as { [DELAYED_TAG]?: boolean })[DELAYED_TAG] = true;
  } catch {
    // A frozen promise cannot carry the tag; the worst case is a layered
    // implementation delaying twice.
  }
  return promise;
};

/**
 * Settle a mock call's result under the stress delay. Thenable results are
 * delayed; anything else (including `undefined` and synchronous values) is
 * returned as-is. A promise that already carries this run's delay (a layered
 * implementation calling a wrapped one) passes through undelayed. The promise
 * is adopted immediately, so a rejection during the delay window is never
 * unhandled.
 */
export const stressSettleResult = <Result>(result: Result): Result => {
  if (!stressEnabled() || !isThenable(result) || isStressDelayed(result)) {
    return result;
  }
  const settled = Promise.resolve(result);
  const ms = nextDelay();
  if (ms <= 0) {
    return tagDelayed(settled) as unknown as Result;
  }
  return tagDelayed(
    settled.then(
      async (value) => {
        await delay(ms);
        return value;
      },
      async (error) => {
        await delay(ms);
        throw error;
      },
    ),
  ) as unknown as Result;
};

/**
 * Wrap a mock implementation so its thenable results settle under the stress
 * delay. The call itself (arguments, recording, synchronous returns) is
 * unchanged; `undefined` implementations pass through so
 * `mockImplementation(undefined)` keeps clearing. Actions in EXEMPT_ACTIONS
 * settle immediately (the first argument carries the action for the Engine
 * messenger mock; other mocks' first arguments never match). Idempotent.
 */
export const stressWrapImplementation = <Arguments extends unknown[], Result>(
  implementation: ((...args: Arguments) => Result) | undefined,
): ((...args: Arguments) => Result) | undefined => {
  if (!stressEnabled() || !implementation || isStressWrapped(implementation)) {
    return implementation;
  }
  const wrapped = (...args: Arguments): Result => {
    const result = implementation(...args);
    if (EXEMPT_ACTIONS.has(args[0] as string)) {
      return result;
    }
    return stressSettleResult(result);
  };
  return tagWrapped(wrapped);
};

/** The implementation setters a jest mock exposes, loosely typed. */
export interface ImplementationSettingMock {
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
  if (!stressEnabled()) {
    return;
  }
  const original = {
    mockImplementation: mock.mockImplementation.bind(mock),
    mockImplementationOnce: mock.mockImplementationOnce.bind(mock),
  };
  const wrapImpl = (
    value: unknown,
  ): ((...args: never[]) => unknown) | undefined =>
    stressWrapImplementation(value as (...args: never[]) => unknown);
  const patchedMockImplementation = (value: unknown): unknown =>
    original.mockImplementation(wrapImpl(value));
  const patchedMockImplementationOnce = (value: unknown): unknown =>
    original.mockImplementationOnce(wrapImpl(value));
  Object.defineProperty(mock, 'mockImplementation', {
    value: patchedMockImplementation,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(mock, 'mockImplementationOnce', {
    value: patchedMockImplementationOnce,
    writable: true,
    configurable: true,
  });
  // jest sets the value/resolve/reject shorthands in terms of implementations;
  // routing them through the patched mockImplementation keeps one wrapping
  // path. Each setter returns the mock, keeping chaining.
  const shorthandReplacements: [string, (value: unknown) => unknown][] = [
    ['mockReturnValue', (value) => patchedMockImplementation(() => value)],
    [
      'mockReturnValueOnce',
      (value) => patchedMockImplementationOnce(() => value),
    ],
    [
      'mockResolvedValue',
      async (value) => patchedMockImplementation(async () => value),
    ],
    [
      'mockResolvedValueOnce',
      async (value) => patchedMockImplementationOnce(async () => value),
    ],
    [
      'mockRejectedValue',
      async (value) =>
        patchedMockImplementation(async () => Promise.reject(value)),
    ],
    [
      'mockRejectedValueOnce',
      async (value) =>
        patchedMockImplementationOnce(async () => Promise.reject(value)),
    ],
  ];
  for (const [name, setter] of shorthandReplacements) {
    Object.defineProperty(mock, name, {
      value: setter,
      writable: true,
      configurable: true,
    });
  }
  // An implementation installed before this call settles through the same
  // path; the wrap tag keeps an already-wrapped one single-wrapped.
  const current = mock.getMockImplementation();
  if (current) {
    patchedMockImplementation(current);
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
  if (!stressEnabled()) {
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
