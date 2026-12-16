/* eslint-disable import-x/no-nodejs-modules */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SwapsPerformanceArtifact } from '../analysis/artifact';
import { formatArtifactMarkdown } from '../analysis/markdown-report';
import { summarizeCapture } from '../analysis/summarize';
import {
  buildDrainDiagnosticsExpression,
  buildInstallDiagnosticsExpression,
  buildReadQuoteVariantsExpression,
  buildReadScenarioInputExpression,
  extractCdpEvaluationValue,
  parseRuntimeCapture,
  QuoteVariants,
  RuntimeCapture,
  ScenarioInputSnapshot,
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
  captureBefore,
  extractInteractionText,
  finalizeRun,
  findButtonByLabel,
  findVisibleRefAbove,
  findVisibleTestId,
  formatMmSessionSetupCommand,
  getScreenBounds,
  parseMetroPort,
  requireBootedIosSession,
  requireSessionMetroPort,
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

function describeError(error: unknown): string {
  return sanitizeFailure(
    error instanceof Error ? error.message : String(error),
  );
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

function stopAndReadDiagnostics(): RuntimeCapture {
  const serialized = evaluateRuntime(buildDrainDiagnosticsExpression());
  const parsed: unknown =
    typeof serialized === 'string' ? JSON.parse(serialized) : null;
  const capture = parseRuntimeCapture(parsed);
  if (!capture || capture.enabled) {
    throw new Error('Hermes did not return a stopped diagnostics capture.');
  }
  return capture;
}

function readRuntimeRecord(expression: string): Record<string, unknown> {
  const serialized = evaluateRuntime(expression);
  const value: unknown =
    typeof serialized === 'string' ? JSON.parse(serialized) : null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(
      'The active dev bundle did not provide Swaps scenario data.',
    );
  }
  return { ...value };
}

function readScenarioInput(): ScenarioInputSnapshot {
  const { chainId, isNative, denomination, amount } = readRuntimeRecord(
    buildReadScenarioInputExpression(),
  );
  if (
    typeof chainId !== 'string' ||
    typeof isNative !== 'boolean' ||
    (denomination !== 'token_amount' && denomination !== 'fiat_value') ||
    (amount !== null && typeof amount !== 'string')
  ) {
    throw new Error(
      'The active dev bundle did not report a valid Swaps input.',
    );
  }
  return { chainId, isNative, denomination, amount };
}

function readQuoteVariants(): QuoteVariants {
  const {
    connectionWarmup,
    immediateFirstQuoteFetch,
    yieldAfterFirstQuote,
    selectAssetInputCache,
  } = readRuntimeRecord(buildReadQuoteVariantsExpression());
  if (
    typeof connectionWarmup !== 'string' ||
    typeof immediateFirstQuoteFetch !== 'string' ||
    typeof yieldAfterFirstQuote !== 'string' ||
    typeof selectAssetInputCache !== 'string'
  ) {
    throw new Error(
      'The active dev bundle did not report all quote experiment variants.',
    );
  }
  return {
    connectionWarmup,
    immediateFirstQuoteFetch,
    yieldAfterFirstQuote,
    selectAssetInputCache,
  };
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

async function clickNetworkPillIfPresent(label: string): Promise<void> {
  // All is omitted if only one network is available. If a previously selected
  // network scrolled it off the left edge, reveal it without touching the list.
  for (let attempt = 0; attempt <= 2; attempt += 1) {
    const output = runMm(['describe-screen']);
    const visible = findButtonByLabel(output, label);
    if (visible) {
      runMm(['click', visible.ref, '--timeout', '10000']);
      return;
    }
    const target = findButtonByLabel(output, label, { includeOffscreen: true });
    if (!target && attempt === 0) return;
    const viewport = getScreenBounds(output);
    if (!target || !viewport || attempt === 2) break;
    runMm([
      'device-swipe',
      'right',
      '--startX',
      String(Math.round(viewport.x + viewport.width * 0.2)),
      '--startY',
      String(Math.round(target.bounds.y + target.bounds.height / 2)),
      '--distance',
      String(Math.round(viewport.width * 0.6)),
    ]);
    await delay(SCREEN_POLL_INTERVAL_MS);
  }
  throw new Error(`Could not reveal ${label} in the network pills`);
}

function createScenarioContext(): ScenarioContext {
  function findVisible(testIds: readonly string[]): string | null {
    return findVisibleTestId(runMm(['describe-screen']), testIds);
  }

  async function waitForVisible(
    find: () => string | null,
    timeoutMs: number,
    timeoutMessage: string,
  ): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    do {
      const found = find();
      if (found) return found;
      await delay(SCREEN_POLL_INTERVAL_MS);
    } while (Date.now() < deadline);
    throw new Error(timeoutMessage);
  }

  return {
    log,
    clickTestId,
    clickTestIdAbove: (testId, anchorTestId) => {
      const ref = findVisibleRefAbove(
        runMm(['describe-screen']),
        testId,
        anchorTestId,
      );
      if (!ref)
        throw new Error(`Expected one visible ${testId} above ${anchorTestId}`);
      runMm(['click', ref, '--timeout', '10000']);
    },
    clickButtonByLabel: async (label) => {
      const ref = await waitForVisible(
        () => findButtonByLabel(runMm(['describe-screen']), label)?.ref ?? null,
        10_000,
        `Expected exactly one visible button labeled ${JSON.stringify(label)}`,
      );
      runMm(['click', ref, '--timeout', '10000']);
    },
    clickNetworkPillIfPresent,
    typeTestId: (testId, text) => {
      runMm(['type', '--testid', testId, text, '--timeout', '10000']);
    },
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
    readScenarioInput,
    readQuoteVariants,
    findVisibleTestId: findVisible,
    waitForVisibleTestId: async (testIds, timeoutMs, timeoutMessage) =>
      waitForVisible(
        () => findVisible(testIds),
        timeoutMs,
        timeoutMessage ?? `No visible element for: ${testIds.join(', ')}`,
      ),
    delay,
    now: Date.now,
    measurePhase: async (name, action): Promise<ScenarioPhase> => {
      const startedAt = Date.now();
      await action();
      const endedAt = Date.now();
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
  let quoteCutoff: number | undefined;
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
    const targets = runMm(['hermes-targets', '--all'], true);
    if (!targets) {
      throw new Error(
        `No active mm session is available. First run ${formatMmSessionSetupCommand(
          metroPort,
        )} and leave MetaMask unlocked on Wallet before rerunning ${scenario.metadata.id}.`,
      );
    }
    requireSessionMetroPort(targets, metroPort);
    const bootedSimulators = execFileSync(
      'xcrun',
      ['simctl', 'list', 'devices', 'booted', '--json'],
      { encoding: 'utf8', timeout: COMMAND_TIMEOUT_MS },
    );
    requireBootedIosSession(targets, parseCommandOutput(bootedSimulators));
    sessionAvailable = true;
    log(
      'reusing the active mm session without launching or refreshing the app',
    );

    log('waiting for the unlocked Wallet before performance measurement');
    const startTestId = await scenarioContext.waitForVisibleTestId(
      scenario.startingTestIds,
      MM_COMMAND_TIMEOUT_MS,
      'Wallet did not become ready. Check DEV_AUTO_UNLOCK_PASSWORD and METAMASK_ENVIRONMENT=dev in .js.env, then restart Metro and relaunch the dev app. Wait for Wallet before rerunning.',
    );

    preconditions = { walletUnlocked: true };

    const installResult = evaluateRuntime(buildInstallDiagnosticsExpression());
    if (typeof installResult !== 'string') {
      throw new Error('Hermes diagnostics collector did not initialize');
    }
    diagnosticsInstalled = true;

    scenarioAttempted = true;
    const result = await scenario.run(scenarioContext, startTestId);
    phases = result.phases;
    preconditions = result.preconditions;
    quoteCutoff = phases.at(-1)?.endedAt;
    log('quote became visible');
  } catch (error) {
    failure = describeError(error);
    log(`scenario failed: ${failure}`);
  } finally {
    await finalizeRun({
      failure,
      drain: diagnosticsInstalled
        ? (): RuntimeCapture => {
            const capture = stopAndReadDiagnostics();
            return quoteCutoff === undefined
              ? capture
              : captureBefore(capture, quoteCutoff);
          }
        : undefined,
      screenshot: sessionAvailable
        ? (): void => {
            runMm([
              'screenshot',
              '--name',
              `${runId}-${failure ? 'failure' : 'quote'}`,
            ]);
          }
        : undefined,
      validate: (capture) => {
        if (!Object.values(capture.renders).some(({ count }) => count > 0)) {
          throw new Error(
            'No render probes were captured. Prepare instrumentation and restart Metro.',
          );
        }
        const quotePhase = phases.at(-1);
        const matchingQuote = capture.network.some(
          ({ timestamp, quoteStream }) =>
            quotePhase &&
            timestamp >= quotePhase.startedAt &&
            quoteStream?.matchesScenarioRequest &&
            quoteStream.headersAt !== undefined &&
            quoteStream.firstQuoteAt !== undefined,
        );
        if (!matchingQuote) {
          throw new Error(
            'No complete first-quote stream was observed for 1 native Mainnet ETH → Ethereum USDC.',
          );
        }
        preconditions.sourceAmountAtomic = '1000000000000000000';
        for (const [key, variant] of Object.entries(readQuoteVariants())) {
          if (preconditions[key] !== variant) {
            throw new Error(
              `The resolved quote variant ${key} changed during measurement.`,
            );
          }
        }
      },
      restore: scenarioAttempted
        ? async (): Promise<void> => scenario.restoreAppState(scenarioContext)
        : undefined,
      writeArtifact: (capture, artifactFailure) => {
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
            status: artifactFailure ? 'failed' : 'passed',
          },
          preconditions,
          phases,
          capture,
          summary: capture ? summarizeCapture(capture, phases) : null,
          failure: artifactFailure,
        };
        const paths = writeArtifact(artifact);
        log(`JSON artifact: ${paths.jsonPath}`);
        log(`Markdown report: ${paths.markdownPath}`);
      },
      cleanupSession: sessionAvailable
        ? (): void => {
            runMm(['cleanup']);
          }
        : undefined,
      describeError,
      log,
    });
  }
}
