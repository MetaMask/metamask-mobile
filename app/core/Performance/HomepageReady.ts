import { AppState, type NativeEventSubscription } from 'react-native';
import { NAVIGATION_CHILDREN_ROUTE } from '../../components/Nav/NavigationProvider/constants';
import Routes from '../../constants/navigation/Routes';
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
export type HomepageReadyColdAuthType = 'biometric' | 'remember_me';
export type HomepageReadyCancelReason = 'unlock_failed' | 'metrics_opt_in';

export interface ColdHomepageReadyContext {
  authType?: HomepageReadyColdAuthType;
  seedlessPasswordCheck?: boolean;
}

interface StartHomepageReadyTraceOptions extends ColdHomepageReadyContext {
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
  reason: HomepageReadyCancelReason;
  traceToken?: HomepageReadyTraceToken | null;
}

const COLD_LAUNCH_HOME_ROUTES = new Set<string>([
  NAVIGATION_CHILDREN_ROUTE,
  Routes.FOX_LOADER,
  Routes.ONBOARDING.HOME_NAV,
  Routes.HOME_TABS,
  Routes.WALLET.HOME,
  Routes.WALLET_VIEW,
]);

let startedAt: number | null = null;
let activeTraceToken: HomepageReadyTraceToken | null = null;
let nextTraceToken = 0;
let queuedColdTrace: { startTime?: number; queuedAt: number } | null = null;
let queuedColdAppStateSubscription: NativeEventSubscription | null = null;
let coldLaunchDiscarded = false;
let coldTraceContext: ColdHomepageReadyContext | null = null;

export type HomepageReadyTraceToken = number;

const clearQueuedColdAppStateSubscription = () => {
  queuedColdAppStateSubscription?.remove();
  queuedColdAppStateSubscription = null;
};

const isColdTraceExpired = (referenceTime: number, now: number): boolean =>
  now - referenceTime >= TRACES_CLEANUP_INTERVAL;

/**
 * Returns whether an entry point has already started the Homepage Ready CUF.
 */
export const isHomepageReadyTraceActive = () => startedAt !== null;

/**
 * Records cold-start authentication context (biometric/remember-me prompt or
 * seedless password-outdated network check) so cold `app_open` spans can be
 * sliced separately from silent cold launches.
 */
export const recordColdHomepageReadyContext = (
  context: ColdHomepageReadyContext,
) => {
  if (coldLaunchDiscarded) {
    return;
  }

  coldTraceContext = {
    ...coldTraceContext,
    ...context,
  };
};

/**
 * Discards any queued cold `app_open` trace and prevents a later unlock in
 * this process from backdating a cold trace to native launch time.
 */
export const discardColdHomepageReadyTrace = () => {
  queuedColdTrace = null;
  clearQueuedColdAppStateSubscription();
  coldTraceContext = null;
  coldLaunchDiscarded = true;
};

/**
 * Invalidates the cold `app_open` launch as soon as navigation commits to any
 * non-Home destination (onboarding, login, opt-in, startup deeplink, or
 * post-unlock resume), so later navigation to Home is not attributed to cold
 * app launch.
 */
export const handleHomepageReadyNavigationStateChange = ({
  focusedRouteNames,
}: {
  focusedRouteNames: string[];
}) => {
  if (coldLaunchDiscarded || focusedRouteNames.length === 0) {
    return;
  }

  if (focusedRouteNames.some((name) => !COLD_LAUNCH_HOME_ROUTES.has(name))) {
    discardColdHomepageReadyTrace();
  }
};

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
  authType,
  seedlessPasswordCheck,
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
      ...(authType === undefined ? {} : { auth_type: authType }),
      ...(seedlessPasswordCheck === undefined
        ? {}
        : { seedless_password_check: seedlessPasswordCheck }),
    },
  });
  return activeTraceToken;
};

/**
 * Queues an already-unlocked cold launch until navigation resolves. This keeps
 * the native launch timestamp without recording non-home launch destinations.
 */
export const queueColdHomepageReadyTrace = (startTime?: number) => {
  if (coldLaunchDiscarded || startedAt !== null || queuedColdTrace !== null) {
    return;
  }

  const now = Date.now();
  if (
    AppState.currentState === 'background' ||
    (startTime !== undefined && isColdTraceExpired(startTime, now))
  ) {
    discardColdHomepageReadyTrace();
    return;
  }

  queuedColdTrace = { startTime, queuedAt: now };
  queuedColdAppStateSubscription = AppState.addEventListener(
    'change',
    (nextAppState) => {
      if (nextAppState === 'background') {
        discardColdHomepageReadyTrace();
      }
    },
  );
};

/**
 * Resolves the queued cold launch once the homepage knows whether it is the
 * focused destination. An unfocused, backgrounded, or expired launch is
 * discarded.
 */
export const resolveColdHomepageReadyTrace = ({
  isHomepageFocused,
}: {
  isHomepageFocused: boolean;
}): HomepageReadyTraceToken | null => {
  if (queuedColdTrace === null) {
    return null;
  }

  const { startTime, queuedAt } = queuedColdTrace;
  const context = coldTraceContext;
  discardColdHomepageReadyTrace();

  if (
    !isHomepageFocused ||
    AppState.currentState === 'background' ||
    isColdTraceExpired(startTime ?? queuedAt, Date.now())
  ) {
    return null;
  }

  return startHomepageReadyTrace({
    source: 'app_open',
    appStartType: 'cold',
    startTime,
    ...context,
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
 * Metrics opt-in detours also discard any queued or future cold trace so opt-in
 * dwell is never counted as cold app open.
 */
export const cancelHomepageReadyTrace = ({
  reason,
  traceToken,
}: CancelHomepageReadyTraceOptions) => {
  if (reason === 'metrics_opt_in') {
    discardColdHomepageReadyTrace();
  }

  if (startedAt === null) {
    return;
  }

  if (
    traceToken !== undefined &&
    (traceToken === null || traceToken !== activeTraceToken)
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
  clearQueuedColdAppStateSubscription();
  coldLaunchDiscarded = false;
  coldTraceContext = null;
};
