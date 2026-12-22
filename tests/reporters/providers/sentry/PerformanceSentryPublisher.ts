/* eslint-disable import-x/no-nodejs-modules */
import { createHash, randomUUID } from 'node:crypto';
import { createLogger } from '../../../framework/logger';
import type { MetricsOutput } from '../../PerformanceTracker';
import type {
  ApiCallsSummary,
  ApiKind,
  ApiStepSummary,
  ProfilingSummary,
} from '../../types';
import {
  PRE_TEST_STEP,
  TEARDOWN_STEP,
  UNATTRIBUTED_STEP,
} from '../../utils/attributeApiCallsToSteps';

const logger = createLogger({ name: 'PerformanceSentryPublisher' });

const DEFAULT_ENVIRONMENT = 'e2e-performance';
const DEFAULT_SAMPLE_RATE = 1;
const ENV_SENTRY_DSN = 'E2E_PERFORMANCE_SENTRY_DSN';
const ENV_SENTRY_ENABLED = 'E2E_PERFORMANCE_SENTRY_ENABLED';
const ENV_SENTRY_SAMPLE_RATE = 'E2E_PERFORMANCE_SENTRY_SAMPLE_RATE';
const ENV_SENTRY_ENVIRONMENT = 'E2E_PERFORMANCE_SENTRY_ENVIRONMENT';
const ENV_SENTRY_RELEASE = 'E2E_PERFORMANCE_SENTRY_RELEASE';
const ENV_SENTRY_BUILD_VARIANT = 'E2E_PERFORMANCE_BUILD_VARIANT';
const ENV_SENTRY_CI_BUILD_VARIANT = 'E2E_PERFORMANCE_CI_BUILD_VARIANT';
const ENV_SENTRY_RELEASE_VERSION = 'E2E_PERFORMANCE_RELEASE_VERSION';
const ENV_SENTRY_GITHUB_REF_NAME = 'E2E_PERFORMANCE_GITHUB_REF_NAME';
const ENV_GITHUB_SERVER_URL = 'GITHUB_SERVER_URL';
const ENV_GITHUB_REPOSITORY = 'GITHUB_REPOSITORY';
const ENV_GITHUB_RUN_ID = 'GITHUB_RUN_ID';
const ENV_GITHUB_JOB = 'GITHUB_JOB';
const ENV_GITHUB_REF_NAME = 'GITHUB_REF_NAME';
type CiBuildVariant = 'rc' | 'exp' | 'e2e' | 'unknown';
const MAX_MEASUREMENT_KEY_LENGTH = 64;
const RESERVED_MEASUREMENT_KEYS = [
  'scenario_total_time_ms',
  'scenario_total_threshold_ms',
  'bs_session_creation_ms',
  'profiling_slow_frames_pct',
  'profiling_frozen_frames_pct',
  'profiling_anrs',
  'profiling_cpu_avg_pct',
  'profiling_cpu_max_pct',
  'profiling_memory_avg_mb',
  'profiling_memory_max_mb',
] as const;

interface PublishPerformanceScenarioOptions {
  metrics: MetricsOutput;
  testTitle: string;
  projectName: string;
  testFilePath?: string;
  tags: string[];
  status?: string;
  retry?: number;
  workerIndex?: number;
  videoRecordingUrl?: string | null;
  profilingSummary?: ProfilingSummary | null;
  /** Unix epoch seconds. When provided, anchors the transaction to the actual test end time instead of the moment the publish call is made. */
  testEndTimestamp?: number;
}

interface ParsedSentryDsn {
  dsn: string;
  endpoint: string;
  projectId: string;
  publicKey: string;
}

interface TimerMeasurement {
  key: string;
  name: string;
  duration: number;
  threshold: number | null;
  baseThreshold: number | null;
  passed: boolean | null;
  exceeded: number | null;
  percentOver: string | null;
}

interface SentryMeasurement {
  value: number;
  unit: 'millisecond' | 'none' | 'percent' | 'megabyte';
}

interface MirroredScenarioAttributes {
  project_name: string;
  test_team: string;
  provider: string;
  team_id: string;
  team_name: string;
  test_status: string;
  retry: number;
  worker_index: number;
  build_variant: 'rc' | 'exp' | 'unknown';
  ci_build_variant: CiBuildVariant;
  release_version: string | null;
  github_ref: string | null;
  github_run_id: string | null;
  tracking_mode: 'observe';
  device_name: string;
  device_os_version: string;
  test_file_path: string;
  recording_url: string | null;
  github_job_url: string | null;
  github_job_name: string | null;
}

function getEnvValue(key: string): string | undefined {
  return Reflect.get(process.env, key) as string | undefined;
}

function createHexId(length: number): string {
  return randomUUID().replace(/-/gu, '').slice(0, length);
}

function normalizeSpanStatus(status?: string): string {
  switch (status) {
    case 'passed':
      return 'ok';
    case 'timedOut':
      return 'deadline_exceeded';
    case 'failed':
      return 'internal_error';
    case 'skipped':
      return 'cancelled';
    default:
      return 'unknown_error';
  }
}

function normalizeBuildVariant(variant?: string): 'rc' | 'exp' | 'unknown' {
  if (variant === 'rc' || variant === 'exp') {
    return variant;
  }

  return 'unknown';
}

function normalizeCiBuildVariant(variant?: string): CiBuildVariant {
  if (variant === 'rc' || variant === 'exp' || variant === 'e2e') {
    return variant;
  }

  return 'unknown';
}

function resolveGithubRefName(): string | null {
  return (
    getEnvValue(ENV_SENTRY_GITHUB_REF_NAME)?.trim() ||
    getEnvValue(ENV_GITHUB_REF_NAME)?.trim() ||
    null
  );
}

/**
 * Prefer explicit E2E_PERFORMANCE_RELEASE_VERSION; otherwise parse
 * `release/X.Y.Z` (and optional suffixes) from the effective GitHub ref name.
 */
function resolveReleaseVersion(): string | null {
  const explicit = getEnvValue(ENV_SENTRY_RELEASE_VERSION)?.trim();
  if (explicit) {
    return explicit;
  }

  const refName = resolveGithubRefName();
  if (!refName) {
    return null;
  }

  const match = refName.match(/^release\/(\d+\.\d+\.\d+(?:[.-][\w.]+)?)$/u);
  return match?.[1] ?? null;
}

function sanitizeMeasurementKey(name: string): string {
  const baseKey = name
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/gu, '_')
    .replace(/_+/gu, '_')
    .replace(/^_+|_+$/gu, '');

  if (!baseKey) {
    return 'timer_measurement';
  }

  if (/^[0-9]/u.test(baseKey)) {
    return `timer_${baseKey}`;
  }

  return baseKey;
}

function createUniqueMeasurementKey(
  name: string,
  usedKeys: Set<string>,
): string {
  const baseKey = sanitizeMeasurementKey(name).slice(
    0,
    MAX_MEASUREMENT_KEY_LENGTH,
  );
  if (!usedKeys.has(baseKey)) {
    usedKeys.add(baseKey);
    return baseKey;
  }

  let suffix = 2;
  while (true) {
    const suffixToken = `_${suffix}`;
    const maxBaseLength = Math.max(
      1,
      MAX_MEASUREMENT_KEY_LENGTH - suffixToken.length,
    );
    const collisionKey = `${baseKey.slice(0, maxBaseLength)}${suffixToken}`;

    if (!usedKeys.has(collisionKey)) {
      usedKeys.add(collisionKey);
      return collisionKey;
    }

    suffix += 1;
  }
}

function parseSentryDsn(dsn: string): ParsedSentryDsn | null {
  try {
    const parsedUrl = new URL(dsn);
    const pathSegments = parsedUrl.pathname.split('/').filter(Boolean);
    const projectId = pathSegments[pathSegments.length - 1];
    const publicKey = parsedUrl.username;

    if (!projectId || !publicKey) {
      return null;
    }

    const pathPrefixSegments = pathSegments.slice(0, -1);
    const pathPrefix =
      pathPrefixSegments.length > 0 ? `/${pathPrefixSegments.join('/')}` : '';
    const endpointUrl = new URL(
      `${pathPrefix}/api/${projectId}/envelope/`,
      `${parsedUrl.protocol}//${parsedUrl.host}`,
    );
    endpointUrl.searchParams.set('sentry_key', publicKey);
    endpointUrl.searchParams.set('sentry_version', '7');

    return {
      dsn,
      projectId,
      publicKey,
      endpoint: endpointUrl.toString(),
    };
  } catch {
    return null;
  }
}

function parseSampleRate(rawSampleRate: string | undefined): number | null {
  if (!rawSampleRate) {
    return DEFAULT_SAMPLE_RATE;
  }

  const sampleRate = Number(rawSampleRate);
  if (!Number.isFinite(sampleRate) || sampleRate < 0 || sampleRate > 1) {
    return null;
  }

  return sampleRate;
}

function getGithubJobUrl(): string | null {
  const serverUrl = getEnvValue(ENV_GITHUB_SERVER_URL);
  const repository = getEnvValue(ENV_GITHUB_REPOSITORY);
  const runId = getEnvValue(ENV_GITHUB_RUN_ID);
  if (!serverUrl || !repository || !runId) {
    return null;
  }

  return `${serverUrl}/${repository}/actions/runs/${runId}`;
}

interface SamplingSeed {
  testTitle: string;
  projectName: string;
  retry?: number;
}

/**
 * Maps a scenario attempt to a deterministic bucket in `[0, 1)` so the timing
 * and network summary transactions for the same attempt are always sampled
 * together.
 */
function computeSamplingBucket(seed: SamplingSeed): number {
  const key = [
    seed.testTitle,
    seed.projectName,
    getEnvValue(ENV_GITHUB_RUN_ID) ?? '',
    String(seed.retry ?? 0),
  ].join('\0');
  const digest = createHash('sha256').update(key).digest();
  return digest.readUInt32BE(0) / 0x1_0000_0000;
}

/**
 * Resolves where to send a performance transaction, or `null` when upload is
 * disabled, unconfigured, misconfigured or dropped by sampling.
 */
function resolveSentryTarget(seed: SamplingSeed): ParsedSentryDsn | null {
  if (getEnvValue(ENV_SENTRY_ENABLED) === 'false') {
    return null;
  }

  const dsn = getEnvValue(ENV_SENTRY_DSN);
  if (!dsn) {
    return null;
  }

  const parsedDsn = parseSentryDsn(dsn);
  if (!parsedDsn) {
    logger.warn('Invalid E2E_PERFORMANCE_SENTRY_DSN. Skipping upload.');
    return null;
  }

  const sampleRate = parseSampleRate(getEnvValue(ENV_SENTRY_SAMPLE_RATE));
  if (sampleRate === null) {
    logger.warn(
      'Invalid E2E_PERFORMANCE_SENTRY_SAMPLE_RATE. Expected value between 0 and 1.',
    );
    return null;
  }

  if (sampleRate === 0) {
    return null;
  }
  if (sampleRate < 1 && computeSamplingBucket(seed) >= sampleRate) {
    return null;
  }

  return parsedDsn;
}

function resolveEnvironment(): string {
  return getEnvValue(ENV_SENTRY_ENVIRONMENT) || DEFAULT_ENVIRONMENT;
}

function buildScenarioTags(
  mirroredScenarioAttributes: MirroredScenarioAttributes,
): Record<string, string> {
  return {
    source: 'playwright-e2e-performance',
    project_name: mirroredScenarioAttributes.project_name,
    provider: mirroredScenarioAttributes.provider,
    team_id: mirroredScenarioAttributes.team_id,
    team_name: mirroredScenarioAttributes.team_name,
    test_team: mirroredScenarioAttributes.test_team,
    test_status: mirroredScenarioAttributes.test_status,
    retry: String(mirroredScenarioAttributes.retry),
    worker_index: String(mirroredScenarioAttributes.worker_index),
    build_variant: mirroredScenarioAttributes.build_variant,
    ci_build_variant: mirroredScenarioAttributes.ci_build_variant,
    tracking_mode: mirroredScenarioAttributes.tracking_mode,
    ...(mirroredScenarioAttributes.release_version
      ? { release_version: mirroredScenarioAttributes.release_version }
      : {}),
    ...(mirroredScenarioAttributes.github_ref
      ? { github_ref: mirroredScenarioAttributes.github_ref }
      : {}),
    ...(mirroredScenarioAttributes.github_run_id
      ? { github_run_id: mirroredScenarioAttributes.github_run_id }
      : {}),
  };
}

interface ScenarioIdentityOptions {
  metrics: Pick<MetricsOutput, 'device' | 'team'>;
  projectName: string;
  testFilePath?: string;
  status?: string;
  retry?: number;
  workerIndex?: number;
  videoRecordingUrl?: string | null;
}

function buildMirroredScenarioAttributes(
  options: ScenarioIdentityOptions,
): MirroredScenarioAttributes {
  const provider = options.metrics.device.provider || 'unknown';
  const teamId = options.metrics.team?.teamId || 'unknown';
  const teamName = options.metrics.team?.teamName || 'unknown';
  const testStatus = options.status || 'unknown';
  const retry = options.retry ?? 0;
  const workerIndex = options.workerIndex ?? 0;
  const buildVariant = normalizeBuildVariant(
    getEnvValue(ENV_SENTRY_BUILD_VARIANT),
  );
  const ciBuildVariant = normalizeCiBuildVariant(
    getEnvValue(ENV_SENTRY_CI_BUILD_VARIANT),
  );
  const releaseVersion = resolveReleaseVersion();
  const githubRef = resolveGithubRefName();
  const githubRunId = getEnvValue(ENV_GITHUB_RUN_ID) ?? null;
  const testFilePath = options.testFilePath || '';

  return {
    project_name: options.projectName,
    test_team: teamId,
    provider,
    team_id: teamId,
    team_name: teamName,
    test_status: testStatus,
    retry,
    worker_index: workerIndex,
    build_variant: buildVariant,
    ci_build_variant: ciBuildVariant,
    release_version: releaseVersion,
    github_ref: githubRef,
    github_run_id: githubRunId,
    tracking_mode: 'observe',
    device_name: options.metrics.device.name,
    device_os_version: options.metrics.device.osVersion,
    test_file_path: testFilePath,
    recording_url: options.videoRecordingUrl ?? null,
    github_job_url: getGithubJobUrl(),
    github_job_name: getEnvValue(ENV_GITHUB_JOB) ?? null,
  };
}

interface SendTransactionOptions {
  parsedDsn: ParsedSentryDsn;
  eventId: string;
  payload: Record<string, unknown>;
  label: string;
  successDetail: string;
}

function buildTransactionEnvelope(
  dsn: string,
  eventId: string,
  payload: Record<string, unknown>,
): string {
  const envelopeHeaders = {
    event_id: eventId,
    dsn,
    sent_at: new Date().toISOString(),
  };
  const itemHeaders = {
    type: 'transaction',
  };

  return `${JSON.stringify(envelopeHeaders)}\n${JSON.stringify(itemHeaders)}\n${JSON.stringify(payload)}`;
}

async function sendTransaction({
  parsedDsn,
  eventId,
  payload,
  label,
  successDetail,
}: SendTransactionOptions): Promise<boolean> {
  const envelope = buildTransactionEnvelope(parsedDsn.dsn, eventId, payload);
  const envelopeBytes = Buffer.byteLength(envelope, 'utf8');

  try {
    const response = await fetch(parsedDsn.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'User-Agent': 'metamask-mobile-playwright-performance',
      },
      body: envelope,
    });

    if (!response.ok) {
      let errorBody = '';
      try {
        errorBody = (await response.text?.()) ?? '';
      } catch {
        // Ignore body read failures on error responses.
      }
      logger.warn(
        `Failed to upload ${label} to Sentry (${envelopeBytes} bytes). Status: ${response.status}${errorBody ? ` — ${errorBody.slice(0, 300)}` : ''}`,
      );
      return false;
    }

    logger.info(
      `Uploaded ${label} with ${successDetail} (${envelopeBytes} bytes) to Sentry.`,
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(
      `Error uploading ${label} (${envelopeBytes} bytes) to Sentry: ${message}`,
    );
    return false;
  }
}

export async function publishPerformanceScenarioToSentry(
  options: PublishPerformanceScenarioOptions,
): Promise<boolean> {
  if (
    options.metrics.steps.length === 0 &&
    options.metrics.appSizeMb === undefined
  ) {
    return false;
  }

  const parsedDsn = resolveSentryTarget(options);
  if (!parsedDsn) {
    return false;
  }

  const eventId = createHexId(32);
  const traceId = createHexId(32);
  const transactionSpanId = createHexId(16);

  const totalDurationMs = Math.round(options.metrics.total * 1000);
  const endTimestamp = options.testEndTimestamp ?? Date.now() / 1000;
  const startTimestamp = endTimestamp - totalDurationMs / 1000;

  const usedMeasurementKeys = new Set<string>(RESERVED_MEASUREMENT_KEYS);
  const timerMeasurements: TimerMeasurement[] = options.metrics.steps.map(
    (step) => ({
      key: createUniqueMeasurementKey(step.name, usedMeasurementKeys),
      name: step.name,
      duration: step.duration,
      threshold: step.threshold ?? null,
      baseThreshold: step.baseThreshold ?? null,
      passed: step.validation?.passed ?? null,
      exceeded: step.validation?.exceeded ?? null,
      percentOver: step.validation?.percentOver ?? null,
    }),
  );

  const measurements: Record<string, SentryMeasurement> = {
    scenario_total_time_ms: {
      value: totalDurationMs,
      unit: 'millisecond',
    },
  };

  for (const timerMeasurement of timerMeasurements) {
    measurements[timerMeasurement.key] = {
      value: timerMeasurement.duration,
      unit: 'millisecond',
    };
  }

  if (options.metrics.totalThreshold !== null) {
    measurements.scenario_total_threshold_ms = {
      value: options.metrics.totalThreshold,
      unit: 'millisecond',
    };
  }

  if (options.metrics.sessionCreationDurationMs !== undefined) {
    measurements.bs_session_creation_ms = {
      value: options.metrics.sessionCreationDurationMs,
      unit: 'millisecond',
    };
  }

  if (options.metrics.appSizeMb !== undefined) {
    measurements.app_size_mb = {
      value: options.metrics.appSizeMb,
      unit: 'megabyte',
    };
  }

  if (options.profilingSummary?.uiRendering) {
    const { slowFrames, frozenFrames, anrs } =
      options.profilingSummary.uiRendering;
    measurements.profiling_slow_frames_pct = {
      value: slowFrames,
      unit: 'percent',
    };
    measurements.profiling_frozen_frames_pct = {
      value: frozenFrames,
      unit: 'percent',
    };
    measurements.profiling_anrs = { value: anrs, unit: 'none' };
  }

  if (options.profilingSummary?.cpu) {
    measurements.profiling_cpu_avg_pct = {
      value: options.profilingSummary.cpu.avg,
      unit: 'percent',
    };
    measurements.profiling_cpu_max_pct = {
      value: options.profilingSummary.cpu.max,
      unit: 'percent',
    };
  }

  if (options.profilingSummary?.memory) {
    measurements.profiling_memory_avg_mb = {
      value: options.profilingSummary.memory.avg,
      unit: 'megabyte',
    };
    measurements.profiling_memory_max_mb = {
      value: options.profilingSummary.memory.max,
      unit: 'megabyte',
    };
  }

  const mirroredScenarioAttributes = buildMirroredScenarioAttributes(options);

  let cursor = startTimestamp;
  const spans = timerMeasurements.map((timerMeasurement) => {
    const spanStart = cursor;
    const spanEnd = spanStart + timerMeasurement.duration / 1000;
    cursor = spanEnd;

    return {
      trace_id: traceId,
      span_id: createHexId(16),
      parent_span_id: transactionSpanId,
      op: 'e2e.performance.step',
      description: timerMeasurement.name,
      start_timestamp: spanStart,
      timestamp: spanEnd,
      status: timerMeasurement.passed === false ? 'deadline_exceeded' : 'ok',
      data: {
        duration_ms: timerMeasurement.duration,
        threshold_ms: timerMeasurement.threshold,
        base_threshold_ms: timerMeasurement.baseThreshold,
        exceeded_ms: timerMeasurement.exceeded,
        percent_over: timerMeasurement.percentOver,
        ...mirroredScenarioAttributes,
      },
    };
  });

  const environment = resolveEnvironment();
  const release = getEnvValue(ENV_SENTRY_RELEASE);

  const payload = {
    event_id: eventId,
    type: 'transaction',
    platform: 'javascript',
    transaction: options.testTitle,
    transaction_info: {
      source: 'custom',
    },
    start_timestamp: startTimestamp,
    timestamp: endTimestamp,
    environment,
    ...(release ? { release } : {}),
    contexts: {
      trace: {
        trace_id: traceId,
        span_id: transactionSpanId,
        op: 'e2e.performance.scenario',
        status: normalizeSpanStatus(options.status),
      },
      device: {
        name: options.metrics.device.name,
        os_version: options.metrics.device.osVersion,
      },
    },
    tags: buildScenarioTags(mirroredScenarioAttributes),
    measurements,
    spans,
    extra: {
      test_file_path: mirroredScenarioAttributes.test_file_path,
      recording_url: mirroredScenarioAttributes.recording_url,
      github_job_url: mirroredScenarioAttributes.github_job_url,
      github_job_name: mirroredScenarioAttributes.github_job_name,
      test_tags: options.tags,
      threshold_margin_percent: options.metrics.thresholdMarginPercent,
      has_thresholds: options.metrics.hasThresholds,
      total_seconds: options.metrics.total,
      total_threshold_ms: options.metrics.totalThreshold,
      total_validation: options.metrics.totalValidation,
      timer_steps: timerMeasurements,
      bs_session_creation_ms: options.metrics.sessionCreationDurationMs ?? null,
      profiling_summary: options.profilingSummary ?? null,
      sentry_project_id: parsedDsn.projectId,
    },
  };

  return sendTransaction({
    parsedDsn,
    eventId,
    payload,
    label: `scenario "${options.testTitle}"`,
    successDetail: `${timerMeasurements.length} timer measurements`,
  });
}

const NETWORK_SUMMARY_TRANSACTION_OP = 'e2e.performance.network_summary';
const NETWORK_SPAN_OP = 'e2e.performance.network';
const NETWORK_HOST_SPAN_OP = 'e2e.performance.network.host';
const NETWORK_ENDPOINT_SPAN_OP = 'e2e.performance.network.endpoint';
const NETWORK_STEP_SPAN_OP = 'e2e.performance.network.step';
const NETWORK_STEP_ENDPOINT_SPAN_OP = 'e2e.performance.network.step_endpoint';
/**
 * Per-transaction span cap keeping batches small enough to stay safely under
 * Sentry Relay's 200 KB transaction payload limit and 1,000-span cap.
 */
export const MAX_SPANS_PER_TRANSACTION = 100;
/**
 * Safety margin below Sentry Relay's 200 KB per-transaction payload limit
 * (exceeding it causes Relay to drop the transaction as `invalid | too_large:transaction`).
 */
export const MAX_ENVELOPE_BYTES = 150_000;

/**
 * Span `data` keys that hold request counts. They are sent as plain JSON
 * integers: Relay turns numeric transaction span `data` into unitless
 * `integer` attributes, and `data` cannot carry a unit or a typed
 * `{ type, value, unit }` object (nested objects are stringified). Names
 * avoid duration-like tokens (`duration`, `time`, `latency`, `_ms`) that
 * Sentry's UI could map to a time unit.
 */
export const API_COUNT_ATTRIBUTES = {
  total: 'api.requests.total',
  unique: 'api.requests.unique',
  duplicates: 'api.requests.duplicates',
  failed: 'api.requests.failed',
  appTotal: 'api.requests.app.total',
  appUnique: 'api.requests.app.unique',
  appDuplicates: 'api.requests.app.duplicates',
  appFailed: 'api.requests.app.failed',
  sessionTotal: 'api.requests.session_total',
  preTest: 'api.requests.pre_test',
  teardown: 'api.requests.teardown',
  hostsCount: 'api.hosts.count',
  hostRequests: 'api.host.requests',
  endpointRequests: 'api.endpoint.requests',
  endpointFailed: 'api.endpoint.failed',
  unattributed: 'api.requests.unattributed',
  stepRequests: 'api.step.requests',
  stepAppRequests: 'api.step.requests.app',
  stepFailed: 'api.step.failed',
} as const;
const MAX_CAPTURE_ERROR_LENGTH = 200;

const NON_CHARTABLE_STEPS = new Set<string>([
  UNATTRIBUTED_STEP,
  PRE_TEST_STEP,
  TEARDOWN_STEP,
]);

/**
 * Whether an `api.kind` represents product traffic (`app` or `snap`) rather
 * than native SDKs, OS, proxy tunnels, preflights, test infra, or telemetry.
 */
export function isChartableApiKind(kind: ApiKind): boolean {
  return kind === 'app' || kind === 'snap';
}

/**
 * Whether a step bucket represents a measured timed step (excluding
 * `unattributed`, `pre_test`, `teardown`, `phase`, `network_only`, and
 * `lifecycle` buckets).
 */
export function isChartableApiStep(
  step: string,
  source: ApiStepSummary['source'],
): boolean {
  return source === 'timed' && !NON_CHARTABLE_STEPS.has(step);
}

/**
 * Single boolean flag (`api.chart`) for Sentry dashboard widgets: true when a
 * step-endpoint call is attributed to a timed step AND `api.kind` is `app` or
 * `snap`; false otherwise.
 */
export function isChartableApiCall(
  step: string,
  source: ApiStepSummary['source'],
  kind: ApiKind,
): boolean {
  return isChartableApiStep(step, source) && isChartableApiKind(kind);
}

interface PublishApiCallsSummaryOptions extends ScenarioIdentityOptions {
  summary: ApiCallsSummary;
  /** Scenario duration is reused so the transaction lines up with the timing one. */
  metrics: Pick<MetricsOutput, 'device' | 'team' | 'total'>;
  testTitle: string;
  tags: string[];
  /** Unix epoch seconds. Anchors the transaction to the actual test end time. */
  testEndTimestamp?: number;
}

/**
 * Publishes the per-scenario request-count summary as its own lightweight
 * transaction (op `e2e.performance.network_summary`, same transaction name as
 * the timing transaction) so existing timing queries, which filter on
 * `e2e.performance.scenario`, are unaffected.
 *
 * Counts live on child spans as numeric attributes (chartable in Explore and
 * dashboards, no per-transaction cap), and the four scenario totals are also
 * sent as transaction measurements, well under Sentry's custom measurement cap.
 * Span ops: `e2e.performance.network` (one per scenario: totals, or capture
 * error), `e2e.performance.network.host` (one per top host) and
 * `e2e.performance.network.endpoint` (one per top endpoint).
 *
 * With step windows, also `e2e.performance.network.step` (one per step, with
 * `api.step`) and `e2e.performance.network.step_endpoint` (top endpoints per
 * step). The latter carries `api.step`, `api.endpoint` and the combined
 * `api.step_endpoint` ("<step> | <METHOD> <endpoint>") and puts the step in
 * the span description, so grouping by one field shows both in a chart
 * legend. `api.step.phase` is `during` (incl. pre-roll), `after` (calls just
 * after the step, labelled "<step> (after)" in descriptions and
 * `api.step_endpoint`) or `none` (`unattributed`). `api.step.source` is
 * `timed` (a measured step), `network_only` (a window-only timer) or `phase`
 * (a harness phase, named `phase:<name>`); `none` for `unattributed`. Endpoint spans carry
 * `api.kind` (app | preflight | test_infra | telemetry). The
 * `api_step_attribution` tag (ok | skewed | no_overlap | unavailable) says
 * whether the HAR and test-runner clocks line up.
 *
 * A failed capture sends `api.capture.status = "error"` with no counts, so a
 * missing capture is never charted as 0 requests.
 */
export async function publishApiCallsSummaryToSentry(
  options: PublishApiCallsSummaryOptions,
): Promise<boolean> {
  const parsedDsn = resolveSentryTarget(options);
  if (!parsedDsn) {
    return false;
  }

  const { summary } = options;
  const traceId = createHexId(32);

  const totalDurationMs = Math.round(options.metrics.total * 1000);
  const endTimestamp = options.testEndTimestamp ?? Date.now() / 1000;
  const startTimestamp = endTimestamp - totalDurationMs / 1000;

  const mirroredScenarioAttributes = buildMirroredScenarioAttributes(options);

  interface SpanBlueprint {
    op: string;
    description: string;
    data: Record<string, string | number | boolean | null>;
  }

  interface MaterializedSpan {
    trace_id: string;
    span_id: string;
    parent_span_id: string;
    op: string;
    description: string;
    start_timestamp: number;
    timestamp: number;
    status: string;
    data: Record<string, string | number | boolean | null>;
  }

  const materializeSpan = (
    blueprint: SpanBlueprint,
    parentSpanId: string,
  ): MaterializedSpan => ({
    trace_id: traceId,
    span_id: createHexId(16),
    parent_span_id: parentSpanId,
    op: blueprint.op,
    description: blueprint.description,
    start_timestamp: startTimestamp,
    timestamp: endTimestamp,
    status: 'ok',
    data: { ...blueprint.data, ...mirroredScenarioAttributes },
  });

  const measurements: Record<string, SentryMeasurement> = {};
  const primaryBlueprints: SpanBlueprint[] = [];
  const detailBlueprints: SpanBlueprint[] = [];

  if (summary.status === 'captured') {
    const hosts = Object.entries(summary.byHost);

    measurements.api_requests_total = { value: summary.total, unit: 'none' };
    measurements.api_requests_unique = { value: summary.unique, unit: 'none' };
    measurements.api_requests_duplicates = {
      value: summary.duplicates,
      unit: 'none',
    };
    measurements.api_requests_failed = { value: summary.failed, unit: 'none' };
    measurements.api_requests_app_total = {
      value: summary.app.total,
      unit: 'none',
    };

    const byKindData: Record<string, number> = {};
    for (const [kind, count] of Object.entries(summary.byKind ?? {})) {
      if (typeof count === 'number') {
        byKindData[`api.requests.kind.${kind}`] = count;
      }
    }

    primaryBlueprints.push({
      op: NETWORK_SPAN_OP,
      description: 'API requests',
      data: {
        'api.capture.status': 'captured',
        [API_COUNT_ATTRIBUTES.total]: summary.total,
        [API_COUNT_ATTRIBUTES.unique]: summary.unique,
        [API_COUNT_ATTRIBUTES.duplicates]: summary.duplicates,
        [API_COUNT_ATTRIBUTES.failed]: summary.failed,
        [API_COUNT_ATTRIBUTES.appTotal]: summary.app.total,
        [API_COUNT_ATTRIBUTES.appUnique]: summary.app.unique,
        [API_COUNT_ATTRIBUTES.appDuplicates]: summary.app.duplicates,
        [API_COUNT_ATTRIBUTES.appFailed]: summary.app.failed,
        [API_COUNT_ATTRIBUTES.hostsCount]: hosts.length,
        ...byKindData,
        ...(summary.lifecycle && {
          [API_COUNT_ATTRIBUTES.sessionTotal]: summary.lifecycle.sessionTotal,
          [API_COUNT_ATTRIBUTES.preTest]: summary.lifecycle.preTest,
          [API_COUNT_ATTRIBUTES.teardown]: summary.lifecycle.teardown,
        }),
        ...(summary.stepAttribution && {
          'api.step.attribution': summary.stepAttribution.status,
          [API_COUNT_ATTRIBUTES.unattributed]:
            summary.stepAttribution.unattributed,
        }),
      },
    });

    for (const [host, count] of hosts) {
      detailBlueprints.push({
        op: NETWORK_HOST_SPAN_OP,
        description: host,
        data: {
          'api.host': host,
          [API_COUNT_ATTRIBUTES.hostRequests]: count,
        },
      });
    }

    for (const endpoint of summary.topEndpoints) {
      const endpointKey = `${endpoint.method} ${endpoint.url}`;
      detailBlueprints.push({
        op: NETWORK_ENDPOINT_SPAN_OP,
        description: endpointKey,
        data: {
          'api.method': endpoint.method,
          'api.kind': endpoint.kind,
          'api.endpoint': endpoint.url,
          'api.chart': isChartableApiKind(endpoint.kind),
          [API_COUNT_ATTRIBUTES.endpointRequests]: endpoint.count,
          [API_COUNT_ATTRIBUTES.endpointFailed]: endpoint.failed,
        },
      });
    }

    for (const stepSummary of summary.steps ?? []) {
      const { step, phase, source } = stepSummary;
      const stepLabel = phase === 'after' ? `${step} (after)` : step;
      detailBlueprints.push({
        op: NETWORK_STEP_SPAN_OP,
        description: stepLabel,
        data: {
          'api.step': step,
          'api.step.phase': phase,
          'api.step.source': source,
          'api.chart': isChartableApiStep(step, source),
          [API_COUNT_ATTRIBUTES.stepRequests]: stepSummary.total,
          [API_COUNT_ATTRIBUTES.stepAppRequests]: stepSummary.appTotal,
          [API_COUNT_ATTRIBUTES.stepFailed]: stepSummary.failed,
        },
      });
      for (const endpoint of stepSummary.topEndpoints) {
        const endpointKey = `${endpoint.method} ${endpoint.url}`;
        detailBlueprints.push({
          op: NETWORK_STEP_ENDPOINT_SPAN_OP,
          description: `[${stepLabel}] ${endpointKey}`,
          data: {
            'api.step': step,
            'api.step.phase': phase,
            'api.step.source': source,
            'api.step_endpoint': `${stepLabel} | ${endpointKey}`,
            'api.method': endpoint.method,
            'api.kind': endpoint.kind,
            'api.endpoint': endpoint.url,
            'api.chart': isChartableApiCall(step, source, endpoint.kind),
            [API_COUNT_ATTRIBUTES.endpointRequests]: endpoint.count,
            [API_COUNT_ATTRIBUTES.endpointFailed]: endpoint.failed,
          },
        });
      }
    }
  } else {
    primaryBlueprints.push({
      op: NETWORK_SPAN_OP,
      description: 'API requests',
      data: {
        'api.capture.status': 'error',
        'api.capture.error': summary.error.slice(0, MAX_CAPTURE_ERROR_LENGTH),
      },
    });
  }

  const environment = resolveEnvironment();
  const release = getEnvValue(ENV_SENTRY_RELEASE);
  const baseTags: Record<string, string> = {
    ...buildScenarioTags(mirroredScenarioAttributes),
    api_capture_status: summary.status,
    ...(summary.status === 'captured' &&
      summary.stepAttribution && {
        api_step_attribution: summary.stepAttribution.status,
      }),
  };

  const compactSummaryForExtra =
    summary.status === 'captured'
      ? {
          status: summary.status,
          total: summary.total,
          unique: summary.unique,
          duplicates: summary.duplicates,
          failed: summary.failed,
          app: summary.app,
          ...(summary.byKind ? { byKind: summary.byKind } : {}),
          ...(summary.lifecycle ? { lifecycle: summary.lifecycle } : {}),
          ...(summary.stepAttribution
            ? { stepAttribution: summary.stepAttribution }
            : {}),
        }
      : summary;

  const buildPayload = (
    eventId: string,
    transactionSpanId: string,
    batchSpans: MaterializedSpan[],
    isPrimary: boolean,
    useCompactExtra: boolean,
    batchIndex: number,
    isBatched: boolean,
  ): Record<string, unknown> => ({
    event_id: eventId,
    type: 'transaction',
    platform: 'javascript',
    transaction: options.testTitle,
    transaction_info: {
      source: 'custom',
    },
    start_timestamp: startTimestamp,
    timestamp: endTimestamp,
    environment,
    ...(release ? { release } : {}),
    contexts: {
      trace: {
        trace_id: traceId,
        span_id: transactionSpanId,
        op: NETWORK_SUMMARY_TRANSACTION_OP,
        status: normalizeSpanStatus(options.status),
      },
      device: {
        name: options.metrics.device.name,
        os_version: options.metrics.device.osVersion,
      },
    },
    tags: {
      ...baseTags,
      ...(isBatched ? { api_summary_batch: String(batchIndex + 1) } : {}),
    },
    measurements: isPrimary ? measurements : {},
    spans: batchSpans,
    extra: {
      test_file_path: mirroredScenarioAttributes.test_file_path,
      recording_url: mirroredScenarioAttributes.recording_url,
      github_job_url: mirroredScenarioAttributes.github_job_url,
      github_job_name: mirroredScenarioAttributes.github_job_name,
      test_tags: options.tags,
      ...(isPrimary
        ? {
            api_calls_summary: useCompactExtra
              ? compactSummaryForExtra
              : summary,
          }
        : {}),
      sentry_project_id: parsedDsn.projectId,
    },
  });

  // Pack all blueprints into transactions staying strictly under Sentry's
  // per-transaction span and byte limits (measured on the exact serialized
  // envelope). Small scenarios that fit in one transaction are sent as-is.
  // Larger scenarios send a tiny dedicated Batch 1 containing only the
  // scenario totals/measurements (so totals are never dropped as too_large),
  // followed by detail-only batches (api_summary_batch=2..N).
  const batches: {
    eventId: string;
    transactionSpanId: string;
    spans: MaterializedSpan[];
    isPrimary: boolean;
    useCompactExtra: boolean;
  }[] = [];

  const measureExactEnvelopeBytes = (
    eventId: string,
    payload: Record<string, unknown>,
  ): number =>
    Buffer.byteLength(
      buildTransactionEnvelope(parsedDsn.dsn, eventId, payload),
      'utf8',
    );

  const singleFitsSpanCap =
    primaryBlueprints.length + detailBlueprints.length <=
    MAX_SPANS_PER_TRANSACTION;
  let sentAsSingle = false;

  if (singleFitsSpanCap) {
    const eventId = createHexId(32);
    const transactionSpanId = createHexId(16);
    const allSpans = [
      ...primaryBlueprints.map((bp) => materializeSpan(bp, transactionSpanId)),
      ...detailBlueprints.map((bp) => materializeSpan(bp, transactionSpanId)),
    ];
    const singlePayload = buildPayload(
      eventId,
      transactionSpanId,
      allSpans,
      true,
      false,
      0,
      false,
    );
    if (
      measureExactEnvelopeBytes(eventId, singlePayload) <= MAX_ENVELOPE_BYTES
    ) {
      batches.push({
        eventId,
        transactionSpanId,
        spans: allSpans,
        isPrimary: true,
        useCompactExtra: false,
      });
      sentAsSingle = true;
    }
  }

  if (!sentAsSingle) {
    // Dedicated small Batch 1: only totals span + measurements + compact extra.
    const primaryEventId = createHexId(32);
    const primaryTransactionSpanId = createHexId(16);
    batches.push({
      eventId: primaryEventId,
      transactionSpanId: primaryTransactionSpanId,
      spans: primaryBlueprints.map((bp) =>
        materializeSpan(bp, primaryTransactionSpanId),
      ),
      isPrimary: true,
      useCompactExtra: true,
    });

    // Detail-only batches (api_summary_batch=2..N), each strictly under
    // MAX_SPANS_PER_TRANSACTION and MAX_ENVELOPE_BYTES.
    let detailCursor = 0;
    for (
      let batchIndex = 1;
      detailCursor < detailBlueprints.length;
      batchIndex++
    ) {
      const eventId = createHexId(32);
      const transactionSpanId = createHexId(16);
      const batchSpans: MaterializedSpan[] = [];
      const baseBytes = measureExactEnvelopeBytes(
        eventId,
        buildPayload(
          eventId,
          transactionSpanId,
          batchSpans,
          false,
          true,
          batchIndex,
          true,
        ),
      );
      let currentBytes = baseBytes;

      while (
        detailCursor < detailBlueprints.length &&
        batchSpans.length < MAX_SPANS_PER_TRANSACTION
      ) {
        const nextSpan = materializeSpan(
          detailBlueprints[detailCursor],
          transactionSpanId,
        );
        const nextSpanBytes =
          Buffer.byteLength(JSON.stringify(nextSpan), 'utf8') +
          (batchSpans.length > 0 ? 1 : 0);
        if (
          batchSpans.length > 0 &&
          currentBytes + nextSpanBytes > MAX_ENVELOPE_BYTES
        ) {
          break;
        }
        batchSpans.push(nextSpan);
        currentBytes += nextSpanBytes;
        detailCursor += 1;
      }

      batches.push({
        eventId,
        transactionSpanId,
        spans: batchSpans,
        isPrimary: false,
        useCompactExtra: true,
      });
    }
  }

  const isBatched = batches.length > 1;
  const totalSpans = batches.reduce((acc, b) => acc + b.spans.length, 0);
  if (isBatched) {
    logger.info(
      `Publishing API calls summary for "${options.testTitle}" in ${batches.length} batches (${totalSpans} total spans).`,
    );
  }

  let failedBatches = 0;
  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    const payload = buildPayload(
      batch.eventId,
      batch.transactionSpanId,
      batch.spans,
      batch.isPrimary,
      batch.useCompactExtra,
      i,
      isBatched,
    );
    const batchSuffix = isBatched ? ` (batch ${i + 1}/${batches.length})` : '';
    const sent = await sendTransaction({
      parsedDsn,
      eventId: batch.eventId,
      payload,
      label: `API calls summary for scenario "${options.testTitle}"${batchSuffix}`,
      successDetail:
        summary.status === 'captured'
          ? `${summary.total} requests, ${batch.spans.length} spans`
          : 'a capture error',
    });
    if (!sent) {
      failedBatches += 1;
    }
  }

  if (failedBatches > 0) {
    logger.warn(
      `Failed to upload ${failedBatches}/${batches.length} API calls summary batch(es) to Sentry for "${options.testTitle}".`,
    );
  }

  return failedBatches === 0;
}
