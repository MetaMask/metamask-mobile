import {
  getKycKalshiErrorCode,
  KycApiError,
  type KycKalshiErrorCode,
} from '@metamask/kyc-controller';
import { strings } from '../../../../../locales/i18n';

/**
 * Codes that mean this Kalshi account can't be linked from this sign-up, so
 * the screen stops instead of offering another try. Another sign-up of the
 * user's may already hold the account. An account that never finished
 * signing up, and a link that has to start again, are not among them: each
 * has its own page.
 */
const VENDOR_ACCOUNT_STOP_CODES = new Set<KycKalshiErrorCode>([
  'vendor_account_blocked',
  'vendor_account_deactivated',
  'vendor_user_id_bound_to_other_user',
]);

/**
 * What the user reads for the codes that mean something to them. The wrong
 * code stays on the code screen, so its message says how to get another. A
 * rejected request is safe to send again, because the next attempt is signed
 * anew. A code with no message of its own gets a generic one that keeps the
 * code for support.
 */
const getMessages = (): Partial<Record<KycKalshiErrorCode, string>> => ({
  otp_incorrect: strings('kyc.kalshi_onboarding.errors.otp_incorrect'),
  otp_expired: strings('kyc.kalshi_onboarding.errors.otp_expired'),
  phone_invalid: strings('kyc.kalshi_onboarding.errors.phone_invalid'),
  vendor_rate_limited: strings('kyc.kalshi_onboarding.errors.rate_limited'),
  vendor_account_blocked: strings(
    'kyc.kalshi_onboarding.errors.vendor_account_blocked',
  ),
  vendor_account_deactivated: strings(
    'kyc.kalshi_onboarding.errors.vendor_account_blocked',
  ),
  vendor_account_conflict: strings(
    'kyc.kalshi_onboarding.errors.vendor_account_conflict',
  ),
  vendor_user_id_bound_to_other_user: strings(
    'kyc.kalshi_onboarding.errors.vendor_user_id_bound_to_other_user',
  ),
  kalshi_signed_request_rejected: strings(
    'kyc.kalshi_onboarding.errors.signed_request_rejected',
  ),
  kalshi_signed_request_sub_mismatch: strings(
    'kyc.kalshi_onboarding.errors.signed_request_sub_mismatch',
  ),
  kalshi_signed_request_email_mismatch: strings(
    'kyc.kalshi_onboarding.errors.signed_request_email_mismatch',
  ),
  kalshi_signed_request_a2t_invalid: strings(
    'kyc.kalshi_onboarding.errors.signed_request_a2t_invalid',
  ),
  kalshi_signed_request_a2t_missing: strings(
    'kyc.kalshi_onboarding.errors.signed_request_a2t_invalid',
  ),
  kalshi_account_exists: strings('kyc.kalshi_onboarding.errors.account_exists'),
  idos_relay_unavailable: strings(
    'kyc.kalshi_onboarding.errors.relay_unavailable',
  ),
  not_found: strings('kyc.kalshi_onboarding.errors.not_found'),
});

/**
 * The message for a failure that carries a relay code.
 *
 * @param error - The failure from a controller call.
 * @returns The message, or `undefined` when the failure has no relay code.
 */
export const describeKalshiError = (error: unknown): string | undefined => {
  const code = getKycKalshiErrorCode(error);
  if (!code) {
    return undefined;
  }
  return (
    getMessages()[code] ??
    strings('kyc.kalshi_onboarding.errors.unknown_code', { code })
  );
};

/**
 * Whether the failure says the session is past the code this screen asks
 * for, so the screen should ask kyc-api where the user is instead of staying
 * put.
 *
 * @param error - The failure from a controller call.
 * @returns Whether the screen's step is stale and should be read again.
 */
export const isStepStale = (error: unknown): boolean => {
  const code = getKycKalshiErrorCode(error);
  return (
    code === 'session_not_in_email_verification' ||
    code === 'session_not_in_vendor_mfa'
  );
};

/**
 * The stop message for a Kalshi account the app can't link: blocked,
 * deactivated, or held by another sign-up of the user's.
 *
 * @param error - The failure from the email code or a vendor MFA call.
 * @returns The message, or `undefined` when another try could work.
 */
export const getVendorAccountStopMessage = (
  error: unknown,
): string | undefined => {
  const code = getKycKalshiErrorCode(error);
  return code && VENDOR_ACCOUNT_STOP_CODES.has(code)
    ? describeKalshiError(error)
    : undefined;
};

/**
 * Whether the Kalshi account exists but its sign-up or KYC with Kalshi was
 * never finished. kyc-api answers 409 `vendor_account_unfinished` from the
 * email code and both vendor MFA calls, and the app sends the user to Kalshi
 * instead of showing an error.
 *
 * @param error - The failure from a controller call.
 * @returns Whether to show the Continue on Kalshi page.
 */
export const isKalshiAccountUnfinished = (error: unknown): boolean =>
  getKycKalshiErrorCode(error) === 'vendor_account_unfinished';

/**
 * Whether Kalshi's binding for the account changed during the link (it is
 * bound elsewhere now, or the email got an account meanwhile). The relay
 * answers 409 `vendor_account_conflict` and the link has to start again, so
 * the screen offers that instead of an error.
 *
 * @param error - The failure from the email code or a vendor MFA call.
 * @returns Whether to offer to start the link again.
 */
export const isKalshiLinkConflict = (error: unknown): boolean =>
  getKycKalshiErrorCode(error) === 'vendor_account_conflict';

/**
 * How long to wait before sending another code, from the `Retry-After` kyc-api
 * forwards on a 429.
 *
 * @param error - The failure from a vendor MFA call.
 * @returns Whole seconds, or `undefined` when the failure has none.
 */
export const getRetryAfterSeconds = (error: unknown): number | undefined => {
  const retryAfterSeconds =
    error instanceof KycApiError ? error.retryAfterSeconds : undefined;
  return retryAfterSeconds !== undefined && retryAfterSeconds > 0
    ? retryAfterSeconds
    : undefined;
};

/**
 * Whether Kalshi refused to send another code this soon. The relay answers
 * 429 within 30 seconds of the last code.
 *
 * @param error - The failure from a vendor MFA call.
 * @returns Whether to wait out the cooldown quietly.
 */
export const isVendorRateLimited = (error: unknown): boolean =>
  getKycKalshiErrorCode(error) === 'vendor_rate_limited' ||
  (error as { httpStatus?: unknown } | undefined)?.httpStatus === 429;

/**
 * Whether `startSession` needs a MetaMask MFA token. The controller throws a
 * plain error, so the message is the only signal.
 *
 * @param error - The failure from `startSession`.
 * @returns Whether MetaMask has to confirm the user again.
 */
// TODO: Have @metamask/kyc-controller throw a typed `aal2_token_required` error,
// then match on its code like `getKycKalshiErrorCode`.
export const isAal2TokenRequiredError = (error: unknown): boolean =>
  error instanceof Error && /aal2Token is required/u.test(error.message);
