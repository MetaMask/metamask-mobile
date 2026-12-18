import type { CompleteEnrollmentRequest } from '@metamask/profile-sync-controller/sdk';
import Engine from '../Engine';
import Logger from '../../util/Logger';
import { isMfaRecoveryEnabled } from './isMfaRecoveryEnabled';
import { selectSeedlessOnboardingLoginFlow } from '../../selectors/seedlessOnboardingController';
import {
  TRUST_RETRY_DELAY_MS,
  trustPasskeyBeforeEnroll,
  untrustPasskeyBestEffort,
} from './passkeyTrust';

jest.mock('../Engine', () => ({
  context: {
    MfaRecoveryController: {
      trustIdentifier: jest.fn(),
      untrustPasskey: jest.fn(),
    },
  },
}));

jest.mock('../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../redux', () => ({
  __esModule: true,
  default: { store: { getState: jest.fn(() => ({})) } },
}));

jest.mock('./isMfaRecoveryEnabled', () => ({
  isMfaRecoveryEnabled: jest.fn(),
}));

jest.mock('../../selectors/seedlessOnboardingController', () => ({
  selectSeedlessOnboardingLoginFlow: jest.fn(),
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

const trustError = new Error('storage unavailable');

const setRecoveryInUse = (inUse: boolean): void => {
  jest.mocked(isMfaRecoveryEnabled).mockReturnValue(inUse);
  jest.mocked(selectSeedlessOnboardingLoginFlow).mockReturnValue(inUse);
};

describe('trustPasskeyBeforeEnroll', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    setRecoveryInUse(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('trusts the attestation of a passkey', async () => {
    mfaRecoveryController.trustIdentifier.mockResolvedValueOnce(undefined);

    await trustPasskeyBeforeEnroll(passkeyRequest);

    expect(mfaRecoveryController.trustIdentifier).toHaveBeenCalledWith({
      type: 'passkey',
      attestationObject: 'YXR0ZXN0YXRpb24',
    });
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('ignores a request that is not for a passkey', async () => {
    await trustPasskeyBeforeEnroll({
      flowId: 'flow',
      proof: { type: 'totp', code: '123456' },
      reason,
    });

    expect(mfaRecoveryController.trustIdentifier).not.toHaveBeenCalled();
  });

  it('retries a failed trust write once and succeeds', async () => {
    mfaRecoveryController.trustIdentifier
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(undefined);

    const result = trustPasskeyBeforeEnroll(passkeyRequest);
    await jest.advanceTimersByTimeAsync(TRUST_RETRY_DELAY_MS);

    await expect(result).resolves.toBeUndefined();
    expect(mfaRecoveryController.trustIdentifier).toHaveBeenCalledTimes(2);
  });

  it('throws when recovery is in use and both attempts fail', async () => {
    mfaRecoveryController.trustIdentifier.mockRejectedValue(trustError);

    const settled = trustPasskeyBeforeEnroll(passkeyRequest).then(
      () => undefined,
      (error: unknown) => error,
    );
    await jest.runAllTimersAsync();

    await expect(settled).resolves.toBe(trustError);
    expect(mfaRecoveryController.trustIdentifier).toHaveBeenCalledTimes(2);
    expect(Logger.error).toHaveBeenCalledWith(trustError, {
      tags: { feature: 'mfa', operation: 'qa.test' },
    });
  });

  it('resolves and only logs when both attempts fail and recovery is not in use', async () => {
    setRecoveryInUse(false);
    mfaRecoveryController.trustIdentifier.mockRejectedValue(trustError);

    const result = trustPasskeyBeforeEnroll(passkeyRequest);
    await jest.runAllTimersAsync();

    await expect(result).resolves.toBeUndefined();
    expect(Logger.error).toHaveBeenCalledWith(trustError, {
      tags: { feature: 'mfa', operation: 'qa.test' },
    });
  });

  it('wraps a non-Error rejection when logging', async () => {
    setRecoveryInUse(false);
    mfaRecoveryController.trustIdentifier.mockRejectedValue('boom');

    const result = trustPasskeyBeforeEnroll(passkeyRequest);
    await jest.runAllTimersAsync();

    await expect(result).resolves.toBeUndefined();
    expect(Logger.error).toHaveBeenCalledWith(
      new Error('Failed to trust passkey in MFA recovery'),
      { tags: { feature: 'mfa', operation: 'qa.test' } },
    );
  });
});

describe('untrustPasskeyBestEffort', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('untrusts the credential of a passkey', async () => {
    mfaRecoveryController.untrustPasskey.mockResolvedValueOnce(undefined);

    await untrustPasskeyBestEffort(passkeyRequest);

    expect(mfaRecoveryController.untrustPasskey).toHaveBeenCalledWith('cred-1');
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('ignores a request that is not for a passkey', async () => {
    await untrustPasskeyBestEffort({
      flowId: 'flow',
      proof: { type: 'totp', code: '123456' },
      reason,
    });

    expect(mfaRecoveryController.untrustPasskey).not.toHaveBeenCalled();
  });

  it('logs and resolves when untrusting fails', async () => {
    mfaRecoveryController.untrustPasskey.mockRejectedValueOnce(trustError);

    await expect(
      untrustPasskeyBestEffort(passkeyRequest),
    ).resolves.toBeUndefined();
    expect(Logger.error).toHaveBeenCalledWith(trustError, {
      tags: { feature: 'mfa', operation: 'qa.test' },
    });
  });
});
