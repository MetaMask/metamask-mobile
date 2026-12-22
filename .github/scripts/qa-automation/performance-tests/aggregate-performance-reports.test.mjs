import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSummary,
  extractPlatformScenarioAndDevice,
  labelTestMuDeviceKey,
} from './aggregate-performance-reports.mjs';

test('BrowserStack artifact names keep the existing device key', () => {
  const result = extractPlatformScenarioAndDevice(
    'test-results/android-onboarding-flow-test-results-Google Pixel 8 Pro-14.0/performance-metrics.json',
  );

  assert.equal(result.platformKey, 'Android');
  assert.equal(result.scenarioKey, 'Onboarding');
  assert.equal(result.deviceKey, 'Google Pixel 8 Pro+14.0');
});

test('TestMu dev onboarding artifact names join the Android onboarding results', () => {
  const result = extractPlatformScenarioAndDevice(
    'test-results/testmu-he-android-dev-onboarding-test-results-Google Pixel 8 Pro-14.0/performance-metrics.json',
  );

  assert.equal(result.platformKey, 'Android');
  assert.equal(result.scenarioKey, 'Onboarding');
  assert.equal(result.deviceKey, 'Google Pixel 8 Pro (TestMu HE)+14.0');
});

test('TestMu HyperExecute artifact names stay distinct from BrowserStack', () => {
  const result = extractPlatformScenarioAndDevice(
    'test-results/testmu-he-android-imported-wallet-test-results-Google Pixel 8 Pro-14.0/performance-metrics.json',
  );

  assert.equal(result.platformKey, 'Android');
  assert.equal(result.scenarioKey, 'ImportedWallet');
  assert.equal(result.deviceKey, 'Google Pixel 8 Pro (TestMu HE)+14.0');
});

test('flattened TestMu JSON stays distinct from the BrowserStack device key', () => {
  const deviceKey = labelTestMuDeviceKey('Google Pixel 8 Pro+14.0', {
    filePath:
      'test-results/performance-metrics-login-Google_Pixel_8_Pro-14.0-testmu.json',
    provider: 'testmu',
  });

  assert.equal(deviceKey, 'Google Pixel 8 Pro (TestMu HE)+14.0');
});

test('BrowserStack JSON keeps the unlabeled device key', () => {
  const deviceKey = labelTestMuDeviceKey('Google Pixel 8 Pro+14.0', {
    filePath:
      'test-results/performance-metrics-login-Google_Pixel_8_Pro-14.0.json',
    provider: 'browserstack',
  });

  assert.equal(deviceKey, 'Google Pixel 8 Pro+14.0');
});

test('createSummary keeps original quality-gate violation when later execution is a retry-abort', () => {
  const violations = [
    {
      type: 'step',
      stepName: 'Add funds tap → Add funds screen',
      actual: 7368,
      threshold: 4600,
    },
  ];
  const summary = createSummary({
    Android: {
      'Google Pixel 8 Pro (TestMu HE)+14.0': [
        {
          testName: 'Perps add funds',
          testFilePath: 'tests/performance/login/perps-add-funds.spec.ts',
          tags: ['@perps'],
          team: { teamId: 'perps', teamName: 'Perps' },
          sessionId: 'sess-measured',
          videoURL: 'https://example.test/measured.mp4',
          testFailed: true,
          failureReason: 'quality_gates_exceeded',
          failureMessage: null,
          qualityGates: {
            passed: false,
            hasThresholds: true,
            violations,
          },
          qualityGatesViolations: violations,
        },
        {
          testName: 'Perps add funds',
          testFilePath: 'tests/performance/login/perps-add-funds.spec.ts',
          tags: ['@perps'],
          team: { teamId: 'perps', teamName: 'Perps' },
          sessionId: 'sess-retry-abort',
          videoURL: 'https://example.test/abort.mp4',
          testFailed: true,
          failureReason: 'failed',
          failureMessage:
            'QualityGateRetryAbortedError: Quality Gates failed on a previous attempt for "Perps add funds". Retries are not allowed for quality gate failures.',
          qualityGateRetryAborted: true,
          qualityGates: null,
          qualityGatesViolations: null,
        },
      ],
    },
  });

  const reported = summary.failedTestsStats.failedTestsByTeam.perps.tests[0];
  assert.equal(reported.failureReason, 'quality_gates_exceeded');
  assert.equal(reported.failureMessage, null);
  assert.equal(reported.sessionId, 'sess-measured');
  assert.equal(reported.recordingLink, 'https://example.test/measured.mp4');
  assert.deepEqual(reported.qualityGatesViolations, violations);
});

test('createSummary still overwrites an earlier quality-gate failure on a genuine non-guard retry failure', () => {
  const summary = createSummary({
    Android: {
      'Google Pixel 8 Pro (TestMu HE)+14.0': [
        {
          testName: 'Perps add funds',
          testFilePath: 'tests/performance/login/perps-add-funds.spec.ts',
          tags: ['@perps'],
          team: { teamId: 'perps', teamName: 'Perps' },
          sessionId: 'sess-1',
          testFailed: true,
          failureReason: 'quality_gates_exceeded',
          failureMessage: null,
          qualityGates: {
            passed: false,
            hasThresholds: true,
            violations: [
              {
                type: 'step',
                stepName: 'Add funds tap → Add funds screen',
                actual: 7368,
                threshold: 4600,
              },
            ],
          },
          qualityGatesViolations: [
            {
              type: 'step',
              stepName: 'Add funds tap → Add funds screen',
              actual: 7368,
              threshold: 4600,
            },
          ],
        },
        {
          testName: 'Perps add funds',
          testFilePath: 'tests/performance/login/perps-add-funds.spec.ts',
          tags: ['@perps'],
          team: { teamId: 'perps', teamName: 'Perps' },
          sessionId: 'sess-2',
          testFailed: true,
          failureReason: 'failed',
          failureMessage:
            'element ("~deposit-keyboard") still not displayed after 10000ms',
          qualityGates: null,
          qualityGatesViolations: null,
        },
      ],
    },
  });

  const reported = summary.failedTestsStats.failedTestsByTeam.perps.tests[0];
  assert.equal(reported.failureReason, 'failed');
  assert.equal(
    reported.failureMessage,
    'element ("~deposit-keyboard") still not displayed after 10000ms',
  );
  assert.equal(reported.qualityGates, null);
  assert.equal(reported.qualityGatesViolations, null);
});
