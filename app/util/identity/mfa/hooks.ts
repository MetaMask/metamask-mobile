import type {
  CompleteEnrollmentRequest,
  EnrolledCredential,
  TokenReason,
  VerificationChallenge,
} from '@metamask/profile-sync-controller/sdk';

/**
 * Side effects another feature runs around the kit's credential changes. The
 * kit knows nothing of what they do: it only calls them at fixed points and
 * honours what they return.
 */
export interface MfaCredentialHooks {
  /**
   * Runs before Auth completes an enrollment. Rejecting stops the enrollment,
   * and the flow shows the rejection as the enrollment error.
   */
  beforeCompleteEnrollment?: (
    request: CompleteEnrollmentRequest,
  ) => Promise<void>;
  /**
   * Runs when Auth rejects an enrollment `beforeCompleteEnrollment` accepted.
   * Its errors are ignored: Auth's error is the one the flow shows.
   */
  onCompleteEnrollmentFailed?: (
    request: CompleteEnrollmentRequest,
  ) => Promise<void>;
  /**
   * Runs after Auth completes an enrollment, while the flow is still active.
   * Not awaited, and its errors are ignored.
   */
  afterCompleteEnrollment?: (request: CompleteEnrollmentRequest) => void;
  /**
   * Runs before Auth removes a credential. Rejecting stops the removal, and
   * the credential stays.
   */
  beforeRemoveCredential?: (
    credential: EnrolledCredential,
    reason: TokenReason,
  ) => Promise<void>;
  /**
   * Whether the flow must refuse a verification challenge Auth issued. A
   * refused challenge, or one this throws on, fails with `invalid_response`.
   */
  isVerificationChallengeRefused?: (
    challenge: VerificationChallenge,
  ) => boolean;
}

let hooks: MfaCredentialHooks = {};

/**
 * Replaces the hooks the kit calls. One feature registers them at startup.
 *
 * @param next - The hooks to call from now on.
 */
export const setMfaCredentialHooks = (next: MfaCredentialHooks): void => {
  hooks = next;
};

/** @returns The registered hooks, or none. */
export const getMfaCredentialHooks = (): MfaCredentialHooks => hooks;
