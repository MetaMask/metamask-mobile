import type {
  ApiCallsSummary,
  ApiLifecycleBreakdown,
  ApiStepAttribution,
  ApiStepSource,
  ApiStepSummary,
  MetricsEntry,
  NetworkLogEntry,
} from '../types';
import { DEFAULT_TOP_ENDPOINTS, summarizeApiCalls } from './summarizeApiCalls';

export const UNATTRIBUTED_STEP = 'unattributed';
export const PRE_TEST_STEP = 'pre_test';
export const TEARDOWN_STEP = 'teardown';

/**
 * A tap triggers requests slightly before `measure()` records its start, so
 * calls up to this long before a step start belong to that step.
 */
export const PRE_ROLL_MS = 750;
/** Longest span after a step ends in which calls are still tied to it. */
export const AFTER_MAX_MS = 5_000;

/**
 * Slack around the real test window: the HAR starts with the TestMu session
 * (before the test) and keeps recording through teardown (after it), and the
 * two clocks can differ by a few seconds.
 */
export const TEST_WINDOW_TOLERANCE_MS = 30_000;
/** Share of calls (0-1) outside the test window that flags clock skew. */
export const SKEW_OUTSIDE_WINDOW_SHARE = 0.3;
/** Below this many timestamped calls the share thresholds are not trusted. */
export const SKEW_MIN_CALLS = 10;

/** A named window to attribute calls to; timed steps satisfy this as is. */
export interface AttributionWindow {
  name: string;
  startedAt?: number;
  endedAt?: number;
  source?: ApiStepSource;
  /**
   * When true and a `testWindow` / `testStartedAt` is known, extends the
   * attribution window start back to `Math.min(testStartedAt, startedAt)`.
   */
  attributeFromTestStart?: boolean;
}

interface StepWindow {
  name: string;
  /** Effective containment start (may be extended back to `testStartedAt`). */
  startedAt: number;
  endedAt: number;
  source: ApiStepSource;
  /**
   * Measured start used for shortest-window ownership and latest-start
   * tie-breaks. Kept separate from `startedAt` so `attributeFromTestStart`
   * can extend containment without making a broad phase look shorter than
   * the timed step.
   */
  ownershipStartedAt: number;
}

export interface TestWindow {
  /** Epoch ms. */
  start: number;
  /** Epoch ms. */
  end: number;
}

function getStepWindows(
  steps: AttributionWindow[],
  testWindow?: TestWindow | null,
): StepWindow[] {
  const windows: StepWindow[] = [];
  for (const {
    name,
    startedAt,
    endedAt,
    source = 'timed',
    attributeFromTestStart,
  } of steps) {
    if (
      typeof startedAt === 'number' &&
      typeof endedAt === 'number' &&
      Number.isFinite(startedAt) &&
      Number.isFinite(endedAt) &&
      endedAt >= startedAt
    ) {
      const effectiveStart =
        attributeFromTestStart && testWindow
          ? Math.min(testWindow.start, startedAt)
          : startedAt;
      windows.push({
        name,
        startedAt: effectiveStart,
        endedAt,
        source,
        ownershipStartedAt: startedAt,
      });
    }
  }
  return windows;
}

interface Owner {
  window: StepWindow;
  phase: 'during' | 'after';
}

/** Keeps the first candidate unless a later one is strictly better. */
function pickBest(
  candidates: StepWindow[],
  isBetter: (candidate: StepWindow, best: StepWindow) => boolean,
): StepWindow | null {
  let best: StepWindow | null = null;
  for (const candidate of candidates) {
    if (!best || isBetter(candidate, best)) {
      best = candidate;
    }
  }
  return best;
}

const lengthOf = (win: StepWindow): number =>
  win.endedAt - win.ownershipStartedAt;
/** Shortest window wins (innermost), then the latest measured start. */
const isInnerWindow = (win: StepWindow, best: StepWindow): boolean =>
  lengthOf(win) < lengthOf(best) ||
  (lengthOf(win) === lengthOf(best) &&
    win.ownershipStartedAt > best.ownershipStartedAt);

const containing = (windows: StepWindow[], time: number): StepWindow[] =>
  windows.filter((win) => time >= win.startedAt && time <= win.endedAt);

/**
 * Picks the window owning a call that started at `time`. Precedence is strict
 * so a call is counted once.
 *
 * `during`: windows containing the call (inclusive), specific (timed steps,
 * network-only windows) and broad harness phases alike. The shortest wins
 * (innermost), then the latest start; on an exact tie a specific window beats
 * a phase. So a step beats the enclosing `test_body`, and a short phase such
 * as interrupting-screen recovery beats the step it sits in.
 *
 * Pre-roll, specific windows only (counted as `during`): up to PRE_ROLL_MS
 * before a start. The nearest following start wins, then the shortest.
 *
 * `after`, specific windows only: up to AFTER_MAX_MS after an end. The most
 * recently ended wins, then the shortest. A next window's own `during` or
 * pre-roll outranks it, so `after` stops when the next step begins.
 *
 * Phases never claim pre-roll or `after`. A call no specific window claims
 * falls back to the phase containing it.
 *
 * Remaining ties go to the earliest window in the list (timed steps, then
 * network-only windows, then phases), so the result depends only on the list.
 */
function findOwner(windows: StepWindow[], time: number): Owner | null {
  const specific = windows.filter((win) => win.source !== 'phase');
  const phases = windows.filter((win) => win.source === 'phase');

  const specificDuring = pickBest(containing(specific, time), isInnerWindow);
  const phaseDuring = pickBest(containing(phases, time), isInnerWindow);

  if (specificDuring) {
    return phaseDuring && isInnerWindow(phaseDuring, specificDuring)
      ? { window: phaseDuring, phase: 'during' }
      : { window: specificDuring, phase: 'during' };
  }

  const preRoll = pickBest(
    specific.filter(
      (win) => time < win.startedAt && time >= win.startedAt - PRE_ROLL_MS,
    ),
    (win, best) =>
      win.startedAt < best.startedAt ||
      (win.startedAt === best.startedAt && lengthOf(win) < lengthOf(best)),
  );
  if (preRoll) {
    return { window: preRoll, phase: 'during' };
  }

  const after = pickBest(
    specific.filter(
      (win) => time > win.endedAt && time <= win.endedAt + AFTER_MAX_MS,
    ),
    (win, best) =>
      win.endedAt > best.endedAt ||
      (win.endedAt === best.endedAt && lengthOf(win) < lengthOf(best)),
  );
  if (after) {
    return { window: after, phase: 'after' };
  }

  return phaseDuring ? { window: phaseDuring, phase: 'during' } : null;
}

/** Observed start and end (epoch ms) across timestamped HAR entries. */
export function getHarTimespan(
  apiCalls: NetworkLogEntry[] | null | undefined,
): { start: number; end: number } | null {
  const timestamped = (apiCalls ?? []).filter((call) =>
    Number.isFinite(call.startedAt),
  );
  if (timestamped.length === 0) {
    return null;
  }
  const start = Math.min(
    ...timestamped.map((call) => call.startedAt as number),
  );
  const end = Math.max(
    ...timestamped.map((call) => (call.startedAt as number) + (call.time ?? 0)),
  );
  return { start, end };
}

function spansIntersect(
  timestamped: NetworkLogEntry[],
  windows: StepWindow[],
): boolean {
  const harStart = Math.min(...timestamped.map((call) => call.startedAt ?? 0));
  const harEnd = Math.max(
    ...timestamped.map((call) => (call.startedAt ?? 0) + (call.time ?? 0)),
  );
  const stepsStart = Math.min(...windows.map((win) => win.startedAt));
  const stepsEnd = Math.max(...windows.map((win) => win.endedAt));
  return harEnd >= stepsStart && harStart <= stepsEnd;
}

/**
 * Whether a network log's timespan intersects the measured steps' timespan.
 * Used to pick the right session HAR when a test ran more than once.
 */
export function networkLogOverlapsSteps(
  apiCalls: NetworkLogEntry[] | null | undefined,
  steps: AttributionWindow[] | undefined,
): boolean {
  const windows = getStepWindows(steps ?? []);
  const timestamped = (apiCalls ?? []).filter((call) =>
    Number.isFinite(call.startedAt),
  );
  return (
    windows.length > 0 &&
    timestamped.length > 0 &&
    spansIntersect(timestamped, windows)
  );
}

/**
 * Overlap in milliseconds between a network log's timespan and `testWindow`.
 * Returns 0 when either has no bounds or they do not intersect.
 */
export function networkLogOverlapMs(
  apiCalls: NetworkLogEntry[] | null | undefined,
  testWindow: TestWindow | null,
): number {
  if (!testWindow) {
    return 0;
  }
  const timestamped = (apiCalls ?? []).filter((call) =>
    Number.isFinite(call.startedAt),
  );
  if (timestamped.length === 0) {
    return 0;
  }
  const harStart = Math.min(...timestamped.map((call) => call.startedAt ?? 0));
  const harEnd = Math.max(
    ...timestamped.map((call) => (call.startedAt ?? 0) + (call.time ?? 0)),
  );
  return Math.max(
    0,
    Math.min(harEnd, testWindow.end) - Math.max(harStart, testWindow.start),
  );
}

interface PartitionedCalls {
  preTest: NetworkLogEntry[];
  test: NetworkLogEntry[];
  teardown: NetworkLogEntry[];
  missingTimestamp: NetworkLogEntry[];
}

/**
 * Splits session HAR entries into pre-test, test-window, teardown, and
 * missing-timestamp buckets using the Playwright attempt's `testWindow`.
 */
export function partitionCallsByTestWindow(
  apiCalls: NetworkLogEntry[],
  testWindow: TestWindow,
): PartitionedCalls {
  const preTest: NetworkLogEntry[] = [];
  const test: NetworkLogEntry[] = [];
  const teardown: NetworkLogEntry[] = [];
  const missingTimestamp: NetworkLogEntry[] = [];

  for (const call of apiCalls) {
    const time = call.startedAt;
    if (typeof time !== 'number' || !Number.isFinite(time)) {
      missingTimestamp.push(call);
    } else if (time < testWindow.start) {
      preTest.push(call);
    } else if (time > testWindow.end) {
      teardown.push(call);
    } else {
      test.push(call);
    }
  }

  return { preTest, test, teardown, missingTimestamp };
}

/**
 * Calls before the first step or between steps (app launch, login, setup) are
 * normal, so the share of unattributed calls says nothing about alignment.
 * Skew is judged only against the real test window, and `no_overlap` when
 * the HAR timespan and the step timespan do not intersect at all.
 */
function evaluateSkew(
  attribution: Omit<ApiStepAttribution, 'status' | 'reason'>,
  timestamped: NetworkLogEntry[],
  windows: StepWindow[],
): Pick<ApiStepAttribution, 'status' | 'reason'> {
  if (
    timestamped.length >= SKEW_MIN_CALLS &&
    attribution.outsideTestWindow / timestamped.length >=
      SKEW_OUTSIDE_WINDOW_SHARE
  ) {
    return {
      status: 'skewed',
      reason: `${attribution.outsideTestWindow}/${timestamped.length} calls start outside the test window`,
    };
  }

  if (attribution.attributed === 0 && !spansIntersect(timestamped, windows)) {
    return {
      status: 'no_overlap',
      reason: 'the network log and the measured steps do not overlap in time',
    };
  }

  return { status: 'ok' };
}

/**
 * Assigns each call to a measured step by its start time (see `findOwner`
 * for the `during` > pre-roll > `after` precedence).
 *
 * When `testWindow` is provided, calls starting before `testWindow.start` go
 * to `pre_test` (`source: 'lifecycle'`) and calls starting after
 * `testWindow.end` go to `teardown` (`source: 'lifecycle'`). Only calls inside
 * the test window (or without a timestamp) that do not match any step go to
 * `unattributed`.
 */
export function attributeApiCallsToSteps(
  apiCalls: NetworkLogEntry[],
  steps: AttributionWindow[],
  testWindow?: TestWindow | null,
  topN: number = DEFAULT_TOP_ENDPOINTS,
): { steps: ApiStepSummary[]; attribution: ApiStepAttribution } {
  const windows = getStepWindows(steps, testWindow);
  const timestamped = apiCalls.filter((call) =>
    Number.isFinite(call.startedAt),
  );

  if (windows.length === 0 || timestamped.length === 0) {
    return {
      steps: [],
      attribution: {
        status: 'unavailable',
        attributed: 0,
        unattributed: apiCalls.length,
        outsideTestWindow: 0,
        missingTimestamp: apiCalls.length - timestamped.length,
        reason:
          windows.length === 0
            ? 'no timer windows recorded'
            : 'no request timestamps in the network log',
      },
    };
  }

  const bucketKey = (win: StepWindow, phase: Owner['phase']): string =>
    `${phase}\u0000${win.source}\u0000${win.name}`;
  const buckets = new Map<string, NetworkLogEntry[]>();
  for (const win of windows) {
    buckets.set(bucketKey(win, 'during'), []);
  }
  for (const win of windows) {
    buckets.set(bucketKey(win, 'after'), []);
  }

  const preTestCalls: NetworkLogEntry[] = [];
  const teardownCalls: NetworkLogEntry[] = [];
  const unattributedCalls: NetworkLogEntry[] = [];
  let attributedCount = 0;
  let outsideTestWindow = 0;

  for (const call of apiCalls) {
    const time = call.startedAt;
    if (typeof time === 'number' && Number.isFinite(time)) {
      if (testWindow && time < testWindow.start) {
        preTestCalls.push(call);
        continue;
      }
      if (testWindow && time > testWindow.end) {
        teardownCalls.push(call);
        continue;
      }
      const owner = findOwner(windows, time);
      if (owner) {
        buckets.get(bucketKey(owner.window, owner.phase))?.push(call);
        attributedCount += 1;
        continue;
      }
    }
    unattributedCalls.push(call);
  }

  if (testWindow) {
    outsideTestWindow = timestamped.filter(
      ({ startedAt }) =>
        (startedAt as number) < testWindow.start - TEST_WINDOW_TOLERANCE_MS ||
        (startedAt as number) > testWindow.end + TEST_WINDOW_TOLERANCE_MS,
    ).length;
  }

  const summaries: ApiStepSummary[] = [];
  const addSummary = (
    step: string,
    source: ApiStepSummary['source'],
    phase: ApiStepSummary['phase'],
    calls: NetworkLogEntry[],
  ): void => {
    const summary = summarizeApiCalls(calls, null, topN);
    if (calls.length > 0 && summary?.status === 'captured') {
      summaries.push({
        step,
        source,
        phase,
        total: summary.total,
        appTotal: summary.app.total,
        failed: summary.failed,
        topEndpoints: summary.topEndpoints,
      });
    }
  };

  addSummary(PRE_TEST_STEP, 'lifecycle', 'none', preTestCalls);
  for (const [key, calls] of buckets) {
    const [phase, source, step] = key.split('\u0000');
    addSummary(step, source as ApiStepSource, phase as Owner['phase'], calls);
  }
  addSummary(UNATTRIBUTED_STEP, 'none', 'none', unattributedCalls);
  addSummary(TEARDOWN_STEP, 'lifecycle', 'none', teardownCalls);

  const base = {
    attributed: attributedCount,
    unattributed: unattributedCalls.length,
    outsideTestWindow,
    missingTimestamp: apiCalls.length - timestamped.length,
  };

  return {
    steps: summaries,
    attribution: { ...base, ...evaluateSkew(base, timestamped, windows) },
  };
}

/**
 * Real test window recorded by the reporter from Playwright's `startTime` and
 * `duration`. Returns null when either bound is missing.
 */
export function getTestWindow(
  metric: Pick<MetricsEntry, 'testStartedAt' | 'testEndedAt'>,
): TestWindow | null {
  const { testStartedAt: start, testEndedAt: end } = metric;
  return typeof start === 'number' &&
    typeof end === 'number' &&
    Number.isFinite(start) &&
    Number.isFinite(end)
    ? { start, end }
    : null;
}

/**
 * Every window calls can be attributed to, in tie-break order: timed steps,
 * network-only windows, then harness phase windows (named `phase:<name>`).
 */
export function getAttributionWindows(
  metric: Partial<
    Pick<MetricsEntry, 'steps' | 'networkWindows' | 'phaseWindows'>
  >,
): AttributionWindow[] {
  // Keep each step's measured `startedAt`. Extension to `testStartedAt` for
  // `attributeFromTestStart` happens in `getStepWindows` so ownership length
  // stays based on the measured interval.
  return [
    ...(metric.steps ?? []).map((step) => ({
      ...step,
      source: 'timed' as const,
    })),
    ...(metric.networkWindows ?? []).map((win) => ({
      ...win,
      source: 'network_only' as const,
    })),
    ...(metric.phaseWindows ?? []).map((win) => ({
      ...win,
      source: 'phase' as const,
    })),
  ];
}

/**
 * `summarizeApiCalls` plus the per-step breakdown, lifecycle split, and
 * clock-skew verdict for captured logs. Errors and "not attempted" pass
 * through unchanged.
 *
 * When a test window (`testStartedAt` / `testEndedAt`) is present and the HAR
 * has timestamps, the top-level target metrics (`total`, `unique`,
 * `duplicates`, `failed`, `byHost`, `byKind`, `app`, `topEndpoints`) reflect
 * only the test window (`[testStartedAt, testEndedAt]`), while `lifecycle`
 * preserves the full session split (`preTest`, `test`, `teardown`,
 * `missingTimestamp`, `sessionTotal`).
 */
export function summarizeApiCallsByStep(
  metric: Partial<
    Pick<
      MetricsEntry,
      | 'apiCalls'
      | 'apiCallsError'
      | 'steps'
      | 'networkWindows'
      | 'phaseWindows'
      | 'testStartedAt'
      | 'testEndedAt'
    >
  >,
): ApiCallsSummary | null {
  if (metric.apiCallsError) {
    return { status: 'error', error: metric.apiCallsError };
  }
  if (!Array.isArray(metric.apiCalls)) {
    return null;
  }

  const testWindow = getTestWindow(metric);
  const harTimespan = getHarTimespan(metric.apiCalls);

  let targetCalls = metric.apiCalls;
  let lifecycle: ApiLifecycleBreakdown | undefined;

  if (testWindow) {
    const partitioned = partitionCallsByTestWindow(metric.apiCalls, testWindow);
    lifecycle = {
      preTest: partitioned.preTest.length,
      test: partitioned.test.length,
      teardown: partitioned.teardown.length,
      missingTimestamp: partitioned.missingTimestamp.length,
      sessionTotal: metric.apiCalls.length,
    };
    // Only scope target totals to the test window when the HAR actually has
    // timestamps; otherwise keep all calls so untimestamped HARs are not zeroed.
    if (harTimespan !== null) {
      targetCalls = partitioned.test;
    }
  }

  const summary = summarizeApiCalls(
    targetCalls,
    null,
    Number.POSITIVE_INFINITY,
  );
  if (summary?.status !== 'captured') {
    return summary;
  }

  const { steps, attribution } = attributeApiCallsToSteps(
    metric.apiCalls,
    getAttributionWindows(metric),
    testWindow,
    Number.POSITIVE_INFINITY,
  );

  return {
    ...summary,
    ...(lifecycle ? { lifecycle } : {}),
    harTimespan,
    steps,
    stepAttribution: attribution,
  };
}
