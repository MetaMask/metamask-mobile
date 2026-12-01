import {
  MfaRecoveryController,
  type RecoveryEscrowProvider,
  type RecoveryLockProvider,
  type RecoveryTrustedIdentifierStore,
} from '@metamask/mfa-recovery-controller';
import { createOidcIdentifierAuthProvider } from '../../MfaRecovery/identifierAuthProvider';
import { isMfaRecoveryEnabled } from '../../../selectors/featureFlagController/mfaRecovery';
import Logger from '../../../util/Logger';
import type { MessengerClientInitFunctionsByMessengerClientName } from '../types';

const getMfaRecoveryPackageVersion = (): string => {
  try {
    // Surfaces which published MFA recovery package is loaded (Sentry tags).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@metamask/mfa-recovery-controller/package.json')
      .version as string;
  } catch {
    return 'unknown';
  }
};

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
 *
 * Same pattern as SamplePetnames: controller may be omitted when init fails so
 * Engine still starts (`MessengerClients.MfaRecoveryController` is optional).
 */
export const mfaRecoveryControllerInit: MessengerClientInitFunctionsByMessengerClientName['MfaRecoveryController'] =
  ({ controllerMessenger, initMessenger, persistedState }) => {
    const packageVersion = getMfaRecoveryPackageVersion();
    try {
      const controller = new MfaRecoveryController({
        messenger: controllerMessenger,
        state: persistedState.MfaRecoveryController,
        lockProvider: createUnwiredLockProviderStub(),
        trustedIdentifierStore: createUnwiredTrustedIdentifierStoreStub(),
        // Flag is re-read on each login so remote flips apply without rebuilding.
        identifierAuthProvider: createOidcIdentifierAuthProvider({
          isEnabled: () =>
            isMfaRecoveryEnabled(
              initMessenger.call('RemoteFeatureFlagController:getState')
                .remoteFeatureFlags,
            ),
        }),
        escrows: [createUnwiredEscrowStub()],
      });

      return { controller };
    } catch (error) {
      // Do not abort Engine startup — fall back to classic OAuth rehydration
      // when MFA gating sees no MfaRecoveryController on context.
      Logger.error(error instanceof Error ? error : new Error(String(error)), {
        tags: {
          feature: 'mfa',
          operation: 'mfa_recovery_controller_init',
          packageVersion,
        },
      });
      return { controller: undefined };
    }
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
