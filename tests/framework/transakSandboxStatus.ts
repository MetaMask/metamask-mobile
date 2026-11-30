/**
 * Classifies a Headless Buy sandbox run for the unattended pod runner
 * (scripts/headless-buy-sandbox-run.sh). A rejected Transak token or a
 * Cloudflare block is an environment problem, not a product failure, so the
 * caller can re-mint the token or move to a whitelisted IP instead of filing
 * a bug.
 */

/** Thrown by the sandbox flow when the seeded token does not sign the user in. */
export const TRANSAK_TOKEN_REJECTED_MARKER = 'TRANSAK_SANDBOX_TOKEN_REJECTED';

/** Thrown by the sandbox flow when no stored token is configured. */
export const TRANSAK_TOKEN_MISSING_MARKER = 'TRANSAK_SANDBOX_TOKEN_MISSING';

export type SandboxRunStatus = 'pass' | 'fail' | 'needs-remint' | 'blocked';
export type SandboxTestStatus = SandboxRunStatus | 'skipped';

export interface SandboxTestResult {
  title: string;
  status: SandboxTestStatus;
  /** Playwright status of the last attempt. */
  playwrightStatus: string;
  durationMs: number;
  error?: string;
  screenshots: string[];
}

export interface SandboxRunResult {
  status: SandboxRunStatus;
  reason?: string;
  tests: SandboxTestResult[];
  screenshots: string[];
  generatedAt: string;
}

const CLOUDFLARE_BLOCK_PATTERNS = [
  /attention required!?\s*\|\s*cloudflare/i,
  /sorry, you have been blocked/i,
  /cloudflare ray id/i,
  /error code:?\s*1020/i,
  /cf-error-details/i,
  /\b403\b[\s\S]{0,400}cloudflare|cloudflare[\s\S]{0,400}\b403\b/i,
];

// Transak-specific only: the MetaMask ramps API also answers
// "invalid access token" for its own auth, which is not a Transak problem.
const TOKEN_REJECTED_PATTERNS = [
  new RegExp(TRANSAK_TOKEN_REJECTED_MARKER),
  new RegExp(TRANSAK_TOKEN_MISSING_MARKER),
  /Transak (?:GET|POST|PUT|PATCH|DELETE) \S+ 401\b/,
  /Transak error body:[^\n]*(?:invalid|expired)[^\n]*token|Transak error body:[^\n]*token[^\n]*(?:invalid|expired)/i,
  /Authentication token has expired\. Please log in again/,
];

const ERROR_MAX_LENGTH = 500;

/**
 * Removes anything that looks like a bearer token or JWT before an error is
 * written to the result file.
 *
 * @param text - Raw text.
 * @returns Redacted text.
 */
export function redactSecrets(text: string): string {
  return text
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[redacted-jwt]')
    .replace(/(authorization["':\s]+)[^\s"',}]+/gi, '$1[redacted]')
    .replace(/(apiKey["':=\s]+)[^\s"',}&]+/gi, '$1[redacted]');
}

/**
 * Classifies one failed test from its error and output.
 *
 * @param text - Error message, stack, stdout and stderr for the test.
 * @returns blocked, needs-remint, or fail.
 */
export function classifyFailureText(
  text: string,
): Exclude<SandboxRunStatus, 'pass'> {
  if (CLOUDFLARE_BLOCK_PATTERNS.some((pattern) => pattern.test(text))) {
    return 'blocked';
  }
  if (TOKEN_REJECTED_PATTERNS.some((pattern) => pattern.test(text))) {
    return 'needs-remint';
  }
  return 'fail';
}

const RUN_STATUS_PRIORITY: SandboxRunStatus[] = [
  'blocked',
  'needs-remint',
  'fail',
  'pass',
];

/**
 * Rolls per-test statuses up into one run status. An environment problem
 * outranks a test failure because it makes the other results unreliable.
 *
 * @param tests - Per-test results.
 * @returns The run status.
 */
export function summarizeRunStatus(
  tests: SandboxTestResult[],
): SandboxRunStatus {
  const ran = tests.filter((test) => test.status !== 'skipped');
  if (ran.length === 0) {
    return 'fail';
  }
  for (const status of RUN_STATUS_PRIORITY) {
    if (ran.some((test) => test.status === status)) {
      return status;
    }
  }
  return 'fail';
}

interface PlaywrightOutputChunk {
  text?: string;
  buffer?: string;
}

interface PlaywrightAttachment {
  name?: string;
  path?: string;
  contentType?: string;
}

interface PlaywrightError {
  message?: string;
  stack?: string;
}

interface PlaywrightTestResult {
  status?: string;
  duration?: number;
  error?: PlaywrightError;
  errors?: PlaywrightError[];
  stdout?: PlaywrightOutputChunk[];
  stderr?: PlaywrightOutputChunk[];
  attachments?: PlaywrightAttachment[];
}

interface PlaywrightSpec {
  title?: string;
  tests?: { projectName?: string; results?: PlaywrightTestResult[] }[];
}

interface PlaywrightSuite {
  title?: string;
  specs?: PlaywrightSpec[];
  suites?: PlaywrightSuite[];
}

export interface PlaywrightJsonReport {
  suites?: PlaywrightSuite[];
  errors?: PlaywrightError[];
}

const chunkText = (chunks: PlaywrightOutputChunk[] = []): string =>
  chunks
    .map(
      (chunk) =>
        chunk.text ??
        (chunk.buffer ? Buffer.from(chunk.buffer, 'base64').toString() : ''),
    )
    .join('');

const errorText = (result: PlaywrightTestResult): string =>
  [result.error, ...(result.errors ?? [])]
    .filter((error): error is PlaywrightError => Boolean(error))
    .map((error) => `${error.message ?? ''}\n${error.stack ?? ''}`)
    .join('\n');

function collectSpecs(
  suites: PlaywrightSuite[] = [],
  parents: string[] = [],
): { title: string; spec: PlaywrightSpec }[] {
  return suites.flatMap((suite) => {
    const path = suite.title ? [...parents, suite.title] : parents;
    return [
      ...(suite.specs ?? []).map((spec) => ({
        title: [...path, spec.title ?? ''].filter(Boolean).join(' > '),
        spec,
      })),
      ...collectSpecs(suite.suites, path),
    ];
  });
}

/**
 * Builds the pod result from a Playwright JSON report.
 *
 * @param report - Parsed Playwright JSON report, or undefined if none was written.
 * @param options - Extra context.
 * @param options.runLog - Combined runner output, scanned when a test failed.
 * @param options.now - Clock for `generatedAt`.
 * @returns The run result.
 */
export function buildSandboxRunResult(
  report: PlaywrightJsonReport | undefined,
  { runLog = '', now = new Date() }: { runLog?: string; now?: Date } = {},
): SandboxRunResult {
  const tests: SandboxTestResult[] = [];
  for (const { title, spec } of collectSpecs(report?.suites)) {
    for (const test of spec.tests ?? []) {
      const results = test.results ?? [];
      const last = results[results.length - 1];
      if (!last) {
        continue;
      }
      const screenshots = results
        .flatMap((result) => result.attachments ?? [])
        .filter(
          (attachment) =>
            attachment.path && attachment.contentType?.startsWith('image/'),
        )
        .map((attachment) => attachment.path as string);
      const base = {
        title: test.projectName ? `[${test.projectName}] ${title}` : title,
        playwrightStatus: last.status ?? 'unknown',
        durationMs: last.duration ?? 0,
        screenshots,
      };
      if (last.status === 'passed') {
        tests.push({ ...base, status: 'pass' });
        continue;
      }
      if (last.status === 'skipped') {
        tests.push({ ...base, status: 'skipped' });
        continue;
      }
      const error = errorText(last);
      const detail = `${error}\n${chunkText(last.stdout)}\n${chunkText(last.stderr)}`;
      tests.push({
        ...base,
        status: classifyFailureText(detail),
        error: redactSecrets(error.trim()).slice(0, ERROR_MAX_LENGTH),
      });
    }
  }

  // Output Playwright did not tie to a test (for example a global setup error).
  const globalErrors = (report?.errors ?? [])
    .map((error) => error.message ?? '')
    .join('\n');
  let status = summarizeRunStatus(tests);
  let reason: string | undefined;
  if (tests.length === 0) {
    const text = `${globalErrors}\n${runLog}`;
    status = classifyFailureText(text);
    reason = report ? 'no tests ran' : 'no Playwright report was written';
  } else if (status === 'fail') {
    // A token or block message can land only in the runner log.
    const fromLog = classifyFailureText(runLog);
    if (fromLog !== 'fail') {
      status = fromLog;
      reason = 'classified from the run log';
    }
  }

  return {
    status,
    ...(reason ? { reason } : {}),
    tests,
    screenshots: tests.flatMap((test) => test.screenshots),
    generatedAt: now.toISOString(),
  };
}
