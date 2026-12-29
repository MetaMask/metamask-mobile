import StorageWrapper from '../../store/storage-wrapper';
import { OAUTH_IN_PROGRESS } from '../../constants/storage';
import {
  detectOAuthProcessRestart,
  finalizeOAuthLifecycle,
  getOAuthBackgroundAnalyticsProperties,
  getOAuthBrowserFallbackAnalyticsProperties,
  isOAuthLifecycleInProgress,
  OAUTH_RESUME_OUTCOME,
  recordOAuthBackgrounded,
  recordOAuthBrowserFallback,
  recordOAuthResumed,
  resetOAuthLifecycleTrackingForTests,
  startOAuthLifecycleTracking,
} from './oauthLifecycleTracking';

jest.mock('../../store/storage-wrapper', () => ({
  setItem: jest.fn(() => Promise.resolve()),
  getItem: jest.fn(() => Promise.resolve(null)),
  removeItem: jest.fn(() => Promise.resolve()),
}));

describe('oauthLifecycleTracking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetOAuthLifecycleTrackingForTests();
  });

  it('tracks background and resume counts while OAuth is in flight', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    await startOAuthLifecycleTracking('google');

    recordOAuthBackgrounded();
    jest.advanceTimersByTime(3_000);
    recordOAuthResumed();

    expect(getOAuthBackgroundAnalyticsProperties()).toEqual({
      had_background_during_oauth: true,
      background_count: 1,
      time_in_background_ms: 3_000,
    });

    jest.useRealTimers();
  });

  it('does not reset background start time when backgrounded twice before resume', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    await startOAuthLifecycleTracking('google');

    recordOAuthBackgrounded();
    jest.advanceTimersByTime(3_000);
    recordOAuthBackgrounded();
    jest.advanceTimersByTime(2_000);
    recordOAuthResumed();

    expect(getOAuthBackgroundAnalyticsProperties()).toEqual({
      had_background_during_oauth: true,
      background_count: 1,
      time_in_background_ms: 5_000,
    });

    jest.useRealTimers();
  });

  it('includes an explicit resume outcome even before finalize', async () => {
    await startOAuthLifecycleTracking('google');

    expect(
      getOAuthBackgroundAnalyticsProperties(OAUTH_RESUME_OUTCOME.FAILED),
    ).toEqual({
      had_background_during_oauth: false,
      background_count: 0,
      time_in_background_ms: 0,
      resume_outcome: OAUTH_RESUME_OUTCOME.FAILED,
    });
  });

  it('finalizes lifecycle with resume outcome and clears persisted state', async () => {
    await startOAuthLifecycleTracking('apple');

    const properties = await finalizeOAuthLifecycle(
      OAUTH_RESUME_OUTCOME.SUCCESS,
    );

    expect(properties.resume_outcome).toBe(OAUTH_RESUME_OUTCOME.SUCCESS);
    expect(isOAuthLifecycleInProgress()).toBe(false);
    expect(StorageWrapper.removeItem).toHaveBeenCalledWith(OAUTH_IN_PROGRESS);
  });

  it('detects Android process restart when persisted OAuth state survives', async () => {
    (StorageWrapper.getItem as jest.Mock).mockResolvedValueOnce(
      JSON.stringify({ authConnection: 'google', startedAt: 123 }),
    );

    const result = await detectOAuthProcessRestart();

    expect(result.detected).toBe(true);
    expect(result.authConnection).toBe('google');
    expect(result.analyticsProperties).toEqual({
      had_background_during_oauth: true,
      background_count: 1,
      time_in_background_ms: 0,
      resume_outcome: OAUTH_RESUME_OUTCOME.PROCESS_RESTARTED,
    });
    expect(StorageWrapper.removeItem).toHaveBeenCalledWith(OAUTH_IN_PROGRESS);
  });

  describe('browser fallback', () => {
    it('reports no fallback until one is recorded', async () => {
      await startOAuthLifecycleTracking('google');

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: false,
      });
    });

    it('reports a recorded fallback for the attempt in progress', async () => {
      await startOAuthLifecycleTracking('google');

      recordOAuthBrowserFallback();

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: true,
      });
    });

    it('ignores a fallback recorded when no attempt is tracked', () => {
      recordOAuthBrowserFallback();

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: false,
      });
    });

    it('clears the fallback when the attempt is finalized', async () => {
      await startOAuthLifecycleTracking('google');
      recordOAuthBrowserFallback();

      await finalizeOAuthLifecycle(OAUTH_RESUME_OUTCOME.FAILED);

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: false,
      });
    });

    it('keeps the fallback after an abandoned finalize so a late Completed can report it', async () => {
      await startOAuthLifecycleTracking('google');
      recordOAuthBrowserFallback();

      await finalizeOAuthLifecycle(OAUTH_RESUME_OUTCOME.ABANDONED);

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: true,
      });
    });

    it('clears a preserved abandoned fallback when the next attempt starts', async () => {
      await startOAuthLifecycleTracking('google');
      recordOAuthBrowserFallback();
      await finalizeOAuthLifecycle(OAUTH_RESUME_OUTCOME.ABANDONED);

      await startOAuthLifecycleTracking('google');

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: false,
      });
    });

    it('does not carry a fallback into the next attempt', async () => {
      await startOAuthLifecycleTracking('google');
      recordOAuthBrowserFallback();

      await startOAuthLifecycleTracking('google');

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: false,
      });
    });

    it('is not part of the background analytics properties', async () => {
      await startOAuthLifecycleTracking('google');
      recordOAuthBrowserFallback();

      expect(getOAuthBackgroundAnalyticsProperties()).not.toHaveProperty(
        'used_browser_fallback',
      );
    });
  });

  it('does not report process restart when OAuth is still active in memory', async () => {
    (StorageWrapper.getItem as jest.Mock).mockResolvedValueOnce(
      JSON.stringify({ authConnection: 'google', startedAt: 123 }),
    );
    await startOAuthLifecycleTracking('google');

    const result = await detectOAuthProcessRestart();

    expect(result.detected).toBe(false);
  });
});
