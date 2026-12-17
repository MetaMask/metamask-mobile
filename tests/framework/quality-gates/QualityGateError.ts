export const QUALITY_GATE_RETRY_ABORTED_ERROR_NAME =
  'QualityGateRetryAbortedError';

export const QUALITY_GATE_RETRY_ABORTED_ANNOTATION =
  'quality-gate-retry-aborted';

export interface QualityGateResultLike {
  annotations?: { type: string; description?: string }[];
  error?: {
    message?: string;
    stack?: string;
    name?: string;
    isQualityGateRetryAbort?: boolean;
  };
  errors?: {
    message?: string;
    stack?: string;
    name?: string;
    isQualityGateRetryAbort?: boolean;
  }[];
}

/**
 * Custom error class for Quality Gate failures.
 * Tests that fail with this error should NOT be retried
 * because the performance measurement was successful - only the threshold was exceeded.
 */
class QualityGateError extends Error {
  isQualityGateError: boolean;

  constructor(message: string) {
    super(message);
    this.name = 'QualityGateError';
    this.isQualityGateError = true;
    // Suppress stack trace so Playwright reporters don't show code snippets —
    // the violation message is already self-explanatory.
    this.stack = `QualityGateError: ${message}`;
  }
}

/**
 * Thrown by the performance fixture when Playwright retries a test whose
 * earlier attempt already failed a quality gate. Subclasses QualityGateError
 * so existing quality-gate error checks still match while allowing reporters
 * to distinguish a retry-abort guard from a real test failure.
 */
export class QualityGateRetryAbortedError extends QualityGateError {
  isQualityGateRetryAbort: boolean;

  constructor(testTitle: string) {
    const message = `Quality Gates failed on a previous attempt for "${testTitle}". Retries are not allowed for quality gate failures.`;
    super(message);
    this.name = QUALITY_GATE_RETRY_ABORTED_ERROR_NAME;
    this.isQualityGateRetryAbort = true;
    this.stack = `${QUALITY_GATE_RETRY_ABORTED_ERROR_NAME}: ${message}`;
  }
}

/**
 * Returns true when a Playwright test result failed only because the
 * quality-gate retry-abort guard prevented re-running a test that already
 * failed a quality gate on an earlier attempt.
 */
export function isQualityGateRetryAbortedResult(
  result: QualityGateResultLike,
): boolean {
  if (
    result.annotations?.some(
      (annotation) => annotation.type === QUALITY_GATE_RETRY_ABORTED_ANNOTATION,
    )
  ) {
    return true;
  }

  const errors = [result.error, ...(result.errors ?? [])].filter(
    (err): err is NonNullable<QualityGateResultLike['error']> => Boolean(err),
  );

  return errors.some(
    (err) =>
      err.isQualityGateRetryAbort === true ||
      err.name === QUALITY_GATE_RETRY_ABORTED_ERROR_NAME ||
      Boolean(err.message?.includes(QUALITY_GATE_RETRY_ABORTED_ERROR_NAME)) ||
      Boolean(err.stack?.includes(QUALITY_GATE_RETRY_ABORTED_ERROR_NAME)),
  );
}

export default QualityGateError;
