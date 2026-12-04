import { SeedlessOnboardingControllerErrorMessage } from '@metamask/seedless-onboarding-controller';
import AUTHENTICATION_TYPE from '../../constants/userProperties';
import {
  beginMfaForgotPasswordSession,
  cancelMfaForgotPasswordEscrowPrefetch,
  clearMfaForgotPasswordSession,
  completeMfaForgotPasswordReset,
  consumeForgotPasswordResumeReverify,
  ensureMfaForgotPasswordEscrowPrefetch,
  isMfaForgotPasswordReverifyError,
  isPasswordChangeInProgressError,
  markForgotPasswordResumeReverify,
  peekMfaForgotPasswordSession,
  resetMfaForgotPasswordSessionForTests,
} from './forgotPasswordReset';

const mockRecoverLockedVault = jest.fn();
const mockResetGlobalPassword = jest.fn();
const mockFetchSecretsWithCachedKey = jest.fn();
const mockPrefetchLockedVaultRecovery = jest.fn();
const mockCancelLockedVaultRecoveryPrefetch = jest.fn();
const mockSyncAndCompleteKeyringEncryptionKey = jest.fn();
const mockComponentAuthenticationType = jest.fn();
const mockRehydrateRecoveredWallet = jest.fn();

jest.mock('./engineBindings', () => ({
  getMfaRecoveryService: () => ({
    recoverLockedVault: (...args: unknown[]) => mockRecoverLockedVault(...args),
    resetGlobalPassword: (...args: unknown[]) =>
      mockResetGlobalPassword(...args),
    fetchSecretsWithCachedKey: (...args: unknown[]) =>
      mockFetchSecretsWithCachedKey(...args),
    prefetchLockedVaultRecovery: (...args: unknown[]) =>
      mockPrefetchLockedVaultRecovery(...args),
    cancelLockedVaultRecoveryPrefetch: (...args: unknown[]) =>
      mockCancelLockedVaultRecoveryPrefetch(...args),
  }),
}));

jest.mock('../Authentication/seedlessPasswordSync', () => ({
  syncAndCompleteKeyringEncryptionKey: (...args: unknown[]) =>
    mockSyncAndCompleteKeyringEncryptionKey(...args),
}));

jest.mock('../Authentication', () => ({
  __esModule: true,
  default: {
    componentAuthenticationType: (...args: unknown[]) =>
      mockComponentAuthenticationType(...args),
    rehydrateRecoveredWallet: (...args: unknown[]) =>
      mockRehydrateRecoveredWallet(...args),
  },
}));

const SECRETS = [{ data: new Uint8Array([1, 2, 3]), type: 'mnemonic' }];

describe('forgotPasswordReset', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetMfaForgotPasswordSessionForTests();
    mockRecoverLockedVault.mockResolvedValue(SECRETS);
    mockResetGlobalPassword.mockResolvedValue(undefined);
    mockFetchSecretsWithCachedKey.mockResolvedValue(SECRETS);
    mockSyncAndCompleteKeyringEncryptionKey.mockResolvedValue(undefined);
    mockComponentAuthenticationType.mockResolvedValue({
      currentAuthType: AUTHENTICATION_TYPE.PASSWORD,
    });
    // Mimic completeRehydration: unlock path invokes onBeforeNavigate before home.
    mockRehydrateRecoveredWallet.mockImplementation(
      async (options: { onBeforeNavigate?: () => Promise<void> }) => {
        await options.onBeforeNavigate?.();
      },
    );
  });

  it('stores and clears the forgot-password session handoff', () => {
    beginMfaForgotPasswordSession({
      verificationAccessToken: 'token',
      authPreference: null,
    });

    expect(peekMfaForgotPasswordSession()).toEqual({
      verificationAccessToken: 'token',
      authPreference: null,
    });
    expect(mockPrefetchLockedVaultRecovery).toHaveBeenCalledWith('token');

    clearMfaForgotPasswordSession();
    expect(peekMfaForgotPasswordSession()).toBeNull();
    expect(mockCancelLockedVaultRecoveryPrefetch).toHaveBeenCalled();
  });

  it('re-arms and cancels escrow prefetch without clearing the session', () => {
    beginMfaForgotPasswordSession({
      verificationAccessToken: 'token',
      authPreference: null,
    });
    mockPrefetchLockedVaultRecovery.mockClear();
    mockCancelLockedVaultRecoveryPrefetch.mockClear();

    ensureMfaForgotPasswordEscrowPrefetch();
    expect(mockPrefetchLockedVaultRecovery).toHaveBeenCalledWith('token');

    cancelMfaForgotPasswordEscrowPrefetch();
    expect(mockCancelLockedVaultRecoveryPrefetch).toHaveBeenCalled();
    expect(peekMfaForgotPasswordSession()).toEqual({
      verificationAccessToken: 'token',
      authPreference: null,
    });
  });

  it('recovers, resets, rehydrates, then syncs the keyring encryption key before home', async () => {
    const callOrder: string[] = [];
    mockResetGlobalPassword.mockImplementation(async () => {
      callOrder.push('resetGlobalPassword');
    });
    mockFetchSecretsWithCachedKey.mockImplementation(async () => {
      callOrder.push('fetchSecrets');
      return SECRETS;
    });
    mockRehydrateRecoveredWallet.mockImplementation(
      async (options: { onBeforeNavigate?: () => Promise<void> }) => {
        callOrder.push('rehydrate');
        await options.onBeforeNavigate?.();
        callOrder.push('afterNavigateHook');
      },
    );
    mockSyncAndCompleteKeyringEncryptionKey.mockImplementation(async () => {
      callOrder.push('syncKey');
    });

    beginMfaForgotPasswordSession({
      verificationAccessToken: 'verification-token',
      authPreference: {
        currentAuthType: AUTHENTICATION_TYPE.DEVICE_AUTHENTICATION,
      },
    });

    await completeMfaForgotPasswordReset('NewPassword123!');

    expect(mockRecoverLockedVault).toHaveBeenCalledWith({
      password: 'NewPassword123!',
      verificationAccessToken: 'verification-token',
    });
    expect(mockResetGlobalPassword).toHaveBeenCalledWith('NewPassword123!');
    expect(mockFetchSecretsWithCachedKey).not.toHaveBeenCalled();
    expect(mockRehydrateRecoveredWallet).toHaveBeenCalledWith(
      expect.objectContaining({
        password: 'NewPassword123!',
        authPreference: {
          currentAuthType: AUTHENTICATION_TYPE.DEVICE_AUTHENTICATION,
        },
        recoveredSecrets: SECRETS,
      }),
    );
    expect(mockSyncAndCompleteKeyringEncryptionKey).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual([
      'resetGlobalPassword',
      'rehydrate',
      'syncKey',
      'afterNavigateHook',
    ]);
    expect(peekMfaForgotPasswordSession()).toBeNull();
  });

  it('fetches secrets when recover returns none', async () => {
    beginMfaForgotPasswordSession({
      verificationAccessToken: 'token',
      authPreference: null,
    });
    mockRecoverLockedVault.mockResolvedValue(null);

    await completeMfaForgotPasswordReset('NewPassword123!');

    expect(mockFetchSecretsWithCachedKey).toHaveBeenCalledTimes(1);
    expect(mockRehydrateRecoveredWallet).toHaveBeenCalledWith(
      expect.objectContaining({ recoveredSecrets: SECRETS }),
    );
  });

  it('skips recover when there is no verification token and still resets', async () => {
    beginMfaForgotPasswordSession({
      verificationAccessToken: null,
      authPreference: null,
    });

    await completeMfaForgotPasswordReset('NewPassword123!');

    expect(mockRecoverLockedVault).not.toHaveBeenCalled();
    expect(mockResetGlobalPassword).toHaveBeenCalledWith('NewPassword123!');
    expect(mockComponentAuthenticationType).toHaveBeenCalledWith(true, false);
  });

  it('finishes rehydrate and key sync when a password change is already in progress', async () => {
    beginMfaForgotPasswordSession({
      verificationAccessToken: 'token',
      authPreference: null,
    });
    mockRecoverLockedVault.mockResolvedValue(null);
    mockResetGlobalPassword.mockRejectedValue(
      new Error(
        SeedlessOnboardingControllerErrorMessage.PasswordChangeInProgress,
      ),
    );

    await completeMfaForgotPasswordReset('NewPassword123!');

    expect(mockFetchSecretsWithCachedKey).toHaveBeenCalledTimes(1);
    expect(mockRehydrateRecoveredWallet).toHaveBeenCalledTimes(1);
    expect(mockSyncAndCompleteKeyringEncryptionKey).toHaveBeenCalledTimes(1);
    expect(peekMfaForgotPasswordSession()).toBeNull();
  });

  it('rethrows non-lifecycle reset errors', async () => {
    beginMfaForgotPasswordSession({
      verificationAccessToken: 'token',
      authPreference: null,
    });
    mockResetGlobalPassword.mockRejectedValue(new Error('network down'));

    await expect(
      completeMfaForgotPasswordReset('NewPassword123!'),
    ).rejects.toThrow('network down');
    expect(mockRehydrateRecoveredWallet).not.toHaveBeenCalled();
  });

  it('throws when no secrets are available after reset', async () => {
    beginMfaForgotPasswordSession({
      verificationAccessToken: 'token',
      authPreference: null,
    });
    mockRecoverLockedVault.mockResolvedValue(null);
    mockFetchSecretsWithCachedKey.mockResolvedValue([]);

    await expect(
      completeMfaForgotPasswordReset('NewPassword123!'),
    ).rejects.toThrow('No account data found after password reset');
    expect(mockRehydrateRecoveredWallet).not.toHaveBeenCalled();
  });

  it('detects aal2 / recovery errors that require re-verify', () => {
    expect(isMfaForgotPasswordReverifyError(new Error('Aal2Required'))).toBe(
      true,
    );
    expect(
      isMfaForgotPasswordReverifyError(
        new Error('PasswordResetRequiresRecovery'),
      ),
    ).toBe(true);
    expect(
      isMfaForgotPasswordReverifyError(
        new Error('No account data found after password reset'),
      ),
    ).toBe(true);
    expect(isMfaForgotPasswordReverifyError(new Error('network down'))).toBe(
      false,
    );
  });

  it('detects password-change-in-progress errors', () => {
    expect(
      isPasswordChangeInProgressError(
        new Error(
          SeedlessOnboardingControllerErrorMessage.PasswordChangeInProgress,
        ),
      ),
    ).toBe(true);
    expect(
      isPasswordChangeInProgressError(
        new Error(SeedlessOnboardingControllerErrorMessage.OperationInProgress),
      ),
    ).toBe(true);
    expect(isPasswordChangeInProgressError(new Error('network down'))).toBe(
      false,
    );
  });

  it('marks and consumes a resume-reverify handoff after clearing the session', () => {
    beginMfaForgotPasswordSession({
      verificationAccessToken: 'stale-token',
      authPreference: null,
    });

    markForgotPasswordResumeReverify();

    expect(peekMfaForgotPasswordSession()).toBeNull();
    expect(consumeForgotPasswordResumeReverify()).toBe(true);
    expect(consumeForgotPasswordResumeReverify()).toBe(false);
  });
});
