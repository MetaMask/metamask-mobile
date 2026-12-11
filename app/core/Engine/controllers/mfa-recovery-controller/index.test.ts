import { mnemonicToSeed } from '@metamask/key-tree';
import {
  MfaRecoveryController,
  RecoveryRegistrationLockProvider,
  UserStorageTrustedIdentifierStore,
} from '@metamask/mfa-recovery-controller';
import {
  getRecoveryRegistrationLockProviderMessenger,
  getUserStorageTrustedIdentifierStoreMessenger,
} from '../../messengers/mfa-recovery-controller-messenger';
import {
  RecoveryIdentifierRouter,
  type RecoveryIdentifierRouterOptions,
} from './auth/identifier-auth-provider';
import { createSrpSiweSigner } from './auth/srp-siwe-signer';
import { tryGetRegistrationUrl } from './config';
import { EmptyEscrowProvider } from './empty-escrow-provider';
import { mfaRecoveryControllerInit } from './index';
import {
  identifierSessionStore,
  type CachedIdentifierSession,
} from '../../../MfaRecovery/identifierSessionCache';

jest.mock('@metamask/mfa-recovery-controller', () => ({
  MfaRecoveryController: jest.fn(),
  RecoveryRegistrationLockProvider: jest.fn(),
  UserStorageTrustedIdentifierStore: jest.fn(),
}));

jest.mock('./config', () => ({
  tryGetRegistrationUrl: jest.fn(),
}));

jest.mock('./empty-escrow-provider', () => ({
  EmptyEscrowProvider: jest.fn().mockImplementation(() => ({
    id: 'empty',
  })),
}));

jest.mock('./auth/identifier-auth-provider', () => ({
  RecoveryIdentifierRouter: jest.fn(),
}));

jest.mock('../../../../util/identity/mfa/passkeyAdapter', () => ({
  mobilePasskeyAdapter: { get: jest.fn() },
}));

jest.mock('../../messengers/mfa-recovery-controller-messenger', () => ({
  getRecoveryRegistrationLockProviderMessenger: jest.fn(),
  getUserStorageTrustedIdentifierStoreMessenger: jest.fn(),
}));

const mockMfaRecoveryController = jest.mocked(MfaRecoveryController);
const mockLockProvider = jest.mocked(RecoveryRegistrationLockProvider);
const mockTrustedStore = jest.mocked(UserStorageTrustedIdentifierStore);
const mockEmptyEscrowProvider = jest.mocked(EmptyEscrowProvider);
const mockIdentifierRouter = jest.mocked(RecoveryIdentifierRouter);

function getRouterSiweSigner(): NonNullable<
  RecoveryIdentifierRouterOptions['siweSigner']
> {
  const siweSigner = mockIdentifierRouter.mock.calls[0][0]?.siweSigner;
  if (!siweSigner) {
    throw new Error('RecoveryIdentifierRouter was not given a siweSigner');
  }
  return siweSigner;
}
const mockGetLockProviderMessenger = jest.mocked(
  getRecoveryRegistrationLockProviderMessenger,
);
const mockGetTrustedIdentifierStoreMessenger = jest.mocked(
  getUserStorageTrustedIdentifierStoreMessenger,
);

describe('mfaRecoveryControllerInit', () => {
  const controller = { name: 'MfaRecoveryController' };
  const controllerMessenger = { kind: 'controller' };
  const initMessenger = {
    call: jest.fn(),
    subscribe: jest.fn(),
  };
  const lockProviderMessenger = { kind: 'lock-provider' };
  const trustedIdentifierStoreMessenger = { kind: 'trusted-identifier-store' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockMfaRecoveryController.mockImplementation(() => controller as never);
    mockGetLockProviderMessenger.mockReturnValue(
      lockProviderMessenger as never,
    );
    mockGetTrustedIdentifierStoreMessenger.mockReturnValue(
      trustedIdentifierStoreMessenger as never,
    );
    jest
      .mocked(tryGetRegistrationUrl)
      .mockReturnValue('https://registration.example');
  });

  it('preserves an object pendingOperation from persisted state and wires messengers', () => {
    const pendingOperation = {
      phase: 'writing',
      mutation: { id: 'm1', audiences: [new EmptyEscrowProvider().id] },
    };
    const { controller: created } = mfaRecoveryControllerInit({
      controllerMessenger,
      initMessenger,
      persistedState: {
        MfaRecoveryController: {
          pendingOperation,
          lockId: 'lock-1',
        },
      },
    } as never);

    expect(created).toBe(controller);
    expect(mockGetLockProviderMessenger).toHaveBeenCalledWith(initMessenger);
    expect(mockGetTrustedIdentifierStoreMessenger).toHaveBeenCalledWith(
      initMessenger,
    );
    expect(mockLockProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: 'https://registration.example',
        messenger: lockProviderMessenger,
      }),
    );
    expect(mockTrustedStore).toHaveBeenCalledWith({
      messenger: trustedIdentifierStoreMessenger,
    });
    expect(mockMfaRecoveryController).toHaveBeenCalledWith(
      expect.objectContaining({
        messenger: controllerMessenger,
        state: { pendingOperation, lockId: 'lock-1' },
      }),
    );
  });

  it('clears a legacy encrypted string pendingOperation from persisted state', () => {
    mfaRecoveryControllerInit({
      controllerMessenger,
      initMessenger,
      persistedState: {
        MfaRecoveryController: {
          pendingOperation: '{"data":"ciphertext"}',
          lockId: 'lock-1',
        },
      },
    } as never);

    expect(mockMfaRecoveryController).toHaveBeenCalledWith(
      expect.objectContaining({
        state: { pendingOperation: null, lockId: 'lock-1' },
      }),
    );
  });

  it.each([
    [
      'names a removed escrow',
      { phase: 'writing', mutation: { id: 'm1', audiences: ['cubist'] } },
    ],
    [
      'mixes a removed escrow with a configured one',
      {
        phase: 'writing',
        mutation: {
          id: 'm1',
          audiences: [new EmptyEscrowProvider().id, 'cubist'],
        },
      },
    ],
    [
      'has no audiences',
      { phase: 'writing', mutation: { id: 'm1', audiences: [] } },
    ],
  ])(
    'clears a persisted pendingOperation whose audiences %s',
    (_description, pendingOperation) => {
      mfaRecoveryControllerInit({
        controllerMessenger,
        initMessenger,
        persistedState: {
          MfaRecoveryController: {
            pendingOperation,
            lockId: 'lock-1',
          },
        },
      } as never);

      expect(mockMfaRecoveryController).toHaveBeenCalledWith(
        expect.objectContaining({
          state: { pendingOperation: null, lockId: 'lock-1' },
        }),
      );
    },
  );

  it('passes undefined state when nothing was persisted', () => {
    mfaRecoveryControllerInit({
      controllerMessenger,
      initMessenger,
      persistedState: {},
    } as never);

    expect(mockMfaRecoveryController).toHaveBeenCalledWith(
      expect.objectContaining({ state: undefined }),
    );
  });

  it('registers the empty escrow placeholder as the only escrow', () => {
    mfaRecoveryControllerInit({
      controllerMessenger,
      initMessenger,
      persistedState: {},
    } as never);

    expect(mockEmptyEscrowProvider).toHaveBeenCalledTimes(1);
    expect(mockMfaRecoveryController).toHaveBeenCalledWith(
      expect.objectContaining({
        escrows: [expect.objectContaining({ id: 'empty' })],
      }),
    );
  });

  it('clears the cached identifier session on wallet lock and auth sign-out', () => {
    const handlers = new Map<string, (...args: unknown[]) => void>();
    initMessenger.subscribe.mockImplementation(
      (event: string, handler: (...args: unknown[]) => void) => {
        handlers.set(event, handler);
      },
    );
    const identifier = {
      type: 'social' as const,
      namespace: 'https://accounts.google.com',
      value: '',
    };
    const cacheSession = (): void =>
      identifierSessionStore.set({
        token: {
          identifier,
          notAfter: Math.floor(Date.now() / 1000) + 300,
        },
      } as unknown as CachedIdentifierSession);
    mfaRecoveryControllerInit({
      controllerMessenger,
      initMessenger,
      persistedState: {},
    } as never);

    cacheSession();
    handlers.get('KeyringController:lock')?.();
    expect(identifierSessionStore.get(identifier)).toBeUndefined();

    cacheSession();
    handlers.get('AuthenticationController:stateChange')?.({
      isSignedIn: true,
    });
    expect(identifierSessionStore.get(identifier)).toBeDefined();

    handlers.get('AuthenticationController:stateChange')?.({
      isSignedIn: false,
    });
    expect(identifierSessionStore.get(identifier)).toBeUndefined();
  });

  describe('SIWE signer', () => {
    const entropySourceId = 'primary-hd-keyring-id';
    let seed: Uint8Array;

    beforeAll(async () => {
      seed = await mnemonicToSeed(
        'test test test test test test test test test test test junk',
      );
    });

    function mockKeyring(isUnlocked: boolean): void {
      initMessenger.call.mockImplementation(
        (action: string, ...args: unknown[]): unknown => {
          if (action === 'KeyringController:getState') {
            return {
              isUnlocked,
              keyrings: [
                {
                  type: 'HD Key Tree',
                  accounts: ['0xprimary'],
                  metadata: { id: entropySourceId, name: '' },
                },
              ],
            };
          }
          const operation = args[1] as (operationArgs: {
            keyring: unknown;
          }) => Promise<unknown>;
          return operation({ keyring: { seed } });
        },
      );
    }

    it('signs with the primary SRP message-signing key from the keyring', async () => {
      mfaRecoveryControllerInit({
        controllerMessenger,
        initMessenger,
        persistedState: {},
      } as never);
      const siweSigner = getRouterSiweSigner();
      const expectedSigner = createSrpSiweSigner({
        getSeed: async () => new Uint8Array(seed),
      });
      mockKeyring(true);

      const address = await siweSigner.getAddress();
      const signature = await siweSigner.signMessage('hello');

      expect(address).toBe(await expectedSigner.getAddress());
      expect(signature).toBe(await expectedSigner.signMessage('hello'));
      expect(initMessenger.call).toHaveBeenCalledWith(
        'KeyringController:getState',
      );
      expect(initMessenger.call).toHaveBeenCalledWith(
        'KeyringController:withKeyringV2Unsafe',
        { id: entropySourceId },
        expect.any(Function),
      );
    });

    it('rejects with primary_account_unavailable while locked', async () => {
      mfaRecoveryControllerInit({
        controllerMessenger,
        initMessenger,
        persistedState: {},
      } as never);
      const siweSigner = getRouterSiweSigner();
      mockKeyring(false);

      await expect(siweSigner.getAddress()).rejects.toMatchObject({
        code: 'primary_account_unavailable',
      });
      expect(initMessenger.call).not.toHaveBeenCalledWith(
        'KeyringController:withKeyringV2Unsafe',
        expect.anything(),
        expect.anything(),
      );
    });
  });
});
