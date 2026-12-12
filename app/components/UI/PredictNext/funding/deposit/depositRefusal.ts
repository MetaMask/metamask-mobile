import type { DepositSignatureFailureReason } from './checkDepositPlan';

export type DepositRefusal =
  | 'plan_mismatch'
  | 'signature_unverified'
  | 'verification_unavailable'
  | 'address_expired';

/** Separate a mismatched plan from a trust input the app cannot use right now. */
export function signatureRefusal(
  reason: DepositSignatureFailureReason,
): DepositRefusal {
  switch (reason) {
    case 'expired':
      return 'address_expired';
    case 'flags-not-loaded':
    case 'venue-disabled':
    case 'no-usable-keys':
    case 'missing-audience':
    case 'missing-expected-subject':
    case 'audience-mismatch':
    case 'user-mismatch':
      return 'verification_unavailable';
    default:
      return 'signature_unverified';
  }
}
