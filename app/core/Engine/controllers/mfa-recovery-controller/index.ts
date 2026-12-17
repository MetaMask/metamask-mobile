import {
  type MfaRecoveryControllerMessenger,
  type MfaRecoveryControllerState,
  RecoveryRegistrationLockProvider,
  UserStorageTrustedIdentifierStore,
} from '@metamask/mfa-recovery-controller';
import { mobilePasskeyAdapter } from '../../../../util/identity/mfa/passkeyAdapter';
import type { MessengerClientInitFunction } from '../../types';
import {
  getRecoveryRegistrationLockProviderMessenger,
  getUserStorageTrustedIdentifierStoreMessenger,
  type MfaRecoveryControllerInitMessenger,
} from '../../messengers/mfa-recovery-controller-messenger';
import { RecoveryIdentifierRouter } from './auth/identifier-auth-provider';
import { MobileMfaRecoveryController } from './mobile-mfa-recovery-controller';
import { createSrpSiweSignerFromMessenger } from './auth/srp-siwe-signer';
import { tryGetRegistrationUrl } from './config';
import { EmptyEscrowProvider } from './empty-escrow-provider';
import { identifierSessionStore } from '../../../MfaRecovery/identifierSessionCache';
import { withLockedApprovalFallback } from '../../../MfaRecovery/lockedApprovalMessenger';

/**
 * Whether a persisted pending operation names only escrows this build
 * configures. Mirrors the controller's audience check: every audience must be a
 * configured escrow id, in configured order, so an operation naming a removed
 * escrow (or lacking audiences) fails validation on every load.
 *
 * @param pending - Persisted `pendingOperation` value.
 * @param escrowIds - Ids of the escrows configured for this build.
 * @returns `true` when the operation's audiences match the configured escrows.
 */
function hasConfiguredAudiences(
  pending: unknown,
  escrowIds: string[],
): boolean {
  if (
    typeof pending !== 'object' ||
    pending === null ||
    !('mutation' in pending)
  ) {
    return false;
  }
  const { mutation } = pending;
  if (
    typeof mutation !== 'object' ||
    mutation === null ||
    !('audiences' in mutation)
  ) {
    return false;
  }
  const { audiences } = mutation;
  if (!Array.isArray(audiences)) {
    return false;
  }
  const expected = escrowIds.filter((id) => audiences.includes(id));
  return (
    audiences.length > 0 &&
    audiences.length === expected.length &&
    audiences.every((id, index) => id === expected[index])
  );
}

/**
 * Drops a persisted `pendingOperation` that the current build cannot resume:
 * a legacy encrypted JSON string from earlier preview builds, or an object whose
 * audiences name escrows this build no longer configures (such as the removed
 * Cubist escrow). Such operations would block new mutations, so they are cleared.
 * Operations whose audiences match the configured escrows are kept so they can
 * be resumed after restart.
 *
 * @param state - Persisted controller state, if any.
 * @param escrowIds - Ids of the escrows configured for this build.
 * @returns The state with an unusable `pendingOperation` cleared, or the input unchanged.
 */
function withoutStalePendingOperation(
  state: Partial<MfaRecoveryControllerState> | undefined,
  escrowIds: string[],
): Partial<MfaRecoveryControllerState> | undefined {
  const pending = state?.pendingOperation;
  if (pending === undefined || pending === null) {
    return state;
  }
  const isUsable =
    typeof pending !== 'string' && hasConfiguredAudiences(pending, escrowIds);
  return isUsable ? state : { ...state, pendingOperation: null };
}

/**
 * Initializes the MFA recovery controller with a placeholder escrow, the
 * platform passkey sheet, and SIWE signing with the primary SRP.
 */
export const mfaRecoveryControllerInit: MessengerClientInitFunction<
  MobileMfaRecoveryController,
  MfaRecoveryControllerMessenger,
  MfaRecoveryControllerInitMessenger
> = ({ controllerMessenger, initMessenger, persistedState }) => {
  const clearCaches = (): void => {
    identifierSessionStore.clear();
  };
  initMessenger.subscribe('KeyringController:lock', clearCaches);
  initMessenger.subscribe('AuthenticationController:stateChange', (state) => {
    if (!state.isSignedIn) {
      clearCaches();
    }
  });

  const escrows = [new EmptyEscrowProvider()];
  const controller = new MobileMfaRecoveryController({
    messenger: withLockedApprovalFallback(controllerMessenger),
    state: withoutStalePendingOperation(
      persistedState.MfaRecoveryController,
      escrows.map((escrow) => escrow.id),
    ),
    lockProvider: new RecoveryRegistrationLockProvider({
      baseUrl: tryGetRegistrationUrl(),
      messenger: getRecoveryRegistrationLockProviderMessenger(initMessenger),
      fetch: globalThis.fetch.bind(globalThis),
    }),
    identifierAuthProvider: new RecoveryIdentifierRouter({
      getPasskeyAssertion: mobilePasskeyAdapter.get,
      siweSigner: createSrpSiweSignerFromMessenger(initMessenger),
    }),
    trustedIdentifierStore: new UserStorageTrustedIdentifierStore({
      messenger: getUserStorageTrustedIdentifierStoreMessenger(initMessenger),
    }),
    escrows,
  });

  return { controller };
};
