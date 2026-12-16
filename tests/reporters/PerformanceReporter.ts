/* eslint-disable import-x/no-nodejs-modules */
import fs from 'fs';
import path from 'path';
import { createLogger } from '../framework/logger';
import { THRESHOLD_MARGIN_PERCENT } from '../framework/quality-gates/thresholdMargin';
import {
  QualityGatesValidator,
  QualityGatesReportFormatter,
  clearQualityGateFailures,
  isQualityGateRetryAbortedResult,
} from '../framework/quality-gates';
import { getTeamInfoFromTags } from '../framework/utils/teams';
import { DeviceInfoExtractor } from './utils/DeviceInfoExtractor';
import { TestMuAIEnricher } from './providers/testmu/TestMuAIEnricher';
import { HtmlReportGenerator } from './generators/HtmlReportGenerator';
import { CsvReportGenerator } from './generators/CsvReportGenerator';
import { JsonReportGenerator } from './generators/JsonReportGenerator';
import {
  publishApiCallsSummaryToSentry,
  publishPerformanceScenarioToSentry,
} from './providers/sentry/PerformanceSentryPublisher';
import {
  getTestWindow,
  networkLogOverlapMs,
  networkLogOverlapsSteps,
  summarizeApiCallsByStep,
} from './utils/attributeApiCallsToSteps';
import { PHASE_TIMINGS_ATTACHMENT_NAME } from '../framework/telemetry/PhaseTimer';
import type {
  MetricsEntry,
  NetworkWindow,
  SessionData,
  FailedTestsByTeam,
  TeamInfo,
  DeviceInfo,
  ReportData,
  ReportSummary,
  RetryInfo,
} from './types';

const logger = createLogger({ name: 'PerformanceReporter' });

/** Minimal shape of a Playwright TestCase for the fields we access. */
interface PlaywrightTestCase {
  title: string;
  tags?: string[];
  location?: { file?: string };
  parent?: { project?: { name?: string; use?: { device?: DeviceInfo } } };
  project?: { use?: { device?: DeviceInfo } };
  use?: { device?: DeviceInfo };
}

/** Minimal shape of a Playwright TestError for the fields we access. */
interface PlaywrightTestError {
  message?: string;
  stack?: string;
  name?: string;
  isQualityGateRetryAbort?: boolean;
}

/** Minimal shape of a Playwright TestResult for the fields we access. */
interface PlaywrightTestResult {
  status: string;
  duration: number;
  startTime?: Date;
  attachments: { name: string; body?: Buffer }[];
  annotations?: { type: string; description?: string }[];
  retry?: number;
  workerIndex?: number;
  error?: PlaywrightTestError;
  errors?: PlaywrightTestError[];
}

/** Real attempt window (runner clock) used to sanity-check HAR alignment. */
const getTestWindowFields = (
  result: PlaywrightTestResult,
): Pick<MetricsEntry, 'testStartedAt' | 'testEndedAt'> => {
  const startedAt = result.startTime?.getTime();
  return startedAt !== undefined && Number.isFinite(startedAt)
    ? { testStartedAt: startedAt, testEndedAt: startedAt + result.duration }
    : {};
};

/** Session of this attempt: the session-data attachment, else the annotation. */
const getAttemptSessionId = (
  result: PlaywrightTestResult,
): string | undefined => {
  const body = result.attachments
    .find((att) => att.name === 'session-data')
    ?.body?.toString();
  try {
    const fromAttachment = body ? JSON.parse(body).sessionId : undefined;
    if (typeof fromAttachment === 'string' && fromAttachment) {
      return fromAttachment;
    }
  } catch {
    // Unparseable attachment: fall back to the annotation below.
  }
  return result.annotations?.find((a) => a.type === 'sessionId')?.description;
};

/** Harness phase windows from `appium-phase-timings`, as `phase:<name>`. */
const getPhaseWindows = (result: PlaywrightTestResult): NetworkWindow[] => {
  const body = result.attachments
    .find((att) => att.name === PHASE_TIMINGS_ATTACHMENT_NAME)
    ?.body?.toString();
  if (!body) {
    return [];
  }
  try {
    const { windows } = JSON.parse(body) as {
      windows?: { phase?: string; startedAt?: number; endedAt?: number }[];
    };
    return (windows ?? []).flatMap(({ phase, startedAt, endedAt }) =>
      phase &&
      typeof startedAt === 'number' &&
      typeof endedAt === 'number' &&
      Number.isFinite(startedAt) &&
      Number.isFinite(endedAt)
        ? [{ name: `phase:${phase}`, startedAt, endedAt }]
        : [],
    );
  } catch {
    return [];
  }
};

const isTestFailureStatus = (status: string): boolean =>
  status === 'failed' || status === 'timedOut' || status === 'interrupted';

export const SESSION_CREATION_FAILED = 'session_creation_failed';

// Built from the char code: a literal ESC in a regex trips no-control-regex.
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const MAX_FAILURE_MESSAGE_LENGTH = 300;

/** First line of the Playwright error, without ANSI colors or the `Error:` prefix. */
export const summarizeFailureMessage = (
  result: PlaywrightTestResult,
): string | null => {
  const raw = result.error?.message ?? result.errors?.[0]?.message;
  if (!raw) {
    return null;
  }
  const firstLine = raw
    .replace(ANSI_ESCAPE, '')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) {
    return null;
  }
  return firstLine
    .replace(/^Error:\s*/, '')
    .slice(0, MAX_FAILURE_MESSAGE_LENGTH);
};

const hasSessionId = (result: PlaywrightTestResult): boolean => {
  const sessionId = result.annotations?.find(
    (a) => a.type === 'sessionId',
  )?.description;
  return Boolean(sessionId) && sessionId !== 'no-session';
};

/**
 * Status matching what the fixture sends: timedOut is a distinct Sentry
 * status and must not be collapsed to 'failed'.
 */
const getSentryTestStatus = (
  metric: MetricsEntry,
): 'passed' | 'timedOut' | 'failed' => {
  if (!metric.testFailed) {
    return 'passed';
  }
  return metric.failureReason === 'timedOut' ? 'timedOut' : 'failed';
};

/** Anchors a Sentry transaction to the actual test end time, not report time. */
const getSentryTestEndTimestamp = (metric: MetricsEntry): number | undefined =>
  metric.timestamp ? new Date(metric.timestamp).getTime() / 1000 : undefined;

/**
 * Main Playwright reporter for performance test runs.
 * Replaces the old custom-reporter.js with clean separation of concerns.
 */
class PerformanceReporter {
  private metrics: MetricsEntry[];
  private sessions: SessionData[];
  private processedTests: Set<string>;
  private qualityGatesValidator: QualityGatesValidator;
  private qualityGatesReportFormatter: QualityGatesReportFormatter;
  private failedTestsByTeam: FailedTestsByTeam;

  constructor() {
    this.metrics = [];
    this.sessions = [];
    this.processedTests = new Set();
    this.qualityGatesValidator = new QualityGatesValidator();
    this.qualityGatesReportFormatter = new QualityGatesReportFormatter();
    this.failedTestsByTeam = {};
  }

  onBegin(): void {
    logger.info(
      'Test suite starting: Clearing quality gate failures from previous runs...',
    );
    clearQualityGateFailures();
  }

  onTestEnd(test: PlaywrightTestCase, result: PlaywrightTestResult): void {
    const projectName: string = test?.parent?.project?.name || 'unknown';
    const testId = `${test.title}-${projectName}`;

    if (this.processedTests.has(testId)) {
      if (result.status === 'passed') {
        this.replaceWithPassingRetry(test, result, projectName);
      } else {
        this.replaceWithFailedRetry(test, result, projectName);
      }
      return;
    }
    this.processedTests.add(testId);

    this.processAttempt(test, result, projectName);
  }

  private processAttempt(
    test: PlaywrightTestCase,
    result: PlaywrightTestResult,
    projectName: string,
  ): void {
    // Get team info from test tags
    let testTags: string[] = test.tags || [];
    if (!Array.isArray(testTags)) {
      testTags = [];
    }

    const testFilePath: string = test?.location?.file || '';
    const teamInfo: TeamInfo = getTeamInfoFromTags(testTags) as TeamInfo;

    logger.info(`Processing test: ${test.title} (${result.status})`);
    logger.info(`Team: ${teamInfo.teamName} (${teamInfo.teamId})`);
    logger.info(
      `Tags: ${testTags.length > 0 ? testTags.join(', ') : 'none (using default team)'}`,
    );

    this.processSessionData(test, result, testFilePath, teamInfo, projectName);
    this.trackFailedTest(
      test,
      result,
      testFilePath,
      teamInfo,
      testTags,
      projectName,
    );
    this.processMetrics(
      test,
      result,
      testFilePath,
      teamInfo,
      testTags,
      projectName,
    );
  }

  async onEnd(): Promise<void> {
    logger.info(`Generating reports for ${this.metrics.length} tests`);

    const summary = this.calculateSummary();
    const isTestMuRun = this.detectTestMuRun();

    if (this.sessions.length > 0 && isTestMuRun) {
      await this.enrichSessionsWithTestMuData();
    }

    // Clean up leftover environment variables
    // Avoid direct process.env property access here: Babel's environment
    // inlining plugin rewrites unset variables to `undefined`, which would
    // produce the invalid syntax `delete undefined`.
    Reflect.deleteProperty(process.env, 'TEMP_SESSION_ID');
    Reflect.deleteProperty(process.env, 'TEMP_TEST_TITLE');
    Reflect.deleteProperty(process.env, 'TEMP_PROJECT_NAME');

    // If we have no metrics, nothing to report
    if (this.metrics.length === 0) {
      logger.info('No metrics found');
      return;
    }

    await this.generateReports(summary);
  }

  // --- Private helpers ---

  private processSessionData(
    test: PlaywrightTestCase,
    result: PlaywrightTestResult,
    testFilePath: string,
    teamInfo: TeamInfo,
    projectName: string,
  ): void {
    const sessionAttachment = result.attachments.find(
      (att) => att.name === 'session-data',
    );

    if (sessionAttachment?.body) {
      try {
        const sessionData = JSON.parse(sessionAttachment.body.toString());
        this.sessions.push({
          ...sessionData,
          testStatus: result.status,
          testDuration: result.duration,
          team: sessionData.team || teamInfo,
        });
        logger.info(
          `[Pipeline] Session from attachment: sessionId=${sessionData.sessionId}, projectName=${sessionData.projectName ?? 'undefined'}, testTitle=${sessionData.testTitle}`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error(`Error parsing session data: ${message}`);
      }
    }

    // Fallback: Try to capture session ID from test result annotations
    if (result.annotations) {
      const sessionIdAnnotation = result.annotations.find(
        (annotation) => annotation.type === 'sessionId',
      );
      if (sessionIdAnnotation?.description) {
        const sessionId: string = sessionIdAnnotation.description;

        // Only add if we didn't already capture it from attachments
        if (!this.sessions.find((s) => s.sessionId === sessionId)) {
          this.sessions.push({
            sessionId,
            testTitle: test.title,
            testFilePath,
            projectName,
            testStatus: result.status,
            testDuration: result.duration,
            timestamp: new Date().toISOString(),
            team: teamInfo,
          });
          logger.info(
            `[Pipeline] Session from annotations: sessionId=${sessionId}, projectName=${projectName}, testTitle=${test.title}`,
          );
        }
      }
    }
  }

  private trackFailedTest(
    test: PlaywrightTestCase,
    result: PlaywrightTestResult,
    testFilePath: string,
    teamInfo: TeamInfo,
    testTags: string[],
    projectName: string,
  ): void {
    const isActualFailure = isTestFailureStatus(result.status);
    if (!isActualFailure) return;

    const teamId = teamInfo.teamId;
    const sessionIdFromAnnotation = result.annotations?.find(
      (a) => a.type === 'sessionId',
    )?.description;

    if (!this.failedTestsByTeam[teamId]) {
      this.failedTestsByTeam[teamId] = {
        team: teamInfo,
        tests: [],
      };
    }
    this.failedTestsByTeam[teamId].tests.push({
      testName: test.title,
      testFilePath,
      tags: testTags,
      status: result.status,
      duration: result.duration,
      projectName,
      sessionId: sessionIdFromAnnotation || null,
      qualityGates: null,
      failureReason: null,
      failureMessage: summarizeFailureMessage(result),
    });
  }

  private processMetrics(
    test: PlaywrightTestCase,
    result: PlaywrightTestResult,
    testFilePath: string,
    teamInfo: TeamInfo,
    testTags: string[],
    projectName: string,
  ): void {
    const metricsAttachment = result.attachments.find((att) =>
      att.name?.includes('performance-metrics'),
    );

    if (metricsAttachment?.body) {
      try {
        const metrics = JSON.parse(metricsAttachment.body.toString());

        const isFallbackMetrics =
          metricsAttachment.name.includes('fallback') ||
          metrics.message ===
            'Performance metrics could not be properly attached';

        logger.info(
          `Processing metrics for: ${test.title} ${isFallbackMetrics ? '(fallback)' : ''}`,
        );

        const metricsEntry: MetricsEntry = {
          testName: test.title,
          testFilePath,
          tags: testTags,
          ...metrics,
          projectName,
          retry: result.retry ?? 0,
          workerIndex: result.workerIndex ?? 0,
          ...getTestWindowFields(result),
        };
        const phaseWindows = getPhaseWindows(result);
        if (phaseWindows.length > 0) {
          metricsEntry.phaseWindows = phaseWindows;
        }
        const attemptSessionId = getAttemptSessionId(result);
        if (attemptSessionId) {
          metricsEntry.sessionId = attemptSessionId;
        }

        // Mark actual failures
        if (isTestFailureStatus(result.status)) {
          metricsEntry.testFailed = true;
          metricsEntry.failureReason = result.status;
          metricsEntry.failureMessage = summarizeFailureMessage(result);
        }

        // Ensure consistent device info
        const deviceInfo: DeviceInfo = DeviceInfoExtractor.extract(test);
        metricsEntry.device = deviceInfo;

        // Ensure team info is included
        if (!metricsEntry.team) {
          metricsEntry.team = teamInfo;
        }

        if (!metricsEntry.steps || metricsEntry.steps.length === 0) {
          metricsEntry.testFailed = true;
          metricsEntry.failureReason = 'no_performance_metrics';
          metricsEntry.failureMessage = summarizeFailureMessage(result);

          const teamId = teamInfo.teamId;
          if (!this.failedTestsByTeam[teamId]) {
            this.failedTestsByTeam[teamId] = { team: teamInfo, tests: [] };
          }
          const alreadyTracked = this.failedTestsByTeam[teamId].tests.find(
            (t) => t.testName === test.title && t.projectName === projectName,
          );
          if (!alreadyTracked) {
            this.failedTestsByTeam[teamId].tests.push({
              testName: test.title,
              testFilePath,
              tags: testTags,
              status: 'failed',
              duration: result.duration,
              projectName,
              sessionId:
                result.annotations?.find((a) => a.type === 'sessionId')
                  ?.description ?? null,
              qualityGates: null,
              failureReason: 'no_performance_metrics',
              failureMessage: summarizeFailureMessage(result),
            });
          }
        }

        // For fallback metrics, ensure proper structure
        if (isFallbackMetrics) {
          if (!metricsEntry.total && metricsEntry.testDuration) {
            metricsEntry.total = metricsEntry.testDuration / 1000;
          }
          if (!metricsEntry.steps) {
            metricsEntry.steps = [];
          }
        }

        // Validate quality gates
        if (metricsEntry.steps && metricsEntry.steps.length > 0) {
          const qualityGatesResult = this.qualityGatesValidator.validateMetrics(
            test.title,
            metricsEntry.steps,
            metricsEntry.total || 0,
            metricsEntry.totalThreshold || null,
          );
          metricsEntry.qualityGates = qualityGatesResult;

          if (qualityGatesResult.hasThresholds) {
            logger.info(
              this.qualityGatesReportFormatter.formatConsoleReport(
                qualityGatesResult,
                metricsEntry.sessionCreationDurationMs,
              ),
            );
          }

          // Quality gates exceeded → always mark the test as failed in the
          // report, regardless of what Playwright reports as result.status
          // (fixture teardown errors can surface as 'interrupted' in some
          // Playwright versions instead of 'failed').
          if (qualityGatesResult.hasThresholds && !qualityGatesResult.passed) {
            metricsEntry.testFailed = true;
            metricsEntry.failureReason = 'quality_gates_exceeded';
            metricsEntry.failureMessage = null;

            // Ensure the test is tracked in failedTestsByTeam even when
            // trackFailedTest() was skipped because result.status was not
            // 'failed' or 'timedOut'.
            const teamId = teamInfo.teamId;
            if (!this.failedTestsByTeam[teamId]) {
              this.failedTestsByTeam[teamId] = { team: teamInfo, tests: [] };
            }
            const alreadyTracked = this.failedTestsByTeam[teamId].tests.find(
              (t) => t.testName === test.title && t.projectName === projectName,
            );
            if (!alreadyTracked) {
              const sessionIdFromAnnotation =
                result.annotations?.find((a) => a.type === 'sessionId')
                  ?.description ?? null;
              this.failedTestsByTeam[teamId].tests.push({
                testName: test.title,
                testFilePath,
                tags: testTags,
                status: 'failed',
                duration: result.duration,
                projectName,
                sessionId: sessionIdFromAnnotation,
                qualityGates: qualityGatesResult,
                failureReason: 'quality_gates_exceeded',
                failureMessage: null,
              });
            }
          }

          // Update existing failed test entry with quality gates details
          if (metricsEntry.testFailed) {
            const updates: Record<string, unknown> = {
              qualityGates: qualityGatesResult,
            };
            if (
              qualityGatesResult.hasThresholds &&
              !qualityGatesResult.passed
            ) {
              updates.failureReason = 'quality_gates_exceeded';
              updates.failureMessage = null;
              updates.qualityGatesViolations = qualityGatesResult.violations;
            } else {
              updates.failureReason =
                metricsEntry.failureReason || 'test_error';
            }
            this.updateFailedTestEntry(
              teamInfo.teamId,
              test.title,
              projectName,
              updates,
            );
          }
        }

        this.metrics.push(metricsEntry);
      } catch (error) {
        logger.error(`Error processing metrics: ${error}`);
      }
    } else if (isTestFailureStatus(result.status)) {
      // For actual failed tests without metrics, create a basic entry
      logger.warn('Test failed without metrics, creating basic entry');

      const deviceInfo: DeviceInfo = DeviceInfoExtractor.extract(test);
      // No metrics and no session id: the driver fixture never got a session.
      const failureReason = hasSessionId(result)
        ? result.status
        : SESSION_CREATION_FAILED;
      const failureMessage = summarizeFailureMessage(result);
      const isRetryAbort = isQualityGateRetryAbortedResult(result);

      const basicEntry: MetricsEntry = {
        testName: test.title,
        testFilePath,
        tags: testTags,
        projectName,
        retry: result.retry ?? 0,
        workerIndex: result.workerIndex ?? 0,
        total: result.duration / 1000,
        device: deviceInfo,
        steps: [],
        testFailed: true,
        failureReason,
        failureMessage,
        ...(isRetryAbort ? { qualityGateRetryAborted: true } : {}),
        note: 'Test failed - no performance metrics collected',
        team: teamInfo,
      };

      this.metrics.push(basicEntry);

      this.updateFailedTestEntry(teamInfo.teamId, test.title, projectName, {
        failureReason,
        failureMessage,
        ...(isRetryAbort ? { qualityGateRetryAborted: true } : {}),
      });
    }
  }

  private updateFailedTestEntry(
    teamId: string,
    testTitle: string,
    projectName: string,
    updates: Record<string, unknown>,
  ): void {
    if (!this.failedTestsByTeam[teamId]) return;

    const failedTest = this.failedTestsByTeam[teamId].tests.find(
      (t) => t.testName === testTitle && t.projectName === projectName,
    );
    if (failedTest) {
      Object.assign(failedTest, updates);
    }
  }

  private calculateSummary(): ReportSummary {
    return {
      totalTests: this.metrics.length,
      passedTests: this.metrics.filter((m) => !m.testFailed).length,
      failedTests: this.metrics.filter((m) => m.testFailed).length,
      testsWithSteps: this.metrics.filter((m) => m.steps && m.steps.length > 0)
        .length,
      testsWithFallbackData: this.metrics.filter(
        (m) =>
          m.note &&
          (m.note.includes('failed') ||
            m.note.includes('no performance metrics')),
      ).length,
    };
  }

  private detectTestMuRun(): boolean {
    return this.sessions.some((session) =>
      (session.projectName ?? '').toLowerCase().includes('testmu'),
    );
  }

  private async enrichSessionsWithTestMuData(): Promise<void> {
    logger.info(
      `Fetching TestMu AI video URLs and app metrics for ${this.sessions.length} sessions`,
    );

    const enricher = new TestMuAIEnricher();

    for (const session of this.sessions) {
      if (!enricher.canHandle(session.projectName ?? '')) {
        continue;
      }
      try {
        await enricher.enrichSession(session);
      } catch (error) {
        logger.error(`Error enriching TestMu session for ${session.testTitle}`);
      }
    }
  }

  private async generateReports(summary: ReportSummary): Promise<void> {
    const testName = (this.metrics[0]?.testName ?? 'Unknown')
      .replace(/[^a-zA-Z0-9]/g, '_')
      .substring(0, 30);
    const providerSuffix =
      this.metrics[0]?.device?.provider === 'testmu' ? '-testmu' : '';
    const timestamp = new Date()
      .toISOString()
      .replace(/:/g, '-')
      .replace(/\./g, '-');

    try {
      // Ensure reports directory exists
      const reportsDir = path.join(__dirname, 'reports');
      if (!fs.existsSync(reportsDir)) {
        fs.mkdirSync(reportsDir, { recursive: true });
      }

      // Merge session data into metrics (video URLs, profiling, network logs)
      const metricsWithSession = this.mergeSessionDataIntoMetrics();

      // Publish profiling data (FPS, CPU, memory) to Sentry for enriched metrics
      await this.publishProfilingDataToSentry(metricsWithSession);

      // Publish per-scenario request counts (only available after enrichment)
      await this.publishApiCallsSummaryToSentry(metricsWithSession);

      const reportData: ReportData = {
        metrics: metricsWithSession,
        sessions: this.sessions,
        failedTestsByTeam: this.failedTestsByTeam,
        summary,
      };

      // Generate HTML report
      logger.debug('Metrics are:', this.metrics);
      const htmlGenerator = new HtmlReportGenerator();
      const html = htmlGenerator.generate(reportData);
      const reportPath = path.join(
        reportsDir,
        `performance-report-${testName}${providerSuffix}-${timestamp}.html`,
      );
      fs.writeFileSync(reportPath, html);
      logger.info(`Performance report generated: ${reportPath}`);

      // Generate CSV report
      const csvGenerator = new CsvReportGenerator();
      const csv = csvGenerator.generate(reportData);
      const csvPath = path.join(
        reportsDir,
        `performance-report-${testName}${providerSuffix}-${timestamp}.csv`,
      );
      fs.writeFileSync(csvPath, csv);
      logger.info(`Performance CSV report saved: ${csvPath}`);

      // Generate JSON reports (device-specific + failed-tests-by-team)
      const jsonGenerator = new JsonReportGenerator();
      jsonGenerator.generate(reportData, reportsDir);
    } catch (error) {
      logger.error(`Error generating performance report: ${error}`);
    }

    // Final summary: where to find reports
    const reportsDir = path.join(__dirname, 'reports');
    const reportsDirAbs = path.resolve(reportsDir);
    logger.info(`Reports saved in: ${reportsDirAbs}`);
    if (fs.existsSync(reportsDir)) {
      const files = fs.readdirSync(reportsDir);
      if (files.length > 0) {
        logger.info(
          `   Files: ${files.slice(0, 15).join(', ')}${files.length > 15 ? ` (+${files.length - 15} more)` : ''}`,
        );
      }
    }
  }

  private async publishProfilingDataToSentry(
    metrics: MetricsEntry[],
  ): Promise<void> {
    for (const metric of metrics) {
      // Skip if no profiling data or if enrichment produced an error object
      // (an enricher sets profilingSummary to { error: '...' } on failure)
      if (!metric.profilingSummary || metric.profilingSummary.error) continue;

      const testStatus = getSentryTestStatus(metric);
      const testEndTimestamp = getSentryTestEndTimestamp(metric);

      try {
        const sent = await publishPerformanceScenarioToSentry({
          metrics: {
            steps: metric.steps || [],
            timestamp: metric.timestamp || new Date().toISOString(),
            thresholdMarginPercent:
              metric.thresholdMarginPercent ?? THRESHOLD_MARGIN_PERCENT,
            team: metric.team ?? null,
            total: metric.total || 0,
            totalThreshold: metric.totalThreshold ?? null,
            hasThresholds: metric.hasThresholds ?? false,
            totalValidation: metric.totalValidation ?? null,
            device: metric.device,
            ...(metric.sessionCreationDurationMs !== undefined && {
              sessionCreationDurationMs: metric.sessionCreationDurationMs,
            }),
          },
          testTitle: metric.testName,
          projectName: metric.projectName || 'unknown',
          testFilePath: metric.testFilePath,
          tags: metric.tags || [],
          status: testStatus,
          videoRecordingUrl: metric.videoURL ?? null,
          profilingSummary: metric.profilingSummary,
          testEndTimestamp,
        });

        if (sent) {
          logger.info(`Profiling data for "${metric.testName}" sent to Sentry`);
        }
      } catch (error) {
        logger.error(
          `Failed to publish profiling data to Sentry for "${metric.testName}": ${error}`,
        );
      }
    }
  }

  private async publishApiCallsSummaryToSentry(
    metrics: MetricsEntry[],
  ): Promise<void> {
    for (const metric of metrics) {
      const summary = summarizeApiCallsByStep(metric);
      if (!summary) continue;

      if (
        summary.status === 'captured' &&
        (summary.stepAttribution?.status === 'skewed' ||
          summary.stepAttribution?.status === 'no_overlap')
      ) {
        logger.warn(
          `API step attribution is ${summary.stepAttribution.status} for "${metric.testName}": ${summary.stepAttribution.reason}. HAR (TestMu) and test-runner clocks may differ.`,
        );
      }

      try {
        const sent = await publishApiCallsSummaryToSentry({
          summary,
          metrics: {
            device: metric.device,
            team: metric.team ?? null,
            total: metric.total ?? 0,
          },
          testTitle: metric.testName,
          projectName: metric.projectName ?? 'unknown',
          testFilePath: metric.testFilePath,
          tags: metric.tags ?? [],
          status: getSentryTestStatus(metric),
          retry: metric.retry ?? 0,
          workerIndex: metric.workerIndex ?? 0,
          videoRecordingUrl: metric.videoURL ?? null,
          testEndTimestamp: getSentryTestEndTimestamp(metric),
        });

        if (sent) {
          logger.info(
            `API calls summary for "${metric.testName}" sent to Sentry`,
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error(
          `Failed to publish API calls summary to Sentry for "${metric.testName}": ${message}`,
        );
      }
    }
  }

  /**
   * Retried tests leave one session per attempt. Prefer the session of the
   * attempt that produced the metrics; otherwise, among the test's sessions,
   * match overlap against `steps` and `networkWindows` (not broad phase
   * windows). When several overlap, pick the one with the most overlap with
   * the test window, else fall back to the latest session.
   */
  private findSessionForMetric(metric: MetricsEntry): SessionData | undefined {
    const byId = metric.sessionId
      ? this.sessions.find((session) => session.sessionId === metric.sessionId)
      : undefined;
    if (byId) {
      return byId;
    }
    const sameTest = this.sessions.filter(
      (session) => session.testTitle === metric.testName,
    );
    if (sameTest.length <= 1) {
      return sameTest[0];
    }
    const specificWindows = [
      ...(metric.steps ?? []),
      ...(metric.networkWindows ?? []),
    ];
    const overlapping = sameTest.filter((session) =>
      networkLogOverlapsSteps(session.networkLogsEntries, specificWindows),
    );
    if (overlapping.length === 0) {
      return sameTest[sameTest.length - 1];
    }
    if (overlapping.length === 1) {
      return overlapping[0];
    }
    const testWindow = getTestWindow(metric);
    if (!testWindow) {
      return overlapping[overlapping.length - 1];
    }
    let best = overlapping[0];
    let bestOverlap = networkLogOverlapMs(best.networkLogsEntries, testWindow);
    for (let i = 1; i < overlapping.length; i++) {
      const candidate = overlapping[i];
      const overlap = networkLogOverlapMs(
        candidate.networkLogsEntries,
        testWindow,
      );
      if (overlap >= bestOverlap) {
        best = candidate;
        bestOverlap = overlap;
      }
    }
    return best;
  }

  private mergeSessionDataIntoMetrics(): MetricsEntry[] {
    return this.metrics.map((metric) => {
      const matchingSession = this.findSessionForMetric(metric);
      const apiCalls =
        matchingSession?.networkLogsEntries != null
          ? matchingSession.networkLogsEntries
          : null;
      const apiCallsError = matchingSession?.networkLogsError || null;
      logger.debug(
        `[Pipeline] Metric "${metric.testName}": matchingSession=${!!matchingSession}, apiCalls=${Array.isArray(apiCalls) ? apiCalls.length : apiCalls}, apiCallsError=${apiCallsError ?? 'null'}`,
      );

      const deviceInfo = matchingSession?.deviceInfo || metric.device;

      const rawNetworkHar = matchingSession?.rawNetworkHar ?? null;

      return {
        ...metric,
        device: deviceInfo,
        videoURL: matchingSession?.videoURL || null,
        sessionId: matchingSession?.sessionId || null,
        profilingData: matchingSession?.profilingData || null,
        profilingSummary: matchingSession?.profilingSummary || null,
        apiCalls,
        apiCallsError,
        rawNetworkHar,
      };
    });
  }

  /**
   * A retry passed after a failed first attempt. Drop the failed attempt's
   * entry (it has no session, video or steps when the session never started)
   * and record the passing attempt instead, keeping why the first one failed.
   */
  private replaceWithPassingRetry(
    test: PlaywrightTestCase,
    result: PlaywrightTestResult,
    projectName: string,
  ): void {
    logger.info(
      `Test passed on retry, replacing failed attempt: ${test.title} (${projectName})`,
    );

    const isSameTest = (m: { testName: string; projectName?: string }) =>
      m.testName === test.title && m.projectName === projectName;
    const previous = this.metrics.find(isSameTest);
    const previousSession = previous?.sessionId
      ? this.sessions.find((s) => s.sessionId === previous.sessionId)
      : undefined;
    const retryInfo: RetryInfo = {
      attempts: (result.retry ?? 1) + 1,
      firstFailureReason:
        previous?.retryInfo?.firstFailureReason ??
        previous?.failureReason ??
        null,
      firstFailureMessage:
        previous?.retryInfo?.firstFailureMessage ??
        previous?.failureMessage ??
        null,
      firstFailureDurationSec:
        previous?.retryInfo?.firstFailureDurationSec ?? previous?.total ?? null,
    };

    this.metrics = this.metrics.filter((m) => !isSameTest(m));
    this.sessions = this.sessions.filter(
      (s) =>
        !(
          s.testTitle === test.title &&
          (s.projectName === projectName || !s.projectName)
        ),
    );

    const teamId = (
      getTeamInfoFromTags(Array.isArray(test.tags) ? test.tags : []) as TeamInfo
    ).teamId;
    if (this.failedTestsByTeam[teamId]) {
      this.failedTestsByTeam[teamId].tests = this.failedTestsByTeam[
        teamId
      ].tests.filter(
        (t) => !(t.testName === test.title && t.projectName === projectName),
      );
      if (this.failedTestsByTeam[teamId].tests.length === 0) {
        delete this.failedTestsByTeam[teamId];
      }
    }

    this.processAttempt(test, result, projectName);

    const current = this.metrics.find(isSameTest);
    if (current) {
      current.testFailed = current.testFailed ?? false;
      current.failureReason = current.testFailed ? current.failureReason : null;
      current.retryInfo = retryInfo;
    } else if (previous) {
      // The passing attempt produced no metrics; keep the old entry as passed,
      // along with its matching session so HAR attribution stays aligned.
      this.metrics.push({
        ...previous,
        testFailed: false,
        failureReason: null,
        retryInfo,
      });
      if (
        previousSession &&
        !this.sessions.some((s) => s.sessionId === previousSession.sessionId)
      ) {
        this.sessions.push(previousSession);
      }
    }
  }

  /**
   * A retry also failed after a failed earlier attempt. Replace the earlier
   * attempt's failure with the latest attempt's failure so reports and Slack
   * surface the last failing attempt's reason, while keeping the first failure
   * in `retryInfo`.
   *
   * Exception: when the retry only failed because the quality-gate guard
   * aborted retries after an earlier quality-gate failure, keep the earlier
   * measuring attempt (its violations, session, and video) and only update
   * `retryInfo`.
   */
  private replaceWithFailedRetry(
    test: PlaywrightTestCase,
    result: PlaywrightTestResult,
    projectName: string,
  ): void {
    const isSameTest = (m: { testName: string; projectName?: string }) =>
      m.testName === test.title && m.projectName === projectName;
    const previous = this.metrics.find(isSameTest);
    const retryInfo: RetryInfo = {
      attempts: (result.retry ?? 1) + 1,
      firstFailureReason:
        previous?.retryInfo?.firstFailureReason ??
        previous?.failureReason ??
        null,
      firstFailureMessage:
        previous?.retryInfo?.firstFailureMessage ??
        previous?.failureMessage ??
        null,
      firstFailureDurationSec:
        previous?.retryInfo?.firstFailureDurationSec ?? previous?.total ?? null,
    };

    if (previous && isQualityGateRetryAbortedResult(result)) {
      logger.info(
        `Retry aborted by quality-gate guard, preserving earlier failed attempt: ${test.title} (${projectName})`,
      );
      previous.retryInfo = retryInfo;
      return;
    }

    logger.info(
      `Test failed on retry, replacing earlier failed attempt: ${test.title} (${projectName})`,
    );

    this.metrics = this.metrics.filter((m) => !isSameTest(m));
    this.sessions = this.sessions.filter(
      (s) =>
        !(
          s.testTitle === test.title &&
          (s.projectName === projectName || !s.projectName)
        ),
    );

    const teamId = (
      getTeamInfoFromTags(Array.isArray(test.tags) ? test.tags : []) as TeamInfo
    ).teamId;
    if (this.failedTestsByTeam[teamId]) {
      this.failedTestsByTeam[teamId].tests = this.failedTestsByTeam[
        teamId
      ].tests.filter(
        (t) => !(t.testName === test.title && t.projectName === projectName),
      );
      if (this.failedTestsByTeam[teamId].tests.length === 0) {
        delete this.failedTestsByTeam[teamId];
      }
    }

    this.processAttempt(test, result, projectName);

    const current = this.metrics.find(isSameTest);
    if (current) {
      current.retryInfo = retryInfo;
    } else if (previous) {
      // The failing retry produced no metrics entry (e.g. corrupt attachment or
      // non-failure non-passed status); preserve the test entry with the latest
      // failure metadata and retryInfo.
      this.metrics.push({
        ...previous,
        testFailed: true,
        failureReason: hasSessionId(result)
          ? result.status
          : SESSION_CREATION_FAILED,
        failureMessage: summarizeFailureMessage(result),
        qualityGates: undefined,
        retryInfo,
      });
    }
  }
}

export default PerformanceReporter;
