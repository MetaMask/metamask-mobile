import {
  type RecoveryEscrowProvider,
  type RecoveryLockProvider,
  type RecoveryTrustedIdentifierStore,
} from '@metamask/mfa-recovery-controller';
import { RecoveryIdentifierRouter } from './mfa-recovery-controller/auth/identifier-auth-provider';
import { MobileMfaRecoveryController } from './mfa-recovery-controller/mobile-mfa-recovery-controller';
import type { MessengerClientInitFunctionsByMessengerClientName } from '../types';

// Stub surface for a method this social-login-only wiring never calls.
const unwired =
  (surface: string, method: string) =>
  async (): Promise<never> /* NOSONAR: async keeps the provider Promise contract */ => {
    throw new Error(
      `MfaRecoveryController ${surface}.${method} is not wired for social login`,
    );
  };

/**
 * Minimal Engine wiring for social login only:
 * `authenticateIdentifier` (AAL1) → seedless authenticate → password.
 *
 * Constructor still requires lockProvider / trustedIdentifierStore / escrows;
 * those are stubs. Cubist and Auth API AAL2 approvals are out of scope.
 */
export const mfaRecoveryControllerInit: MessengerClientInitFunctionsByMessengerClientName['MfaRecoveryController'] =
  ({ controllerMessenger, persistedState }) => {
    const controller = new MobileMfaRecoveryController({
      messenger: controllerMessenger,
      state: persistedState.MfaRecoveryController,
      lockProvider: createUnwiredLockProviderStub(),
      trustedIdentifierStore: createUnwiredTrustedIdentifierStoreStub(),
      identifierAuthProvider: new RecoveryIdentifierRouter(),
      escrows: [createUnwiredEscrowStub()],
    });

    return { controller };
  };

// Only read and written by register / updateIdentifiers; social login calls
// authenticateIdentifier only.
function createUnwiredTrustedIdentifierStoreStub(): RecoveryTrustedIdentifierStore {
  return {
    get: unwired('trustedIdentifierStore', 'get'),
    add: unwired('trustedIdentifierStore', 'add'),
    remove: unwired('trustedIdentifierStore', 'remove'),
  };
}

function createUnwiredLockProviderStub(): RecoveryLockProvider {
  return {
    acquire: unwired('lockProvider', 'acquire'),
    release: unwired('lockProvider', 'release'),
  };
}

function createUnwiredEscrowStub(): RecoveryEscrowProvider {
  return {
    id: 'unwired-stub',
    authAudience: 'unwired-stub',
    wrapPublicKey: new Uint8Array(32),
    isAvailable: async () => false, // NOSONAR: async keeps the provider Promise contract
    generateChallenge: unwired('escrow', 'generateChallenge'),
    getIdentifiers: unwired('escrow', 'getIdentifiers'),
    getMutationReceipt: unwired('escrow', 'getMutationReceipt'),
    getSecret: unwired('escrow', 'getSecret'),
    applyMutation: unwired('escrow', 'applyMutation'),
    verifyReceipt: unwired('escrow', 'verifyReceipt'),
  };
}
