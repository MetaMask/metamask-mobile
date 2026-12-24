import { verifyOrEnroll } from '../../../util/identity/mfa/useMfa';
import { MfaFlowError } from '../../../util/identity/mfa/engine/errors';
import { getVerifiableMethods } from '../../../util/identity/mfa/engine/planner';
import type { EnrolledCredential } from '@metamask/profile-sync-controller/sdk';
import type {
  MfaFlowResult,
  VerifyOrEnrollOptions,
} from '../../../util/identity/mfa/engine/types';

/**
 * Verifies with the passkey first when the user also has another method, and
 * shows every method when the passkey sheet is cancelled.
 *
 * @param options - The verification, without `verifyWith` and `verifyOnly`.
 * @param credentials - The profile's enrolled credentials.
 * @returns The kit's result.
 */
export const verifyMoneyMfa = async (
  options: Omit<
    VerifyOrEnrollOptions,
    'verifyWith' | 'verifyOnly' | 'passkeyImmediateOnly'
  >,
  credentials: EnrolledCredential[],
): Promise<MfaFlowResult> => {
  const usable = getVerifiableMethods(credentials, 'mobile').filter((method) =>
    options.methods.includes(method),
  );
  if (usable[0] === 'passkey' && usable.length > 1) {
    try {
      return await verifyOrEnroll({
        ...options,
        verifyOnly: true,
        verifyWith: 'passkey',
        passkeyImmediateOnly: true,
      });
    } catch (error) {
      if (
        !(error instanceof MfaFlowError) ||
        error.mfaCode !== 'flow_cancelled'
      ) {
        throw error;
      }
    }
  }
  return verifyOrEnroll({
    ...options,
    verifyOnly: true,
    verifyWith: options.methods,
  });
};
