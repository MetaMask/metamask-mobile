import type { Identifier } from '@metamask/mfa-recovery-controller';
import { selectMfaRecoveryEnabled } from '../../selectors/featureFlagController/mfaRecovery';
import { selectSeedlessOnboardingLoginFlow } from '../../selectors/seedlessOnboardingController';
import type { MfaRecoveryService } from './services/mfa-recovery-service';
import { createMfaRecoveryService } from './engineBindings';
import {
  PASSWORDLESS_RECOVERY_SETUP_OPERATION,
  removePasskeyFromRecovery,
  syncRecoveryAfterEnroll,
} from './syncRecoveryIdentifiers';

jest.mock('./engineBindings', () => ({ createMfaRecoveryService: jest.fn() }));
jest.mock('../redux', () => ({
  __esModule: true,
  default: { store: { getState: jest.fn(() => ({})) } },
}));
jest.mock('../../selectors/featureFlagController/mfaRecovery', () => ({
  selectMfaRecoveryEnabled: jest.fn(),
}));
jest.mock('../../selectors/seedlessOnboardingController', () => ({
  selectSeedlessOnboardingLoginFlow: jest.fn(),
}));

const PASSKEY: Identifier = {
  type: 'passkey',
  namespace: 'auth.example',
  value: 'credential',
};

const verifyMfa = jest.fn();

const NEW_PASSKEY: Identifier = {
  ...PASSKEY,
  value: 'new-credential',
};

function createService({
  status = 'Enabled',
  unenrolledPasskeys = [] as Identifier[],
  enrolledPasskey = PASSKEY,
}: {
  status?: 'Enabled' | 'NotEnabled';
  unenrolledPasskeys?: Identifier[];
  /** `null` when Cubist does not have the passkey being removed. */
  enrolledPasskey?: Identifier | null;
} = {}) {
  const service = {
    getStatus: jest.fn().mockReturnValue(status),
    setUp: jest.fn().mockResolvedValue('enabled'),
    addIdentifier: jest.fn().mockResolvedValue({}),
    getUnenrolledPasskeyIdentifiers: jest
      .fn()
      .mockResolvedValue(unenrolledPasskeys),
    findEnrolledPasskeyIdentifier: jest
      .fn()
      .mockResolvedValue(enrolledPasskey ?? undefined),
    removeIdentifier: jest.fn().mockResolvedValue({}),
  };
  jest
    .mocked(createMfaRecoveryService)
    .mockReturnValue(service as unknown as MfaRecoveryService);
  return service;
}

describe('syncRecoveryAfterEnroll', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(selectMfaRecoveryEnabled).mockReturnValue(true);
    jest.mocked(selectSeedlessOnboardingLoginFlow).mockReturnValue(true);
  });

  it('builds the service with no options', async () => {
    createService();

    await syncRecoveryAfterEnroll('totp', { verifyMfa });

    expect(createMfaRecoveryService).toHaveBeenCalledWith();
  });

  it('does nothing when the mfaRecovery flag is off', async () => {
    jest.mocked(selectMfaRecoveryEnabled).mockReturnValue(false);
    createService({ status: 'NotEnabled' });

    await syncRecoveryAfterEnroll('passkey', { verifyMfa });

    expect(verifyMfa).not.toHaveBeenCalled();
    expect(createMfaRecoveryService).not.toHaveBeenCalled();
  });

  it('does nothing when the wallet does not use social login', async () => {
    jest.mocked(selectSeedlessOnboardingLoginFlow).mockReturnValue(false);
    createService({ status: 'NotEnabled' });

    await syncRecoveryAfterEnroll('passkey', { verifyMfa });

    expect(verifyMfa).not.toHaveBeenCalled();
    expect(createMfaRecoveryService).not.toHaveBeenCalled();
  });

  it('verifies the user before setting recovery up on first enrollment', async () => {
    const service = createService({ status: 'NotEnabled' });

    await syncRecoveryAfterEnroll('passkey', { verifyMfa });

    expect(verifyMfa).toHaveBeenCalledTimes(1);
    expect(verifyMfa.mock.invocationCallOrder[0]).toBeLessThan(
      service.setUp.mock.invocationCallOrder[0],
    );
  });

  it('sets recovery up on first enrollment', async () => {
    const service = createService({ status: 'NotEnabled' });

    await syncRecoveryAfterEnroll('passkey', { verifyMfa });

    expect(service.setUp).toHaveBeenCalledTimes(1);
    expect(service.setUp).toHaveBeenCalledWith({
      approvalOperation: PASSWORDLESS_RECOVERY_SETUP_OPERATION,
    });
    expect(service.addIdentifier).not.toHaveBeenCalled();
  });

  it('does not set recovery up when the user cannot be verified', async () => {
    const service = createService({ status: 'NotEnabled' });
    verifyMfa.mockRejectedValueOnce(new Error('verification cancelled'));

    await expect(
      syncRecoveryAfterEnroll('passkey', { verifyMfa }),
    ).rejects.toThrow('verification cancelled');

    expect(service.setUp).not.toHaveBeenCalled();
  });

  it('verifies the user once before adding a new passkey', async () => {
    const service = createService({ unenrolledPasskeys: [NEW_PASSKEY] });

    await syncRecoveryAfterEnroll('passkey', { verifyMfa });

    expect(verifyMfa).toHaveBeenCalledTimes(1);
    expect(verifyMfa.mock.invocationCallOrder[0]).toBeLessThan(
      service.addIdentifier.mock.invocationCallOrder[0],
    );
  });

  it('adds a new passkey when recovery is set up', async () => {
    const service = createService({ unenrolledPasskeys: [NEW_PASSKEY] });

    await syncRecoveryAfterEnroll('passkey', { verifyMfa });

    expect(service.addIdentifier).toHaveBeenCalledWith(NEW_PASSKEY);
    expect(service.setUp).not.toHaveBeenCalled();
  });

  it('adds each passkey Cubist does not have, one at a time', async () => {
    const service = createService({
      unenrolledPasskeys: [PASSKEY, NEW_PASSKEY],
    });

    await syncRecoveryAfterEnroll('passkey', { verifyMfa });

    expect(verifyMfa).toHaveBeenCalledTimes(1);
    expect(service.addIdentifier).toHaveBeenCalledTimes(2);
    expect(service.addIdentifier).toHaveBeenNthCalledWith(1, PASSKEY);
    expect(service.addIdentifier).toHaveBeenNthCalledWith(2, NEW_PASSKEY);
  });

  it('does not add passkeys when the user cannot be verified', async () => {
    const service = createService({ unenrolledPasskeys: [NEW_PASSKEY] });
    verifyMfa.mockRejectedValueOnce(new Error('verification cancelled'));

    await expect(
      syncRecoveryAfterEnroll('passkey', { verifyMfa }),
    ).rejects.toThrow('verification cancelled');

    expect(service.addIdentifier).not.toHaveBeenCalled();
  });

  it('does nothing when Cubist already has every passkey', async () => {
    const service = createService({ unenrolledPasskeys: [] });

    await syncRecoveryAfterEnroll('passkey', { verifyMfa });

    expect(verifyMfa).not.toHaveBeenCalled();
    expect(service.addIdentifier).not.toHaveBeenCalled();
    expect(service.setUp).not.toHaveBeenCalled();
  });

  it('does nothing for a non-passkey method once recovery is set up', async () => {
    const service = createService({ unenrolledPasskeys: [NEW_PASSKEY] });

    await syncRecoveryAfterEnroll('totp', { verifyMfa });

    expect(verifyMfa).not.toHaveBeenCalled();
    expect(service.getUnenrolledPasskeyIdentifiers).not.toHaveBeenCalled();
    expect(service.addIdentifier).not.toHaveBeenCalled();
    expect(service.setUp).not.toHaveBeenCalled();
  });

  it('propagates add failures to the caller', async () => {
    const service = createService({ unenrolledPasskeys: [NEW_PASSKEY] });
    service.addIdentifier.mockRejectedValue(new Error('add failed'));

    await expect(
      syncRecoveryAfterEnroll('passkey', { verifyMfa }),
    ).rejects.toThrow('add failed');
  });

  it('propagates setup failures to the caller', async () => {
    const service = createService({ status: 'NotEnabled' });
    service.setUp.mockRejectedValue(new Error('setup failed'));

    await expect(
      syncRecoveryAfterEnroll('totp', { verifyMfa }),
    ).rejects.toThrow('setup failed');
  });
});

describe('removePasskeyFromRecovery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('builds the service with no options', async () => {
    createService();

    await removePasskeyFromRecovery('credential', { verifyMfa });

    expect(createMfaRecoveryService).toHaveBeenCalledWith();
  });

  it('verifies the user before removing the enrolled passkey', async () => {
    const service = createService();

    await removePasskeyFromRecovery('credential', { verifyMfa });

    expect(service.findEnrolledPasskeyIdentifier).toHaveBeenCalledWith(
      'credential',
    );
    expect(verifyMfa).toHaveBeenCalledTimes(1);
    expect(verifyMfa.mock.invocationCallOrder[0]).toBeLessThan(
      service.removeIdentifier.mock.invocationCallOrder[0],
    );
    expect(service.removeIdentifier).toHaveBeenCalledWith(PASSKEY);
  });

  it('does not remove the passkey when the user cannot be verified', async () => {
    const service = createService();
    verifyMfa.mockRejectedValueOnce(new Error('verification cancelled'));

    await expect(
      removePasskeyFromRecovery('credential', { verifyMfa }),
    ).rejects.toThrow('verification cancelled');

    expect(service.removeIdentifier).not.toHaveBeenCalled();
  });

  it('does nothing when recovery is not set up', async () => {
    const service = createService({ status: 'NotEnabled' });

    await removePasskeyFromRecovery('credential', { verifyMfa });

    expect(verifyMfa).not.toHaveBeenCalled();
    expect(service.findEnrolledPasskeyIdentifier).not.toHaveBeenCalled();
    expect(service.removeIdentifier).not.toHaveBeenCalled();
  });

  it('does nothing when Cubist does not have the passkey', async () => {
    const service = createService({ enrolledPasskey: null });

    await removePasskeyFromRecovery('credential', { verifyMfa });

    expect(verifyMfa).not.toHaveBeenCalled();
    expect(service.removeIdentifier).not.toHaveBeenCalled();
  });

  it('propagates removal failures to the caller', async () => {
    const service = createService();
    service.removeIdentifier.mockRejectedValue(new Error('remove failed'));

    await expect(
      removePasskeyFromRecovery('credential', { verifyMfa }),
    ).rejects.toThrow('remove failed');
  });
});
