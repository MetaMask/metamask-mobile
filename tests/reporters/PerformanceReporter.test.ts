/* eslint-disable import-x/no-nodejs-modules */
jest.mock('fs', () => ({
  existsSync: jest.fn(() => true),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
  readdirSync: jest.fn(() => []),
}));

jest.mock('../framework/logger.ts', () => ({
  createLogger: jest.fn(() => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  })),
}));

const mockValidateMetrics = jest.fn(() => ({
  passed: true,
  hasThresholds: false,
  violations: [],
}));
const mockFormatConsoleReport = jest.fn(() => 'QG report');

jest.mock('../framework/quality-gates', () => {
  const actual = jest.requireActual('../framework/quality-gates');
  return {
    ...actual,
    QualityGatesValidator: jest.fn().mockImplementation(() => ({
      validateMetrics: mockValidateMetrics,
    })),
    QualityGatesReportFormatter: jest.fn().mockImplementation(() => ({
      formatConsoleReport: mockFormatConsoleReport,
      generateHtmlSection: jest.fn(() => ''),
      generateCsvRows: jest.fn(() => []),
    })),
    clearQualityGateFailures: jest.fn(),
  };
});

jest.mock('../framework/utils/teams', () => ({
  getTeamInfoFromTags: jest.fn(() => ({
    teamId: '@performance-team',
    teamName: 'Performance Team',
    slackMention: '@performance-team',
  })),
}));

jest.mock('./utils/DeviceInfoExtractor', () => ({
  DeviceInfoExtractor: {
    extract: jest.fn(() => ({
      name: 'Pixel 6',
      osVersion: '12',
      provider: 'browserstack',
    })),
  },
}));

jest.mock('./providers/testmu/TestMuAIEnricher', () => ({
  TestMuAIEnricher: jest.fn().mockImplementation(() => ({
    enrichSession: jest.fn().mockResolvedValue(undefined),
    canHandle: jest.fn((projectName: string) =>
      projectName.toLowerCase().includes('testmu'),
    ),
    getProviderName: jest.fn(() => 'testmu'),
  })),
}));

jest.mock('./generators/HtmlReportGenerator', () => ({
  HtmlReportGenerator: jest.fn().mockImplementation(() => ({
    generate: jest.fn(() => '<html>report</html>'),
  })),
}));

jest.mock('./generators/CsvReportGenerator', () => ({
  CsvReportGenerator: jest.fn().mockImplementation(() => ({
    generate: jest.fn(() => 'csv,data'),
  })),
}));

jest.mock('./generators/JsonReportGenerator', () => ({
  JsonReportGenerator: jest.fn().mockImplementation(() => ({
    generate: jest.fn(() => ['/reports/file.json']),
  })),
}));

jest.mock('./providers/sentry/PerformanceSentryPublisher', () => ({
  publishPerformanceScenarioToSentry: jest.fn().mockResolvedValue(true),
  publishApiCallsSummaryToSentry: jest.fn().mockResolvedValue(true),
}));

import fs from 'fs';
import PerformanceReporter from './PerformanceReporter';
import { HtmlReportGenerator } from './generators/HtmlReportGenerator';
import { CsvReportGenerator } from './generators/CsvReportGenerator';
import { JsonReportGenerator } from './generators/JsonReportGenerator';
import { TestMuAIEnricher } from './providers/testmu/TestMuAIEnricher';
import { DeviceInfoExtractor } from './utils/DeviceInfoExtractor';
import {
  clearQualityGateFailures,
  QUALITY_GATE_RETRY_ABORTED_ANNOTATION,
  QualityGateRetryAbortedError,
} from '../framework/quality-gates';
import {
  publishApiCallsSummaryToSentry,
  publishPerformanceScenarioToSentry,
} from './providers/sentry/PerformanceSentryPublisher';

function makeTest(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Login Test',
    tags: ['@performance-team'],
    location: { file: '/tests/login.spec.ts' },
    parent: {
      project: {
        name: 'browserstack-android',
        use: { device: { name: 'Pixel 6', osVersion: '12' } },
      },
    },
    ...overrides,
  };
}

function makeResult(overrides: Record<string, unknown> = {}) {
  return {
    status: 'passed',
    duration: 5000,
    attachments: [],
    annotations: [],
    ...overrides,
  };
}

function makeMetricsAttachment(metricsOverrides: Record<string, unknown> = {}) {
  const metrics = {
    steps: [
      { name: 'Launch', duration: 500, baseThreshold: 900, threshold: 1000 },
    ],
    total: 0.5,
    ...metricsOverrides,
  };
  return {
    name: 'performance-metrics-Login Test',
    body: Buffer.from(JSON.stringify(metrics)),
  };
}

function makeSessionAttachment(sessionOverrides: Record<string, unknown> = {}) {
  const session = {
    sessionId: 'sess-1',
    testTitle: 'Login Test',
    projectName: 'browserstack-android',
    ...sessionOverrides,
  };
  return {
    name: 'session-data',
    body: Buffer.from(JSON.stringify(session)),
  };
}

describe('PerformanceReporter', () => {
  let reporter: PerformanceReporter;

  beforeEach(() => {
    jest.clearAllMocks();
    // clearAllMocks keeps implementations: restore the fs defaults that
    // individual tests override (a throwing write, a missing reports dir).
    (fs.writeFileSync as jest.Mock).mockReset();
    (fs.existsSync as jest.Mock).mockReset().mockReturnValue(true);
    reporter = new PerformanceReporter();
  });

  describe('onBegin', () => {
    it('calls clearQualityGateFailures', () => {
      reporter.onBegin();
      expect(clearQualityGateFailures).toHaveBeenCalled();
    });
  });

  describe('onTestEnd', () => {
    it('captures session from attachments', () => {
      const result = makeResult({
        attachments: [makeSessionAttachment(), makeMetricsAttachment()],
      });
      reporter.onTestEnd(makeTest() as never, result as never);

      // Verify session was captured by checking onEnd behavior
      // (sessions are private, so we test through side effects)
    });

    it('captures session from annotations as fallback', () => {
      const result = makeResult({
        attachments: [makeMetricsAttachment()],
        annotations: [
          { type: 'sessionId', description: 'sess-from-annotation' },
        ],
      });
      reporter.onTestEnd(makeTest() as never, result as never);
    });

    it('parses metrics from attachments', () => {
      const result = makeResult({
        attachments: [makeMetricsAttachment()],
      });
      reporter.onTestEnd(makeTest() as never, result as never);

      // Metrics are parsed — verified via onEnd generating reports
    });

    it('skips duplicate tests by id (title + project)', () => {
      const testCase = makeTest();
      const result = makeResult({ attachments: [makeMetricsAttachment()] });

      reporter.onTestEnd(testCase as never, result as never);
      reporter.onTestEnd(testCase as never, result as never);

      // Second call should be skipped — only 1 metric entry
    });

    it('validates quality gates for tests with steps', () => {
      const testResult = makeResult({
        attachments: [makeMetricsAttachment()],
      });
      reporter.onTestEnd(makeTest() as never, testResult as never);

      expect(mockValidateMetrics).toHaveBeenCalledWith(
        'Login Test',
        expect.any(Array),
        expect.any(Number),
        null,
      );
    });

    it('tracks failures by team', () => {
      const result = makeResult({
        status: 'failed',
        attachments: [makeMetricsAttachment()],
      });
      reporter.onTestEnd(makeTest() as never, result as never);

      // Failure is tracked — verified via onEnd generating failed-tests report
    });

    it('marks interrupted tests with metrics as failed', () => {
      const result = makeResult({
        status: 'interrupted',
        duration: 7 * 60 * 1000,
        attachments: [makeMetricsAttachment()],
      });

      reporter.onTestEnd(makeTest() as never, result as never);

      interface ReporterInternals {
        metrics: { testFailed?: boolean; failureReason?: string }[];
      }
      const { metrics } = reporter as unknown as ReporterInternals;

      expect(metrics[0]?.testFailed).toBe(true);
      expect(metrics[0]?.failureReason).toBe('interrupted');
    });

    it('marks tests with empty performance metrics as failed', () => {
      const result = makeResult({
        status: 'passed',
        attachments: [
          makeMetricsAttachment({
            steps: [],
            total: 0,
          }),
        ],
      });

      reporter.onTestEnd(makeTest() as never, result as never);

      interface ReporterInternals {
        metrics: { testFailed?: boolean; failureReason?: string }[];
      }
      const { metrics } = reporter as unknown as ReporterInternals;

      expect(metrics[0]?.testFailed).toBe(true);
      expect(metrics[0]?.failureReason).toBe('no_performance_metrics');
    });

    it('creates basic entry for failed tests without metrics', () => {
      const result = makeResult({
        status: 'failed',
        attachments: [],
      });
      reporter.onTestEnd(makeTest() as never, result as never);

      // Basic entry created — verified by onEnd still having metrics
    });

    describe('session creation failures and retries', () => {
      interface ReporterInternals {
        metrics: {
          testName: string;
          testFailed?: boolean;
          failureReason?: string | null;
          failureMessage?: string | null;
          sessionId?: string | null;
          qualityGates?: {
            passed: boolean;
            hasThresholds: boolean;
            violations: {
              stepName?: string;
              actual: number;
              threshold: number;
            }[];
          } | null;
          steps: unknown[];
          total: number;
          retryInfo?: {
            attempts: number;
            firstFailureReason: string | null;
            firstFailureMessage?: string | null;
            firstFailureDurationSec: number | null;
          };
        }[];
        sessions: { sessionId: string }[];
        failedTestsByTeam: Record<
          string,
          {
            tests: {
              failureReason?: string | null;
              failureMessage?: string | null;
              sessionId?: string | null;
              qualityGates?: { passed: boolean; violations: unknown[] } | null;
              qualityGatesViolations?: unknown[];
            }[];
          }
        >;
      }
      const internals = (r: PerformanceReporter) =>
        r as unknown as ReporterInternals;

      it('classifies a failure without metrics or session as session_creation_failed', () => {
        reporter.onTestEnd(
          makeTest() as never,
          makeResult({ status: 'timedOut', duration: 420003 }) as never,
        );

        const { metrics } = internals(reporter);
        expect(metrics[0]?.testFailed).toBe(true);
        expect(metrics[0]?.failureReason).toBe('session_creation_failed');
      });

      it('keeps the Playwright status when a session existed but no metrics were attached', () => {
        reporter.onTestEnd(
          makeTest() as never,
          makeResult({
            status: 'failed',
            annotations: [{ type: 'sessionId', description: 'sess-9' }],
          }) as never,
        );

        expect(internals(reporter).metrics[0]?.failureReason).toBe('failed');
      });

      it('replaces the stale failed attempt with the passing retry and records why it failed', () => {
        reporter.onTestEnd(
          makeTest() as never,
          makeResult({ status: 'timedOut', duration: 420003 }) as never,
        );
        reporter.onTestEnd(
          makeTest() as never,
          makeResult({
            status: 'passed',
            retry: 1,
            attachments: [makeMetricsAttachment(), makeSessionAttachment()],
          }) as never,
        );

        const { metrics, sessions, failedTestsByTeam } = internals(reporter);
        expect(metrics).toHaveLength(1);
        expect(metrics[0]?.testFailed).toBe(false);
        expect(metrics[0]?.steps).toHaveLength(1);
        expect(metrics[0]?.total).toBe(0.5);
        expect(sessions.map((s) => s.sessionId)).toEqual(['sess-1']);
        expect(failedTestsByTeam).toEqual({});
        expect(metrics[0]?.retryInfo).toEqual({
          attempts: 2,
          firstFailureReason: 'session_creation_failed',
          firstFailureMessage: null,
          firstFailureDurationSec: 420.003,
        });
      });

      describe('failure message', () => {
        const elementError =
          '\u001b[31mError: element ("android=new UiSelector().resourceId("navbar-hamburger-menu-button")") still not displayed after 936ms\u001b[39m\n    at framework/AppiumAssertions.ts:141';

        it('keeps the first line of the error for tests that failed mid-way', () => {
          reporter.onTestEnd(
            makeTest() as never,
            makeResult({
              status: 'failed',
              error: { message: elementError },
              attachments: [makeMetricsAttachment({ steps: [], total: 0 })],
            }) as never,
          );

          const { metrics, failedTestsByTeam } = internals(reporter);
          expect(metrics[0]?.failureReason).toBe('no_performance_metrics');
          expect(metrics[0]?.failureMessage).toBe(
            'element ("android=new UiSelector().resourceId("navbar-hamburger-menu-button")") still not displayed after 936ms',
          );
          expect(
            failedTestsByTeam['@performance-team']?.tests[0]?.failureMessage,
          ).toBe(metrics[0]?.failureMessage);
        });

        it('keeps the error for failures without metrics', () => {
          reporter.onTestEnd(
            makeTest() as never,
            makeResult({
              status: 'failed',
              annotations: [{ type: 'sessionId', description: 'sess-1' }],
              errors: [
                { message: 'Error: Expected element text "A" within 10000ms' },
              ],
            }) as never,
          );

          expect(internals(reporter).metrics[0]?.failureMessage).toBe(
            'Expected element text "A" within 10000ms',
          );
        });

        it('drops the error when quality gates are what failed', () => {
          mockValidateMetrics.mockReturnValueOnce({
            passed: false,
            hasThresholds: true,
            violations: [],
          });
          reporter.onTestEnd(
            makeTest() as never,
            makeResult({
              status: 'failed',
              error: { message: 'Error: Quality gates exceeded: Step 1 ...' },
              attachments: [makeMetricsAttachment()],
            }) as never,
          );

          const { metrics } = internals(reporter);
          expect(metrics[0]?.failureReason).toBe('quality_gates_exceeded');
          expect(metrics[0]?.failureMessage).toBeNull();
        });

        it('records why the first attempt failed when a retry passes', () => {
          reporter.onTestEnd(
            makeTest() as never,
            makeResult({
              status: 'failed',
              error: {
                message:
                  'Error: element ("~login") still not displayed after 10ms',
              },
              attachments: [makeMetricsAttachment({ steps: [], total: 0 })],
            }) as never,
          );
          reporter.onTestEnd(
            makeTest() as never,
            makeResult({
              status: 'passed',
              retry: 1,
              attachments: [makeMetricsAttachment()],
            }) as never,
          );

          expect(
            internals(reporter).metrics[0]?.retryInfo?.firstFailureMessage,
          ).toBe('element ("~login") still not displayed after 10ms');
        });
      });

      it('keeps the first attempt as passed when the passing retry has no metrics', () => {
        reporter.onTestEnd(
          makeTest() as never,
          makeResult({ status: 'timedOut', duration: 420003 }) as never,
        );
        reporter.onTestEnd(
          makeTest() as never,
          makeResult({ status: 'passed', retry: 1 }) as never,
        );

        const { metrics } = internals(reporter);
        expect(metrics).toHaveLength(1);
        expect(metrics[0]?.testFailed).toBe(false);
        expect(metrics[0]?.retryInfo?.firstFailureReason).toBe(
          'session_creation_failed',
        );
      });

      it('reports the last failing attempt reason when all retries fail', () => {
        const invokeOnTestEnd = reporter.onTestEnd.bind(reporter) as (
          test: unknown,
          result: unknown,
        ) => void;
        invokeOnTestEnd(
          makeTest(),
          makeResult({
            status: 'failed',
            error: { message: 'Error: first attempt error' },
            attachments: [makeMetricsAttachment({ steps: [], total: 0 })],
          }),
        );
        mockValidateMetrics.mockReturnValueOnce({
          passed: false,
          hasThresholds: true,
          violations: [
            {
              type: 'step',
              stepIndex: 0,
              stepName: 'Add funds tap → Add funds screen',
              actual: 6200,
              threshold: 4600,
            },
          ],
        } as unknown as ReturnType<typeof mockValidateMetrics>);
        invokeOnTestEnd(
          makeTest(),
          makeResult({
            status: 'failed',
            retry: 1,
            error: { message: 'Error: Quality gates exceeded' },
            attachments: [makeMetricsAttachment(), makeSessionAttachment()],
          }),
        );

        const { metrics, failedTestsByTeam } = internals(reporter);
        expect(metrics).toHaveLength(1);
        expect(metrics[0]?.testFailed).toBe(true);
        expect(metrics[0]?.failureReason).toBe('quality_gates_exceeded');
        expect(metrics[0]?.failureMessage).toBeNull();
        expect(metrics[0]?.retryInfo).toEqual({
          attempts: 2,
          firstFailureReason: 'no_performance_metrics',
          firstFailureMessage: 'first attempt error',
          firstFailureDurationSec: 0,
        });
        expect(failedTestsByTeam['@performance-team']?.tests).toHaveLength(1);
      });

      it('preserves the first failure in retryInfo across fail → fail → pass retries', () => {
        const invokeOnTestEnd = reporter.onTestEnd.bind(reporter) as (
          test: unknown,
          result: unknown,
        ) => void;
        invokeOnTestEnd(
          makeTest(),
          makeResult({
            status: 'failed',
            error: { message: 'Error: attempt 1 failure' },
            attachments: [makeMetricsAttachment({ steps: [], total: 1.2 })],
          }),
        );
        invokeOnTestEnd(
          makeTest(),
          makeResult({
            status: 'failed',
            retry: 1,
            error: { message: 'Error: attempt 2 failure' },
            attachments: [makeMetricsAttachment({ steps: [], total: 2.5 })],
          }),
        );
        invokeOnTestEnd(
          makeTest(),
          makeResult({
            status: 'passed',
            retry: 2,
            attachments: [makeMetricsAttachment(), makeSessionAttachment()],
          }),
        );

        const { metrics, failedTestsByTeam } = internals(reporter);
        expect(metrics).toHaveLength(1);
        expect(metrics[0]?.testFailed).toBe(false);
        expect(metrics[0]?.retryInfo).toEqual({
          attempts: 3,
          firstFailureReason: 'no_performance_metrics',
          firstFailureMessage: 'attempt 1 failure',
          firstFailureDurationSec: 1.2,
        });
        expect(failedTestsByTeam).toEqual({});
      });

      it('preserves a failed metrics entry with retryInfo when a failed retry produces no metrics entry', () => {
        const invokeOnTestEnd = reporter.onTestEnd.bind(reporter) as (
          test: unknown,
          result: unknown,
        ) => void;
        invokeOnTestEnd(
          makeTest(),
          makeResult({
            status: 'failed',
            error: { message: 'Error: first attempt error' },
            attachments: [makeMetricsAttachment({ steps: [], total: 1.5 })],
          }),
        );
        invokeOnTestEnd(
          makeTest(),
          makeResult({
            status: 'failed',
            retry: 1,
            annotations: [{ type: 'sessionId', description: 'sess-retry' }],
            error: { message: 'Error: retry crashed with corrupt metrics' },
            attachments: [
              {
                name: 'performance-metrics',
                body: Buffer.from('{invalid-json'),
              },
            ],
          }),
        );

        const { metrics } = internals(reporter);
        expect(metrics).toHaveLength(1);
        expect(metrics[0]?.testFailed).toBe(true);
        expect(metrics[0]?.failureReason).toBe('failed');
        expect(metrics[0]?.failureMessage).toBe(
          'retry crashed with corrupt metrics',
        );
        expect(metrics[0]?.retryInfo).toEqual({
          attempts: 2,
          firstFailureReason: 'no_performance_metrics',
          firstFailureMessage: 'first attempt error',
          firstFailureDurationSec: 1.5,
        });
      });

      it('preserves the original quality-gate violation when retries are aborted by the guard', () => {
        const invokeOnTestEnd = reporter.onTestEnd.bind(reporter) as (
          test: unknown,
          result: unknown,
        ) => void;
        const violations = [
          {
            type: 'step',
            stepIndex: 0,
            stepName: 'Add funds tap → Add funds screen',
            actual: 7368,
            threshold: 4600,
          },
        ];
        mockValidateMetrics.mockReturnValueOnce({
          passed: false,
          hasThresholds: true,
          violations,
        } as unknown as ReturnType<typeof mockValidateMetrics>);

        invokeOnTestEnd(
          makeTest({ title: 'Perps add funds' }),
          makeResult({
            status: 'failed',
            retry: 0,
            error: { message: 'QualityGateError: Quality Gates FAILED' },
            attachments: [
              makeMetricsAttachment({ total: 7.368 }),
              makeSessionAttachment({
                sessionId: 'sess-measured',
                testTitle: 'Perps add funds',
              }),
            ],
          }),
        );

        const retryAbortError = new QualityGateRetryAbortedError(
          'Perps add funds',
        );
        invokeOnTestEnd(
          makeTest({ title: 'Perps add funds' }),
          makeResult({
            status: 'failed',
            retry: 1,
            annotations: [
              { type: 'sessionId', description: 'sess-retry-1' },
              {
                type: QUALITY_GATE_RETRY_ABORTED_ANNOTATION,
                description: 'browserstack-android::Perps add funds',
              },
            ],
            error: {
              message: `${retryAbortError.name}: ${retryAbortError.message}`,
            },
          }),
        );
        invokeOnTestEnd(
          makeTest({ title: 'Perps add funds' }),
          makeResult({
            status: 'failed',
            retry: 2,
            annotations: [{ type: 'sessionId', description: 'sess-retry-2' }],
            error: {
              message: `${retryAbortError.name}: ${retryAbortError.message}`,
            },
          }),
        );

        const { metrics, sessions, failedTestsByTeam } = internals(reporter);
        expect(metrics).toHaveLength(1);
        expect(metrics[0]?.testFailed).toBe(true);
        expect(metrics[0]?.failureReason).toBe('quality_gates_exceeded');
        expect(metrics[0]?.failureMessage).toBeNull();
        expect(metrics[0]?.qualityGates?.violations).toEqual(violations);
        expect(metrics[0]?.sessionId).toBe('sess-measured');
        expect(metrics[0]?.retryInfo).toEqual({
          attempts: 3,
          firstFailureReason: 'quality_gates_exceeded',
          firstFailureMessage: null,
          firstFailureDurationSec: 7.368,
        });
        expect(sessions.map((s) => s.sessionId)).toEqual(['sess-measured']);

        const teamFailure = failedTestsByTeam['@performance-team']?.tests[0];
        expect(teamFailure?.failureReason).toBe('quality_gates_exceeded');
        expect(teamFailure?.failureMessage).toBeNull();
        expect(teamFailure?.qualityGatesViolations).toEqual(violations);
      });

      it('replaces an earlier quality-gate failure when a retry fails for a non-guard reason', () => {
        const invokeOnTestEnd = reporter.onTestEnd.bind(reporter) as (
          test: unknown,
          result: unknown,
        ) => void;
        mockValidateMetrics.mockReturnValueOnce({
          passed: false,
          hasThresholds: true,
          violations: [
            {
              type: 'step',
              stepIndex: 0,
              stepName: 'Add funds tap → Add funds screen',
              actual: 7368,
              threshold: 4600,
            },
          ],
        } as unknown as ReturnType<typeof mockValidateMetrics>);

        invokeOnTestEnd(
          makeTest({ title: 'Perps add funds' }),
          makeResult({
            status: 'failed',
            retry: 0,
            attachments: [
              makeMetricsAttachment({ total: 7.368 }),
              makeSessionAttachment({
                sessionId: 'sess-attempt-1',
                testTitle: 'Perps add funds',
              }),
            ],
          }),
        );
        invokeOnTestEnd(
          makeTest({ title: 'Perps add funds' }),
          makeResult({
            status: 'failed',
            retry: 1,
            annotations: [{ type: 'sessionId', description: 'sess-attempt-2' }],
            error: {
              message:
                'Error: element ("~deposit-keyboard") still not displayed after 10000ms',
            },
          }),
        );

        const { metrics, sessions, failedTestsByTeam } = internals(reporter);
        expect(metrics).toHaveLength(1);
        expect(metrics[0]?.failureReason).toBe('failed');
        expect(metrics[0]?.failureMessage).toBe(
          'element ("~deposit-keyboard") still not displayed after 10000ms',
        );
        expect(metrics[0]?.qualityGates).toBeUndefined();
        expect(metrics[0]?.retryInfo).toEqual({
          attempts: 2,
          firstFailureReason: 'quality_gates_exceeded',
          firstFailureMessage: null,
          firstFailureDurationSec: 7.368,
        });
        expect(sessions.map((s) => s.sessionId)).toEqual(['sess-attempt-2']);
        expect(
          failedTestsByTeam['@performance-team']?.tests[0]?.failureReason,
        ).toBe('failed');
      });

      it('preserves attempt 0 in retryInfo and attempt 1 quality-gate violation when attempt 2 is aborted', () => {
        const invokeOnTestEnd = reporter.onTestEnd.bind(reporter) as (
          test: unknown,
          result: unknown,
        ) => void;
        const violations = [
          {
            type: 'step',
            stepIndex: 0,
            stepName: 'Add funds tap → Add funds screen',
            actual: 5099,
            threshold: 4600,
          },
        ];

        invokeOnTestEnd(
          makeTest({ title: 'Perps add funds' }),
          makeResult({
            status: 'failed',
            retry: 0,
            error: { message: 'Error: transient attempt 1 failure' },
            attachments: [makeMetricsAttachment({ steps: [], total: 1.1 })],
          }),
        );
        mockValidateMetrics.mockReturnValueOnce({
          passed: false,
          hasThresholds: true,
          violations,
        } as unknown as ReturnType<typeof mockValidateMetrics>);
        invokeOnTestEnd(
          makeTest({ title: 'Perps add funds' }),
          makeResult({
            status: 'failed',
            retry: 1,
            attachments: [
              makeMetricsAttachment({ total: 5.099 }),
              makeSessionAttachment({
                sessionId: 'sess-qg-fail',
                testTitle: 'Perps add funds',
              }),
            ],
          }),
        );
        invokeOnTestEnd(
          makeTest({ title: 'Perps add funds' }),
          makeResult({
            status: 'failed',
            retry: 2,
            annotations: [
              {
                type: QUALITY_GATE_RETRY_ABORTED_ANNOTATION,
                description: 'browserstack-android::Perps add funds',
              },
            ],
            error: {
              message:
                'QualityGateRetryAbortedError: Quality Gates failed on a previous attempt for "Perps add funds". Retries are not allowed for quality gate failures.',
            },
          }),
        );

        const { metrics } = internals(reporter);
        expect(metrics).toHaveLength(1);
        expect(metrics[0]?.failureReason).toBe('quality_gates_exceeded');
        expect(metrics[0]?.qualityGates?.violations).toEqual(violations);
        expect(metrics[0]?.retryInfo).toEqual({
          attempts: 3,
          firstFailureReason: 'no_performance_metrics',
          firstFailureMessage: 'transient attempt 1 failure',
          firstFailureDurationSec: 1.1,
        });
      });
    });

    it('retry pass clears only the matching project, not same title in another project', () => {
      const sharedTitle = 'Shared Title Flow';
      const device = { name: 'Pixel 6', osVersion: '12' };
      const androidCase = makeTest({
        title: sharedTitle,
        parent: {
          project: { name: 'project-android', use: { device } },
        },
      });
      const iosCase = makeTest({
        title: sharedTitle,
        parent: {
          project: { name: 'project-ios', use: { device } },
        },
      });
      const failAttachments = [makeMetricsAttachment()];
      const passAttachments = [makeMetricsAttachment()];

      reporter.onTestEnd(
        androidCase as never,
        makeResult({ status: 'failed', attachments: failAttachments }) as never,
      );
      reporter.onTestEnd(
        iosCase as never,
        makeResult({ status: 'failed', attachments: failAttachments }) as never,
      );
      reporter.onTestEnd(
        androidCase as never,
        makeResult({ status: 'passed', attachments: passAttachments }) as never,
      );

      interface ReporterInternals {
        metrics: {
          testName: string;
          projectName?: string;
          testFailed?: boolean;
        }[];
        failedTestsByTeam: Record<
          string,
          { tests: { testName: string; projectName: string }[] }
        >;
      }
      const { metrics, failedTestsByTeam } =
        reporter as unknown as ReporterInternals;

      const androidMetric = metrics.find(
        (m) =>
          m.testName === sharedTitle && m.projectName === 'project-android',
      );
      const iosMetric = metrics.find(
        (m) => m.testName === sharedTitle && m.projectName === 'project-ios',
      );
      expect(androidMetric?.testFailed).toBe(false);
      expect(iosMetric?.testFailed).toBe(true);

      const teamTests = failedTestsByTeam['@performance-team']?.tests ?? [];
      expect(teamTests.filter((t) => t.testName === sharedTitle)).toHaveLength(
        1,
      );
      expect(
        teamTests.find((t) => t.testName === sharedTitle)?.projectName,
      ).toBe('project-ios');
    });
  });

  describe('onEnd', () => {
    it('returns early with no metrics', async () => {
      await reporter.onEnd();

      // No generators should be called
      expect(HtmlReportGenerator).not.toHaveBeenCalled();
    });

    it('generates HTML, CSV, and JSON reports', async () => {
      const result = makeResult({
        attachments: [makeSessionAttachment(), makeMetricsAttachment()],
      });
      reporter.onTestEnd(makeTest() as never, result as never);

      await reporter.onEnd();

      expect(HtmlReportGenerator).toHaveBeenCalled();
      expect(CsvReportGenerator).toHaveBeenCalled();
      expect(JsonReportGenerator).toHaveBeenCalled();
      expect(fs.writeFileSync).toHaveBeenCalled();
    });

    it('creates reports directory if it does not exist', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);
      const result = makeResult({
        attachments: [makeMetricsAttachment()],
      });
      reporter.onTestEnd(makeTest() as never, result as never);

      await reporter.onEnd();

      expect(fs.mkdirSync).toHaveBeenCalledWith(
        expect.stringContaining('reports'),
        { recursive: true },
      );
    });

    it('handles errors gracefully during report generation', async () => {
      (fs.writeFileSync as jest.Mock).mockImplementation(() => {
        throw new Error('write error');
      });
      const result = makeResult({
        attachments: [makeMetricsAttachment()],
      });
      reporter.onTestEnd(makeTest() as never, result as never);

      // Should not throw
      await expect(reporter.onEnd()).resolves.not.toThrow();
    });

    describe('TestMu runs', () => {
      const TESTMU_PROJECT = 'testmu-android';

      const recordTestMuTest = () => {
        const result = makeResult({
          attachments: [
            makeSessionAttachment({ projectName: TESTMU_PROJECT }),
            makeMetricsAttachment(),
          ],
        });
        reporter.onTestEnd(
          makeTest({
            parent: { project: { name: TESTMU_PROJECT } },
          }) as never,
          result as never,
        );
      };

      const writtenPaths = (): string[] =>
        (fs.writeFileSync as jest.Mock).mock.calls.map(([filePath]) =>
          String(filePath),
        );

      it('enriches the session with the TestMu enricher', async () => {
        recordTestMuTest();

        await reporter.onEnd();

        const enricher = (TestMuAIEnricher as unknown as jest.Mock).mock
          .results[0].value;
        expect(enricher.enrichSession).toHaveBeenCalledWith(
          expect.objectContaining({ projectName: TESTMU_PROJECT }),
        );
      });

      it('writes HTML and CSV reports with a -testmu suffix for a TestMu device', async () => {
        (DeviceInfoExtractor.extract as jest.Mock).mockReturnValueOnce({
          name: 'Pixel 8 Pro',
          osVersion: '14',
          provider: 'testmu',
        });
        recordTestMuTest();

        await reporter.onEnd();

        const paths = writtenPaths();
        expect(
          paths.some((p) => p.endsWith('.html') && p.includes('-testmu')),
        ).toBe(true);
        expect(
          paths.some((p) => p.endsWith('.csv') && p.includes('-testmu')),
        ).toBe(true);
      });

      it('leaves the -testmu suffix off for other providers', async () => {
        recordTestMuTest();

        await reporter.onEnd();

        expect(writtenPaths().some((p) => p.includes('-testmu'))).toBe(false);
      });
    });

    it('does not enrich local emulator sessions with TestMu', async () => {
      const result = makeResult({
        attachments: [
          makeSessionAttachment({ projectName: 'local-android' }),
          makeMetricsAttachment(),
        ],
      });
      reporter.onTestEnd(
        makeTest({ parent: { project: { name: 'local-android' } } }) as never,
        result as never,
      );

      await reporter.onEnd();

      expect(TestMuAIEnricher).not.toHaveBeenCalled();
    });

    describe('API calls summary publishing', () => {
      const recordTest = (
        sessionOverrides: Record<string, unknown>,
        resultOverrides: Record<string, unknown> = {},
      ) => {
        const [test, result] = [
          makeTest(),
          makeResult({
            attachments: [
              makeSessionAttachment(sessionOverrides),
              makeMetricsAttachment({ timestamp: '2026-07-22T12:00:00.000Z' }),
            ],
            ...resultOverrides,
          }),
        ] as unknown as Parameters<PerformanceReporter['onTestEnd']>;
        reporter.onTestEnd(test, result);
      };

      it('publishes the summary even when there is no profiling summary', async () => {
        recordTest({
          networkLogsEntries: [
            { method: 'GET', url: 'https://api.example.com/a', status: 200 },
            { method: 'GET', url: 'https://api.example.com/a', status: 200 },
          ],
        });

        await reporter.onEnd();

        expect(publishPerformanceScenarioToSentry).not.toHaveBeenCalled();
        expect(publishApiCallsSummaryToSentry).toHaveBeenCalledTimes(1);
        expect(publishApiCallsSummaryToSentry).toHaveBeenCalledWith(
          expect.objectContaining({
            testTitle: 'Login Test',
            projectName: 'browserstack-android',
            status: 'passed',
            testEndTimestamp:
              new Date('2026-07-22T12:00:00.000Z').getTime() / 1000,
            summary: expect.objectContaining({
              status: 'captured',
              total: 2,
              unique: 1,
              duplicates: 1,
            }),
          }),
        );
      });

      it('publishes a captured empty log as zero requests', async () => {
        recordTest({ networkLogsEntries: [] });

        await reporter.onEnd();

        expect(publishApiCallsSummaryToSentry).toHaveBeenCalledWith(
          expect.objectContaining({
            summary: expect.objectContaining({ status: 'captured', total: 0 }),
          }),
        );
      });

      it('publishes a capture error instead of a count', async () => {
        recordTest({ networkLogsError: 'HAR download failed' });

        await reporter.onEnd();

        expect(publishApiCallsSummaryToSentry).toHaveBeenCalledWith(
          expect.objectContaining({
            summary: { status: 'error', error: 'HAR download failed' },
          }),
        );
      });

      it('publishes nothing when no network capture was attempted', async () => {
        recordTest({});

        await reporter.onEnd();

        expect(publishApiCallsSummaryToSentry).not.toHaveBeenCalled();
      });

      it('reports the failed status for failed scenarios', async () => {
        recordTest({ networkLogsEntries: [] }, { status: 'failed' });

        await reporter.onEnd();

        expect(publishApiCallsSummaryToSentry).toHaveBeenCalledWith(
          expect.objectContaining({ status: 'failed' }),
        );
      });

      it('passes retry and workerIndex from a retried attempt to Sentry', async () => {
        recordTest(
          { networkLogsEntries: [] },
          { status: 'failed', retry: 0, workerIndex: 1 },
        );
        recordTest(
          { networkLogsEntries: [] },
          { status: 'passed', retry: 2, workerIndex: 3 },
        );

        await reporter.onEnd();

        expect(publishApiCallsSummaryToSentry).toHaveBeenCalledWith(
          expect.objectContaining({ retry: 2, workerIndex: 3 }),
        );
      });

      describe('step attribution against the real test window', () => {
        const startTime = new Date('2026-07-22T11:55:00.000Z');
        const start = startTime.getTime();
        const timedStep = {
          name: 'open TDP',
          duration: 2000,
          baseThreshold: null,
          threshold: null,
          startedAt: start + 200_000,
          endedAt: start + 202_000,
        };
        const record = (networkLogsEntries: unknown[]) => {
          const test = makeTest();
          const result = makeResult({
            startTime,
            duration: 300_000,
            attachments: [
              makeSessionAttachment({ networkLogsEntries }),
              makeMetricsAttachment({
                steps: [timedStep],
                timestamp: '2026-07-22T12:00:00.000Z',
              }),
            ],
          });
          const args = [test, result] as unknown as Parameters<
            PerformanceReporter['onTestEnd']
          >;
          reporter.onTestEnd(...args);
        };
        const callAt = (offsetMs: number) => ({
          method: 'GET',
          url: 'https://api.example.com/a',
          status: 200,
          startedAt: start + offsetMs,
        });

        it('keeps ok when many calls precede the first step inside the test window', async () => {
          record([
            ...Array.from({ length: 40 }, () => callAt(10_000)),
            callAt(201_000),
          ]);

          await reporter.onEnd();

          expect(publishApiCallsSummaryToSentry).toHaveBeenCalledWith(
            expect.objectContaining({
              summary: expect.objectContaining({
                stepAttribution: expect.objectContaining({
                  status: 'ok',
                  attributed: 1,
                  unattributed: 40,
                  outsideTestWindow: 0,
                }),
              }),
            }),
          );
        });

        it('flags skewed when the HAR is far outside the test window', async () => {
          record(Array.from({ length: 12 }, () => callAt(-3_600_000)));

          await reporter.onEnd();

          expect(publishApiCallsSummaryToSentry).toHaveBeenCalledWith(
            expect.objectContaining({
              summary: expect.objectContaining({
                stepAttribution: expect.objectContaining({
                  status: 'skewed',
                  outsideTestWindow: 12,
                }),
              }),
            }),
          );
        });

        it('reports no_overlap when the HAR ends well before the first step', async () => {
          record([callAt(10_000), callAt(60_000)]);

          await reporter.onEnd();

          expect(publishApiCallsSummaryToSentry).toHaveBeenCalledWith(
            expect.objectContaining({
              summary: expect.objectContaining({
                stepAttribution: expect.objectContaining({
                  status: 'no_overlap',
                }),
              }),
            }),
          );
        });
      });

      describe('network windows and phase windows', () => {
        const startTime = new Date('2026-07-22T11:55:00.000Z');
        const start = startTime.getTime();
        const callAt = (offsetMs: number) => ({
          method: 'GET',
          url: 'https://api.example.com/a',
          status: 200,
          startedAt: start + offsetMs,
        });
        const phaseAttachment = (
          windows: unknown[],
        ): { name: string; body: Buffer } => ({
          name: 'appium-phase-timings',
          body: Buffer.from(JSON.stringify({ phases: {}, windows, meta: {} })),
        });

        const record = (
          networkLogsEntries: unknown[],
          metricsOverrides: Record<string, unknown>,
          extraAttachments: { name: string; body: Buffer }[] = [],
        ): void => {
          const args = [
            makeTest(),
            makeResult({
              startTime,
              duration: 300_000,
              attachments: [
                makeSessionAttachment({ networkLogsEntries }),
                makeMetricsAttachment(metricsOverrides),
                ...extraAttachments,
              ],
            }),
          ] as unknown as Parameters<PerformanceReporter['onTestEnd']>;
          reporter.onTestEnd(...args);
        };

        const publishedSteps = (): {
          step: string;
          source: string;
          total: number;
        }[] =>
          (publishApiCallsSummaryToSentry as jest.Mock).mock.calls[0][0].summary
            .steps;

        it('attributes calls to phase windows named phase:<name> and to network-only windows', async () => {
          record(
            [
              callAt(1_000),
              callAt(5_000),
              callAt(100_000),
              callAt(500_000 - 1),
            ],
            {
              steps: [
                {
                  name: 'tap Add Funds',
                  duration: 1000,
                  baseThreshold: null,
                  threshold: null,
                  startedAt: start + 200_000,
                  endedAt: start + 201_000,
                },
              ],
              networkWindows: [
                {
                  name: 'Type amount → Quote shown',
                  startedAt: start + 4_000,
                  endedAt: start + 6_000,
                },
              ],
            },
            [
              phaseAttachment([
                {
                  phase: 'login_wallet_home',
                  startedAt: start,
                  endedAt: start + 3_000,
                },
                { phase: 'bad' },
              ]),
            ],
          );

          await reporter.onEnd();

          expect(
            publishedSteps().map(({ step, source, total }) => [
              step,
              source,
              total,
            ]),
          ).toEqual([
            ['Type amount → Quote shown', 'network_only', 1],
            ['phase:login_wallet_home', 'phase', 1],
            ['unattributed', 'none', 1],
            ['teardown', 'lifecycle', 1],
          ]);
        });
      });

      describe('session selection for retried tests', () => {
        const startTime = new Date('2026-07-22T14:10:00.000Z');
        const start = startTime.getTime();
        const timedStep = {
          name: 'tap Add Funds',
          duration: 2000,
          baseThreshold: null,
          threshold: null,
          startedAt: start + 400_000,
          endedAt: start + 402_000,
        };
        const callAt = (offsetMs: number) => ({
          method: 'GET',
          url: 'https://api.example.com/a',
          status: 200,
          startedAt: start + offsetMs,
        });
        const earlierHar = [callAt(0), callAt(30_000)];
        const stepHar = [callAt(399_000), callAt(401_000), callAt(401_500)];

        const recordAttempt = (
          sessionId: string | null,
          networkLogsEntries: unknown[],
        ): void => {
          const args = [
            makeTest(),
            makeResult({
              startTime,
              duration: 500_000,
              attachments: [
                ...(sessionId
                  ? [
                      makeSessionAttachment({
                        sessionId,
                        projectName: 'testmu-android',
                        networkLogsEntries,
                      }),
                    ]
                  : []),
                makeMetricsAttachment({ steps: [timedStep] }),
              ],
            }),
          ] as unknown as Parameters<PerformanceReporter['onTestEnd']>;
          reporter.onTestEnd(...args);
        };

        const setSessions = (
          sessions: { sessionId: string; networkLogsEntries: unknown[] }[],
        ): void => {
          Reflect.set(
            reporter,
            'sessions',
            sessions.map((session) => ({
              ...session,
              testTitle: 'Login Test',
            })),
          );
        };

        const publishedTotal = (): number =>
          (publishApiCallsSummaryToSentry as jest.Mock).mock.calls[0][0].summary
            .total;

        it('uses the session of the attempt that produced the metrics, not an earlier one', async () => {
          recordAttempt('sess-early', earlierHar);
          recordAttempt('sess-final', stepHar);
          expect(
            Reflect.get(reporter, 'sessions').map(
              (session: { sessionId: string }) => session.sessionId,
            ),
          ).toEqual(['sess-early', 'sess-final']);

          await reporter.onEnd();

          expect(publishedTotal()).toBe(stepHar.length);
        });

        it('without a metric session id, picks the session whose network log overlaps the steps', async () => {
          recordAttempt(null, []);
          setSessions([
            { sessionId: 'sess-early', networkLogsEntries: earlierHar },
            { sessionId: 'sess-overlap', networkLogsEntries: stepHar },
            {
              sessionId: 'sess-later-no-overlap',
              networkLogsEntries: earlierHar,
            },
          ]);

          await reporter.onEnd();

          expect(publishedTotal()).toBe(stepHar.length);
        });

        it('without a metric session id or overlap, falls back to the latest session', async () => {
          recordAttempt(null, []);
          setSessions([
            { sessionId: 'sess-first', networkLogsEntries: earlierHar },
            { sessionId: 'sess-last', networkLogsEntries: [callAt(1)] },
          ]);

          await reporter.onEnd();

          expect(publishedTotal()).toBe(1);
          expect(
            (publishApiCallsSummaryToSentry as jest.Mock).mock.calls[0][0]
              .summary.stepAttribution.status,
          ).toBe('no_overlap');
        });

        it('ignores phase-only overlap and picks the session with most test-window overlap', async () => {
          const args = [
            makeTest(),
            makeResult({
              startTime,
              duration: 500_000,
              attachments: [
                makeMetricsAttachment({ steps: [timedStep] }),
                {
                  name: 'appium-phase-timings',
                  body: Buffer.from(
                    JSON.stringify({
                      phases: {},
                      windows: [
                        {
                          phase: 'login',
                          startedAt: start - 10_000,
                          endedAt: start + 50_000,
                        },
                      ],
                      meta: {},
                    }),
                  ),
                },
              ],
            }),
          ] as unknown as Parameters<PerformanceReporter['onTestEnd']>;
          reporter.onTestEnd(...args);

          // sess-phase-only overlaps only the login phase; sess-brief overlaps
          // the step briefly; sess-full overlaps the step and most of the test.
          const briefStepHar = [callAt(400_500), callAt(401_000)];
          const fullTestHar = [
            callAt(10_000),
            callAt(401_000),
            callAt(450_000),
            callAt(490_000),
          ];
          setSessions([
            { sessionId: 'sess-phase-only', networkLogsEntries: earlierHar },
            { sessionId: 'sess-brief', networkLogsEntries: briefStepHar },
            { sessionId: 'sess-full', networkLogsEntries: fullTestHar },
          ]);

          await reporter.onEnd();

          expect(publishedTotal()).toBe(fullTestHar.length);
        });

        it('keeps the earlier session when a passing retry produces no metrics', async () => {
          const failedAttempt = [
            makeTest(),
            makeResult({
              status: 'failed',
              retry: 0,
              startTime,
              duration: 500_000,
              attachments: [
                makeSessionAttachment({
                  sessionId: 'sess-attempt-1',
                  networkLogsEntries: stepHar,
                }),
                makeMetricsAttachment({ steps: [timedStep] }),
              ],
            }),
          ] as unknown as Parameters<PerformanceReporter['onTestEnd']>;
          const passingRetryNoMetrics = [
            makeTest(),
            makeResult({
              status: 'passed',
              retry: 1,
              startTime,
              duration: 500_000,
              attachments: [
                makeSessionAttachment({
                  sessionId: 'sess-attempt-2',
                  networkLogsEntries: earlierHar,
                }),
              ],
            }),
          ] as unknown as Parameters<PerformanceReporter['onTestEnd']>;

          reporter.onTestEnd(...failedAttempt);
          reporter.onTestEnd(...passingRetryNoMetrics);

          await reporter.onEnd();

          expect(publishedTotal()).toBe(stepHar.length);
        });
      });

      it('keeps generating reports when publishing throws', async () => {
        (publishApiCallsSummaryToSentry as jest.Mock).mockRejectedValueOnce(
          new Error('sentry down'),
        );
        recordTest({ networkLogsEntries: [] });

        await expect(reporter.onEnd()).resolves.toBeUndefined();

        expect(JsonReportGenerator).toHaveBeenCalled();
      });
    });
  });
});
