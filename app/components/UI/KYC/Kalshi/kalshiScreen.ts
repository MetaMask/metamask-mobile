import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';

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
  | 'vendorMfa'
  | 'phone'
  | 'sumsub'
  | 'waiting'
  | 'rejected'
  | 'done'
  | 'error';

/**
 * Picks the page for the step kyc-api decided.
 *
 * @param step - The step kyc-api decided, or `null` / `undefined` before it
 * answered.
 * @param status - How verification is going, as kyc-api reported it.
 * @param stepReadFailed - Whether the last step read failed.
 * @returns The page to show.
 */
export function deriveKalshiScreen(
  step: KycStepObject | null | undefined,
  status: KycStepStatus | null,
  stepReadFailed = false,
): KalshiScreen {
  if (stepReadFailed) {
    return 'error';
  }
  if (step == null) {
    return 'loading';
  }
  switch (step.id) {
    case 'mfa':
      return 'confirm';
    case 'terms':
      return 'terms';
    case 'kalshi_email_link':
      return 'email';
    case 'kalshi_mfa_challenge':
      return 'vendorMfa';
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
 * Picks the page for a finished flow, which the status decides. A `retry`
 * still open at the decision goes to the SumSub page, whose retry screen says
 * what to redo, rather than waiting on a review that will not move.
 *
 * @param status - How verification went.
 * @returns The page to show.
 */
function decisionScreen(status: KycStepStatus | null): KalshiScreen {
  switch (status) {
    case 'approved':
      return 'done';
    case 'rejected':
      return 'rejected';
    case 'retry':
      return 'sumsub';
    default:
      return 'waiting';
  }
}
