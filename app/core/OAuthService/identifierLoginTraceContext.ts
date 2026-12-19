import type { TraceContext } from '../../util/trace';

/**
 * Parent trace context for spans emitted inside
 * `MfaRecoveryController.authenticateIdentifier`.
 *
 * `authenticateIdentifier` only takes the identifier, so the social-login
 * attempt's trace context cannot be passed to the identifier auth provider as an
 * argument. {@link OAuthService.handleOAuthLogin} rejects a second login while
 * one is in progress, so at most one identifier login runs at a time and a
 * module-level value is safe.
 *
 * Type-only import: this module stays free of runtime dependencies so the
 * provider, which Engine loads, can read it without a cycle.
 */
let parentTraceContext: TraceContext | undefined;

/**
 * @returns The parent trace context of the identifier login in progress, if any.
 */
export function getIdentifierLoginParentTraceContext():
  | TraceContext
  | undefined {
  return parentTraceContext;
}

/**
 * Runs `run` with `traceContext` as the parent of spans emitted by the
 * identifier auth provider, and restores the previous value afterwards.
 *
 * @param traceContext - Parent trace context, usually the social-login attempt.
 * @param run - The identifier login to run.
 * @returns Whatever `run` resolves to.
 */
export async function withIdentifierLoginParentTraceContext<Result>(
  traceContext: TraceContext | undefined,
  run: () => Promise<Result>,
): Promise<Result> {
  const previousTraceContext = parentTraceContext;
  parentTraceContext = traceContext;
  try {
    return await run();
  } finally {
    parentTraceContext = previousTraceContext;
  }
}
