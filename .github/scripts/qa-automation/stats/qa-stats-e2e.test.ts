import {
  aggregatePhaseTimingsForQaStats,
  getAppiumTimingsArtifactDimensions,
  normalizePhaseKey,
} from './qa-stats-e2e.mjs';

describe('qa-stats-e2e', () => {
  describe('getAppiumTimingsArtifactDimensions', () => {
    it('parses android and ios phase-timing artifact names', () => {
      expect(
        getAppiumTimingsArtifactDimensions(
          'appium-timings-appium-confirmations-android-smoke-1',
        ),
      ).toEqual({ platform: 'android', suiteTag: 'confirmations' });
      expect(
        getAppiumTimingsArtifactDimensions(
          'appium-timings-appium-wallet-platform-ios-smoke-2',
        ),
      ).toEqual({ platform: 'ios', suiteTag: 'wallet_platform' });
    });

    it('ignores Playwright JSON artifacts and unrelated names', () => {
      expect(
        getAppiumTimingsArtifactDimensions(
          'playwright-json-report-appium-swap-android-smoke-1',
        ),
      ).toBeNull();
      expect(getAppiumTimingsArtifactDimensions('qa-stats')).toBeNull();
    });
  });

  describe('normalizePhaseKey', () => {
    it('flattens nested and mixed-case phase names into metric segments', () => {
      expect(normalizePhaseKey('nested:login_app_ready')).toBe(
        'nested_login_app_ready',
      );
      expect(normalizePhaseKey('Test Body')).toBe('test_body');
    });
  });

  describe('aggregatePhaseTimingsForQaStats', () => {
    it('emits avg and p95 per phase per platform', () => {
      const result = aggregatePhaseTimingsForQaStats([
        {
          platform: 'android',
          payload: {
            tests: [
              { phases: { login: 1000 }, meta: {} },
              { phases: { login: 3000 }, meta: {} },
            ],
          },
        },
      ]);

      expect(result.android_login_avg_ms).toBe(2000);
      expect(result.android_login_p95_ms).toBe(3000);
    });

    it('excludes skipped tests from counts, reuse rate and phase stats', () => {
      const result = aggregatePhaseTimingsForQaStats([
        {
          platform: 'android',
          payload: {
            tests: [
              {
                outcome: 'skipped',
                phases: {},
                meta: { sessionReused: false, outcome: 'skipped' },
              },
              {
                outcome: 'passed',
                phases: { login: 2000 },
                meta: { sessionReused: true },
              },
            ],
          },
        },
      ]);

      expect(result.android_tests_timed).toBe(1);
      expect(result.android_session_reuse_pct).toBe(100);
      expect(result.android_login_avg_ms).toBe(2000);
    });

    it('excludes skipped tests when outcome is only on meta', () => {
      const result = aggregatePhaseTimingsForQaStats([
        {
          platform: 'ios',
          payload: {
            tests: [
              { phases: { login: 9000 }, meta: { outcome: 'skipped' } },
              { phases: { login: 1000 }, meta: { outcome: 'passed' } },
            ],
          },
        },
      ]);

      expect(result.ios_tests_timed).toBe(1);
      expect(result.ios_login_avg_ms).toBe(1000);
    });

    it('reports session creation time only for tests that created a session', () => {
      const result = aggregatePhaseTimingsForQaStats([
        {
          platform: 'ios',
          payload: {
            tests: [
              {
                outcome: 'passed',
                phases: {},
                meta: { sessionReused: false, sessionCreationMs: 8000 },
              },
              {
                // deviceProvider keeps the last creation time, so a reused
                // session still carries a stale non-zero value.
                outcome: 'passed',
                phases: {},
                meta: { sessionReused: true, sessionCreationMs: 9999 },
              },
            ],
          },
        },
      ]);

      expect(result.ios_session_creation_avg_ms).toBe(8000);
      expect(result.ios_session_creation_p95_ms).toBe(8000);
      expect(result.ios_session_reuse_pct).toBe(50);
    });

    it('emits no session creation metric when every session was reused', () => {
      const result = aggregatePhaseTimingsForQaStats([
        {
          platform: 'android',
          payload: {
            tests: [
              {
                outcome: 'passed',
                phases: {},
                meta: { sessionReused: true, sessionCreationMs: 4623 },
              },
            ],
          },
        },
      ]);

      expect(result).not.toHaveProperty('android_session_creation_avg_ms');
      expect(result.android_session_reuse_pct).toBe(100);
    });

    it('keeps platforms separate and returns nothing for empty input', () => {
      expect(aggregatePhaseTimingsForQaStats([])).toEqual({});

      const result = aggregatePhaseTimingsForQaStats([
        {
          platform: 'android',
          payload: { tests: [{ phases: { login: 1000 }, meta: {} }] },
        },
        {
          platform: 'ios',
          payload: { tests: [{ phases: { login: 5000 }, meta: {} }] },
        },
      ]);

      expect(result.android_login_avg_ms).toBe(1000);
      expect(result.ios_login_avg_ms).toBe(5000);
    });

    it('emits per-suite test_body avg and p95 when suiteTag is provided', () => {
      const result = aggregatePhaseTimingsForQaStats([
        {
          platform: 'android',
          suiteTag: 'confirmations',
          payload: {
            tests: [
              { phases: { test_body: 4000, login: 1000 }, meta: {} },
              { phases: { test_body: 8000, login: 2000 }, meta: {} },
            ],
          },
        },
        {
          platform: 'android',
          suiteTag: 'swap',
          payload: {
            tests: [{ phases: { test_body: 3000, login: 1000 }, meta: {} }],
          },
        },
      ]);

      expect(result.android_confirmations_test_body_avg_ms).toBe(6000);
      expect(result.android_confirmations_test_body_p95_ms).toBe(8000);
      expect(result.android_swap_test_body_avg_ms).toBe(3000);
      expect(result.android_swap_test_body_p95_ms).toBe(3000);
      // Overall test_body across suites is still emitted
      expect(result.android_test_body_avg_ms).toBe(5000);
    });
  });
});
