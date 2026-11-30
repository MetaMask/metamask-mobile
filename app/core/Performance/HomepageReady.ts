import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
  TRACES_CLEANUP_INTERVAL,
  type TraceValue,
} from '../../util/trace';
import type { HardwareTier } from '../../util/deviceCapability';
import type { NetworkTier } from '../../util/deviceCapability/types';

export type HomepageReadyContentState = 'filled' | 'empty' | 'error';
export type HomepageReadyStartSource = 'app_open' | 'unlock';
export type HomepageReadyAppStartType = 'cold' | 'warm';

interface StartHomepageReadyTraceOptions {
  source: HomepageReadyStartSource;
  appStartType: HomepageReadyAppStartType;
  startTime?: number;
}

interface EndHomepageReadyTraceOptions {
  contentState: HomepageReadyContentState;
  hardwareTier?: HardwareTier | null;
  networkTier?: NetworkTier | null;
}

interface CancelHomepageReadyTraceOptions {
  reason: 'unlock_failed';
  traceToken: HomepageReadyTraceToken | null;
}

let startedAt: number | null = null;
let activeTraceToken: HomepageReadyTraceToken | null = null;
let nextTraceToken = 0;
let queuedColdTrace: { startTime?: number } | null = null;

export type HomepageReadyTraceToken = number;

/**
 * Returns whether an entry point has already started the Homepage Ready CUF.
 */
export const isHomepageReadyTraceActive = () => startedAt !== null;

/**
 * Starts the app-open/unlock to usable homepage CUF.
 *
 * The guard allows cold-start and unlock entry points to call this safely
 * without replacing the same in-flight trace.
 */
export const startHomepageReadyTrace = ({
  source,
  appStartType,
  startTime,
}: StartHomepageReadyTraceOptions): HomepageReadyTraceToken | null => {
  const now = Date.now();
  if (startedAt !== null && now - startedAt < TRACES_CLEANUP_INTERVAL) {
    return null;
  }

  startedAt = now;
  nextTraceToken += 1;
  activeTraceToken = nextTraceToken;
  trace({
    name: TraceName.HomepageReady,
    op: TraceOperation.HomepagePerformance,
    ...(startTime === undefined ? {} : { startTime }),
    tags: {
      start_source: source,
      app_start_type: appStartType,
    },
  });
  return activeTraceToken;
};

/**
 * Queues an already-unlocked cold launch until navigation resolves. This keeps
 * the native launch timestamp without recording non-home launch destinations.
 */
export const queueColdHomepageReadyTrace = (startTime?: number) => {
  if (startedAt !== null || queuedColdTrace !== null) {
    return;
  }

  queuedColdTrace = { startTime };
};

/**
 * Resolves the queued cold launch once the homepage knows whether it is the
 * focused destination. An unfocused homepage discards the launch.
 */
export const resolveColdHomepageReadyTrace = ({
  isHomepageFocused,
}: {
  isHomepageFocused: boolean;
}): HomepageReadyTraceToken | null => {
  if (queuedColdTrace === null) {
    return null;
  }

  const { startTime } = queuedColdTrace;
  queuedColdTrace = null;
  if (!isHomepageFocused) {
    return null;
  }

  return startHomepageReadyTrace({
    source: 'app_open',
    appStartType: 'cold',
    startTime,
  });
};

/**
 * Ends the Homepage Ready CUF once the token section has rendered a usable
 * filled, empty, or error state.
 */
export const endHomepageReadyTrace = ({
  contentState,
  hardwareTier,
  networkTier,
}: EndHomepageReadyTraceOptions) => {
  if (startedAt === null) {
    return;
  }

  const capabilityData: Record<string, TraceValue> =
    hardwareTier !== undefined || networkTier !== undefined
      ? {
          hardware_tier: hardwareTier ?? 'unknown',
          network_tier: networkTier ?? 'unknown',
        }
      : {};

  endTrace({
    name: TraceName.HomepageReady,
    ...(contentState === 'error' ? { status: 'error' } : {}),
    data: {
      success: contentState !== 'error',
      content_state: contentState,
      ...capabilityData,
    },
  });
  startedAt = null;
  activeTraceToken = null;
};

/**
 * Ends an in-flight Homepage Ready CUF that cannot reach the homepage.
 *
 * Failed authentication attempts must release the guard so a retry starts from
 * its own submit action rather than inheriting time from the failed attempt.
 */
export const cancelHomepageReadyTrace = ({
  reason,
  traceToken,
}: CancelHomepageReadyTraceOptions) => {
  if (
    startedAt === null ||
    traceToken === null ||
    traceToken !== activeTraceToken
  ) {
    return;
  }

  endTrace({
    name: TraceName.HomepageReady,
    status: 'cancelled',
    data: {
      success: false,
      reason,
    },
  });
  startedAt = null;
  activeTraceToken = null;
};

export const resetHomepageReadyTraceForTesting = () => {
  startedAt = null;
  activeTraceToken = null;
  nextTraceToken = 0;
  queuedColdTrace = null;
};
