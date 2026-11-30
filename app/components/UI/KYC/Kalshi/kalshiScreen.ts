import type { KycStep } from '@metamask/kyc-controller';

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
  | 'error';

/**
 * Picks the page for the step kyc-api decided.
 *
 * @param step - The step kyc-api decided, or `null` / `undefined` before it
 * answered.
 * @returns The page to show.
 */
export function deriveKalshiScreen(
  step: KycStep | null | undefined,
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
    default:
      return 'error';
  }
}
