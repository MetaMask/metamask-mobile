import type { TestInfo } from '@playwright/test';
import {
  MetricsOutput,
  PerformanceTracker,
} from '../../../reporters/PerformanceTracker';
import {
  getTestId,
  hasQualityGateFailure,
  markQualityGateFailure,
  QUALITY_GATE_RETRY_ABORTED_ANNOTATION,
  QualityGateRetryAbortedError,
  QualityGatesValidator,
} from '../../quality-gates';
import { getTeamInfoFromTags } from '../../utils/teams';
import { publishPerformanceScenarioToSentry } from '../../../reporters/providers/sentry/PerformanceSentryPublisher';
import type { TestLevelFixtures, WorkerLevelFixtures } from './types.ts';
import { createAppiumLogger } from '../../appiumLogger.ts';
import { createClaudeLocatorRecoveryProvider } from '../../ai-locator/ClaudeLocatorRecoveryProvider.ts';
import {
  configurePerformanceLocatorRecovery,
  setPerformanceSuiteActive,
} from '../../ai-locator/PerformanceLocatorRecovery.ts';
import { createClaudeInterruptionRecoveryProvider } from '../../ai-locator/ClaudeInterruptionRecoveryProvider.ts';
import {
  interruptingScreenGuard,
  isInterruptingScreenGuardEnabledByEnv,
} from '../../interrupting-screens/InterruptingScreenGuard.ts';

const logger = createAppiumLogger('performanceTracker');

function getSessionIdFromAnnotations(
  annotations?: { type: string; description?: string }[],
): string | null {
  return annotations?.find((a) => a.type === 'sessionId')?.description ?? null;
}

export const performanceTrackerFixture = {
  performanceTracker: async (
    { deviceProvider }: Pick<WorkerLevelFixtures, 'deviceProvider'>,
    use: (performanceTracker: PerformanceTracker) => Promise<void>,
    testInfo: TestInfo,
  ) => {
    const isSystemTestMode = process.env.SYSTEM_TEST_MODE === 'true';
    const testId = getTestId(testInfo);

    // Abort retry if previous attempt failed due to quality gates.
    // Quality gate failures should NOT be retried - the measurement was valid,
    // only the threshold was exceeded. We throw (not skip) so Playwright counts
    // all attempts as failed and reports the test as "failed" rather than "flaky".
    if (
      !isSystemTestMode &&
      testInfo.retry > 0 &&
      hasQualityGateFailure(testId)
    ) {
      testInfo.annotations.push({
        type: QUALITY_GATE_RETRY_ABORTED_ANNOTATION,
        description: testId,
      });
      throw new QualityGateRetryAbortedError(testInfo.title);
    }

    const performanceTracker = new PerformanceTracker();

    const testTags = testInfo.tags || [];
    const teamInfo = getTeamInfoFromTags(testTags);
    performanceTracker.setTeamInfo(teamInfo);

    logger.info(
      `Test assigned to team: ${teamInfo.teamName} (${teamInfo.teamId})`,
    );

    setPerformanceSuiteActive(true);
    const locatorRecovery = createClaudeLocatorRecoveryProvider();
    logger.info(
      `AI locator recovery ${locatorRecovery ? 'enabled' : 'disabled (needs AI_LOCATOR_RECOVERY_ENABLED=true and ANTHROPIC_API_KEY)'}`,
    );
    configurePerformanceLocatorRecovery(
      locatorRecovery
        ? {
            provider: locatorRecovery,
            onRecovered: (result) =>
              testInfo.attach('ai-locator-recovery', {
                body: JSON.stringify(result),
                contentType: 'application/json',
              }),
          }
        : undefined,
    );

    if (isInterruptingScreenGuardEnabledByEnv()) {
      const interruptionProvider = createClaudeInterruptionRecoveryProvider();
      logger.info(
        `Interrupting screen guard enabled (AI fallback ${interruptionProvider ? 'enabled' : 'disabled'})`,
      );
      interruptingScreenGuard.configure({
        aiProvider: interruptionProvider,
        onDismissed: (event) =>
          testInfo.attach(`interrupting-screen-dismissed-${event.screen}`, {
            body: JSON.stringify(event),
            contentType: 'application/json',
          }),
        onPageSource: (label, pageSource) =>
          testInfo.attach(`page-source-${label}`, {
            body: pageSource,
            contentType: 'application/xml',
          }),
      });
    } else {
      logger.info(
        'Interrupting screen guard disabled (INTERRUPTING_SCREEN_GUARD_ENABLED=false)',
      );
    }

    try {
      await use(performanceTracker);
    } finally {
      interruptingScreenGuard.configure(undefined);
      configurePerformanceLocatorRecovery(undefined);
      setPerformanceSuiteActive(false);
    }

    if (isSystemTestMode) {
      return;
    }

    logger.info('Post-test cleanup: attaching performance metrics');
    logger.debug(
      `Found ${performanceTracker.timers.length} timers in performance tracker`,
    );

    if (performanceTracker.timers.length === 0) {
      logger.warn('No timers found in performance tracker');
    }

    // Propagate cloud session creation time (infra overhead, not counted in total)
    if (deviceProvider.sessionCreationDurationMs !== undefined) {
      performanceTracker.setSessionCreationDuration(
        deviceProvider.sessionCreationDurationMs,
      );
    }

    const wallClockMs = Math.round(process.uptime() * 1000);
    const sessionCreationMs = deviceProvider.sessionCreationDurationMs;
    logger.info(
      `[Timing] Wall clock (script start → test end): ${wallClockMs}ms (${(wallClockMs / 1000).toFixed(2)}s)`,
    );
    if (sessionCreationMs !== undefined) {
      logger.info(
        `[Timing] Session creation: ${sessionCreationMs}ms (${(sessionCreationMs / 1000).toFixed(2)}s)`,
      );
    } else {
      logger.info('[Timing] Session creation: N/A (not recorded)');
    }

    let metrics: MetricsOutput | null = null;
    try {
      metrics = await performanceTracker.attachToTest(testInfo);
      logger.info(
        `Performance metrics attached: ${
          metrics.steps.length
        } steps, ${metrics.total.toFixed(2)}s total`,
      );
    } catch (error) {
      logger.error('Failed to attach performance metrics:', error);
    }

    const sessionId = getSessionIdFromAnnotations(testInfo.annotations);

    if (metrics) {
      const videoRecordingUrl =
        (await deviceProvider.getRecordingUrl?.(sessionId ?? '')) ?? null;

      try {
        const sentToSentry = await publishPerformanceScenarioToSentry({
          metrics,
          testTitle: testInfo.title,
          projectName: testInfo.project?.name ?? 'unknown',
          testFilePath: testInfo.file,
          videoRecordingUrl,
          tags: testTags,
          status: testInfo.status,
          retry: testInfo.retry,
          workerIndex: testInfo.workerIndex,
        });

        if (sentToSentry) {
          logger.info(`Scenario "${testInfo.title}" sent to Sentry`);
        }
      } catch (error) {
        logger.error(
          `Failed to publish scenario "${testInfo.title}" to Sentry:`,
          error,
        );
      }
    }

    logger.debug('Looking for session ID');

    // Attach before quality gates: a gate failure throws, and the reporter
    // needs session-data (with projectName) to fetch the recording.
    if (sessionId) {
      await testInfo.attach('session-data', {
        body: JSON.stringify({
          sessionId,
          testTitle: testInfo.title,
          testFilePath: testInfo.file || '',
          tags: testTags,
          projectName: testInfo.project.name,
          timestamp: new Date().toISOString(),
          team: teamInfo,
        }),
        contentType: 'application/json',
      });

      logger.info(`Session data stored: ${sessionId}`);
    } else {
      logger.warn('No session ID found - video URL cannot be retrieved');
    }

    const hasThresholds = performanceTracker.timers.some((t) =>
      t.hasThreshold(),
    );
    if (hasThresholds) {
      logger.info('Validating quality gates');
      try {
        QualityGatesValidator.assertThresholds(
          testInfo.title,
          performanceTracker.timers,
        );
        logger.info('Quality gates passed');
      } catch (error) {
        if (
          (error as Error & { isQualityGateError?: boolean }).isQualityGateError
        ) {
          markQualityGateFailure(testId);
          logger.warn(
            'Quality gates failed - retries will be skipped for this test',
          );
        }
        throw error;
      }
    }
  },
};
