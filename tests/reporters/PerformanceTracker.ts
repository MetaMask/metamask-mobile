import { createLogger } from '../framework/logger';
import { THRESHOLD_MARGIN_PERCENT } from '../framework/quality-gates/thresholdMargin';
import type { MetricStep, DeviceInfo, NetworkWindow, TeamInfo } from './types';

const logger = createLogger({ name: 'PerformanceTracker' });

interface Timer {
  id: string;
  threshold: number | null;
  baseThreshold: number | null;
  /** Defaults to true when omitted. */
  includeInTotal?: boolean;
  /** Window-only timer: kept out of steps, thresholds and the total. */
  networkOnly?: boolean;
  /** Extend network attribution window start back to `testStartedAt`. */
  attributeFromTestStart?: boolean;
  getDuration(): number | null;
  /** Epoch-ms start/end of the stopped timer; null when unavailable. */
  getWindow?(): { start: number; end: number } | null;
  getDurationInSeconds(): number;
  hasThreshold(): boolean;
}

export interface MetricsOutput {
  steps: MetricStep[];
  /** Network-only timer windows; not timing measurements. */
  networkWindows?: NetworkWindow[];
  timestamp: string;
  thresholdMarginPercent: number;
  team: TeamInfo | null;
  total: number;
  totalThreshold: number | null;
  hasThresholds: boolean;
  totalValidation: {
    passed: boolean;
    exceeded: number | null;
    percentOver: string | null;
  } | null;
  device: DeviceInfo;
  sessionCreationDurationMs?: number;
  appSizeMb?: number;
}

/**
 * Timer management and metrics attachment for performance tests.
 * No BrowserStack or provider-specific concerns — those live in enrichers.
 */
export class PerformanceTracker {
  timers: Timer[];
  /** `networkOnly` timers, kept apart so they never reach timing output. */
  networkTimers: Timer[];
  teamInfo: TeamInfo | null;
  private _sessionCreationDurationMs?: number;

  constructor() {
    this.timers = [];
    this.networkTimers = [];
    this.teamInfo = null;
  }

  setTeamInfo(teamInfo: TeamInfo): void {
    this.teamInfo = teamInfo;
  }

  setSessionCreationDuration(ms: number): void {
    this._sessionCreationDurationMs = ms;
  }

  addTimers(...timers: Timer[]): void {
    timers.forEach((timer) => {
      this.addTimer(timer);
    });
  }

  addTimer(timer: Timer): void {
    const target = timer.networkOnly ? this.networkTimers : this.timers;
    if (target.find((existingTimer) => existingTimer.id === timer.id)) {
      return;
    }
    target.push(timer);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async attachToTest(testInfo: any): Promise<MetricsOutput> {
    const metrics: MetricsOutput = {
      steps: [],
      timestamp: new Date().toISOString(),
      thresholdMarginPercent: THRESHOLD_MARGIN_PERCENT,
      team: this.teamInfo,
      total: 0,
      totalThreshold: null,
      hasThresholds: false,
      totalValidation: null,
      device: { name: 'Unknown', osVersion: 'Unknown', provider: 'unknown' },
      ...(this._sessionCreationDurationMs !== undefined && {
        sessionCreationDurationMs: this._sessionCreationDurationMs,
      }),
    };

    const networkWindows: NetworkWindow[] = [];
    for (const timer of this.networkTimers) {
      const timerWindow = timer.getWindow?.();
      if (timerWindow) {
        networkWindows.push({
          name: timer.id,
          startedAt: timerWindow.start,
          endedAt: timerWindow.end,
        });
      }
    }
    if (networkWindows.length > 0) {
      metrics.networkWindows = networkWindows;
    }

    let totalSeconds = 0;
    let totalThresholdMs = 0;
    let allHaveThresholds = true;

    for (const timer of this.timers) {
      const duration = timer.getDuration();
      const durationInSeconds = timer.getDurationInSeconds();

      if (duration !== null && !isNaN(duration) && duration >= 0) {
        const threshold = timer.threshold;
        const hasThreshold = threshold !== null;
        const passed = !hasThreshold || duration <= (threshold ?? 0);
        const exceeded =
          hasThreshold && !passed ? duration - (threshold ?? 0) : null;
        const percentOver =
          exceeded !== null && threshold
            ? ((exceeded / threshold) * 100).toFixed(1)
            : null;

        const timerWindow = timer.getWindow?.();
        const stepObject: MetricStep = {
          name: timer.id,
          duration,
          ...(timerWindow && {
            startedAt: timerWindow.start,
            endedAt: timerWindow.end,
          }),
          ...(timer.attributeFromTestStart && {
            attributeFromTestStart: true,
          }),
          baseThreshold: timer.baseThreshold,
          threshold: timer.threshold,
          validation: hasThreshold
            ? {
                passed,
                exceeded,
                percentOver: percentOver ? `${percentOver}%` : null,
              }
            : null,
        };
        metrics.steps.push(stepObject);

        if (timer.includeInTotal === false) {
          continue;
        }

        totalSeconds += durationInSeconds;

        if (timer.threshold !== null) {
          totalThresholdMs += timer.threshold;
        } else {
          allHaveThresholds = false;
        }
      }
    }

    metrics.total = totalSeconds;
    metrics.totalThreshold = allHaveThresholds ? totalThresholdMs : null;
    metrics.hasThresholds = this.timers.some((t) => t.hasThreshold());

    // Add total validation if all steps have thresholds
    if (allHaveThresholds && totalThresholdMs > 0) {
      const totalDurationMs = totalSeconds * 1000;
      const totalPassed = totalDurationMs <= totalThresholdMs;
      const totalExceeded = !totalPassed
        ? totalDurationMs - totalThresholdMs
        : null;
      const totalPercentOver =
        totalExceeded !== null
          ? ((totalExceeded / totalThresholdMs) * 100).toFixed(1)
          : null;

      metrics.totalValidation = {
        passed: totalPassed,
        exceeded: totalExceeded,
        percentOver: totalPercentOver ? `${totalPercentOver}%` : null,
      };
    } else {
      metrics.totalValidation = null;
    }

    // Safely get device info with fallbacks
    const deviceInfo = testInfo?.project?.use?.device;
    if (deviceInfo) {
      metrics.device = deviceInfo;
    } else {
      metrics.device = {
        name: 'Unknown',
        osVersion: 'Unknown',
        provider: 'unknown',
      };
    }

    try {
      await testInfo.attach(`performance-metrics-${testInfo.title}`, {
        body: JSON.stringify(metrics),
        contentType: 'application/json',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to attach performance metrics: ${message}`);
      throw error;
    }

    return metrics;
  }
}
