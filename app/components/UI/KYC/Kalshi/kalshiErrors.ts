import {
  getKycKalshiErrorCode,
  type KycKalshiErrorCode,
} from '@metamask/kyc-controller';
import { strings } from '../../../../../locales/i18n';

/**
 * What the user reads for the codes that mean something to them. The wrong
 * code stays on the code screen, so its message says how to get another. A
 * rejected request is safe to send again, because the next attempt is signed
 * anew. A code with no message of its own gets a generic one that keeps the
 * code for support.
 */
const getMessages = (): Partial<Record<KycKalshiErrorCode, string>> => ({
  invalid_or_expired_code: strings(
    'kyc.kalshi_onboarding.errors.invalid_or_expired_code',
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
 * Whether the failure says the session is past the email code, so the screen
 * should ask kyc-api where the user is instead of staying put.
 *
 * @param error - The failure from a controller call.
 * @returns Whether to read the step again.
 */
export const shouldRefreshAfter = (error: unknown): boolean =>
  getKycKalshiErrorCode(error) === 'session_not_in_email_verification';

/**
 * Whether `startSession` refused because no session exists and none can be
 * created without MetaMask's MFA token. The controller throws a plain error
 * for this, so its message is the only signal.
 *
 * @param error - The failure from `startSession`.
 * @returns Whether MetaMask has to confirm the user again.
 */
// TODO: Ask @metamask/kyc-controller to make `startSession` throw a typed error
// with the code `aal2_token_required` instead of a plain Error. Then replace the
// message match below with a code check, like `getKycKalshiErrorCode` above.
export const isAal2TokenRequiredError = (error: unknown): boolean =>
  error instanceof Error && /aal2Token is required/u.test(error.message);
