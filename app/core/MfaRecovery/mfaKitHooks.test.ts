import type {
  CompleteEnrollmentRequest,
  VerificationChallenge,
} from '@metamask/profile-sync-controller/sdk';
import { bytesToBase64, concatBytes, stringToBytes } from '@metamask/utils';
import {
  isVerificationChallengeRefusedByHooks,
  registerMfaCredentialHooks,
} from '../../util/identity/mfa/hooks';
import Engine from '../Engine';
import {
  MFA_RECOVERY_HOOKS_ID,
  mfaRecoveryKitHooks,
  registerMfaRecoveryKitHooks,
} from './mfaKitHooks';
import {
  trustPasskeyBeforeEnroll,
  untrustPasskeyBestEffort,
} from './passkeyTrust';
import {
  removePasskeyFromRecoveryWithProgress,
  syncRecoveryInBackground,
} from './recoverySync';

jest.mock('../Engine', () => ({
  context: { MfaRecoveryController: { untrustPasskey: jest.fn() } },
}));

jest.mock('./passkeyTrust', () => ({
  trustPasskeyBeforeEnroll: jest.fn(),
  untrustPasskeyBestEffort: jest.fn(),
}));

jest.mock('./recoverySync', () => ({
  syncRecoveryInBackground: jest.fn(),
  removePasskeyFromRecoveryWithProgress: jest.fn(),
}));

const mockUntrustPasskey = jest.mocked(
  Engine.context.MfaRecoveryController.untrustPasskey,
);
const mockSyncInBackground = jest.mocked(syncRecoveryInBackground);
const mockRemoveFromRecovery = jest.mocked(
  removePasskeyFromRecoveryWithProgress,
);

const reason = { operation: 'settings.removePasskey' };
const passkey = {
  id: 'cred-1',
  type: 'passkey' as const,
  status: 'active' as const,
};

const toBase64Url = (bytes: Uint8Array): string =>
  bytesToBase64(bytes)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

const escrowChallenge = toBase64Url(
  concatBytes([
    stringToBytes('MetaMask escrow login:'),
    new Uint8Array(32).fill(7),
  ]),
);

const passkeyChallenge = (challenge: unknown): VerificationChallenge =>
  ({
    type: 'passkey',
    flowId: 'verify',
    expiresAt: 0,
    publicKey: { challenge },
  }) as VerificationChallenge;

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve));
};

describe('mfaKitHooks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('registerMfaRecoveryKitHooks', () => {
    it('makes the MFA kit refuse escrow login challenges', () => {
      registerMfaRecoveryKitHooks();

      expect(
        isVerificationChallengeRefusedByHooks(
          passkeyChallenge(escrowChallenge),
        ),
      ).toBe(true);
    });

    it('can run again when Engine initializes again', () => {
      registerMfaRecoveryKitHooks();

      expect(() => registerMfaRecoveryKitHooks()).not.toThrow();
    });

    it('keeps another feature from registering under the recovery id', () => {
      registerMfaRecoveryKitHooks();

      expect(() =>
        registerMfaCredentialHooks(MFA_RECOVERY_HOOKS_ID, {
          isVerificationChallengeRefused: () => false,
        }),
      ).toThrow(expect.any(Error));
      expect(
        isVerificationChallengeRefusedByHooks(
          passkeyChallenge(escrowChallenge),
        ),
      ).toBe(true);
    });
  });

  it('trusts a passkey before Auth enrolls it and untrusts it when Auth rejects', () => {
    expect(mfaRecoveryKitHooks.beforeCompleteEnrollment).toBe(
      trustPasskeyBeforeEnroll,
    );
    expect(mfaRecoveryKitHooks.onCompleteEnrollmentFailed).toBe(
      untrustPasskeyBestEffort,
    );
  });

  it('syncs recovery in the background after Auth enrolls a method', async () => {
    const request: CompleteEnrollmentRequest = {
      flowId: 'flow',
      proof: { type: 'totp', code: '123456' },
      reason: { operation: 'settings.addAuthenticatorApp' },
    };

    mfaRecoveryKitHooks.afterCompleteEnrollment?.(request);
    await flush();

    expect(mockSyncInBackground).toHaveBeenCalledWith('totp', request.reason);
  });

  describe('beforeRemoveCredential', () => {
    it('removes a passkey from recovery, then untrusts it', async () => {
      const order: string[] = [];
      mockRemoveFromRecovery.mockImplementation(async () => {
        order.push('recovery');
      });
      mockUntrustPasskey.mockImplementation(async () => {
        order.push('untrust');
      });

      await mfaRecoveryKitHooks.beforeRemoveCredential?.(passkey, reason);

      expect(mockRemoveFromRecovery).toHaveBeenCalledWith('cred-1', reason);
      expect(mockUntrustPasskey).toHaveBeenCalledWith('cred-1');
      expect(order).toStrictEqual(['recovery', 'untrust']);
    });

    it('keeps the passkey trusted and rejects when recovery removal fails', async () => {
      const removalError = new Error('remove failed');
      mockRemoveFromRecovery.mockRejectedValue(removalError);

      await expect(
        mfaRecoveryKitHooks.beforeRemoveCredential?.(passkey, reason),
      ).rejects.toBe(removalError);
      expect(mockUntrustPasskey).not.toHaveBeenCalled();
    });

    it('does nothing for a method that is not a passkey', async () => {
      await mfaRecoveryKitHooks.beforeRemoveCredential?.(
        { id: 'totp', type: 'totp', status: 'active' },
        reason,
      );

      expect(mockRemoveFromRecovery).not.toHaveBeenCalled();
      expect(mockUntrustPasskey).not.toHaveBeenCalled();
    });
  });

  describe('isVerificationChallengeRefused', () => {
    const isRefused = (challenge: VerificationChallenge): boolean =>
      mfaRecoveryKitHooks.isVerificationChallengeRefused?.(challenge) ?? false;

    it('refuses an escrow login challenge', () => {
      expect(isRefused(passkeyChallenge(escrowChallenge))).toBe(true);
    });

    it('accepts a challenge the Auth API issues for MFA', () => {
      const authChallenge = toBase64Url(new Uint8Array(32).fill(7));

      expect(isRefused(passkeyChallenge(authChallenge))).toBe(false);
    });

    it('refuses a missing challenge', () => {
      expect(isRefused(passkeyChallenge(undefined))).toBe(true);
    });

    it('throws on a challenge that is not base64url, so the kit refuses it', () => {
      expect(() => isRefused(passkeyChallenge('not base64url!'))).toThrow(
        expect.any(Error),
      );
    });

    it('accepts a challenge for a method that is not a passkey', () => {
      expect(
        isRefused({ type: 'email_otp', flowId: 'verify', expiresAt: 0 }),
      ).toBe(false);
    });
  });
});
