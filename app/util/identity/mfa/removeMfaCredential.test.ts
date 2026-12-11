import Engine from '../../../core/Engine';
import { removeMfaCredential } from './removeMfaCredential';

jest.mock('../../../core/Engine', () => ({
  context: {
    AuthenticationController: { removeCredential: jest.fn() },
    MfaRecoveryController: { untrustPasskey: jest.fn() },
  },
}));

const removeCredential = jest.mocked(
  Engine.context.AuthenticationController.removeCredential,
);
const untrustPasskey = jest.mocked(
  Engine.context.MfaRecoveryController.untrustPasskey,
);

const passkey = {
  id: 'passkey-id',
  type: 'passkey' as const,
  status: 'active' as const,
};

describe('removeMfaCredential', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    removeCredential.mockResolvedValue([]);
    untrustPasskey.mockResolvedValue(undefined);
  });

  it('removes the method by its id', async () => {
    await removeMfaCredential(
      { id: 'totp', type: 'totp', status: 'active' },
      { operation: 'settings.removeAuthenticatorApp' },
    );

    expect(removeCredential).toHaveBeenCalledWith({
      credentialId: 'totp',
      reason: { operation: 'settings.removeAuthenticatorApp' },
    });
  });

  it('does not touch MFA recovery trust when removing a non-passkey method', async () => {
    await removeMfaCredential(
      { id: 'totp', type: 'totp', status: 'active' },
      { operation: 'settings.removeAuthenticatorApp' },
    );

    expect(untrustPasskey).not.toHaveBeenCalled();
  });

  it('untrusts a passkey before Auth removes it', async () => {
    await removeMfaCredential(passkey, { operation: 'settings.removePasskey' });

    expect(untrustPasskey).toHaveBeenCalledWith('passkey-id');
    expect(removeCredential).toHaveBeenCalledWith({
      credentialId: 'passkey-id',
      reason: { operation: 'settings.removePasskey' },
    });
    expect(untrustPasskey.mock.invocationCallOrder[0]).toBeLessThan(
      removeCredential.mock.invocationCallOrder[0],
    );
  });

  it('stops the removal when untrusting the passkey fails', async () => {
    const error = new Error('storage unavailable');
    untrustPasskey.mockRejectedValueOnce(error);

    await expect(
      removeMfaCredential(passkey, { operation: 'settings.removePasskey' }),
    ).rejects.toBe(error);
    expect(removeCredential).not.toHaveBeenCalled();
  });
});
