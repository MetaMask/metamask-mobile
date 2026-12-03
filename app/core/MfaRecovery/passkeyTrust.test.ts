import type { CompleteEnrollmentRequest } from '@metamask/profile-sync-controller/sdk';
import Engine from '../Engine';
import Logger from '../../util/Logger';
import { trustPasskeyBestEffort } from './passkeyTrust';

jest.mock('../Engine', () => ({
  context: {
    MfaRecoveryController: {
      trustIdentifier: jest.fn(),
    },
  },
}));

jest.mock('../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const mfaRecoveryController = jest.mocked(Engine.context.MfaRecoveryController);
const reason = { operation: 'qa.test' };

const passkeyRequest: CompleteEnrollmentRequest = {
  flowId: 'flow',
  proof: {
    type: 'passkey',
    attestation: {
      id: 'cred-1',
      rawId: 'cred-1',
      type: 'public-key',
      response: {
        attestationObject: 'YXR0ZXN0YXRpb24',
        clientDataJSON: 'Y2xpZW50',
      },
    },
  },
  reason,
};

describe('trustPasskeyBestEffort', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('trusts the attestation of an enrolled passkey', async () => {
    mfaRecoveryController.trustIdentifier.mockResolvedValueOnce(undefined);

    await trustPasskeyBestEffort(passkeyRequest);

    expect(mfaRecoveryController.trustIdentifier).toHaveBeenCalledWith({
      type: 'passkey',
      attestationObject: 'YXR0ZXN0YXRpb24',
    });
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('ignores a request that is not for a passkey', async () => {
    await trustPasskeyBestEffort({
      flowId: 'flow',
      proof: { type: 'totp', code: '123456' },
      reason,
    });

    expect(mfaRecoveryController.trustIdentifier).not.toHaveBeenCalled();
  });

  it('logs and resolves if trusting fails', async () => {
    const trustError = new Error('storage unavailable');
    mfaRecoveryController.trustIdentifier.mockRejectedValueOnce(trustError);

    await expect(
      trustPasskeyBestEffort(passkeyRequest),
    ).resolves.toBeUndefined();
    expect(Logger.error).toHaveBeenCalledWith(trustError, {
      tags: { feature: 'mfa', operation: 'qa.test' },
    });
  });

  it('wraps non-Error rejections when logging', async () => {
    mfaRecoveryController.trustIdentifier.mockRejectedValueOnce('boom');

    await expect(
      trustPasskeyBestEffort(passkeyRequest),
    ).resolves.toBeUndefined();
    expect(Logger.error).toHaveBeenCalledWith(
      new Error('Failed to trust passkey in MFA recovery'),
      { tags: { feature: 'mfa', operation: 'qa.test' } },
    );
  });
});
