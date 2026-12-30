import TimerStore from './TimerStore';
import { THRESHOLD_MARGIN } from './quality-gates/thresholdMargin';
import {
  clampInfraSubtractionMs,
  startOverheadTracking,
  stopOverheadTracking,
} from './AppiumUtilities';

/** Platform-specific threshold values in milliseconds. */
export interface PlatformThreshold {
  ios: number;
  android: number;
}

export interface TimerHelperOptions {
  /**
   * Only marks a time window so network calls can be attributed to it. No
   * threshold and no Appium overhead subtraction; the tracker keeps it out of
   * timing steps, spans, quality gates and the scenario total.
   */
  networkOnly?: boolean;
  /**
   * Extends this timer's network-attribution window start back to the test's
   * `testStartedAt` (epoch ms), without changing the measured `duration`.
   * Use for cold-start launch steps where the app boots during driver fixture
   * setup before the test body begins.
   */
  attributeFromTestStart?: boolean;
}

/**
 * Helper class that wraps a TimerStore timer with threshold-based
 * performance validation and convenience methods.
 */
class TimerHelper {
  private _id: string;
  private _baseThreshold: number | null;
  private readonly _platform?: 'android' | 'ios';
  readonly networkOnly: boolean;
  readonly attributeFromTestStart: boolean;

  includeInTotal = true;

  /**
   * Creates a new TimerHelper and registers a timer in the store.
   * @param id - Timer description/identifier
   * @param threshold - Platform-specific thresholds in ms (effective threshold = base + THRESHOLD_MARGIN_PERCENT)
   * @param currentPlatform - The current platform of the device being tested
   * @param options - `networkOnly` windows ignore the threshold; `attributeFromTestStart` extends network attribution to `testStartedAt`
   */
  constructor(
    id: string,
    threshold?: PlatformThreshold,
    currentPlatform?: 'android' | 'ios',
    options: TimerHelperOptions = {},
  ) {
    this._id = id;
    this._platform = currentPlatform;
    this.networkOnly = options.networkOnly === true;
    this.attributeFromTestStart = options.attributeFromTestStart === true;
    this.includeInTotal = !this.networkOnly;
    this._baseThreshold = this.networkOnly
      ? null
      : this._resolveThreshold(threshold, currentPlatform);
    TimerStore.createTimer(this.id, { networkOnly: this.networkOnly });
  }

  /**
   * Resolves the appropriate threshold based on the device platform.
   * @param threshold - Platform-specific thresholds
   * @param testDevice - The device instance
   * @returns The resolved threshold in ms, or null if unavailable
   */
  private _resolveThreshold(
    threshold?: PlatformThreshold,
    currentPlatform?: 'android' | 'ios',
  ): number | null {
    if (!threshold) {
      return null;
    }

    if (!currentPlatform) {
      console.warn(
        'TimerHelper: device not provided, cannot determine platform for threshold',
      );
      return null;
    }

    if (currentPlatform === 'android') {
      return threshold.android;
    }

    return threshold.ios;
  }

  /**
   * Starts the timer with the given id by recording the current timestamp.
   * @throws Error if no timer with the given id exists
   */
  start(): void {
    TimerStore.startTimer(this.id);
  }

  /**
   * Stops the timer with the given id and computes its duration.
   * @throws Error if no timer with the given id exists
   */
  stop(): void {
    TimerStore.stopTimer(this.id);
  }

  /**
   * Returns the duration of the timer in milliseconds.
   * If the timer has been stopped, returns the recorded duration.
   * If still running, returns the current elapsed time.
   * @returns Duration in ms, or null if the timer was never started
   */
  getDuration(): number | null {
    const timer = TimerStore.getTimer(this.id);
    if (timer.duration !== null) {
      return timer.duration;
    }
    if (timer.start !== null) {
      const currentDuration = Date.now() - timer.start;
      console.log(
        `⏱️ Timer "${this.id}" is still running, current elapsed: ${currentDuration}ms`,
      );
      return currentDuration;
    }
    return null;
  }

  /**
   * Absolute wall-clock window (epoch ms) of the stopped timer, or null while
   * it never started or is still running. Unlike `getDuration()`, it is not
   * reduced by `subtractOverhead` or `excludeFromActiveTimers`, so it reflects
   * when requests could happen.
   */
  getWindow(): { start: number; end: number } | null {
    const { wallStart, end } = TimerStore.getTimer(this.id);
    return wallStart !== null && end !== null
      ? { start: wallStart, end }
      : null;
  }

  /**
   * Records an externally measured duration (e.g. in-app Sentry-equivalent TTC)
   * without using wall-clock start/stop.
   */
  recordDuration(durationMs: number): void {
    const timer = TimerStore.getTimer(this.id);
    const safeDuration = Math.max(0, durationMs);
    const end = Date.now();
    timer.start = end - safeDuration;
    timer.wallStart = timer.start;
    timer.end = end;
    timer.duration = safeDuration;
  }

  /**
   * Renames this timer to a new identifier.
   * @param newName - The new identifier for this timer
   */
  changeName(newName: string): void {
    const oldId = this._id;
    TimerStore.renameTimer(oldId, newName);
    this._id = newName;
  }

  /**
   * Replaces the threshold once the measured transition is known.
   * @param threshold - Platform-specific thresholds in ms
   */
  changeThreshold(threshold?: PlatformThreshold): void {
    this._baseThreshold = this._resolveThreshold(threshold, this._platform);
  }

  /**
   * Returns the duration of the timer in seconds.
   * @returns Duration in seconds, or 0 if the timer has no duration
   */
  getDurationInSeconds(): number {
    const duration = this.getDuration();
    return duration ? duration / 1000 : 0;
  }

  /**
   * Measures the execution time of an async action and subtracts Appium
   * infrastructure overhead (poll RTTs capped to the post-detect probe) on both
   * Android and iOS. See {@link measureWithOverhead}.
   *
   * Use {@link measureRaw} if you need wall-clock without overhead subtraction.
   *
   * @param action - Async function to measure
   * @returns This TimerHelper instance for chaining
   */
  async measure(action: () => Promise<void>): Promise<TimerHelper> {
    if (this.networkOnly) {
      return this.measureRaw(action);
    }
    return this.measureWithOverhead(action);
  }

  /**
   * Measures from an explicit start timestamp, such as one captured before a
   * UI action, while still subtracting Appium overhead for the measured action.
   *
   * @param startedAtMs - Epoch milliseconds to treat as the timer start
   * @param action - Async function to measure
   * @returns This TimerHelper instance for chaining
   */
  async measureFrom(
    startedAtMs: number,
    action: () => Promise<void>,
  ): Promise<TimerHelper> {
    return this.measureWithOverhead(action, startedAtMs);
  }

  /**
   * Measurement path that subtracts Appium overhead from the recorded duration.
   *
   * Infra is capped so poll sleeps (and at least 1ms) remain in app time —
   * timers must not collapse to 0ms after a real wait.
   *
   * @param action - Async function to measure
   * @param startedAtMs - Optional start timestamp; defaults to the call time
   * @returns This TimerHelper instance for chaining
   */
  async measureWithOverhead(
    action: () => Promise<void>,
    startedAtMs?: number,
  ): Promise<TimerHelper> {
    startOverheadTracking();
    if (startedAtMs === undefined) {
      this.start();
    } else {
      const timer = TimerStore.getTimer(this.id);
      timer.start = startedAtMs;
      timer.wallStart = startedAtMs;
      timer.end = null;
      timer.duration = null;
    }
    try {
      await action();
    } finally {
      this.stop();
    }
    const wallClockMs = this.getDuration() ?? 0;
    const { infraMs: rawInfraMs, sleepMs } = stopOverheadTracking();
    const infraMs = clampInfraSubtractionMs(wallClockMs, rawInfraMs, sleepMs);
    if (infraMs > 0) {
      this.subtractOverhead(infraMs);
    }
    const appMs = this.getDuration() ?? 0;
    console.log(
      `⏱️ Timer "${this.id}": wall-clock=${wallClockMs}ms, infra=${Math.round(infraMs)}ms, app=${appMs}ms`,
    );
    return this;
  }

  /**
   * Wall-clock measurement with no Appium overhead subtraction.
   *
   * Prefer {@link measure} for performance specs.
   *
   * @param action - Async function to measure
   * @returns This TimerHelper instance for chaining
   */
  async measureRaw(action: () => Promise<void>): Promise<TimerHelper> {
    this.start();
    try {
      await action();
    } finally {
      this.stop();
    }
    return this;
  }

  /** Returns the base threshold without margin applied. */
  get baseThreshold(): number | null {
    return this._baseThreshold;
  }

  /** Returns the effective threshold (base + THRESHOLD_MARGIN_PERCENT margin). */
  get threshold(): number | null {
    if (this._baseThreshold === null) {
      return null;
    }
    return Math.round(this._baseThreshold * (1 + THRESHOLD_MARGIN));
  }

  /** Returns whether this timer has a threshold defined. */
  hasThreshold(): boolean {
    return this._baseThreshold !== null;
  }

  /**
   * Subtracts a measured overhead (e.g. Appium roundtrip) from the recorded duration.
   * Useful to isolate real app performance from test framework latency.
   * @param overheadMs - Overhead in milliseconds to subtract
   */
  subtractOverhead(overheadMs: number): void {
    const timer = TimerStore.getTimer(this.id);
    if (timer.duration === null) {
      throw new Error(
        `Timer "${this.id}" has no duration yet. Call stop() first.`,
      );
    }
    timer.duration = Math.max(0, timer.duration - overheadMs);
  }

  /** The unique identifier for this timer. */
  get id(): string {
    return this._id;
  }
}

/**
 * Measures a transition from before the tap until the destination is ready,
 * so the timer window also covers requests fired by the tap itself.
 */
export async function measureTransition(
  timer: TimerHelper,
  tap: () => Promise<void>,
  ready: () => Promise<void>,
): Promise<TimerHelper> {
  return timer.measure(async () => {
    await tap();
    await ready();
  });
}

export default TimerHelper;
