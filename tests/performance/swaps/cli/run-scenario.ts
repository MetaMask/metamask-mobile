/* eslint-disable import-x/no-nodejs-modules */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LoginViewSelectors } from '../../../../app/components/Views/Login/LoginView.testIds';
import { SwapsPerformanceArtifact } from '../analysis/artifact';
import { formatArtifactMarkdown } from '../analysis/markdown-report';
import { summarizeCapture } from '../analysis/summarize';
import {
  buildDrainDiagnosticsExpression,
  buildInstallDiagnosticsExpression,
  buildMarkerExpression,
  extractCdpEvaluationValue,
  parseRuntimeCapture,
  RuntimeCapture,
} from '../capture/hermes-collector';
import { getInstrumentationStatus } from '../capture/source-instrumentation';
import { resolveScenario } from '../scenarios/registry';
import {
  ScenarioContext,
  ScenarioPhase,
  ScenarioPreconditionState,
} from '../scenarios/types';
import { resolveArtifactOutputPaths } from './artifact-paths';
import {
  appendAppStateRestorationFailure,
  buildMmSessionProbeArgs,
  extractInteractionText,
  findVisibleTestId,
  formatMmSessionSetupCommand,
  getScreenBounds,
  isCenterInside,
  parseMetroPort,
  stopDiagnosticsThenRestoreAppState,
} from './runner-support';

const LOG_PREFIX = '[SWAPS_PERF_ANALYSIS]';
const COMMAND_TIMEOUT_MS = 60_000;
// Maximum timeout accepted by the mm CLI.
const MM_COMMAND_TIMEOUT_MS = 30_000;
const SCREEN_POLL_INTERVAL_MS = 350;
const OUTPUT_DIRECTORY = resolve(
  process.cwd(),
  'test-reports/swaps-performance',
);

interface CommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

async function delay(durationMs: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, durationMs));
}

function log(message: string): void {
  process.stdout.write(`${LOG_PREFIX} ${message}\n`);
}

function sanitizeFailure(message: string): string {
  return message
    .replace(/https?:\/\/\S+/gu, '[url]')
    .replace(/0x[0-9a-f]{16,}/giu, '[hex]')
    .slice(0, 500);
}

function runYarn(args: string[], allowFailure = false): CommandResult {
  const result = spawnSync('yarn', args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: COMMAND_TIMEOUT_MS,
  });
  const stdout = result.stdout?.trim() ?? '';
  const stderr = result.stderr?.trim() ?? '';
  const ok = result.status === 0 && result.error === undefined;

  if (!ok && !allowFailure) {
    const detail =
      stderr !== '' ? stderr : (result.error?.message ?? 'command failed');
    throw new Error(`yarn ${args[0]} failed: ${sanitizeFailure(detail)}`);
  }

  return { ok, stdout, stderr };
}

function parseCommandOutput(output: string): unknown {
  if (!output) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(output);
    return parsed;
  } catch {
    return output;
  }
}

function runMm(args: string[], allowFailure = false): unknown {
  const result = runYarn(['mm', ...args], true);
  if (result.ok) return parseCommandOutput(result.stdout);
  if (allowFailure) return null;

  const output = parseCommandOutput(result.stdout);
  const errorCode = extractMmErrorCode(output);
  throw new Error(
    `yarn mm ${args[0]} failed${errorCode ? ` (${errorCode})` : ''}`,
  );
}

function extractMmErrorCode(output: unknown): string | null {
  if (typeof output !== 'object' || output === null || !('error' in output)) {
    return null;
  }
  const { error } = output;
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    /^MM_[A-Z_]+$/u.test(error.code)
    ? error.code
    : null;
}

/**
 * Sends a secret to mm without allowing the command output or its arguments to
 * reach an error, terminal log, or performance artifact.
 */
function typeSecretWithMm(testId: string, secret: string): void {
  const result = spawnSync(
    'yarn',
    ['mm', 'type', '--testid', testId, secret, '--timeout', '10000'],
    {
      cwd: process.cwd(),
      encoding: 'utf8',
      timeout: COMMAND_TIMEOUT_MS,
    },
  );

  if (result.status !== 0 || result.error !== undefined) {
    throw new Error(
      'mm failed while entering the wallet password. Unlock MetaMask manually and rerun from Wallet.',
    );
  }
}

function evaluateRuntime(expression: string): unknown {
  const output = runMm([
    'cdp',
    'Runtime.evaluate',
    JSON.stringify({ expression, returnByValue: true }),
    '--timeout',
    String(MM_COMMAND_TIMEOUT_MS),
  ]);
  return extractCdpEvaluationValue(output);
}

function markRuntime(name: string): void {
  evaluateRuntime(buildMarkerExpression(name));
}

function stopAndReadDiagnostics(): RuntimeCapture | null {
  const serialized = evaluateRuntime(buildDrainDiagnosticsExpression());
  if (typeof serialized !== 'string') {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(serialized);
    return parseRuntimeCapture(parsed);
  } catch {
    return null;
  }
}

function getCommit(): string {
  const result = spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
  return result.status === 0 ? result.stdout.trim() : 'unknown';
}

function writeArtifact(artifact: SwapsPerformanceArtifact): {
  jsonPath: string;
  markdownPath: string;
} {
  const { directory, jsonPath, markdownPath } = resolveArtifactOutputPaths(
    OUTPUT_DIRECTORY,
    artifact.run.createdAt,
    artifact.run.commit,
    artifact.run.scenario,
    artifact.run.id,
  );
  mkdirSync(directory, { recursive: true });
  writeFileSync(jsonPath, `${JSON.stringify(artifact, null, 2)}\n`);
  writeFileSync(markdownPath, formatArtifactMarkdown(artifact));
  return { jsonPath, markdownPath };
}

function clickTestId(testId: string): void {
  runMm(['click', '--testid', testId, '--timeout', '10000']);
}

function swipe(
  direction: 'down' | 'left',
  x: number,
  y: number,
  distance: number,
): void {
  runMm([
    'device-swipe',
    direction,
    '--startX',
    String(Math.round(x)),
    '--startY',
    String(Math.round(y)),
    '--distance',
    String(Math.round(distance)),
  ]);
}

function scrollToTestId(testId: string, axis?: 'horizontal'): void {
  if (axis !== 'horizontal') {
    runMm([
      'scroll-to-element',
      '--testid',
      testId,
      '--direction',
      'down',
      '--maxAttempts',
      '8',
      '--timeout',
      '20000',
    ]);
    return;
  }

  // The More networks button can be clipped by the horizontal pill scroller.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const output = runMm(['describe-screen']);
    if (findVisibleTestId(output, [testId])) return;
    const viewport = getScreenBounds(output);
    const target = getScreenBounds(output, testId);
    if (!viewport || !target) break;
    swipe(
      'left',
      viewport.x + viewport.width * 0.8,
      target.y + target.height / 2,
      viewport.width * 0.6,
    );
  }
  throw new Error(`Could not reveal ${testId} in the network pills`);
}

async function clickListItem(
  testId: string,
  headerTestId: string,
): Promise<void> {
  scrollToTestId(testId);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    // Let inertial scrolling finish before checking the actual tap point.
    await delay(500);
    const output = runMm(['describe-screen']);
    const viewport = getScreenBounds(output);
    const header = getScreenBounds(output, headerTestId);
    const row = getScreenBounds(output, testId);
    if (!viewport || !header || !row) break;

    // mm considers the whole screen visible; the fixed picker header can
    // occlude an otherwise in-viewport row.
    const top = header.y + header.height;
    const list = {
      ...viewport,
      y: top,
      height: viewport.y + viewport.height - top,
    };
    if (isCenterInside(row, list)) {
      clickTestId(testId);
      return;
    }
    if (row.y + row.height / 2 >= top) break;
    swipe(
      'down',
      list.x + list.width / 2,
      list.y + list.height * 0.3,
      list.height * 0.4,
    );
  }
  throw new Error(`Could not bring ${testId} clear of the token picker header`);
}

function createScenarioContext(): ScenarioContext {
  function findVisible(testIds: readonly string[]): string | null {
    return findVisibleTestId(runMm(['describe-screen']), testIds);
  }

  return {
    log,
    clickTestId,
    clickListItem,
    scrollToTestId,
    waitForTestId: (testId, timeoutMs) => {
      runMm(['wait-for', '--testid', testId, '--timeout', String(timeoutMs)]);
    },
    getVisibleText: (testId, allowFailure = false) => {
      const output = runMm(
        ['get-text', '--testid', testId, '--timeout', '5000'],
        allowFailure,
      );
      return extractInteractionText(output, testId);
    },
    getExactScreenText: (testId) =>
      extractInteractionText(runMm(['describe-screen']), testId),
    findVisibleTestId: findVisible,
    waitForVisibleTestId: async (testIds, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      do {
        const found = findVisible(testIds);
        if (found) return found;
        await delay(SCREEN_POLL_INTERVAL_MS);
      } while (Date.now() < deadline);
      throw new Error(`No visible element for: ${testIds.join(', ')}`);
    },
    delay,
    now: Date.now,
    measurePhase: async (name, action): Promise<ScenarioPhase> => {
      markRuntime(`${name}:start`);
      const startedAt = Date.now();
      await action();
      const endedAt = Date.now();
      markRuntime(`${name}:end`);
      return { name, startedAt, endedAt, durationMs: endedAt - startedAt };
    },
  };
}

export async function runSwapsPerformanceScenario(
  scenarioReference: string,
  scenarioArgs: string[],
): Promise<void> {
  const scenario = resolveScenario(scenarioReference);
  const metroPort = parseMetroPort(scenarioArgs);
  const createdAt = new Date();
  const commit = getCommit();
  const runId = `${scenario.metadata.id.toLowerCase()}-${
    scenario.metadata.slug
  }-${createdAt.toISOString().replace(/[:.]/gu, '-')}`;
  let phases: ScenarioPhase[] = [];
  let preconditions: ScenarioPreconditionState = { walletUnlocked: false };
  let capture: RuntimeCapture | null = null;
  let failure: string | null = null;
  let diagnosticsInstalled = false;
  let sessionAvailable = false;
  let scenarioAttempted = false;
  const scenarioContext = createScenarioContext();

  log(`starting ${runId}`);
  log(`using Metro port ${metroPort}`);

  try {
    const instrumentationStatus = getInstrumentationStatus(process.cwd());
    if (instrumentationStatus !== 'prepared') {
      throw new Error(
        `Swaps performance instrumentation is not prepared (status: ${instrumentationStatus}); run yarn performance:swaps prepare before Metro starts`,
      );
    }

    log('checking iOS simulator prerequisites');
    runYarn(['mm:doctor']);

    log('verifying the pre-established mm and Hermes session');
    const sessionProbe = runYarn(['mm', ...buildMmSessionProbeArgs()], true);
    if (!sessionProbe.ok) {
      throw new Error(
        `No active mm session is available. First run ${formatMmSessionSetupCommand(
          metroPort,
        )}, then unlock MetaMask and leave it on Wallet before rerunning ${scenario.metadata.id}.`,
      );
    }
    sessionAvailable = true;
    log(
      'reusing the active mm session without launching or refreshing the app',
    );

    const initialScreen = parseCommandOutput(sessionProbe.stdout);
    const walletLocked = findVisibleTestId(initialScreen, [
      LoginViewSelectors.PASSWORD_INPUT,
    ]);
    if (walletLocked) {
      const walletPassword = process.env.SWAPS_PERF_WALLET_PASSWORD;
      if (!walletPassword) {
        throw new Error(
          "MetaMask is locked. Run export SWAPS_PERF_WALLET_PASSWORD='<wallet-password>', then rerun the scenario.",
        );
      }

      log('unlocking MetaMask before performance measurement');
      typeSecretWithMm(LoginViewSelectors.PASSWORD_INPUT, walletPassword);
      runMm([
        'click',
        '--testid',
        LoginViewSelectors.LOGIN_BUTTON_ID,
        '--timeout',
        '10000',
      ]);
    }
    await scenarioContext.waitForVisibleTestId(
      scenario.startingTestIds,
      walletLocked ? MM_COMMAND_TIMEOUT_MS : 10_000,
    );
    if (walletLocked) {
      log('wallet unlocked; starting the measured scenario');
    }

    preconditions = { walletUnlocked: true };

    const installResult = evaluateRuntime(buildInstallDiagnosticsExpression());
    if (typeof installResult !== 'string') {
      throw new Error('Hermes diagnostics collector did not initialize');
    }
    diagnosticsInstalled = true;

    scenarioAttempted = true;
    const result = await scenario.run(scenarioContext);
    phases = result.phases;
    preconditions = result.preconditions;

    markRuntime('scenario:complete');
    await delay(500);
    runMm(['describe-screen']);
    runMm(['screenshot', '--name', `${runId}-quote`]);
    log('quote became visible');
  } catch (error) {
    failure = sanitizeFailure(
      error instanceof Error ? error.message : String(error),
    );
    log(`scenario failed: ${failure}`);
    if (sessionAvailable) {
      runMm(['screenshot', '--name', `${runId}-failure`], true);
    }
  } finally {
    if (diagnosticsInstalled) {
      if (scenarioAttempted) {
        const cleanupResult = await stopDiagnosticsThenRestoreAppState(
          stopAndReadDiagnostics,
          async () => scenario.restoreAppState(scenarioContext),
        );
        capture = cleanupResult.capture;
        const { restorationError } = cleanupResult;
        if (restorationError !== null) {
          const restorationDetail = sanitizeFailure(
            restorationError instanceof Error
              ? restorationError.message
              : typeof restorationError === 'string'
                ? restorationError
                : 'unknown restoration error',
          );
          failure = appendAppStateRestorationFailure(
            failure,
            restorationDetail,
          );
          log(`app-state restoration failed: ${restorationDetail}`);
        }
      } else {
        capture = stopAndReadDiagnostics();
      }
    }

    if (!failure && (!capture || Object.keys(capture.renders).length === 0)) {
      failure =
        'No render probes were captured. Run yarn performance:swaps prepare before starting the scenario.';
    }

    const artifact: SwapsPerformanceArtifact = {
      schemaVersion: 1,
      run: {
        id: runId,
        scenario: scenario.metadata.slug,
        scenarioId: scenario.metadata.id,
        scenarioName: scenario.metadata.name,
        scenarioDescription: scenario.metadata.description,
        createdAt: createdAt.toISOString(),
        commit,
        platform: scenario.metadata.platform,
        metroPort,
        status: failure ? 'failed' : 'passed',
      },
      preconditions,
      phases,
      capture,
      summary: capture ? summarizeCapture(capture, phases) : null,
      failure,
    };
    const paths = writeArtifact(artifact);

    log(`JSON artifact: ${paths.jsonPath}`);
    log(`Markdown report: ${paths.markdownPath}`);
    if (sessionAvailable) {
      runMm(['cleanup'], true);
    }
  }

  if (failure) {
    throw new Error(failure);
  }
}
