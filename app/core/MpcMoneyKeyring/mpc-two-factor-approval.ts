import type { MpcApprovalOperation } from '@metamask/eth-money-mpc-keyring';
import type {
  MfaApproval,
  RequestMfaApprovalRequest,
} from '@metamask/profile-sync-controller/sdk';
import { bytesToHex } from '@metamask/utils';
import {
  MONEY_MPC_KEY_MANAGEMENT_MAX_SESSION_AGE_MS,
  MONEY_MPC_SIGN_OPERATION,
} from './constants';
import { MPC_CLOUD_URL } from './mpc-money-keyring-builder';

/** The MPC service host, as the auth API lists it in its allowed audiences. */
export const getMpcApprovalAudience = () => new URL(MPC_CLOUD_URL).host;

export interface MpcTwoFactorApprovalOptions {
  requestMfaApproval: (
    request: RequestMfaApprovalRequest,
  ) => Promise<MfaApproval>;
  /** Verifies the user using the session policy for the operation. */
  verify: (reason: string, maxSessionAgeMs: number) => Promise<void>;
}

export const createMpcTwoFactorApproval =
  ({ requestMfaApproval, verify }: MpcTwoFactorApprovalOptions) =>
  async (
    hash: Uint8Array,
    operation: MpcApprovalOperation,
  ): Promise<string> => {
    const isSigning = operation === 'sign';
    const reason = isSigning
      ? MONEY_MPC_SIGN_OPERATION
      : `money.mpc.${operation}`;
    const request: RequestMfaApprovalRequest = {
      requestHash: bytesToHex(hash),
      audiences: [getMpcApprovalAudience()],
      requireVerification: true,
      includeIdentifiers: false,
      reason: { operation: reason },
    };
    // Restore can follow a recent verification; signing always prompts.
    await verify(
      reason,
      isSigning ? 0 : MONEY_MPC_KEY_MANAGEMENT_MAX_SESSION_AGE_MS,
    );
    return (await requestMfaApproval(request)).approval;
  };
