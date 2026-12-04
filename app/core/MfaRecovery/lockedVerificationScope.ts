import type { VerificationToken } from '@metamask/profile-sync-controller/sdk';

/**
 * Holds the locked verification token of the recovery in progress. The token is
 * exposed only while {@link LockedVerificationScope.run} is running, so no other
 * approval request can borrow it.
 */
export class LockedVerificationScope {
  #token: VerificationToken | null = null;

  /**
   * @returns The locked verification token of the recovery in progress, or
   * `null` when none is in progress.
   */
  current(): VerificationToken | null {
    return this.#token;
  }

  /**
   * Runs `fn` with `token` as the verification token for any approval it
   * requests, and clears it afterwards, even on failure. Rejects without
   * running `fn` when another scope is already active, so an overlapping run
   * cannot clear the outer token.
   *
   * @param token - Verification token from the locked social MFA flow.
   * @param fn - The work that requests approvals.
   * @returns The result of `fn`.
   */
  async run<ReturnValue>(
    token: VerificationToken,
    fn: () => Promise<ReturnValue>,
  ): Promise<ReturnValue> {
    if (this.#token !== null) {
      throw new Error('A locked recovery is already in progress');
    }
    this.#token = token;
    try {
      return await fn();
    } finally {
      this.#token = null;
    }
  }
}

/** The one scope shared by the recovery service and the approval messenger. */
export const lockedVerificationScope = new LockedVerificationScope();
