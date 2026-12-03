import { AppState, type AppStateStatus } from 'react-native';
import { NAVIGATION_CHILDREN_ROUTE } from '../../components/Nav/NavigationProvider/constants';
import Routes from '../../constants/navigation/Routes';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
  TRACES_CLEANUP_INTERVAL,
} from '../../util/trace';
import {
  cancelHomepageReadyTrace,
  discardColdHomepageReadyTrace,
  endHomepageReadyTrace,
  handleHomepageReadyNavigationStateChange,
  isHomepageReadyTraceActive,
  queueColdHomepageReadyTrace,
  recordColdHomepageReadyContext,
  resetHomepageReadyTraceForTesting,
  resolveColdHomepageReadyTrace,
  startHomepageReadyTrace,
} from './HomepageReady';

jest.mock('../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    HomepageReady: 'Homepage Ready',
  },
  TraceOperation: {
    HomepagePerformance: 'homepage.performance',
  },
  TRACES_CLEANUP_INTERVAL: 5 * 60 * 1000,
}));

const mockTrace = jest.mocked(trace);
const mockEndTrace = jest.mocked(endTrace);

describe('HomepageReady', () => {
  let appStateListener: ((state: AppStateStatus) => void) | undefined;
  const removeAppStateListener = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    resetHomepageReadyTraceForTesting();
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'active',
      writable: true,
    });
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, listener) => {
        appStateListener = listener;
        return { remove: removeAppStateListener };
      });
  });

  afterEach(() => {
    resetHomepageReadyTraceForTesting();
    jest.restoreAllMocks();
    appStateListener = undefined;
  });

  it('starts the cold app-open trace from the native launch timestamp', () => {
    const startTime = 1_723_456_789_000;

    startHomepageReadyTrace({
      source: 'app_open',
      appStartType: 'cold',
      startTime,
    });

    expect(mockTrace).toHaveBeenCalledWith({
      name: TraceName.HomepageReady,
      op: TraceOperation.HomepagePerformance,
      startTime,
      tags: {
        start_source: 'app_open',
        app_start_type: 'cold',
      },
    });
  });

  it('keeps the first entry point while a trace is active', () => {
    startHomepageReadyTrace({
      source: 'app_open',
      appStartType: 'cold',
    });

    startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'cold',
    });

    expect(mockTrace).toHaveBeenCalledTimes(1);
  });

  it('reports whether a trace is active', () => {
    expect(isHomepageReadyTraceActive()).toBe(false);

    startHomepageReadyTrace({
      source: 'app_open',
      appStartType: 'cold',
    });
    expect(isHomepageReadyTraceActive()).toBe(true);

    endHomepageReadyTrace({ contentState: 'filled' });
    expect(isHomepageReadyTraceActive()).toBe(false);
  });

  it('ends an active trace with the rendered content state', () => {
    startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'warm',
    });

    endHomepageReadyTrace({ contentState: 'filled' });

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.HomepageReady,
      data: {
        success: true,
        content_state: 'filled',
      },
    });
  });

  it('records device capability cohorts when ending the trace', () => {
    startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'warm',
    });

    endHomepageReadyTrace({
      contentState: 'filled',
      hardwareTier: 'LOW',
      networkTier: 'SLOW_CELLULAR',
    });

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.HomepageReady,
      data: {
        success: true,
        content_state: 'filled',
        hardware_tier: 'LOW',
        network_tier: 'SLOW_CELLULAR',
      },
    });
  });

  it('does not end a trace that was never started', () => {
    endHomepageReadyTrace({ contentState: 'empty' });

    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('ends a failed unlock and allows its retry to start a new trace', () => {
    const traceToken = startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'warm',
    });

    cancelHomepageReadyTrace({ reason: 'unlock_failed', traceToken });
    startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'warm',
    });

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.HomepageReady,
      status: 'cancelled',
      data: {
        success: false,
        reason: 'unlock_failed',
      },
    });
    expect(mockTrace).toHaveBeenCalledTimes(2);
  });

  it('keeps an active app-open trace when a blocked unlock fails', () => {
    startHomepageReadyTrace({
      source: 'app_open',
      appStartType: 'warm',
    });
    const blockedUnlockToken = startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'warm',
    });

    cancelHomepageReadyTrace({
      reason: 'unlock_failed',
      traceToken: blockedUnlockToken,
    });

    expect(mockEndTrace).not.toHaveBeenCalled();
    expect(isHomepageReadyTraceActive()).toBe(true);
  });

  it('starts a queued cold trace when the homepage is focused', () => {
    const startTime = Date.now() - 1_000;
    queueColdHomepageReadyTrace(startTime);

    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).toHaveBeenCalledWith({
      name: TraceName.HomepageReady,
      op: TraceOperation.HomepagePerformance,
      startTime,
      tags: {
        start_source: 'app_open',
        app_start_type: 'cold',
      },
    });
    expect(removeAppStateListener).toHaveBeenCalledTimes(1);
  });

  it('discards a queued cold trace when the homepage is unfocused', () => {
    queueColdHomepageReadyTrace(Date.now() - 1_000);

    resolveColdHomepageReadyTrace({ isHomepageFocused: false });
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).not.toHaveBeenCalled();
    expect(removeAppStateListener).toHaveBeenCalledTimes(1);
  });

  it('does not queue a cold trace while an unlock trace is active', () => {
    startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'cold',
    });
    queueColdHomepageReadyTrace(Date.now() - 1_000);
    endHomepageReadyTrace({ contentState: 'filled' });

    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).toHaveBeenCalledTimes(1);
  });

  it('discards a queued cold trace when the app goes to background before resolve', () => {
    queueColdHomepageReadyTrace(Date.now() - 1_000);

    appStateListener?.('background');
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).not.toHaveBeenCalled();
    expect(removeAppStateListener).toHaveBeenCalledTimes(1);
  });

  it('keeps a queued cold trace when the app transitions to inactive (e.g. biometric sheet)', () => {
    const startTime = Date.now() - 1_000;
    queueColdHomepageReadyTrace(startTime);

    appStateListener?.('inactive');
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).toHaveBeenCalledWith({
      name: TraceName.HomepageReady,
      op: TraceOperation.HomepagePerformance,
      startTime,
      tags: {
        start_source: 'app_open',
        app_start_type: 'cold',
      },
    });
  });

  it('does not queue a cold trace when the app is already backgrounded', () => {
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'background',
      writable: true,
    });

    queueColdHomepageReadyTrace(Date.now() - 1_000);
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'active',
      writable: true,
    });
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).not.toHaveBeenCalled();
  });

  it('discards an expired queued cold trace instead of clamping at resolve', () => {
    const startTime = 1_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(startTime + 2_000);

    queueColdHomepageReadyTrace(startTime);

    nowSpy.mockReturnValue(startTime + TRACES_CLEANUP_INTERVAL);
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).not.toHaveBeenCalled();
    expect(removeAppStateListener).toHaveBeenCalledTimes(1);
  });

  it('does not queue a cold trace whose launch timestamp already expired', () => {
    const startTime = 1_000_000;
    jest
      .spyOn(Date, 'now')
      .mockReturnValue(startTime + TRACES_CLEANUP_INTERVAL);

    queueColdHomepageReadyTrace(startTime);
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).not.toHaveBeenCalled();
  });

  it('discards an expired queued cold trace when startTime is omitted', () => {
    const queuedAt = 1_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(queuedAt);

    queueColdHomepageReadyTrace();

    nowSpy.mockReturnValue(queuedAt + TRACES_CLEANUP_INTERVAL);
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).not.toHaveBeenCalled();
  });

  it('keeps a queued cold trace while navigation stays on the Home launch path', () => {
    const startTime = Date.now() - 1_000;
    queueColdHomepageReadyTrace(startTime);

    handleHomepageReadyNavigationStateChange({
      focusedRouteNames: [NAVIGATION_CHILDREN_ROUTE, Routes.FOX_LOADER],
    });
    handleHomepageReadyNavigationStateChange({
      focusedRouteNames: [
        NAVIGATION_CHILDREN_ROUTE,
        Routes.ONBOARDING.HOME_NAV,
        Routes.HOME_TABS,
        Routes.WALLET.HOME,
        Routes.WALLET_VIEW,
      ],
    });
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'onboarding',
      [NAVIGATION_CHILDREN_ROUTE, 'OnboardingRootNav', 'Onboarding'],
    ],
    [
      'opt-in metrics',
      [
        NAVIGATION_CHILDREN_ROUTE,
        'OnboardingRootNav',
        Routes.ONBOARDING.OPTIN_METRICS,
      ],
    ],
    ['login', [NAVIGATION_CHILDREN_ROUTE, Routes.ONBOARDING.LOGIN]],
    ['rehydrate', [NAVIGATION_CHILDREN_ROUTE, Routes.ONBOARDING.REHYDRATE]],
    [
      'startup deeplink tab',
      [
        NAVIGATION_CHILDREN_ROUTE,
        Routes.ONBOARDING.HOME_NAV,
        Routes.HOME_TABS,
        Routes.BROWSER_TAB_HOME,
      ],
    ],
    [
      'post-unlock resume screen',
      [
        NAVIGATION_CHILDREN_ROUTE,
        Routes.ONBOARDING.HOME_NAV,
        'RampFlow',
        'KycScreen',
      ],
    ],
  ])(
    'discards a queued cold trace when %s is focused before Home mounts',
    (_label, focusedRouteNames) => {
      queueColdHomepageReadyTrace(Date.now() - 1_000);

      handleHomepageReadyNavigationStateChange({ focusedRouteNames });
      resolveColdHomepageReadyTrace({ isHomepageFocused: true });

      expect(mockTrace).not.toHaveBeenCalled();
      expect(removeAppStateListener).toHaveBeenCalledTimes(1);
    },
  );

  it('prevents a later unlock from queueing a cold trace after a non-Home screen commits', () => {
    handleHomepageReadyNavigationStateChange({
      focusedRouteNames: [NAVIGATION_CHILDREN_ROUTE, Routes.ONBOARDING.LOGIN],
    });

    queueColdHomepageReadyTrace(Date.now() - 1_000);
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).not.toHaveBeenCalled();
  });

  it('discards a queued cold trace on metrics opt-in without ending an unstarted span', () => {
    queueColdHomepageReadyTrace(Date.now() - 1_000);

    cancelHomepageReadyTrace({ reason: 'metrics_opt_in' });
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockEndTrace).not.toHaveBeenCalled();
    expect(mockTrace).not.toHaveBeenCalled();
  });

  it('ends an active unlock trace on metrics opt-in and prevents later cold queueing', () => {
    startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'cold',
    });

    cancelHomepageReadyTrace({ reason: 'metrics_opt_in' });
    queueColdHomepageReadyTrace(Date.now() - 1_000);
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.HomepageReady,
      status: 'cancelled',
      data: {
        success: false,
        reason: 'metrics_opt_in',
      },
    });
    expect(isHomepageReadyTraceActive()).toBe(false);
    expect(mockTrace).toHaveBeenCalledTimes(1);
  });

  it('tags cold app-open traces with recorded auth context and clears it after resolve', () => {
    const startTime = Date.now() - 1_000;
    recordColdHomepageReadyContext({
      authType: 'biometric',
      seedlessPasswordCheck: true,
    });
    queueColdHomepageReadyTrace(startTime);

    resolveColdHomepageReadyTrace({ isHomepageFocused: true });
    endHomepageReadyTrace({ contentState: 'filled' });

    startHomepageReadyTrace({
      source: 'app_open',
      appStartType: 'warm',
    });

    expect(mockTrace).toHaveBeenNthCalledWith(1, {
      name: TraceName.HomepageReady,
      op: TraceOperation.HomepagePerformance,
      startTime,
      tags: {
        start_source: 'app_open',
        app_start_type: 'cold',
        auth_type: 'biometric',
        seedless_password_check: true,
      },
    });
    expect(mockTrace).toHaveBeenNthCalledWith(2, {
      name: TraceName.HomepageReady,
      op: TraceOperation.HomepagePerformance,
      tags: {
        start_source: 'app_open',
        app_start_type: 'warm',
      },
    });
  });

  it('clears recorded cold auth context when the cold trace is discarded', () => {
    recordColdHomepageReadyContext({
      authType: 'biometric',
      seedlessPasswordCheck: true,
    });

    discardColdHomepageReadyTrace();
    queueColdHomepageReadyTrace(Date.now() - 1_000);
    resolveColdHomepageReadyTrace({ isHomepageFocused: true });

    expect(mockTrace).not.toHaveBeenCalled();
  });

  it('marks a rendered error state as unsuccessful', () => {
    startHomepageReadyTrace({
      source: 'unlock',
      appStartType: 'warm',
    });

    endHomepageReadyTrace({ contentState: 'error' });

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.HomepageReady,
      status: 'error',
      data: {
        success: false,
        content_state: 'error',
      },
    });
  });
});
