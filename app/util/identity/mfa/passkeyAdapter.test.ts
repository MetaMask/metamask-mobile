import { create, get } from 'react-native-passkeys';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import Logger from '../../Logger';
import { mobilePasskeyAdapter } from './passkeyAdapter';

jest.mock('react-native-passkeys', () => ({
  create: jest.fn(),
  get: jest.fn(),
}));

jest.mock('../../Logger', () => ({ error: jest.fn() }));

const mockCreate = jest.mocked(create);
const mockGet = jest.mocked(get);

const creationOptions = {
  rp: { id: 'authentication.api.cx.metamask.io', name: 'MetaMask' },
  user: { id: 'dXNlcg', name: 'profile', displayName: 'profile' },
  challenge: 'Y2hhbGxlbmdl',
  pubKeyCredParams: [{ type: 'public-key' as const, alg: -7 }],
};
const requestOptions = { challenge: 'Y2hhbGxlbmdl' };

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (error) => getMfaErrorCode(error),
  );

describe('mobilePasskeyAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns what the passkey sheet returns', async () => {
    const attestation = { id: 'credential' };
    const assertion = { id: 'credential' };
    mockCreate.mockResolvedValue(attestation as never);
    mockGet.mockResolvedValue(assertion as never);

    expect(await mobilePasskeyAdapter.create(creationOptions)).toStrictEqual(
      attestation,
    );
    expect(await mobilePasskeyAdapter.get(requestOptions)).toStrictEqual(
      assertion,
    );
    expect(mockCreate).toHaveBeenCalledWith(creationOptions);
    expect(mockGet).toHaveBeenCalledWith(requestOptions);
  });

  it('drops the null fields iOS leaves in the response', async () => {
    mockCreate.mockResolvedValue({
      id: 'credential',
      authenticatorAttachment: null,
      response: {
        attestationObject: 'YXR0',
        clientDataJSON: 'Y2xp',
        transports: null,
        publicKeyAlgorithm: null,
        authenticatorData: null,
      },
    } as never);

    expect(await mobilePasskeyAdapter.create(creationOptions)).toStrictEqual({
      id: 'credential',
      response: { attestationObject: 'YXR0', clientDataJSON: 'Y2xp' },
    });
  });

  it.each([
    ['iOS', { code: 'ERR_USER_CANCELLED' }],
    ['Android', { code: 'Passkey Create', message: 'UserCancelled' }],
  ])(
    'reports a sheet dismissed on %s as cancelled',
    async (_platform, error) => {
      mockCreate.mockRejectedValue(error);
      mockGet.mockRejectedValue(error);

      expect(await codeOf(mobilePasskeyAdapter.create(creationOptions))).toBe(
        'passkey_ceremony_cancelled',
      );
      expect(await codeOf(mobilePasskeyAdapter.get(requestOptions))).toBe(
        'passkey_ceremony_cancelled',
      );
      expect(Logger.error).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['iOS', { code: 'ERR_MATCHED_EXCLUDED_CREDENTIAL' }],
    [
      'Android',
      {
        code: 'Passkey Create',
        message: 'DomError: InvalidStateError - credential already exists',
      },
    ],
  ])(
    'reports a passkey already in the password manager on %s',
    async (_platform, error) => {
      mockCreate.mockRejectedValue(error);

      expect(await codeOf(mobilePasskeyAdapter.create(creationOptions))).toBe(
        'passkey_already_exists',
      );
      expect(Logger.error).not.toHaveBeenCalled();
    },
  );

  it('asks the library for immediately available credentials when immediate-only', async () => {
    mockGet.mockResolvedValue({ id: 'credential' } as never);

    await mobilePasskeyAdapter.get(requestOptions, { immediateOnly: true });

    expect(mockGet).toHaveBeenCalledWith({
      ...requestOptions,
      preferImmediatelyAvailableCredentials: true,
    });
  });

  it.each([
    ['iOS', { code: 'ERR_NO_CREDENTIALS' }],
    ['Android', { code: 'Passkey Get', message: 'NoCredentials' }],
  ])(
    'reports no passkey on this device on %s as cancelled when immediate-only',
    async (_platform, error) => {
      mockGet.mockRejectedValue(error);

      const code = await codeOf(
        mobilePasskeyAdapter.get(requestOptions, { immediateOnly: true }),
      );

      expect(code).toBe('passkey_ceremony_cancelled');
      expect(Logger.error).not.toHaveBeenCalled();
    },
  );

  it('reports no passkey on this device as an unusable passkey from the full sheet', async () => {
    const nativeError = { code: 'Passkey Get', message: 'NoCredentials' };
    mockGet.mockRejectedValue(nativeError);

    const code = await codeOf(mobilePasskeyAdapter.get(requestOptions));

    expect(code).toBe('invalid_assertion');
    expect(mockGet).toHaveBeenCalledWith(requestOptions);
  });

  it('reports an Android InvalidStateError while verifying as an unusable passkey', async () => {
    const nativeError = {
      code: 'Passkey Get',
      message: 'DomError: InvalidStateError - a request is already pending',
    };
    mockGet.mockRejectedValue(nativeError);

    expect(await codeOf(mobilePasskeyAdapter.get(requestOptions))).toBe(
      'invalid_assertion',
    );
    expect(Logger.error).toHaveBeenCalledWith(nativeError, {
      tags: { feature: 'mfa', mfaCode: 'invalid_assertion' },
    });
  });

  it('reports any other failure or an empty response as an unusable passkey', async () => {
    const nativeError = new Error('NotConfigured');
    mockCreate.mockRejectedValue(nativeError);
    mockGet.mockResolvedValue(null);

    expect(await codeOf(mobilePasskeyAdapter.create(creationOptions))).toBe(
      'invalid_attestation',
    );
    expect(Logger.error).toHaveBeenCalledWith(nativeError, {
      tags: { feature: 'mfa', mfaCode: 'invalid_attestation' },
    });
    expect(await codeOf(mobilePasskeyAdapter.get(requestOptions))).toBe(
      'invalid_assertion',
    );
  });
});
