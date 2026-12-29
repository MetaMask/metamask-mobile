/**
 * Kalshi as a KYC vendor. The phone creates or links the Kalshi account with
 * device-signed calls that pass through kyc-api, then kyc-api opens the UKYC
 * session and the idOS relay runs the email and phone codes, SumSub and
 * Kalshi's verification. Activation belongs to Predict.
 */
export const KALSHI_KYC_VENDOR = {
  id: 'kalshi',
  loggerFeature: 'kalshi-kyc',
  /** Where a user finishes signing up or verifying with Kalshi itself. */
  webUrl: 'https://kalshi.com',
} as const;
