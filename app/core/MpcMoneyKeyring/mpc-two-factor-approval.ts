import type {
  MfaApproval,
  RequestMfaApprovalRequest,
} from '@metamask/profile-sync-controller/sdk';
import { bytesToHex } from '@metamask/byte-utils';
import { MONEY_MPC_SIGN_OPERATION } from './constants';
import { MPC_CLOUD_URL } from './mpc-money-keyring-builder';

/** The MPC service host, as the auth API lists it in its allowed audiences. */
export const getMpcApprovalAudience = () => new URL(MPC_CLOUD_URL).host;

export interface MpcTwoFactorApprovalOptions {
  requestMfaApproval: (
    request: RequestMfaApprovalRequest,
  ) => Promise<MfaApproval>;
  /** Runs a fresh 2-step verification prompt. */
  verify: () => Promise<void>;
}

// Every signature gets its own verification, so it always prompts.
export const createMpcTwoFactorApproval =
  ({ requestMfaApproval, verify }: MpcTwoFactorApprovalOptions) =>
  async (hash: Uint8Array): Promise<string> => {
    const request: RequestMfaApprovalRequest = {
      requestHash: bytesToHex(hash),
      audiences: [getMpcApprovalAudience()],
      requireVerification: true,
      includeIdentifiers: false,
      reason: { operation: MONEY_MPC_SIGN_OPERATION },
    };
    await verify();
    return (await requestMfaApproval(request)).approval;
  };
