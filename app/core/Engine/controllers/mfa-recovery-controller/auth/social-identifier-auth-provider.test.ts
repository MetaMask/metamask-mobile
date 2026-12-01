import { bytesToHex } from '@metamask/utils';
import type { Identifier } from '@metamask/mfa-recovery-controller';
import { keyBoundDigest } from './key-bound-digest';
import { SocialIdentifierAuthProvider } from './social-identifier-auth-provider';
import { createLoginHandler } from '../../../../OAuthService/OAuthLoginHandlers';
import { getAuthConnectionIdFromClientId } from '../../../../OAuthService/OAuthService';
import { selectTelegramLoginEnabled } from '../../../../../selectors/featureFlagController/seedlessTelegramLogin';
import { OAuthError, OAuthErrorType } from '../../../../OAuthService/error';

jest.mock('../../../../OAuthService/OAuthLoginHandlers', () => ({
  createLoginHandler: jest.fn(),
}));

jest.mock('../../../../OAuthService/OAuthService', () => ({
  getAuthConnectionIdFromClientId: jest.fn(),
}));

jest.mock('../../../../redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: jest.fn(() => ({})),
    },
  },
}));

jest.mock(
  '../../../../../selectors/featureFlagController/seedlessTelegramLogin',
  () => ({
    selectTelegramLoginEnabled: jest.fn(),
  }),
);

const mockCreateLoginHandler = createLoginHandler as jest.Mock;
const mockGetAuthConnectionIdFromClientId =
  getAuthConnectionIdFromClientId as jest.Mock;
const mockSelectTelegramLoginEnabled =
  selectTelegramLoginEnabled as unknown as jest.Mock;

const SOCIAL: Identifier = {
  type: 'social',
  namespace: 'https://accounts.google.com',
  value: 'google-user',
  verifier: { issuer: 'https://accounts.google.com' },
};

const PROOF_PUBLIC_KEY = new Uint8Array([1, 2, 3]);
const REQUEST_HASH = '0xdead';
const NOT_AFTER = 1_700_000_300;

const AUTH_RESPONSE = {
  id_token: 'minted-id-token',
  access_token: 'access-token',
  metadata_access_token: 'metadata-token',
  refresh_token: 'refresh-token',
  revoke_token: 'revoke-token',
  indexes: [],
  endpoints: {},
};

function createHandler(
  overrides: {
    login?: jest.Mock;
    getAuthTokens?: jest.Mock;
  } = {},
) {
  return {
    login:
      overrides.login ??
      jest.fn().mockResolvedValue({
        authConnection: 'google',
        idToken: 'provider-id-token',
        clientId: 'client-id',
      }),
    getAuthTokens:
      overrides.getAuthTokens ?? jest.fn().mockResolvedValue(AUTH_RESPONSE),
    getUserInfo: jest
      .fn()
      .mockReturnValue({ userId: 'user-1', accountName: 'Alice' }),
    options: { clientId: 'client-id' },
  };
}

describe('SocialIdentifierAuthProvider', () => {
  let handler: ReturnType<typeof createHandler>;

  beforeEach(() => {
    jest.clearAllMocks();

    handler = createHandler();
    mockCreateLoginHandler.mockReturnValue(handler);
    mockSelectTelegramLoginEnabled.mockReturnValue(false);
    mockGetAuthConnectionIdFromClientId.mockReturnValue({
      authConnectionId: 'google-auth-connection-id',
    });
  });

  it('logs in with the key-bound nonce and returns the provider ID token', async () => {
    const provider = new SocialIdentifierAuthProvider();
    const expectedNonce = bytesToHex(
      await keyBoundDigest(PROOF_PUBLIC_KEY, REQUEST_HASH, NOT_AFTER),
    );

    const result = await provider.getKeyBoundIdentifierLogin({
      identifier: SOCIAL,
      proofPublicKey: PROOF_PUBLIC_KEY,
      requestHash: REQUEST_HASH,
      notAfter: NOT_AFTER,
    });

    expect(handler.login).toHaveBeenCalledWith(expectedNonce);
    expect(result.token).toEqual({
      identifier: SOCIAL,
      proofPublicKey: PROOF_PUBLIC_KEY,
      requestHash: REQUEST_HASH,
      notAfter: NOT_AFTER,
      providerAssertion: 'provider-id-token',
    });
  });

  it('returns seedless auth data built from the auth server response', async () => {
    const provider = new SocialIdentifierAuthProvider();

    const result = await provider.getKeyBoundIdentifierLogin({
      identifier: SOCIAL,
      proofPublicKey: PROOF_PUBLIC_KEY,
      requestHash: REQUEST_HASH,
      notAfter: NOT_AFTER,
    });

    expect(result.seedlessAuthData).toEqual({
      idTokens: ['minted-id-token'],
      accessToken: 'access-token',
      metadataAccessToken: 'metadata-token',
      refreshToken: 'refresh-token',
      revokeToken: 'revoke-token',
      authConnection: 'google',
      authConnectionId: 'google-auth-connection-id',
      userId: 'user-1',
      socialLoginEmail: 'Alice',
    });
  });

  it('prefers the provider ID token returned by the auth server', async () => {
    handler.getAuthTokens.mockResolvedValue({
      ...AUTH_RESPONSE,
      provider_id_token: 'telegram-id-token',
    });
    const provider = new SocialIdentifierAuthProvider();

    const result = await provider.getKeyBoundIdentifierLogin({
      identifier: SOCIAL,
      proofPublicKey: PROOF_PUBLIC_KEY,
      requestHash: REQUEST_HASH,
      notAfter: NOT_AFTER,
    });

    expect(result.token.providerAssertion).toBe('telegram-id-token');
  });

  it('enables Telegram login only when the remote flag is on', async () => {
    mockSelectTelegramLoginEnabled.mockReturnValue(true);
    const provider = new SocialIdentifierAuthProvider();

    await provider.getKeyBoundIdentifierLogin({
      identifier: {
        ...SOCIAL,
        namespace: 'https://oauth.telegram.org',
      },
      proofPublicKey: PROOF_PUBLIC_KEY,
      requestHash: REQUEST_HASH,
      notAfter: NOT_AFTER,
    });

    expect(mockCreateLoginHandler).toHaveBeenCalledWith(
      expect.any(String),
      'telegram',
      false,
      { telegramLoginEnabled: true },
    );
  });

  it('throws UserCancelled when the login is cancelled', async () => {
    handler.login.mockResolvedValue(undefined);
    const provider = new SocialIdentifierAuthProvider();

    await expect(
      provider.getKeyBoundIdentifierLogin({
        identifier: SOCIAL,
        proofPublicKey: PROOF_PUBLIC_KEY,
        requestHash: REQUEST_HASH,
        notAfter: NOT_AFTER,
      }),
    ).rejects.toMatchObject({ code: OAuthErrorType.UserCancelled });
  });

  it('throws when neither the auth server nor the login returns a provider ID token', async () => {
    handler.login.mockResolvedValue({
      authConnection: 'google',
      clientId: 'client-id',
    });
    const provider = new SocialIdentifierAuthProvider();

    await expect(
      provider.getKeyBoundIdentifierLogin({
        identifier: SOCIAL,
        proofPublicKey: PROOF_PUBLIC_KEY,
        requestHash: REQUEST_HASH,
        notAfter: NOT_AFTER,
      }),
    ).rejects.toBeInstanceOf(OAuthError);
  });

  it('rejects issuer names that only exist on Object.prototype', async () => {
    const provider = new SocialIdentifierAuthProvider();

    await expect(
      provider.getKeyBoundIdentifierLogin({
        identifier: {
          ...SOCIAL,
          namespace: 'constructor',
        },
        proofPublicKey: PROOF_PUBLIC_KEY,
        requestHash: REQUEST_HASH,
        notAfter: NOT_AFTER,
      }),
    ).rejects.toThrow('MFA recovery: unsupported OIDC issuer constructor');
    expect(mockCreateLoginHandler).not.toHaveBeenCalled();
  });

  it('rejects an issuer with a trailing slash instead of trimming it', async () => {
    const provider = new SocialIdentifierAuthProvider();

    await expect(
      provider.getKeyBoundIdentifierLogin({
        identifier: { ...SOCIAL, namespace: 'https://accounts.google.com/' },
        proofPublicKey: PROOF_PUBLIC_KEY,
        requestHash: REQUEST_HASH,
        notAfter: NOT_AFTER,
      }),
    ).rejects.toThrow(
      'MFA recovery: unsupported OIDC issuer https://accounts.google.com/',
    );
    expect(mockCreateLoginHandler).not.toHaveBeenCalled();
  });

  it('rejects issuers that are not supported social providers', async () => {
    const provider = new SocialIdentifierAuthProvider();

    await expect(
      provider.getKeyBoundIdentifierLogin({
        identifier: {
          ...SOCIAL,
          namespace: 'https://example.com',
        },
        proofPublicKey: PROOF_PUBLIC_KEY,
        requestHash: REQUEST_HASH,
        notAfter: NOT_AFTER,
      }),
    ).rejects.toThrow(
      'MFA recovery: unsupported OIDC issuer https://example.com',
    );
    expect(mockCreateLoginHandler).not.toHaveBeenCalled();
  });
});
