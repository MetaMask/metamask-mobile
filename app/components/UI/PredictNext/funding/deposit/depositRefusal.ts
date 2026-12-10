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

const SIGNING_REFUSAL_PREFIX = 'PredictNext refused to sign deposit: ';

/** The wallet serializes signing errors, so preserve the refusal in the message. */
export class DepositSigningRefusal extends Error {
  constructor(refusal: DepositRefusal) {
    super(SIGNING_REFUSAL_PREFIX + refusal);
    this.name = 'DepositSigningRefusal';
  }
}

/** Read only known local refusal codes after the controller wraps the error. */
export function readDepositSigningRefusal(
  error: unknown,
): DepositRefusal | undefined {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('message' in error) ||
    typeof error.message !== 'string' ||
    !error.message.startsWith(SIGNING_REFUSAL_PREFIX)
  ) {
    return undefined;
  }
  const reason = error.message.slice(SIGNING_REFUSAL_PREFIX.length);
  switch (reason) {
    case 'plan_mismatch':
    case 'signature_unverified':
    case 'verification_unavailable':
    case 'address_expired':
      return reason;
    default:
      return undefined;
  }
}
