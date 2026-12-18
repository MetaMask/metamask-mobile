import { addBreadcrumb } from '@sentry/react-native';
import Logger from '#app/util/Logger';
import type { SocialAttempt } from '../client/SocialApiClient';

export function reportSocialAttempt({
  operation,
  durationMs,
  outcome,
  httpStatus,
  retry,
}: SocialAttempt): void {
  addBreadcrumb({
    category: 'social_service',
    data: {
      operation,
      durationMs,
      outcome,
      ...(httpStatus !== undefined && { httpStatus }),
      ...(retry && { retry }),
    },
  });
}

type SocialEndpoint =
  | 'feed'
  | 'create_profile'
  | 'update_profile'
  | 'check_username'
  | 'profile_accounts'
  | 'connect_x';

// Only allow known operation names, never URLs, query keys or identifiers.
const operations = new Set<string>([
  'auto_add_network',
  'check_username',
  'connect_x',
  'create_copy_trade_intent',
  'create_profile',
  'fetch_profile_accounts',
  'fetch_quotes',
  'invalidate_following_feed',
  'pull_to_refresh',
  'submit_tx',
  'update_profile',
]);

const failureKinds = [
  'http',
  'decode',
  'auth',
  'transport',
  'cancellation',
  'timeout',
] as const;

interface FailureFields {
  operation: string;
  kind: (typeof failureKinds)[number] | 'unknown';
  httpStatus?: number;
  durationMs?: number;
}

/** Only accept a structured HTTP status, never infer one from text. */
export function extractHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object' || !('httpStatus' in error)) {
    return undefined;
  }
  const status = error.httpStatus;
  return typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599
    ? status
    : undefined;
}

/** The only fields permitted to cross the reporting boundary. */
function failureFields(
  operation: string,
  error: unknown,
  durationMs?: number,
): FailureFields {
  const httpStatus = extractHttpStatus(error);
  const kind =
    error && typeof error === 'object' && 'kind' in error
      ? error.kind
      : undefined;
  return {
    operation: operations.has(operation) ? operation : 'unknown',
    kind:
      failureKinds.find((value) => value === kind) ??
      (httpStatus === undefined ? 'unknown' : 'http'),
    ...(httpStatus !== undefined && { httpStatus }),
    ...(durationMs !== undefined &&
      Number.isFinite(durationMs) &&
      durationMs >= 0 && { durationMs }),
  };
}

export interface SocialFailureContext {
  operation: string;
  durationMs?: number;
  /** An endpoint enables the legacy breadcrumb; its value isn't sent. */
  endpoint?: SocialEndpoint;
}

export function reportSocialFailure(
  error: unknown,
  context: SocialFailureContext,
  options?: { breadcrumb?: boolean },
): void {
  // The client already recorded this attempt, including tagged HttpErrors.
  if (
    error &&
    typeof error === 'object' &&
    'socialAttempt' in error &&
    error.socialAttempt === true
  ) {
    return;
  }

  const fields = failureFields(context.operation, error, context.durationMs);
  Logger.error(new Error('Social operation failed'), {
    tags: { feature: 'social', ...fields },
  });
  if (options?.breadcrumb !== false && context.endpoint !== undefined) {
    addBreadcrumb({
      category: 'social_service',
      level: 'error',
      data: { ...fields },
    });
  }
}
