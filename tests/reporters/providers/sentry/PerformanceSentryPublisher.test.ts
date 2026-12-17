jest.mock('../../../framework/logger.ts', () => ({
  createLogger: jest.fn(() => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  })),
}));

import {
  API_COUNT_ATTRIBUTES,
  isChartableApiCall,
  isChartableApiKind,
  isChartableApiStep,
  MAX_ENVELOPE_BYTES,
  MAX_SPANS_PER_TRANSACTION,
  publishApiCallsSummaryToSentry,
  publishPerformanceScenarioToSentry,
} from './PerformanceSentryPublisher';
import type { ApiCallsSummary, ApiKind, ApiStepSummary } from '../../types';
import type { MetricsOutput } from '../../PerformanceTracker';

function createMetrics(overrides: Partial<MetricsOutput> = {}): MetricsOutput {
  return {
    steps: [
      {
        name: 'Step 1 Load',
        duration: 600,
        baseThreshold: 800,
        threshold: 880,
        validation: {
          passed: true,
          exceeded: null,
          percentOver: null,
        },
      },
      {
        name: 'Step 1/Load',
        duration: 700,
        baseThreshold: 850,
        threshold: 935,
        validation: {
          passed: true,
          exceeded: null,
          percentOver: null,
        },
      },
    ],
    timestamp: '2026-01-01T00:00:00.000Z',
    thresholdMarginPercent: 10,
    team: {
      teamId: 'qa-automation',
      teamName: 'QA Automation',
    },
    total: 1.3,
    totalThreshold: 1815,
    hasThresholds: true,
    totalValidation: {
      passed: true,
      exceeded: null,
      percentOver: null,
    },
    device: {
      name: 'Samsung Galaxy S25 Ultra',
      osVersion: '15.0',
      provider: 'browserstack',
    },
    ...overrides,
  };
}

describe('PerformanceSentryPublisher', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  const originalSentryDsn = process.env.E2E_PERFORMANCE_SENTRY_DSN;
  const originalSentrySampleRate =
    process.env.E2E_PERFORMANCE_SENTRY_SAMPLE_RATE;
  const originalSentryEnabled = process.env.E2E_PERFORMANCE_SENTRY_ENABLED;
  const originalBuildVariant = process.env.E2E_PERFORMANCE_BUILD_VARIANT;
  const originalCiBuildVariant = process.env.E2E_PERFORMANCE_CI_BUILD_VARIANT;
  const originalPerformanceGithubRef =
    process.env.E2E_PERFORMANCE_GITHUB_REF_NAME;
  const originalReleaseVersion = process.env.E2E_PERFORMANCE_RELEASE_VERSION;
  const originalGithubRefName = process.env.GITHUB_REF_NAME;
  const originalGithubServerUrl = process.env.GITHUB_SERVER_URL;
  const originalGithubRepository = process.env.GITHUB_REPOSITORY;
  const originalGithubRunId = process.env.GITHUB_RUN_ID;
  const originalGithubJob = process.env.GITHUB_JOB;

  const restoreEnv = (key: string, original: string | undefined) => {
    if (original === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = original;
    }
  };

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.E2E_PERFORMANCE_SENTRY_DSN;
    delete process.env.E2E_PERFORMANCE_SENTRY_SAMPLE_RATE;
    delete process.env.E2E_PERFORMANCE_SENTRY_ENABLED;
    delete process.env.E2E_PERFORMANCE_BUILD_VARIANT;
    delete process.env.E2E_PERFORMANCE_CI_BUILD_VARIANT;
    delete process.env.E2E_PERFORMANCE_GITHUB_REF_NAME;
    delete process.env.E2E_PERFORMANCE_RELEASE_VERSION;
    delete process.env.GITHUB_REF_NAME;
    delete process.env.GITHUB_SERVER_URL;
    delete process.env.GITHUB_REPOSITORY;
    delete process.env.GITHUB_RUN_ID;
    delete process.env.GITHUB_JOB;
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    restoreEnv('E2E_PERFORMANCE_SENTRY_DSN', originalSentryDsn);
    restoreEnv('E2E_PERFORMANCE_SENTRY_SAMPLE_RATE', originalSentrySampleRate);
    restoreEnv('E2E_PERFORMANCE_SENTRY_ENABLED', originalSentryEnabled);
    restoreEnv('E2E_PERFORMANCE_BUILD_VARIANT', originalBuildVariant);
    restoreEnv('E2E_PERFORMANCE_CI_BUILD_VARIANT', originalCiBuildVariant);
    restoreEnv('E2E_PERFORMANCE_GITHUB_REF_NAME', originalPerformanceGithubRef);
    restoreEnv('E2E_PERFORMANCE_RELEASE_VERSION', originalReleaseVersion);
    restoreEnv('GITHUB_REF_NAME', originalGithubRefName);
    restoreEnv('GITHUB_SERVER_URL', originalGithubServerUrl);
    restoreEnv('GITHUB_REPOSITORY', originalGithubRepository);
    restoreEnv('GITHUB_RUN_ID', originalGithubRunId);
    restoreEnv('GITHUB_JOB', originalGithubJob);

    fetchMock.mockRestore();
  });

  it('does not send when DSN is missing', async () => {
    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 1,
    });

    expect(sent).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends performance timers as sentry measurements', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    process.env.E2E_PERFORMANCE_BUILD_VARIANT = 'exp';
    process.env.GITHUB_SERVER_URL = 'https://github.com';
    process.env.GITHUB_REPOSITORY = 'MetaMask/metamask-mobile';
    process.env.GITHUB_RUN_ID = '12345';
    process.env.GITHUB_JOB = 'e2e-performance-android';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      videoRecordingUrl:
        'https://app-automate.browserstack.com/builds/build-123/sessions/sess-123',
      tags: ['@PerformanceOnboarding', '@PerformanceLaunch'],
      status: 'passed',
      retry: 0,
      workerIndex: 3,
    });

    expect(sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [endpoint, requestInit] = fetchMock.mock.calls[0] ?? [];
    expect(endpoint).toBeDefined();
    const endpointUrl = new URL(String(endpoint));
    expect(endpointUrl.origin).toBe('https://o123.ingest.sentry.io');
    expect(endpointUrl.pathname).toBe('/api/4567/envelope/');
    expect(endpointUrl.searchParams.get('sentry_key')).toBe('publicKey');
    expect(endpointUrl.searchParams.get('sentry_version')).toBe('7');
    expect(requestInit).toBeDefined();
    if (!requestInit) {
      throw new Error('Expected request init payload for Sentry request');
    }
    expect(requestInit.method).toBe('POST');

    const body = requestInit.body as string;
    const [, itemHeaderLine, payloadLine] = body.split('\n');
    const itemHeaders = JSON.parse(itemHeaderLine);
    const payload = JSON.parse(payloadLine);

    expect(itemHeaders.type).toBe('transaction');
    expect(payload.transaction).toBe('Import wallet flow');
    expect(payload.measurements.step_1_load.value).toBe(600);
    expect(payload.measurements.step_1_load_2.value).toBe(700);
    expect(payload.measurements.scenario_total_time_ms.value).toBe(1300);
    expect(payload.tags.project_name).toBe('browserstack-android');
    expect(payload.tags.build_variant).toBe('exp');
    expect(payload.tags.test_team).toBe('qa-automation');
    expect(payload.extra.timer_steps).toHaveLength(2);
    expect(payload.extra.recording_url).toBe(
      'https://app-automate.browserstack.com/builds/build-123/sessions/sess-123',
    );
    expect(payload.extra.github_job_url).toBe(
      'https://github.com/MetaMask/metamask-mobile/actions/runs/12345',
    );
    expect(payload.extra.github_job_name).toBe('e2e-performance-android');
    expect(payload.spans).toHaveLength(2);
    expect(payload.spans[0].op).toBe('e2e.performance.step');
    expect(payload.spans[0].data.project_name).toBe('browserstack-android');
    expect(payload.spans[0].data.test_team).toBe('qa-automation');
    expect(payload.spans[0].data.provider).toBe('browserstack');
    expect(payload.spans[0].data.team_id).toBe('qa-automation');
    expect(payload.spans[0].data.team_name).toBe('QA Automation');
    expect(payload.spans[0].data.test_status).toBe('passed');
    expect(payload.spans[0].data.retry).toBe(0);
    expect(payload.spans[0].data.worker_index).toBe(3);
    expect(payload.spans[0].data.build_variant).toBe('exp');
    expect(payload.spans[0].data.device_name).toBe('Samsung Galaxy S25 Ultra');
    expect(payload.spans[0].data.device_os_version).toBe('15.0');
    expect(payload.spans[0].data.test_file_path).toBe(
      'tests/performance/onboarding/import-wallet.spec.js',
    );
    expect(payload.spans[0].data.recording_url).toBe(
      'https://app-automate.browserstack.com/builds/build-123/sessions/sess-123',
    );
    expect(payload.spans[0].data.github_job_url).toBe(
      'https://github.com/MetaMask/metamask-mobile/actions/runs/12345',
    );
    expect(payload.spans[0].data.github_job_name).toBe(
      'e2e-performance-android',
    );
  });

  it('protects reserved aggregate keys from timer-key collisions', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics({
        steps: [
          {
            name: 'scenario_total_time_ms',
            duration: 111,
            baseThreshold: 200,
            threshold: 220,
            validation: {
              passed: true,
              exceeded: null,
              percentOver: null,
            },
          },
          {
            name: 'scenario_total_threshold_ms',
            duration: 222,
            baseThreshold: 300,
            threshold: 330,
            validation: {
              passed: true,
              exceeded: null,
              percentOver: null,
            },
          },
        ],
      }),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
    });

    expect(sent).toBe(true);
    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    expect(requestInit).toBeDefined();
    if (!requestInit) {
      throw new Error('Expected request init payload for Sentry request');
    }

    const body = requestInit.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    // Aggregate keys must remain reserved for totals.
    expect(payload.measurements.scenario_total_time_ms.value).toBe(1300);
    expect(payload.measurements.scenario_total_threshold_ms.value).toBe(1815);
    expect(payload.measurements.scenario_total_time_ms_2.value).toBe(111);
    expect(payload.measurements.scenario_total_threshold_ms_2.value).toBe(222);
  });

  it('keeps long colliding timer keys within 64 characters', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const longName = 'long_timer_step_name_'.repeat(8);
    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics({
        steps: [
          {
            name: longName,
            duration: 333,
            baseThreshold: 400,
            threshold: 440,
            validation: {
              passed: true,
              exceeded: null,
              percentOver: null,
            },
          },
          {
            name: longName,
            duration: 444,
            baseThreshold: 500,
            threshold: 550,
            validation: {
              passed: true,
              exceeded: null,
              percentOver: null,
            },
          },
        ],
      }),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
    });

    expect(sent).toBe(true);
    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    expect(requestInit).toBeDefined();
    if (!requestInit) {
      throw new Error('Expected request init payload for Sentry request');
    }

    const body = requestInit.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    const longTimerKeys = payload.extra.timer_steps
      .filter((step: { name: string }) => step.name === longName)
      .map((step: { key: string }) => step.key);

    expect(longTimerKeys).toHaveLength(2);
    expect(new Set(longTimerKeys).size).toBe(2);
    expect(longTimerKeys.some((key: string) => key.endsWith('_2'))).toBe(true);
    expect(longTimerKeys.every((key: string) => key.length <= 64)).toBe(true);
  });

  it('sends app_size_mb measurement with megabyte unit when appSizeMb is set', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics({ appSizeMb: 291.62 }),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
    });

    expect(sent).toBe(true);
    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    expect(requestInit).toBeDefined();
    if (!requestInit) {
      throw new Error('Expected request init payload for Sentry request');
    }

    const body = requestInit.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.measurements.app_size_mb).toEqual({
      value: 291.62,
      unit: 'megabyte',
    });
  });

  it('sends when only appSizeMb is set and steps is empty', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics({ steps: [], appSizeMb: 289.75 }),
      testTitle: 'Send ETH flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/login/send-eth.spec.ts',
      tags: ['@PerformanceLogin'],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
    });

    expect(sent).toBe(true);
    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = requestInit?.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.measurements.app_size_mb).toEqual({
      value: 289.75,
      unit: 'megabyte',
    });
    expect(payload.spans).toHaveLength(0);
  });

  it('does not send when steps is empty and appSizeMb is not set', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics({ steps: [] }),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
    });

    expect(sent).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('includes profiling measurements when profilingSummary is provided', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
      profilingSummary: {
        status: 'completed',
        issues: 1,
        criticalIssues: 0,
        uiRendering: { slowFrames: 12.5, frozenFrames: 2.1, anrs: 0 },
        cpu: { avg: 34.2, max: 78.5, unit: '%' },
        memory: { avg: 210.4, max: 310.8, unit: 'MB' },
      },
    });

    expect(sent).toBe(true);
    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = requestInit?.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.measurements.profiling_slow_frames_pct.value).toBe(12.5);
    expect(payload.measurements.profiling_slow_frames_pct.unit).toBe('percent');
    expect(payload.measurements.profiling_frozen_frames_pct.value).toBe(2.1);
    expect(payload.measurements.profiling_frozen_frames_pct.unit).toBe(
      'percent',
    );
    expect(payload.measurements.profiling_anrs.value).toBe(0);
    expect(payload.measurements.profiling_anrs.unit).toBe('none');
    expect(payload.measurements.profiling_cpu_avg_pct.value).toBe(34.2);
    expect(payload.measurements.profiling_cpu_avg_pct.unit).toBe('percent');
    expect(payload.measurements.profiling_cpu_max_pct.value).toBe(78.5);
    expect(payload.measurements.profiling_memory_avg_mb.value).toBe(210.4);
    expect(payload.measurements.profiling_memory_avg_mb.unit).toBe('megabyte');
    expect(payload.measurements.profiling_memory_max_mb.value).toBe(310.8);
    expect(payload.extra.profiling_summary.uiRendering.slowFrames).toBe(12.5);
  });

  it('does not include profiling measurements when profilingSummary is absent', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
    });

    expect(sent).toBe(true);
    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = requestInit?.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.measurements.profiling_slow_frames_pct).toBeUndefined();
    expect(payload.measurements.profiling_frozen_frames_pct).toBeUndefined();
    expect(payload.measurements.profiling_anrs).toBeUndefined();
    expect(payload.extra.profiling_summary).toBeNull();
  });

  it('anchors transaction timestamps to testEndTimestamp when provided', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    fetchMock.mockResolvedValue({ ok: true, status: 200 } as Response);

    const testEndTimestamp = 1700000000; // fixed Unix seconds
    await publishPerformanceScenarioToSentry({
      metrics: createMetrics({ total: 1.3 }),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: [],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
      testEndTimestamp,
    });

    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = requestInit?.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.timestamp).toBe(testEndTimestamp);
    // startTimestamp = endTimestamp - totalDurationMs/1000 = 1700000000 - 1.3
    expect(payload.start_timestamp).toBeCloseTo(testEndTimestamp - 1.3, 3);
  });

  it('does not send when sample rate is invalid', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    process.env.E2E_PERFORMANCE_SENTRY_SAMPLE_RATE = '2';

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 0,
    });

    expect(sent).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tags RC tracking fields for Sentry Discover filtering', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    process.env.E2E_PERFORMANCE_BUILD_VARIANT = 'rc';
    process.env.E2E_PERFORMANCE_CI_BUILD_VARIANT = 'rc';
    process.env.E2E_PERFORMANCE_RELEASE_VERSION = '7.58.0';
    process.env.GITHUB_REF_NAME = 'release/7.58.0';
    process.env.GITHUB_SERVER_URL = 'https://github.com';
    process.env.GITHUB_REPOSITORY = 'MetaMask/metamask-mobile';
    process.env.GITHUB_RUN_ID = '999888';
    process.env.GITHUB_JOB = 'e2e-performance-android';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const sent = await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 1,
    });

    expect(sent).toBe(true);
    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = requestInit?.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.tags.ci_build_variant).toBe('rc');
    expect(payload.tags.release_version).toBe('7.58.0');
    expect(payload.tags.github_ref).toBe('release/7.58.0');
    expect(payload.tags.github_run_id).toBe('999888');
    expect(payload.tags.tracking_mode).toBe('observe');
    expect(payload.spans[0].data.ci_build_variant).toBe('rc');
    expect(payload.spans[0].data.release_version).toBe('7.58.0');
    expect(payload.spans[0].data.github_ref).toBe('release/7.58.0');
  });

  it('does not use the feature-flags variant as the CI build variant', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    process.env.E2E_PERFORMANCE_BUILD_VARIANT = 'rc';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      tags: [],
      status: 'passed',
    });

    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = requestInit?.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.tags.build_variant).toBe('rc');
    expect(payload.tags.ci_build_variant).toBe('unknown');
    expect(payload.spans[0].data.ci_build_variant).toBe('unknown');
  });

  it('uses the performance branch override for GitHub tags', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    process.env.GITHUB_REF_NAME = '1234/merge';
    process.env.E2E_PERFORMANCE_GITHUB_REF_NAME = 'release/7.60.0';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      tags: [],
      status: 'passed',
    });

    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = requestInit?.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.tags.github_ref).toBe('release/7.60.0');
    expect(payload.tags.release_version).toBe('7.60.0');
    expect(payload.spans[0].data.github_ref).toBe('release/7.60.0');
  });

  it('derives release_version from release/* github ref when env is unset', async () => {
    process.env.E2E_PERFORMANCE_SENTRY_DSN =
      'https://publicKey@o123.ingest.sentry.io/4567';
    process.env.E2E_PERFORMANCE_CI_BUILD_VARIANT = 'rc';
    process.env.GITHUB_REF_NAME = 'release/7.59.1';
    process.env.GITHUB_RUN_ID = '111';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    await publishPerformanceScenarioToSentry({
      metrics: createMetrics(),
      testTitle: 'Import wallet flow',
      projectName: 'browserstack-android',
      tags: [],
      status: 'passed',
    });

    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = requestInit?.body as string;
    const [, , payloadLine] = body.split('\n');
    const payload = JSON.parse(payloadLine);

    expect(payload.tags.release_version).toBe('7.59.1');
    expect(payload.tags.github_ref).toBe('release/7.59.1');
  });

  describe('publishApiCallsSummaryToSentry', () => {
    const DSN = 'https://publicKey@o123.ingest.sentry.io/4567';

    const capturedSummary: ApiCallsSummary = {
      status: 'captured',
      total: 12,
      unique: 8,
      duplicates: 4,
      failed: 2,
      byHost: { 'api.example.com': 9, 'mainnet.infura.io': 3 },
      app: { total: 9, unique: 6, duplicates: 3, failed: 2 },
      topEndpoints: [
        {
          method: 'GET',
          kind: 'app',
          url: 'api.example.com/v1/accounts',
          count: 4,
          failed: 1,
        },
        {
          method: 'POST',
          kind: 'app',
          url: 'mainnet.infura.io/v3/***',
          count: 3,
          failed: 0,
        },
      ],
    };

    const baseOptions = {
      metrics: {
        device: createMetrics().device,
        team: createMetrics().team,
        total: 1.3,
      },
      testTitle: 'Import wallet flow',
      projectName: 'testmu-android',
      testFilePath: 'tests/performance/onboarding/import-wallet.spec.js',
      tags: ['@PerformanceOnboarding'],
      status: 'passed',
      retry: 0,
      workerIndex: 2,
      videoRecordingUrl: 'https://testmu.example/session/1',
      testEndTimestamp: 1_800_000_000,
    };

    const publish = async (summary: ApiCallsSummary) => {
      const sent = await publishApiCallsSummaryToSentry({
        ...baseOptions,
        summary,
      });
      const [, requestInit] = fetchMock.mock.calls[0] ?? [];
      const body = (requestInit?.body as string | undefined) ?? '';
      const [, itemHeaderLine, payloadLine] = body.split('\n');
      return {
        sent,
        itemHeaders: itemHeaderLine ? JSON.parse(itemHeaderLine) : null,
        payload: payloadLine ? JSON.parse(payloadLine) : null,
      };
    };

    beforeEach(() => {
      process.env.E2E_PERFORMANCE_SENTRY_DSN = DSN;
      process.env.E2E_PERFORMANCE_BUILD_VARIANT = 'exp';
      process.env.GITHUB_REF_NAME = 'main';
      process.env.GITHUB_RUN_ID = '12345';
      fetchMock.mockResolvedValue({ ok: true, status: 200 } as Response);
    });

    it('does not send when DSN is missing', async () => {
      Reflect.deleteProperty(process.env, 'E2E_PERFORMANCE_SENTRY_DSN');

      const { sent } = await publish(capturedSummary);

      expect(sent).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does not send when upload is disabled', async () => {
      process.env.E2E_PERFORMANCE_SENTRY_ENABLED = 'false';

      const { sent } = await publish(capturedSummary);

      expect(sent).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('sends a dedicated network summary transaction with the scenario name and tags', async () => {
      const { sent, itemHeaders, payload } = await publish(capturedSummary);

      expect(sent).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(itemHeaders.type).toBe('transaction');
      expect(payload.transaction).toBe('Import wallet flow');
      expect(payload.timestamp).toBe(1_800_000_000);
      expect(payload.start_timestamp).toBeCloseTo(1_800_000_000 - 1.3);
      expect(payload.contexts.trace.op).toBe('e2e.performance.network_summary');
      expect(payload.tags).toMatchObject({
        source: 'playwright-e2e-performance',
        project_name: 'testmu-android',
        build_variant: 'exp',
        github_ref: 'main',
        github_run_id: '12345',
        test_team: 'qa-automation',
        provider: 'browserstack',
        api_capture_status: 'captured',
      });
      expect(payload.extra.api_calls_summary).toEqual(capturedSummary);
    });

    it('does not reuse the timing transaction op, measurements or step spans', async () => {
      const { payload } = await publish(capturedSummary);

      expect(payload.contexts.trace.op).not.toBe('e2e.performance.scenario');
      expect(payload.measurements.scenario_total_time_ms).toBeUndefined();
      expect(
        payload.spans.some(
          (span: { op: string }) => span.op === 'e2e.performance.step',
        ),
      ).toBe(false);
    });

    it('puts the request counts on an e2e.performance.network span', async () => {
      const { payload } = await publish(capturedSummary);

      const networkSpans = payload.spans.filter(
        (span: { op: string }) => span.op === 'e2e.performance.network',
      );
      expect(networkSpans).toHaveLength(1);
      expect(networkSpans[0].parent_span_id).toBe(
        payload.contexts.trace.span_id,
      );
      expect(networkSpans[0].data).toMatchObject({
        'api.capture.status': 'captured',
        'api.requests.total': 12,
        'api.requests.unique': 8,
        'api.requests.duplicates': 4,
        'api.requests.failed': 2,
        'api.requests.app.total': 9,
        'api.requests.app.unique': 6,
        'api.requests.app.duplicates': 3,
        'api.requests.app.failed': 2,
        'api.hosts.count': 2,
        project_name: 'testmu-android',
        build_variant: 'exp',
        github_ref: 'main',
        github_run_id: '12345',
        device_name: 'Samsung Galaxy S25 Ultra',
      });
    });

    it('also sends the totals as transaction measurements', async () => {
      const { payload } = await publish(capturedSummary);

      expect(payload.measurements).toEqual({
        api_requests_total: { value: 12, unit: 'none' },
        api_requests_unique: { value: 8, unit: 'none' },
        api_requests_duplicates: { value: 4, unit: 'none' },
        api_requests_failed: { value: 2, unit: 'none' },
        api_requests_app_total: { value: 9, unit: 'none' },
      });
    });

    it('sends one span per host and per top endpoint with the grouping attributes', async () => {
      const { payload } = await publish(capturedSummary);

      const hostSpans = payload.spans.filter(
        (span: { op: string }) => span.op === 'e2e.performance.network.host',
      );
      expect(
        hostSpans.map((span: { data: Record<string, unknown> }) => [
          span.data['api.host'],
          span.data['api.host.requests'],
        ]),
      ).toEqual([
        ['api.example.com', 9],
        ['mainnet.infura.io', 3],
      ]);
      expect(hostSpans[0].data.github_ref).toBe('main');

      const endpointSpans = payload.spans.filter(
        (span: { op: string }) =>
          span.op === 'e2e.performance.network.endpoint',
      );
      expect(endpointSpans).toHaveLength(2);
      expect(endpointSpans[0].description).toBe(
        'GET api.example.com/v1/accounts',
      );
      expect(endpointSpans[0].data).toMatchObject({
        'api.method': 'GET',
        'api.kind': 'app',
        'api.endpoint': 'api.example.com/v1/accounts',
        'api.endpoint.requests': 4,
        'api.endpoint.failed': 1,
        project_name: 'testmu-android',
      });
    });

    it('emits every host span without truncating at 20', async () => {
      const byHost = Object.fromEntries(
        Array.from({ length: 30 }, (_, index) => [
          `host-${index}.test`,
          30 - index,
        ]),
      );

      const { payload } = await publish({ ...capturedSummary, byHost });

      const hostSpans = payload.spans.filter(
        (span: { op: string }) => span.op === 'e2e.performance.network.host',
      );
      expect(hostSpans).toHaveLength(30);
      expect(hostSpans[0].data['api.host']).toBe('host-0.test');
      const networkSpan = payload.spans.find(
        (span: { op: string }) => span.op === 'e2e.performance.network',
      );
      expect(networkSpan.data['api.hosts.count']).toBe(30);
    });

    it('batches large span sets under byte and span limits with a dedicated small totals batch', async () => {
      const manySteps = Array.from({ length: 45 }, (_, stepIndex) => ({
        step: `step-${stepIndex}`,
        source: 'timed' as const,
        phase: 'during' as const,
        total: 20,
        appTotal: 20,
        failed: 0,
        topEndpoints: Array.from({ length: 20 }, (_item, epIndex) => ({
          method: 'GET',
          kind: 'app' as const,
          url: `price.api.cx.metamask.io/step-${stepIndex}/ep-${epIndex}`,
          count: 1,
          failed: 0,
        })),
      }));

      const sent = await publishApiCallsSummaryToSentry({
        ...baseOptions,
        summary: { ...capturedSummary, steps: manySteps },
      });

      expect(sent).toBe(true);
      expect(fetchMock.mock.calls.length).toBeGreaterThan(2);

      const rawEnvelopes = fetchMock.mock.calls.map(
        ([, init]) => (init?.body as string) ?? '',
      );
      const payloads = rawEnvelopes.map((envelope) => {
        const [, , payloadLine] = envelope.split('\n');
        return JSON.parse(payloadLine);
      });

      // Every batch stays strictly under both Sentry's span cap and byte budget.
      for (let i = 0; i < payloads.length; i++) {
        expect(payloads[i].spans.length).toBeLessThanOrEqual(
          MAX_SPANS_PER_TRANSACTION,
        );
        expect(Buffer.byteLength(rawEnvelopes[i], 'utf8')).toBeLessThanOrEqual(
          MAX_ENVELOPE_BYTES,
        );
        expect(payloads[i].tags.api_summary_batch).toBe(String(i + 1));
        expect(payloads[i].contexts.trace.trace_id).toBe(
          payloads[0].contexts.trace.trace_id,
        );
      }

      // Batch 1 is a small dedicated totals-only transaction so totals are never dropped.
      expect(payloads[0].spans).toHaveLength(1);
      expect(payloads[0].spans[0].op).toBe('e2e.performance.network');
      expect(Buffer.byteLength(rawEnvelopes[0], 'utf8')).toBeLessThan(10_000);
      expect(Object.keys(payloads[0].measurements).length).toBeGreaterThan(0);

      // Summary span and measurements appear ONLY on Batch 1 (no double-counting).
      const summarySpans = payloads.flatMap((p) =>
        p.spans.filter(
          (s: { op: string }) => s.op === 'e2e.performance.network',
        ),
      );
      expect(summarySpans).toHaveLength(1);
      for (const detailPayload of payloads.slice(1)) {
        expect(detailPayload.measurements).toEqual({});
      }

      // All 45 steps and all 900 step endpoints were delivered across detail batches.
      const allStepSpans = payloads.flatMap((p) =>
        p.spans.filter(
          (s: { op: string }) => s.op === 'e2e.performance.network.step',
        ),
      );
      const allStepEndpointSpans = payloads.flatMap((p) =>
        p.spans.filter(
          (s: { op: string }) =>
            s.op === 'e2e.performance.network.step_endpoint',
        ),
      );
      expect(allStepSpans).toHaveLength(45);
      expect(allStepEndpointSpans).toHaveLength(900);
    });

    it('returns false when any batch upload fails while still sending the remaining batches', async () => {
      const manySteps = Array.from({ length: 12 }, (_, stepIndex) => ({
        step: `step-${stepIndex}`,
        source: 'timed' as const,
        phase: 'during' as const,
        total: 10,
        appTotal: 10,
        failed: 0,
        topEndpoints: Array.from({ length: 10 }, (_item, epIndex) => ({
          method: 'GET',
          kind: 'app' as const,
          url: `price.api.cx.metamask.io/step-${stepIndex}/ep-${epIndex}`,
          count: 1,
          failed: 0,
        })),
      }));

      fetchMock
        .mockResolvedValueOnce({ ok: true, status: 200 } as Response)
        .mockResolvedValueOnce({
          ok: false,
          status: 413,
          text: async () => 'payload too large',
        } as unknown as Response)
        .mockResolvedValue({ ok: true, status: 200 } as Response);

      const sent = await publishApiCallsSummaryToSentry({
        ...baseOptions,
        summary: { ...capturedSummary, steps: manySteps },
      });

      expect(sent).toBe(false);
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3);
    });

    describe('unitless counts', () => {
      const getNetworkSpans = (payload: {
        spans: { op: string; data: Record<string, unknown> }[];
      }) =>
        payload.spans.filter((span) =>
          span.op.startsWith('e2e.performance.network'),
        );

      it('sends every count attribute as a plain integer', async () => {
        const { payload } = await publish(capturedSummary);

        const countKeys = Object.values(API_COUNT_ATTRIBUTES);
        const sentCounts = getNetworkSpans(payload).flatMap((span) =>
          countKeys
            .filter((key) => key in span.data)
            .map((key) => [key, span.data[key]] as const),
        );

        expect(sentCounts.map(([key]) => key).sort()).toEqual(
          [
            'api.requests.total',
            'api.requests.unique',
            'api.requests.duplicates',
            'api.requests.failed',
            'api.requests.app.total',
            'api.requests.app.unique',
            'api.requests.app.duplicates',
            'api.requests.app.failed',
            'api.hosts.count',
            'api.host.requests',
            'api.host.requests',
            'api.endpoint.requests',
            'api.endpoint.requests',
            'api.endpoint.failed',
            'api.endpoint.failed',
          ].sort(),
        );
        for (const [key, value] of sentCounts) {
          expect({ key, isInteger: Number.isInteger(value) }).toEqual({
            key,
            isInteger: true,
          });
        }
      });

      it('serializes counts as bare JSON integers without a unit or typed wrapper', async () => {
        await publish(capturedSummary);

        const [, requestInit] = fetchMock.mock.calls[0] ?? [];
        const rawPayload = (requestInit?.body as string).split('\n')[2];

        expect(rawPayload).toContain('"api.requests.total":12,');
        expect(rawPayload).toContain('"api.endpoint.requests":4,');
        expect(rawPayload).toContain('"api.host.requests":9,');
        expect(rawPayload).not.toMatch(/"api\.[a-z.]*requests[a-z.]*":\s*\{/u);
      });

      it('never puts a unit on span data', async () => {
        const { payload } = await publish(capturedSummary);

        for (const span of getNetworkSpans(payload)) {
          expect(
            Object.keys(span.data).filter((key) => /unit/iu.test(key)),
          ).toEqual([]);
        }
      });

      it('uses unit none for every measurement', async () => {
        const { payload } = await publish(capturedSummary);

        expect(
          Object.values<{ unit: string }>(payload.measurements).map(
            ({ unit }) => unit,
          ),
        ).toEqual(['none', 'none', 'none', 'none', 'none']);
      });

      it('keeps api attribute names free of duration-like tokens', async () => {
        const { payload } = await publish(capturedSummary);

        const apiKeys = getNetworkSpans(payload).flatMap((span) =>
          Object.keys(span.data).filter((key) => key.startsWith('api.')),
        );

        expect(apiKeys.length).toBeGreaterThan(0);
        expect(
          apiKeys.filter((key) =>
            /duration|time|latency|(^|[._])ms($|[._])|elapsed|delay/iu.test(
              key,
            ),
          ),
        ).toEqual([]);
        expect(
          Object.keys(payload.measurements).filter((key) =>
            /duration|time|latency|(^|_)ms($|_)/iu.test(key),
          ),
        ).toEqual([]);
      });
    });

    it('sends zero requests as a real count', async () => {
      const { payload } = await publish({
        status: 'captured',
        total: 0,
        unique: 0,
        duplicates: 0,
        failed: 0,
        byHost: {},
        app: { total: 0, unique: 0, duplicates: 0, failed: 0 },
        topEndpoints: [],
      });

      expect(payload.measurements.api_requests_total.value).toBe(0);
      expect(payload.spans).toHaveLength(1);
      expect(payload.spans[0].data['api.requests.total']).toBe(0);
      expect(payload.tags.api_capture_status).toBe('captured');
    });

    it('marks a failed capture without sending any counts', async () => {
      const { sent, payload } = await publish({
        status: 'error',
        error: 'HAR download failed',
      });

      expect(sent).toBe(true);
      expect(payload.tags.api_capture_status).toBe('error');
      expect(payload.measurements).toEqual({});
      expect(payload.spans).toHaveLength(1);
      expect(payload.spans[0].op).toBe('e2e.performance.network');
      expect(payload.spans[0].data['api.capture.status']).toBe('error');
      expect(payload.spans[0].data['api.capture.error']).toBe(
        'HAR download failed',
      );
      expect(payload.spans[0].data['api.requests.total']).toBeUndefined();
    });

    describe('per-step attribution', () => {
      const stepSummary: ApiCallsSummary = {
        ...capturedSummary,
        steps: [
          {
            step: 'open Token Details Page',
            source: 'timed',
            phase: 'during',
            total: 4,
            appTotal: 3,
            failed: 0,
            topEndpoints: [
              {
                method: 'POST',
                kind: 'app',
                url: 'mainnet.infura.io/v3/***',
                count: 3,
                failed: 0,
              },
              {
                method: 'OPTIONS',
                kind: 'preflight',
                url: 'mainnet.infura.io/v3/***',
                count: 1,
                failed: 0,
              },
            ],
          },
          {
            step: 'open Token Details Page',
            source: 'timed',
            phase: 'after',
            total: 2,
            appTotal: 2,
            failed: 0,
            topEndpoints: [
              {
                method: 'GET',
                kind: 'app',
                url: 'api.example.com/v1/accounts',
                count: 2,
                failed: 0,
              },
            ],
          },
          {
            step: 'unattributed',
            source: 'none',
            phase: 'none',
            total: 1,
            appTotal: 0,
            failed: 1,
            topEndpoints: [],
          },
        ],
        stepAttribution: {
          status: 'ok',
          attributed: 3,
          unattributed: 1,
          outsideTestWindow: 0,
          missingTimestamp: 0,
        },
      };

      it('publishes step spans with api.step and request counts', async () => {
        const { payload } = await publish(stepSummary);

        const stepSpans = payload.spans.filter(
          (span: { op: string }) => span.op === 'e2e.performance.network.step',
        );
        expect(stepSpans.map((span: { data: unknown }) => span.data)).toEqual([
          expect.objectContaining({
            'api.step': 'open Token Details Page',
            'api.step.phase': 'during',
            'api.step.source': 'timed',
            'api.step.requests': 4,
            'api.step.requests.app': 3,
            'api.step.failed': 0,
          }),
          expect.objectContaining({
            'api.step': 'open Token Details Page',
            'api.step.phase': 'after',
            'api.step.requests': 2,
          }),
          expect.objectContaining({
            'api.step': 'unattributed',
            'api.step.phase': 'none',
            'api.step.source': 'none',
            'api.step.requests': 1,
            'api.step.failed': 1,
          }),
        ]);
      });

      it('puts the step in the description and a combined attribute on step endpoint spans', async () => {
        const { payload } = await publish(stepSummary);

        const endpointSpans = payload.spans.filter(
          (span: { op: string }) =>
            span.op === 'e2e.performance.network.step_endpoint',
        );
        expect(endpointSpans).toHaveLength(3);
        expect(endpointSpans[0].description).toBe(
          '[open Token Details Page] POST mainnet.infura.io/v3/***',
        );
        expect(endpointSpans[0].data).toMatchObject({
          'api.step': 'open Token Details Page',
          'api.step.phase': 'during',
          'api.step.source': 'timed',
          'api.step_endpoint':
            'open Token Details Page | POST mainnet.infura.io/v3/***',
          'api.method': 'POST',
          'api.kind': 'app',
          'api.endpoint': 'mainnet.infura.io/v3/***',
          'api.endpoint.requests': 3,
          'api.endpoint.failed': 0,
        });
        expect(endpointSpans[1].data['api.kind']).toBe('preflight');
      });

      it('tags network-only and phase windows with api.step.source', async () => {
        const { payload } = await publish({
          ...stepSummary,
          steps: [
            {
              step: 'Type amount → Quote shown',
              source: 'network_only',
              phase: 'during',
              total: 2,
              appTotal: 2,
              failed: 0,
              topEndpoints: [
                {
                  method: 'GET',
                  kind: 'app',
                  url: 'api.example.com/getQuoteStream',
                  count: 2,
                  failed: 0,
                },
              ],
            },
            {
              step: 'phase:login_wallet_home',
              source: 'phase',
              phase: 'during',
              total: 1,
              appTotal: 1,
              failed: 0,
              topEndpoints: [],
            },
          ],
        });

        const stepSpans = payload.spans.filter(
          (span: { op: string }) => span.op === 'e2e.performance.network.step',
        );
        expect(
          stepSpans.map(
            (span: { data: Record<string, unknown> }) =>
              [span.data['api.step'], span.data['api.step.source']] as const,
          ),
        ).toEqual([
          ['Type amount → Quote shown', 'network_only'],
          ['phase:login_wallet_home', 'phase'],
        ]);
        const endpointSpan = payload.spans.find(
          (span: { op: string }) =>
            span.op === 'e2e.performance.network.step_endpoint',
        );
        expect(endpointSpan.data['api.step.source']).toBe('network_only');
        expect(endpointSpan.data['api.step_endpoint']).toBe(
          'Type amount → Quote shown | GET api.example.com/getQuoteStream',
        );
      });

      it('labels the after phase in descriptions and the combined attribute only', async () => {
        const { payload } = await publish(stepSummary);

        const afterSpan = payload.spans.find(
          (span: { op: string; data: Record<string, unknown> }) =>
            span.op === 'e2e.performance.network.step_endpoint' &&
            span.data['api.step.phase'] === 'after',
        );
        expect(afterSpan.description).toBe(
          '[open Token Details Page (after)] GET api.example.com/v1/accounts',
        );
        expect(afterSpan.data['api.step']).toBe('open Token Details Page');
        expect(afterSpan.data['api.step_endpoint']).toBe(
          'open Token Details Page (after) | GET api.example.com/v1/accounts',
        );
      });

      it('tags the attribution status and mirrors it on the network span', async () => {
        const { payload } = await publish({
          ...stepSummary,
          stepAttribution: {
            ...(stepSummary.status === 'captured' &&
              stepSummary.stepAttribution),
            status: 'skewed',
            attributed: 0,
            unattributed: 4,
            outsideTestWindow: 4,
            missingTimestamp: 0,
          },
        });

        expect(payload.tags.api_step_attribution).toBe('skewed');
        const networkSpan = payload.spans.find(
          (span: { op: string }) => span.op === 'e2e.performance.network',
        );
        expect(networkSpan.data['api.step.attribution']).toBe('skewed');
        expect(networkSpan.data['api.requests.unattributed']).toBe(4);
      });

      it('omits step spans and the attribution tag without step data', async () => {
        const { payload } = await publish(capturedSummary);

        expect(payload.tags.api_step_attribution).toBeUndefined();
        expect(
          payload.spans.some((span: { op: string }) =>
            span.op.startsWith('e2e.performance.network.step'),
          ),
        ).toBe(false);
      });

      describe('api.chart boolean attribute', () => {
        it('evaluates isChartableApiKind true only for app and snap', () => {
          const allKinds: ApiKind[] = [
            'app',
            'snap',
            'native_sdk',
            'os',
            'proxy_tunnel',
            'preflight',
            'test_infra',
            'telemetry',
            'unclassified',
          ];

          const results = Object.fromEntries(
            allKinds.map((kind) => [kind, isChartableApiKind(kind)]),
          );

          expect(results).toEqual({
            app: true,
            snap: true,
            native_sdk: false,
            os: false,
            proxy_tunnel: false,
            preflight: false,
            test_infra: false,
            telemetry: false,
            unclassified: false,
          });
        });

        it('evaluates isChartableApiStep true only for non-reserved timed steps', () => {
          const sources: ApiStepSummary['source'][] = [
            'timed',
            'network_only',
            'phase',
            'lifecycle',
            'none',
          ];

          for (const source of sources) {
            expect(isChartableApiStep('Swap tap → Swap screen', source)).toBe(
              source === 'timed',
            );
          }

          expect(isChartableApiStep('unattributed', 'timed')).toBe(false);
          expect(isChartableApiStep('pre_test', 'timed')).toBe(false);
          expect(isChartableApiStep('teardown', 'timed')).toBe(false);
        });

        it('evaluates isChartableApiCall true only for timed steps with app or snap kind', () => {
          expect(
            isChartableApiCall(
              'App launch → Onboarding screen',
              'timed',
              'app',
            ),
          ).toBe(true);
          expect(
            isChartableApiCall(
              'App launch → Onboarding screen',
              'timed',
              'snap',
            ),
          ).toBe(true);
          expect(
            isChartableApiCall(
              'App launch → Onboarding screen',
              'timed',
              'native_sdk',
            ),
          ).toBe(false);
          expect(
            isChartableApiCall('Quote window', 'network_only', 'app'),
          ).toBe(false);
          expect(isChartableApiCall('phase:test_body', 'phase', 'app')).toBe(
            false,
          );
          expect(isChartableApiCall('pre_test', 'lifecycle', 'app')).toBe(
            false,
          );
          expect(isChartableApiCall('teardown', 'lifecycle', 'app')).toBe(
            false,
          );
          expect(isChartableApiCall('unattributed', 'none', 'app')).toBe(false);
        });

        it('publishes plain boolean api.chart on step_endpoint, step, and endpoint spans', async () => {
          const chartSummary: ApiCallsSummary = {
            ...stepSummary,
            topEndpoints: [
              {
                method: 'GET',
                kind: 'app',
                url: 'price.api.cx.metamask.io/v3/spot-prices',
                count: 1,
                failed: 0,
              },
              {
                method: 'POST',
                kind: 'snap',
                url: 'solana.api.cx.metamask.io/rpc',
                count: 1,
                failed: 0,
              },
              {
                method: 'POST',
                kind: 'native_sdk',
                url: 'sdk.iad-07.braze.com/api/v3/data',
                count: 1,
                failed: 0,
              },
            ],
            steps: [
              {
                step: 'pre_test',
                source: 'lifecycle',
                phase: 'none',
                total: 1,
                appTotal: 1,
                failed: 0,
                topEndpoints: [
                  {
                    method: 'GET',
                    kind: 'app',
                    url: 'price.api.cx.metamask.io/pre',
                    count: 1,
                    failed: 0,
                  },
                ],
              },
              {
                step: 'App launch → Onboarding screen',
                source: 'timed',
                phase: 'during',
                total: 3,
                appTotal: 1,
                failed: 0,
                topEndpoints: [
                  {
                    method: 'GET',
                    kind: 'app',
                    url: 'price.api.cx.metamask.io/v3/spot-prices',
                    count: 1,
                    failed: 0,
                  },
                  {
                    method: 'POST',
                    kind: 'snap',
                    url: 'solana.api.cx.metamask.io/rpc',
                    count: 1,
                    failed: 0,
                  },
                  {
                    method: 'POST',
                    kind: 'native_sdk',
                    url: 'sdk.iad-07.braze.com/api/v3/data',
                    count: 1,
                    failed: 0,
                  },
                ],
              },
              {
                step: 'phase:test_body',
                source: 'phase',
                phase: 'during',
                total: 1,
                appTotal: 1,
                failed: 0,
                topEndpoints: [
                  {
                    method: 'GET',
                    kind: 'app',
                    url: 'price.api.cx.metamask.io/phase',
                    count: 1,
                    failed: 0,
                  },
                ],
              },
              {
                step: 'unattributed',
                source: 'none',
                phase: 'none',
                total: 1,
                appTotal: 1,
                failed: 0,
                topEndpoints: [
                  {
                    method: 'GET',
                    kind: 'app',
                    url: 'price.api.cx.metamask.io/unattributed',
                    count: 1,
                    failed: 0,
                  },
                ],
              },
            ],
          };

          const { payload } = await publish(chartSummary);

          const stepEndpointChartValues = payload.spans
            .filter(
              (span: { op: string }) =>
                span.op === 'e2e.performance.network.step_endpoint',
            )
            .map((span: { data: Record<string, unknown> }) => ({
              step: span.data['api.step'],
              source: span.data['api.step.source'],
              kind: span.data['api.kind'],
              chart: span.data['api.chart'],
            }));

          expect(stepEndpointChartValues).toEqual([
            {
              step: 'pre_test',
              source: 'lifecycle',
              kind: 'app',
              chart: false,
            },
            {
              step: 'App launch → Onboarding screen',
              source: 'timed',
              kind: 'app',
              chart: true,
            },
            {
              step: 'App launch → Onboarding screen',
              source: 'timed',
              kind: 'snap',
              chart: true,
            },
            {
              step: 'App launch → Onboarding screen',
              source: 'timed',
              kind: 'native_sdk',
              chart: false,
            },
            {
              step: 'phase:test_body',
              source: 'phase',
              kind: 'app',
              chart: false,
            },
            {
              step: 'unattributed',
              source: 'none',
              kind: 'app',
              chart: false,
            },
          ]);

          const stepChartValues = payload.spans
            .filter(
              (span: { op: string }) =>
                span.op === 'e2e.performance.network.step',
            )
            .map((span: { data: Record<string, unknown> }) => [
              span.data['api.step'],
              span.data['api.chart'],
            ]);
          expect(stepChartValues).toEqual([
            ['pre_test', false],
            ['App launch → Onboarding screen', true],
            ['phase:test_body', false],
            ['unattributed', false],
          ]);

          const endpointChartValues = payload.spans
            .filter(
              (span: { op: string }) =>
                span.op === 'e2e.performance.network.endpoint',
            )
            .map((span: { data: Record<string, unknown> }) => [
              span.data['api.kind'],
              span.data['api.chart'],
            ]);
          expect(endpointChartValues).toEqual([
            ['app', true],
            ['snap', true],
            ['native_sdk', false],
          ]);
        });
      });
    });

    describe('deterministic sampling', () => {
      const publishPair = async (
        testTitle: string,
        retry = 0,
      ): Promise<[boolean, boolean]> => {
        const timingSent = await publishPerformanceScenarioToSentry({
          metrics: createMetrics(),
          testTitle,
          projectName: baseOptions.projectName,
          testFilePath: baseOptions.testFilePath,
          tags: baseOptions.tags,
          status: baseOptions.status,
          retry,
        });
        const summarySent = await publishApiCallsSummaryToSentry({
          ...baseOptions,
          testTitle,
          retry,
          summary: capturedSummary,
        });
        return [timingSent, summarySent];
      };

      it('always sends both when sample rate is 1 and never sends when 0', async () => {
        process.env.E2E_PERFORMANCE_SENTRY_SAMPLE_RATE = '1';
        expect(await publishPair('Scenario A')).toEqual([true, true]);

        process.env.E2E_PERFORMANCE_SENTRY_SAMPLE_RATE = '0';
        expect(await publishPair('Scenario A')).toEqual([false, false]);
      });

      it('samples timing and network summary transactions identically per scenario attempt', async () => {
        process.env.E2E_PERFORMANCE_SENTRY_SAMPLE_RATE = '0.5';

        const decisions: boolean[] = [];
        for (let i = 0; i < 20; i++) {
          const [timingSent, summarySent] = await publishPair(
            `Scenario ${i}`,
            i % 2,
          );
          expect(summarySent).toBe(timingSent);
          decisions.push(timingSent);
        }

        expect(decisions).toContain(true);
        expect(decisions).toContain(false);
      });
    });

    it('returns false when Sentry rejects the envelope', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 429 } as Response);

      const { sent } = await publish(capturedSummary);

      expect(sent).toBe(false);
    });

    it('returns false when the request throws', async () => {
      fetchMock.mockRejectedValue(new Error('network down'));

      const { sent } = await publish(capturedSummary);

      expect(sent).toBe(false);
    });
  });
});
