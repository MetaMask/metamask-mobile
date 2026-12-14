import {
  getDefaultMfaRecoveryControllerState,
  type MfaRecoveryControllerState,
  type PendingOperation,
  type RecoveryEscrowProvider,
  type RecoveryIdentifierAuthProvider,
} from '@metamask/mfa-recovery-controller';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';
import { ExtendedMessenger } from '../../../ExtendedMessenger';
import { getMfaRecoveryControllerMessenger } from '../../messengers/mfa-recovery-controller-messenger';
import { MobileMfaRecoveryController } from './mobile-mfa-recovery-controller';

function createController(
  state: MfaRecoveryControllerState,
): MobileMfaRecoveryController {
  const baseMessenger = new ExtendedMessenger<MockAnyNamespace, never, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  return new MobileMfaRecoveryController({
    messenger: getMfaRecoveryControllerMessenger(baseMessenger),
    state,
    lockProvider: {
      acquire: jest.fn(),
      release: jest.fn(),
    },
    trustedIdentifierStore: {
      get: jest.fn(),
      add: jest.fn(),
      remove: jest.fn(),
    },
    identifierAuthProvider: {} as unknown as RecoveryIdentifierAuthProvider,
    escrows: [{ id: 'escrow-1' } as unknown as RecoveryEscrowProvider],
  });
}

describe('MobileMfaRecoveryController', () => {
  describe('clearState', () => {
    it('resets the persisted lease and pending operation to the default state', () => {
      // Arrange
      const controller = createController({
        lockId: 'lock-from-previous-profile',
        pendingOperation: {
          phase: 'authorizing',
        } as unknown as PendingOperation,
      });

      // Act
      controller.clearState();

      // Assert
      expect(controller.state).toStrictEqual(
        getDefaultMfaRecoveryControllerState(),
      );
    });

    it('leaves an idle controller in the default state', () => {
      // Arrange
      const controller = createController(
        getDefaultMfaRecoveryControllerState(),
      );

      // Act
      controller.clearState();

      // Assert
      expect(controller.state).toStrictEqual(
        getDefaultMfaRecoveryControllerState(),
      );
    });
  });
});
