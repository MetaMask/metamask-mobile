import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';

/**
 * The pages of the Kalshi onboarding flow, one per kyc-api step. A step with
 * more than one part, such as an address and then its code, switches between
 * them inside its page.
 */
export type KalshiScreen =
  | 'loading'
  | 'confirm'
  | 'terms'
  | 'email'
  | 'phone'
  | 'sumsub'
  | 'waiting'
  | 'retry'
  | 'done'
  | 'error';

/**
 * Picks the page for the step kyc-api decided.
 *
 * @param step - The step kyc-api decided, or `null` / `undefined` before it
 * answered.
 * @param status - How verification is going, as kyc-api reported it.
 * @returns The page to show.
 */
export function deriveKalshiScreen(
  step: KycStep | null | undefined,
  status: KycStepStatus | null,
): KalshiScreen {
  switch (step) {
    case undefined:
    case null:
      return 'loading';
    case 'mfa':
      return 'confirm';
    case 'terms':
      return 'terms';
    case 'kalshi_email_link':
      return 'email';
    case 'kalshi_phone_link':
      return 'phone';
    case 'sumsub':
      return 'sumsub';
    case 'decision':
      return decisionScreen(status);
    default:
      return 'error';
  }
}

/**
 * Picks the page for a finished flow, which the status decides. A rejected or
 * retry review both let the user try identity verification again, so both
 * show the retry page rather than a dead end.
 *
 * @param status - How verification went.
 * @returns The page to show.
 */
function decisionScreen(status: KycStepStatus | null): KalshiScreen {
  switch (status) {
    case 'approved':
      return 'done';
    case 'rejected':
    case 'retry':
      return 'retry';
    default:
      return 'waiting';
  }
}
