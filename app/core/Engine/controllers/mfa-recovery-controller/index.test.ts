import { mnemonicToSeed } from '@metamask/key-tree';
import {
  CubistEscrowProvider,
  MfaRecoveryController,
  RecoveryRegistrationLockProvider,
  UserStorageTrustedIdentifierStore,
} from '@metamask/mfa-recovery-controller';
import { isMfaRecoveryEnabled } from '../../../MfaRecovery/isMfaRecoveryEnabled';
import {
  getRecoveryRegistrationLockProviderMessenger,
  getUserStorageTrustedIdentifierStoreMessenger,
} from '../../messengers/mfa-recovery-controller-messenger';
import {
  RecoveryIdentifierRouter,
  type RecoveryIdentifierRouterOptions,
} from './auth/identifier-auth-provider';
import { createCubistSessionTokenProvider } from './auth/session-token-provider';
import { createSrpSiweSigner } from './auth/srp-siwe-signer';
import { tryGetCubistEscrowConfig, tryGetRegistrationUrl } from './config';
import { createCubistClientGetter } from './cubist-escrow-provider';
import { mfaRecoveryControllerInit } from './index';
import {
  identifierSessionStore,
  type CachedIdentifierSession,
} from '../../../MfaRecovery/identifierSessionCache';
import { lockedVerificationScope } from '../../../MfaRecovery/lockedVerificationScope';

jest.mock('@metamask/mfa-recovery-controller', () => ({
  CubistEscrowProvider: jest.fn().mockImplementation(() => ({
    applyMutation: jest.fn(),
  })),
  MfaRecoveryController: jest.fn(),
  RecoveryRegistrationLockProvider: jest.fn(),
  UserStorageTrustedIdentifierStore: jest.fn(),
}));

jest.mock('../../../MfaRecovery/isMfaRecoveryEnabled', () => ({
  isMfaRecoveryEnabled: jest.fn(),
}));

jest.mock('./config', () => ({
  tryGetCubistEscrowConfig: jest.fn(),
  tryGetRegistrationUrl: jest.fn(),
}));

jest.mock('./auth/session-token-provider', () => ({
  createCubistSessionTokenProvider: jest.fn(),
}));

jest.mock('./cubist-escrow-provider', () => ({
  createCubistClientGetter: jest.fn(),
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
const mockEscrowProvider = jest.mocked(CubistEscrowProvider);
const mockCreateTokenProvider = jest.mocked(createCubistSessionTokenProvider);
const mockCreateClientGetter = jest.mocked(createCubistClientGetter);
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
  let tokenProviderClear: jest.Mock;
  let clientGetterClear: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    tokenProviderClear = jest.fn();
    clientGetterClear = jest.fn();
    mockCreateTokenProvider.mockReturnValue({
      getAccessToken: jest.fn(),
      getAuthenticatedProfileId: jest.fn(),
      clear: tokenProviderClear,
    });
    mockCreateClientGetter.mockReturnValue(
      Object.assign(jest.fn(), { clear: clientGetterClear }),
    );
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
    jest.mocked(tryGetCubistEscrowConfig).mockReturnValue({
      wrapPublicKey: new Uint8Array([1]),
      receiptPublicKey: new Uint8Array([2]),
      authAudience: 'aud',
    });
  });

  it('preserves an object pendingOperation from persisted state and wires messengers', () => {
    const pendingOperation = { phase: 'writing', mutation: { id: 'm1' } };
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
    expect(mockEscrowProvider).toHaveBeenCalledWith(
      expect.objectContaining({ authAudience: 'aud' }),
    );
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

  it('gates Cubist calls on the shared recovery check', () => {
    mfaRecoveryControllerInit({
      controllerMessenger,
      initMessenger,
      persistedState: {},
    } as never);

    expect(mockCreateClientGetter.mock.calls[0][0].isEnabled).toBe(
      isMfaRecoveryEnabled,
    );
  });

  it('wires unlock and auth callbacks through the init messenger', async () => {
    mfaRecoveryControllerInit({
      controllerMessenger,
      initMessenger,
      persistedState: {},
    } as never);
    const options = mockCreateTokenProvider.mock.calls[0][0];

    initMessenger.call.mockReturnValueOnce({ isUnlocked: true });
    expect(options.isUnlocked()).toBe(true);
    expect(initMessenger.call).toHaveBeenCalledWith(
      'KeyringController:getState',
    );

    initMessenger.call.mockResolvedValueOnce({
      canonicalProfileId: 'profile-id',
    });
    await expect(options.getCanonicalProfileId()).resolves.toBe('profile-id');
    expect(initMessenger.call).toHaveBeenCalledWith(
      'AuthenticationController:getSessionProfile',
    );

    initMessenger.call
      .mockResolvedValueOnce({ canonicalProfileId: '' })
      .mockResolvedValueOnce('refreshed-profile-id');
    await expect(options.getCanonicalProfileId()).resolves.toBe(
      'refreshed-profile-id',
    );
    expect(initMessenger.call).toHaveBeenCalledWith(
      'AuthenticationController:refreshCanonicalProfileId',
    );

    initMessenger.call.mockResolvedValueOnce('bearer');
    await expect(options.getBearerToken()).resolves.toBe('bearer');

    initMessenger.call.mockResolvedValueOnce({ token: 'social' });
    await expect(options.exchangeSocialAccessToken()).resolves.toEqual({
      token: 'social',
    });
  });

  it('clears token and client caches on wallet lock and auth sign-out', () => {
    const handlers = new Map<string, (...args: unknown[]) => void>();
    initMessenger.subscribe.mockImplementation(
      (event: string, handler: (...args: unknown[]) => void) => {
        handlers.set(event, handler);
      },
    );

    mfaRecoveryControllerInit({
      controllerMessenger,
      initMessenger,
      persistedState: {},
    } as never);

    handlers.get('KeyringController:lock')?.();
    expect(tokenProviderClear).toHaveBeenCalledTimes(1);
    expect(clientGetterClear).toHaveBeenCalledTimes(1);

    handlers.get('AuthenticationController:stateChange')?.({
      isSignedIn: true,
    });
    expect(tokenProviderClear).toHaveBeenCalledTimes(1);
    expect(clientGetterClear).toHaveBeenCalledTimes(1);

    handlers.get('AuthenticationController:stateChange')?.({
      isSignedIn: false,
    });
    expect(tokenProviderClear).toHaveBeenCalledTimes(2);
    expect(clientGetterClear).toHaveBeenCalledTimes(2);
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

  it('routes locked MFA approvals through initMessenger AuthenticationController:requestSocialLoginMfaApproval', async () => {
    const verificationToken = {
      accessToken: 'verification-token',
      expiresIn: 300,
      obtainedAt: 1_700_000_000_000,
      claims: { sub: 'user-id', amr: ['totp'], exp: 1_700_000_300 },
    };
    const wrappedControllerMessenger = {
      kind: 'controller',
      call: jest.fn(),
    };
    initMessenger.call.mockResolvedValueOnce({
      approval: 'locked-approval-jwt',
      expiresIn: 300,
    });

    mfaRecoveryControllerInit({
      controllerMessenger: wrappedControllerMessenger,
      initMessenger,
      persistedState: {},
    } as never);

    const passedMessenger = mockMfaRecoveryController.mock.calls[0][0]
      .messenger as unknown as {
      call: (action: string, ...args: unknown[]) => Promise<unknown>;
    };

    const result = await lockedVerificationScope.run(
      verificationToken,
      async () =>
        await passedMessenger.call(
          'AuthenticationController:requestMfaApproval',
          {
            requestHash: `0x${'ab'.repeat(32)}`,
            audiences: ['toprf-audience'],
            requireVerification: true,
            includeIdentifiers: true,
            reason: { operation: 'mfa_recovery' },
          },
        ),
    );

    expect(result).toStrictEqual({
      approval: 'locked-approval-jwt',
      expiresIn: 300,
    });
    expect(initMessenger.call).toHaveBeenCalledWith(
      'AuthenticationController:requestSocialLoginMfaApproval',
      {
        requestHash: `0x${'ab'.repeat(32)}`,
        audiences: ['toprf-audience'],
        verificationToken,
        includeIdentifiers: true,
        reason: { operation: 'mfa_recovery' },
      },
    );
    expect(wrappedControllerMessenger.call).not.toHaveBeenCalled();
  });
});
