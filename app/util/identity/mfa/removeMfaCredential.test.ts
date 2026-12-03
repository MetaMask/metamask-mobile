import Engine from '../../../core/Engine';
import { registerMfaCredentialHooks, type MfaCredentialHooks } from './hooks';
import { removeMfaCredential } from './removeMfaCredential';

jest.mock('../../../core/Engine', () => ({
  context: {
    AuthenticationController: { removeCredential: jest.fn() },
  },
}));

const removeCredential = jest.mocked(
  Engine.context.AuthenticationController.removeCredential,
);
const passkey = {
  id: 'cred-1',
  type: 'passkey' as const,
  status: 'active' as const,
};
const reason = { operation: 'settings.removePasskey' };

describe('removeMfaCredential', () => {
  let unregister: (() => void) | undefined;
  const setHooks = (hooks: MfaCredentialHooks): void => {
    unregister = registerMfaCredentialHooks('test', hooks);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    removeCredential.mockResolvedValue([]);
  });

  afterEach(() => {
    unregister?.();
    unregister = undefined;
  });

  it('runs beforeRemoveCredential before Auth removes the method', async () => {
    const order: string[] = [];
    const beforeRemoveCredential = jest.fn(async () => {
      order.push('before');
    });
    setHooks({ beforeRemoveCredential });
    removeCredential.mockImplementation(async () => {
      order.push('auth');
      return [];
    });

    await removeMfaCredential(passkey, reason);

    expect(beforeRemoveCredential).toHaveBeenCalledWith(passkey, reason);
    expect(order).toStrictEqual(['before', 'auth']);
  });

  it('keeps the method when beforeRemoveCredential rejects', async () => {
    const hookError = new Error('recovery removal failed');
    setHooks({
      beforeRemoveCredential: jest.fn().mockRejectedValue(hookError),
    });

    await expect(removeMfaCredential(passkey, reason)).rejects.toBe(hookError);
    expect(removeCredential).not.toHaveBeenCalled();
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
});
