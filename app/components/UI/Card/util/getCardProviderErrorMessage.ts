import { strings } from '../../../../../locales/i18n';
import {
  CardProviderError,
  CardProviderErrorCode,
} from '../../../../core/Engine/controllers/card-controller/provider-types';

const UNKNOWN_ERROR_KEY = 'card.card_authentication.errors.unknown_error';
const RATE_LIMITED_STATUS = 429;
const RATE_LIMITED_KEY = 'card.card_authentication.errors.rate_limited';

/**
 * One user-facing string per provider error code. The `Record` type fails
 * the build when a new code is added without a message.
 */
export const CARD_PROVIDER_ERROR_MESSAGE_KEYS: Record<
  CardProviderErrorCode,
  string
> = {
  [CardProviderErrorCode.InvalidCredentials]:
    'card.card_authentication.errors.invalid_credentials',
  [CardProviderErrorCode.AccountDisabled]:
    'card.card_authentication.errors.account_disabled',
  [CardProviderErrorCode.InvalidOtp]:
    'card.card_authentication.errors.invalid_otp_code',
  [CardProviderErrorCode.Conflict]:
    'card.card_authentication.errors.conflict_error',
  [CardProviderErrorCode.Forbidden]:
    'card.card_authentication.errors.forbidden_error',
  [CardProviderErrorCode.NotFound]:
    'card.card_authentication.errors.not_found_error',
  [CardProviderErrorCode.NoCard]:
    'card.card_authentication.errors.no_card_error',
  [CardProviderErrorCode.InvalidRequest]:
    'card.card_authentication.errors.invalid_request_error',
  [CardProviderErrorCode.ServerError]:
    'card.card_authentication.errors.server_error',
  [CardProviderErrorCode.Timeout]:
    'card.card_authentication.errors.timeout_error',
  [CardProviderErrorCode.Network]:
    'card.card_authentication.errors.network_error',
  [CardProviderErrorCode.Unknown]: UNKNOWN_ERROR_KEY,
  [CardProviderErrorCode.MfaDestinationMismatch]:
    'card.mfa.errors.destination_mismatch',
  [CardProviderErrorCode.AuthRestartRequired]:
    'card.mfa.errors.restart_required',
};

/**
 * Backend `errorCode` values that need a more specific message than their
 * provider error code.
 */
export const CARD_PROVIDER_ERROR_CODE_OVERRIDES: Record<string, string> = {
  MFA_CODE_INVALID: 'card.mfa.errors.invalid_code',
  NO_VERIFIED_CONTACT: 'card.mfa.errors.no_verified_contact',
  MFA_ATTEMPTS_EXCEEDED: 'card.mfa.errors.attempts_exceeded',
  MFA_CODE_EXPIRED: 'card.mfa.errors.code_expired',
};

const UNEXPECTED_SIGN_IN_ERROR_CODES = new Set<CardProviderErrorCode>([
  CardProviderErrorCode.Unknown,
  CardProviderErrorCode.ServerError,
  CardProviderErrorCode.InvalidRequest,
  CardProviderErrorCode.Conflict,
  CardProviderErrorCode.Forbidden,
]);

/* eslint-disable @typescript-eslint/naming-convention -- analytics event properties are snake_case */
export interface CardSignInErrorReason {
  error_code: string;
  provider_error_code: string | null;
  status_code: number | null;
}
/* eslint-enable @typescript-eslint/naming-convention */

function resolveMessageKey(err: CardProviderError): string {
  const overrideKey = err.errorCode
    ? CARD_PROVIDER_ERROR_CODE_OVERRIDES[err.errorCode]
    : undefined;
  if (overrideKey) {
    return overrideKey;
  }
  if (err.statusCode === RATE_LIMITED_STATUS) {
    return RATE_LIMITED_KEY;
  }
  return CARD_PROVIDER_ERROR_MESSAGE_KEYS[err.code] ?? UNKNOWN_ERROR_KEY;
}

/**
 * Maps a Card provider error to localized copy. Never returns the provider
 * message or a raw backend code.
 */
export function getCardProviderErrorMessage(err: unknown): string {
  if (!(err instanceof CardProviderError)) {
    return strings(UNKNOWN_ERROR_KEY);
  }
  return strings(resolveMessageKey(err));
}

/**
 * Non-PII fields for unexpected sign-in failures reported to Sentry.
 */
export function getCardSignInErrorReason(err: unknown): CardSignInErrorReason {
  if (err instanceof CardProviderError) {
    return {
      error_code: err.code,
      provider_error_code: err.errorCode ?? null,
      status_code: err.statusCode ?? null,
    };
  }
  return {
    error_code: 'non_provider_error',
    provider_error_code: null,
    status_code: null,
  };
}

/**
 * Expected user mistakes (bad credentials, MFA, offline) stay out of Sentry.
 * Unexpected provider failures and anything that is not a provider error
 * are reported.
 */
export function isUnexpectedCardSignInError(err: unknown): boolean {
  if (!(err instanceof CardProviderError)) {
    return true;
  }
  return UNEXPECTED_SIGN_IN_ERROR_CODES.has(err.code);
}
