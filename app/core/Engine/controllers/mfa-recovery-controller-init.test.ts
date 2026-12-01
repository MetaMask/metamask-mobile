import { MfaRecoveryController } from '@metamask/mfa-recovery-controller';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';
import Logger from '../../../util/Logger';
import { ExtendedMessenger } from '../../ExtendedMessenger';
import {
  getMfaRecoveryControllerMessenger,
  type MfaRecoveryControllerInitMessenger,
} from '../messengers/mfa-recovery-controller-messenger';
import type { MessengerClientInitRequest } from '../types';
import { buildMessengerClientInitRequestMock } from '../utils/test-utils';
import { isMfaRecoveryEnabled } from '../../../selectors/featureFlagController/mfaRecovery';
import { mfaRecoveryControllerInit } from './mfa-recovery-controller-init';

jest.mock('@metamask/mfa-recovery-controller', () => {
  const actual = jest.requireActual('@metamask/mfa-recovery-controller');
  return {
    ...actual,
    MfaRecoveryController: jest.fn(),
  };
});

jest.mock('../../MfaRecovery/identifierAuthProvider', () => ({
  createOidcIdentifierAuthProvider: jest.fn(() => ({
    getKeyBoundIdentifierLogin: jest.fn(),
  })),
}));

jest.mock('../../../selectors/featureFlagController/mfaRecovery', () => ({
  isMfaRecoveryEnabled: jest.fn(),
}));

jest.mock('../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
    log: jest.fn(),
  },
}));

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<
    ReturnType<typeof getMfaRecoveryControllerMessenger>,
    MfaRecoveryControllerInitMessenger
  >
> {
  const baseMessenger = new ExtendedMessenger<MockAnyNamespace, never, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  const initMessenger = {
    call: jest.fn().mockReturnValue({ remoteFeatureFlags: {} }),
  } as unknown as MfaRecoveryControllerInitMessenger;

  return {
    ...buildMessengerClientInitRequestMock(baseMessenger),
    controllerMessenger: getMfaRecoveryControllerMessenger(baseMessenger),
    initMessenger,
    persistedState: {},
  };
}

describe('mfaRecoveryControllerInit', () => {
  const controllerMock = jest.mocked(MfaRecoveryController);

  beforeEach(() => {
    jest.clearAllMocks();
    controllerMock.mockImplementation(
      () => ({}) as unknown as MfaRecoveryController,
    );
  });

  it('initializes MfaRecoveryController with unwired stubs and MFA identifier provider', () => {
    const request = getInitRequestMock();
    const { controller } = mfaRecoveryControllerInit(request);

    expect(controller).toBeDefined();
    expect(controllerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        messenger: request.controllerMessenger,
        state: undefined,
        lockProvider: expect.objectContaining({
          acquire: expect.any(Function),
          release: expect.any(Function),
        }),
        trustedIdentifierStore: expect.objectContaining({
          get: expect.any(Function),
          add: expect.any(Function),
          remove: expect.any(Function),
        }),
        identifierAuthProvider: expect.objectContaining({
          getKeyBoundIdentifierLogin: expect.any(Function),
        }),
        escrows: [
          expect.objectContaining({
            id: 'unwired-stub',
            isAvailable: expect.any(Function),
            getMutationReceipt: expect.any(Function),
          }),
        ],
      }),
    );
  });

  it('does not pass the removed 0.1.x authProvider or pendingOperationEncryptor options', () => {
    mfaRecoveryControllerInit(getInitRequestMock());

    const options = controllerMock.mock.calls[0][0];
    expect(options).not.toHaveProperty('authProvider');
    expect(options).not.toHaveProperty('pendingOperationEncryptor');
  });

  it('passes persisted MfaRecoveryController state when present', () => {
    const request = getInitRequestMock();
    request.persistedState = {
      MfaRecoveryController: { lockId: null, pendingOperation: null },
    };

    mfaRecoveryControllerInit(request);

    expect(controllerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        state: { lockId: null, pendingOperation: null },
      }),
    );
  });

  it('logs and skips registering when controller construction fails', () => {
    controllerMock.mockImplementation(() => {
      throw new Error('construct failed');
    });

    const result = mfaRecoveryControllerInit(getInitRequestMock());

    expect(result.controller).toBeUndefined();
    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        tags: expect.objectContaining({
          feature: 'mfa',
          operation: 'mfa_recovery_controller_init',
        }),
      }),
    );
  });

  it('unwired stubs throw when lock, trusted-identifier, and escrow surfaces are called', async () => {
    mfaRecoveryControllerInit(getInitRequestMock());
    const args = controllerMock.mock.calls[0][0];

    await expect(args.lockProvider.acquire('lock-1')).rejects.toThrow(
      'lockProvider.acquire is not wired',
    );
    await expect(args.lockProvider.release('lock-1')).rejects.toThrow(
      'lockProvider.release is not wired',
    );

    await expect(args.trustedIdentifierStore.get()).rejects.toThrow(
      'trustedIdentifierStore.get is not wired',
    );
    await expect(args.trustedIdentifierStore.add({} as never)).rejects.toThrow(
      'trustedIdentifierStore.add is not wired',
    );
    await expect(
      args.trustedIdentifierStore.remove({} as never),
    ).rejects.toThrow('trustedIdentifierStore.remove is not wired');

    const escrow = args.escrows[0];
    await expect(escrow.isAvailable()).resolves.toBe(false);
    await expect(escrow.generateChallenge({} as never)).rejects.toThrow(
      'escrow.generateChallenge is not wired',
    );
    await expect(escrow.getIdentifiers({} as never)).rejects.toThrow(
      'escrow.getIdentifiers is not wired',
    );
    await expect(
      escrow.getMutationReceipt({} as never, {} as never),
    ).rejects.toThrow('escrow.getMutationReceipt is not wired');
    await expect(
      escrow.getSecret({} as never, {} as never, '', {} as never),
    ).rejects.toThrow('escrow.getSecret is not wired');
    await expect(
      escrow.applyMutation(
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      ),
    ).rejects.toThrow('escrow.applyMutation is not wired');
    await expect(
      escrow.verifyReceipt({} as never, {} as never, ''),
    ).rejects.toThrow('escrow.verifyReceipt is not wired');
  });

  it('gates the identifier auth provider on the mfaRecovery flag read via the init messenger', () => {
    const { createOidcIdentifierAuthProvider } = jest.requireMock<{
      createOidcIdentifierAuthProvider: jest.Mock;
    }>('../../MfaRecovery/identifierAuthProvider');
    const request = getInitRequestMock();
    jest.mocked(isMfaRecoveryEnabled).mockReturnValue(true);

    mfaRecoveryControllerInit(request);

    const { isEnabled } = createOidcIdentifierAuthProvider.mock.calls[0][0] as {
      isEnabled: () => boolean;
    };
    expect(isEnabled()).toBe(true);
    expect(request.initMessenger.call).toHaveBeenCalledWith(
      'RemoteFeatureFlagController:getState',
    );
    expect(isMfaRecoveryEnabled).toHaveBeenCalledWith({});
  });
});
