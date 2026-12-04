import type {
  CompleteEnrollmentRequest,
  EnrolledCredential,
  TokenReason,
  VerificationChallenge,
} from '@metamask/profile-sync-controller/sdk';
import Logger from '../../Logger';

/**
 * Side effects a feature runs around the kit's credential changes. The kit
 * knows nothing of what they do: it calls every registered feature's hooks at
 * fixed points and combines their results with the rules on each hook.
 */
export interface MfaCredentialHooks {
  /**
   * Runs before Auth completes an enrollment, after the hooks registered
   * earlier. Rejecting stops the enrollment, and the flow shows the rejection
   * as the enrollment error.
   */
  beforeCompleteEnrollment?: (
    request: CompleteEnrollmentRequest,
  ) => Promise<void>;
  /**
   * Runs when the enrollment does not complete after this feature's
   * `beforeCompleteEnrollment` accepted it: a later feature's hook or Auth
   * rejected it. Its errors are reported, never thrown.
   */
  onCompleteEnrollmentFailed?: (
    request: CompleteEnrollmentRequest,
  ) => Promise<void>;
  /**
   * Runs after Auth completes an enrollment, while the flow is still active.
   * Not awaited; its errors are reported and never reach the flow or the
   * other features.
   */
  afterCompleteEnrollment?: (request: CompleteEnrollmentRequest) => void;
  /**
   * Runs before Auth removes a credential, after the hooks registered
   * earlier. Rejecting stops the removal, and the credential stays.
   */
  beforeRemoveCredential?: (
    credential: EnrolledCredential,
    reason: TokenReason,
  ) => Promise<void>;
  /**
   * Whether the flow must refuse a verification challenge Auth issued. The
   * challenge is refused when any feature refuses it or throws on it.
   */
  isVerificationChallengeRefused?: (
    challenge: VerificationChallenge,
  ) => boolean;
}

type RegisteredHooks = [id: string, hooks: MfaCredentialHooks];

const registered = new Map<string, MfaCredentialHooks>();

/**
 * Adds a feature's hooks. Features only add their own: none can replace or
 * remove another's.
 *
 * @param id - Names the feature, in error reports.
 * @param hooks - The feature's hooks.
 * @returns A function that removes these hooks.
 * @throws When hooks are already registered under `id`.
 */
export const registerMfaCredentialHooks = (
  id: string,
  hooks: MfaCredentialHooks,
): (() => void) => {
  if (registered.has(id)) {
    throw new Error(`MFA credential hooks are already registered for ${id}`);
  }
  registered.set(id, hooks);
  return () => {
    if (registered.get(id) === hooks) {
      registered.delete(id);
    }
  };
};

/** The hooks registered now, in registration order; later changes don't apply. */
const snapshot = (): RegisteredHooks[] => [...registered];

const reportHookError = (id: string, error: unknown): void => {
  Logger.error(
    error instanceof Error ? error : new Error('MFA credential hook failed'),
    { tags: { feature: 'mfa', mfaHooks: id } },
  );
};

/**
 * Completes an enrollment between every feature's hooks.
 *
 * @param request - The enrollment about to go to Auth.
 * @param complete - Sends the enrollment to Auth.
 * @returns What `complete` returns.
 */
export const completeEnrollmentWithHooks = async <Result>(
  request: CompleteEnrollmentRequest,
  complete: () => Promise<Result>,
): Promise<Result> => {
  const accepted: RegisteredHooks[] = [];
  let result: Result;
  try {
    for (const entry of snapshot()) {
      // In order: a feature may rely on an earlier one having accepted.
      // eslint-disable-next-line no-await-in-loop
      await entry[1].beforeCompleteEnrollment?.(request);
      accepted.push(entry);
    }
    result = await complete();
  } catch (error) {
    await Promise.all(
      accepted.map(async ([id, hooks]) => {
        try {
          await hooks.onCompleteEnrollmentFailed?.(request);
        } catch (hookError) {
          reportHookError(id, hookError);
        }
      }),
    );
    throw error;
  }
  for (const [id, hooks] of accepted) {
    Promise.resolve()
      .then(() => hooks.afterCompleteEnrollment?.(request))
      .catch((error: unknown) => reportHookError(id, error));
  }
  return result;
};

/**
 * Runs every feature's `beforeRemoveCredential` in order. The first rejection
 * stops the others and is rethrown.
 *
 * @param credential - The credential about to be removed.
 * @param reason - The operation removing it.
 */
export const runBeforeRemoveCredentialHooks = async (
  credential: EnrolledCredential,
  reason: TokenReason,
): Promise<void> => {
  for (const [, hooks] of snapshot()) {
    // eslint-disable-next-line no-await-in-loop
    await hooks.beforeRemoveCredential?.(credential, reason);
  }
};

/**
 * @param challenge - The verification challenge Auth issued.
 * @returns Whether any feature refuses the challenge or throws on it.
 */
export const isVerificationChallengeRefusedByHooks = (
  challenge: VerificationChallenge,
): boolean =>
  snapshot().some(([, hooks]) => {
    try {
      return hooks.isVerificationChallengeRefused?.(challenge) ?? false;
    } catch {
      return true;
    }
  });
