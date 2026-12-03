import { Platform } from 'react-native';
import { bytesToHex, stringToBytes } from '@metamask/utils';
import { sha256 } from '@noble/hashes/sha2';
import { AuthConnection } from '../../../../OAuthService/OAuthInterface';
import { OAuthError, OAuthErrorType } from '../../../../OAuthService/error';
import { createLoginHandler } from '../../../../OAuthService/OAuthLoginHandlers';
import { withIdentifierLoginParentTraceContext } from '../../../../OAuthService/identifierLoginTraceContext';
import {
  getIdentifierLoginErrorCategory,
  isUnexpectedEmptySocialLoginResult,
} from '../../../../OAuthService/socialLoginAnalytics';
import {
  getOAuthBrowserFallbackAnalyticsProperties,
  resetOAuthLifecycleTrackingForTests,
  startOAuthLifecycleTracking,
} from '../../../../OAuthService/oauthLifecycleTracking';
import {
  TraceName,
  TraceOperation,
  type TraceContext,
} from '../../../../../util/trace';
import {
  appleNonceClaimCandidates,
  createSocialIdentifier,
  loginWithNonceAndSeedlessAuthViaHandlers,
  matchesKeyBoundClientNonce,
  SocialIdentifierAuthProvider,
  type LoginWithNonceAndSeedlessAuth,
} from './social-identifier-auth-provider';
import type { Identifier } from '@metamask/mfa-recovery-controller';

jest.mock('../../../../OAuthService/OAuthLoginHandlers', () => ({
  createLoginHandler: jest.fn(),
}));

jest.mock('../../../../../store/storage-wrapper', () => ({
  setItem: jest.fn(async () => undefined),
  getItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => undefined),
}));

const mockTrace = jest.fn();
const mockEndTrace = jest.fn();

jest.mock('../../../../../util/trace', () => ({
  ...jest.requireActual('../../../../../util/trace'),
  trace: (...args: unknown[]) => mockTrace(...args),
  endTrace: (...args: unknown[]) => mockEndTrace(...args),
}));

jest.mock('../../../../OAuthService/OAuthLoginHandlers/constants', () => ({
  AuthServerUrl: 'https://auth.example',
  web3AuthNetwork: 'sapphire_devnet',
  GoogleWebGID: 'mock-google-web-gid',
  SupportedPlatforms: { Android: 'android', IOS: 'ios' },
  AuthConnectionConfig: {
    ios: {
      google: {
        authConnectionId: 'ios-google',
        groupedAuthConnectionId: 'g-google',
      },
      apple: {
        authConnectionId: 'ios-apple',
        groupedAuthConnectionId: 'g-apple',
      },
      telegram: {
        authConnectionId: 'ios-telegram',
        groupedAuthConnectionId: 'g-telegram',
      },
    },
    android: {
      google: {
        authConnectionId: 'android-google',
        groupedAuthConnectionId: 'g-google',
      },
      apple: {
        authConnectionId: 'android-apple',
        groupedAuthConnectionId: 'g-apple',
      },
      telegram: {
        authConnectionId: 'android-telegram',
        groupedAuthConnectionId: 'g-telegram',
      },
    },
  },
}));

const mockSelectTelegramLoginEnabled = jest.fn(
  (_state?: unknown): boolean => true,
);
jest.mock(
  '../../../../../selectors/featureFlagController/seedlessTelegramLogin',
  () => ({
    // Wrapper keeps the outer mock usable under jest.mock hoisting.
    selectTelegramLoginEnabled: (state: unknown): boolean =>
      mockSelectTelegramLoginEnabled(state),
  }),
);

jest.mock('../../../../redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: jest.fn(() => ({})),
    },
  },
}));

jest.mock('../../../../../util/device', () => ({
  __esModule: true,
  default: {
    isAndroid: jest.fn(() => false),
    isIos: jest.fn(() => true),
  },
}));

jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return {
    ...actual,
    Platform: {
      ...actual.Platform,
      OS: 'ios',
    },
  };
});

const mockCreateLoginHandler = jest.mocked(createLoginHandler);

const PROOF_PUBLIC_KEY = new Uint8Array(32).fill(7);
const PROOF_PUBLIC_KEY_HEX = bytesToHex(PROOF_PUBLIC_KEY);
const REQUEST_HASH = `0x${'11'.repeat(32)}`;
const NOT_AFTER = 1_900_000_000;

const googleIdentifier: Identifier = {
  type: 'social',
  namespace: 'https://accounts.google.com',
  value: 'auth-sub',
  verifier: { auds: ['client-id'] },
};

const appleIdentifier: Identifier = {
  type: 'social',
  namespace: 'https://appleid.apple.com',
  value: 'apple-auth-sub',
  verifier: { auds: ['client-id'] },
};

const telegramIdentifier: Identifier = {
  type: 'social',
  namespace: 'https://oauth.telegram.org',
  value: 'telegram-auth-sub',
  verifier: { auds: ['client-id'] },
};

const appleSeedlessAuthData = {
  authConnection: AuthConnection.Apple,
  authConnectionId: 'ios-apple',
  userId: 'apple-auth-sub',
};

const telegramSeedlessAuthData = {
  authConnection: AuthConnection.Telegram,
  authConnectionId: 'ios-telegram',
  userId: 'telegram-auth-sub',
};

const toBase64Url = (value: string) => Buffer.from(value).toString('base64url');

const buildIdToken = (claims: Record<string, unknown>) =>
  `${toBase64Url('{"alg":"RS256"}')}.${toBase64Url(JSON.stringify(claims))}.signature`;

const tokenFor = (nonce: string, overrides: Record<string, unknown> = {}) =>
  buildIdToken({
    iss: 'https://accounts.google.com',
    sub: 'google-sub-1',
    aud: 'client-id',
    nonce,
    ...overrides,
  });

const appleTokenFor = (
  nonce: string,
  overrides: Record<string, unknown> = {},
) =>
  tokenFor(nonce, {
    iss: appleIdentifier.namespace,
    sub: 'apple-sub-1',
    ...overrides,
  });

const telegramTokenFor = (
  nonce: string,
  overrides: Record<string, unknown> = {},
) =>
  tokenFor(nonce, {
    iss: telegramIdentifier.namespace,
    sub: 'telegram-sub-1',
    ...overrides,
  });

const authServerResponse = (
  providerIdToken?: string,
  overrides: Record<string, unknown> = {},
) => ({
  id_token: 'auth-server-jwt',
  provider_id_token: providerIdToken,
  access_token: 'access',
  metadata_access_token: 'metadata',
  refresh_token: 'refresh',
  revoke_token: 'revoke',
  indexes: [],
  endpoints: {},
  ...overrides,
});

describe('createSocialIdentifier', () => {
  it.each([
    [AuthConnection.Google, 'https://accounts.google.com'],
    [AuthConnection.Apple, 'https://appleid.apple.com'],
    [AuthConnection.Telegram, 'https://oauth.telegram.org'],
  ])('maps %s to its OIDC issuer namespace', (authConnection, namespace) => {
    expect(createSocialIdentifier(authConnection)).toStrictEqual({
      type: 'social',
      namespace,
      value: '',
      verifier: null,
    });
  });
});

describe('loginWithNonceAndSeedlessAuthViaHandlers', () => {
  interface MockLoginHandlerOptions {
    providerIdToken?: string;
    /** Legacy iOS Google client by default, which maps to iOS auth connection IDs. */
    clientId?: string;
    authResponse?: Record<string, unknown>;
    userInfo?: { userId: string; accountName: string };
    login?: jest.Mock;
    getAuthTokens?: jest.Mock;
    getUserInfo?: jest.Mock;
  }

  /**
   * Registers a login handler whose methods succeed by default. Tests override
   * only the client id, the auth-server response or the one method that fails.
   */
  const mockLoginHandler = ({
    providerIdToken = tokenFor('0xabc'),
    clientId = 'ios-native-google-client',
    authResponse = authServerResponse(providerIdToken),
    userInfo = { userId: 'auth-sub', accountName: 'user@example.com' },
    login = jest.fn().mockResolvedValue({ idToken: providerIdToken }),
    getAuthTokens = jest.fn().mockResolvedValue(authResponse),
    getUserInfo = jest.fn().mockReturnValue(userInfo),
  }: MockLoginHandlerOptions = {}) => {
    mockCreateLoginHandler.mockReturnValue({
      login,
      getAuthTokens,
      getUserInfo,
      options: { clientId },
    } as never);
    return { login, getAuthTokens, getUserInfo };
  };

  const loginViaHandlers = async (authConnection = AuthConnection.Google) =>
    loginWithNonceAndSeedlessAuthViaHandlers({
      authConnection,
      nonce: '0xabc',
    });

  const anonymousUser = { userId: 'u', accountName: '' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectTelegramLoginEnabled.mockReturnValue(true);
  });

  it('returns provider ID token and seedless auth data from one login', async () => {
    const providerIdToken = tokenFor('0xabc');
    const { getAuthTokens, login } = mockLoginHandler({ providerIdToken });

    const result = await loginViaHandlers();

    expect(mockCreateLoginHandler).toHaveBeenCalledTimes(1);
    expect(mockCreateLoginHandler).toHaveBeenCalledWith(
      Platform.OS,
      AuthConnection.Google,
      false,
      {},
    );
    expect(login).toHaveBeenCalledWith('0xabc');
    expect(getAuthTokens).toHaveBeenCalledWith(
      expect.objectContaining({
        idToken: providerIdToken,
        web3AuthNetwork: 'sapphire_devnet',
      }),
      'https://auth.example',
    );
    expect(result.providerIdToken).toBe(providerIdToken);
    expect(result.seedlessAuthData).toMatchObject({
      idTokens: ['auth-server-jwt'],
      accessToken: 'access',
      metadataAccessToken: 'metadata',
      refreshToken: 'refresh',
      revokeToken: 'revoke',
      authConnection: AuthConnection.Google,
      authConnectionId: 'ios-google',
      groupedAuthConnectionId: 'g-google',
      userId: 'auth-sub',
      socialLoginEmail: 'user@example.com',
    });
  });

  it('maps modern iOS Google (GoogleWebGID) to Android auth connection IDs', async () => {
    mockLoginHandler({ clientId: 'mock-google-web-gid' });

    const result = await loginViaHandlers();

    expect(result.seedlessAuthData).toMatchObject({
      authConnection: AuthConnection.Google,
      authConnectionId: 'android-google',
      groupedAuthConnectionId: 'g-google',
      userId: 'auth-sub',
    });
  });

  it('fails clearly when the auth-server exchange omits seedless tokens', async () => {
    mockLoginHandler({
      providerIdToken: 'raw',
      clientId: 'ios-apple-client',
      userInfo: anonymousUser,
      authResponse: authServerResponse('raw', {
        refresh_token: undefined,
        revoke_token: undefined,
      }),
    });

    await expect(loginViaHandlers(AuthConnection.Apple)).rejects.toMatchObject({
      code: OAuthErrorType.LoginError,
      message: expect.stringContaining(
        'MFA recovery: auth server did not return refresh_token',
      ),
    });
  });

  it('requires revoke_token like OAuthService', async () => {
    const providerIdToken = tokenFor('0xabc');
    mockLoginHandler({
      providerIdToken,
      clientId: 'ios-apple-client',
      userInfo: anonymousUser,
      authResponse: authServerResponse(providerIdToken, {
        revoke_token: undefined,
      }),
    });

    await expect(loginViaHandlers(AuthConnection.Apple)).rejects.toMatchObject({
      code: OAuthErrorType.LoginError,
      message: expect.stringContaining(
        'MFA recovery: auth server did not return revoke_token',
      ),
    });
  });

  it('throws OAuthError LoginError, not a cancel, when login returns no result', async () => {
    const { getAuthTokens } = mockLoginHandler({
      clientId: 'ios-apple-client',
      login: jest.fn().mockResolvedValue(undefined),
      getAuthTokens: jest.fn(),
      getUserInfo: jest.fn(),
    });

    const error = await loginViaHandlers(AuthConnection.Apple).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(OAuthError);
    expect(error).toMatchObject({
      code: OAuthErrorType.LoginError,
      message: expect.stringContaining('login returned no result'),
    });
    expect(isUnexpectedEmptySocialLoginResult(error)).toBe(true);
    expect(getAuthTokens).not.toHaveBeenCalled();
  });

  it('still rethrows a handler UserCancelled error unchanged', async () => {
    const cancel = new OAuthError('cancelled', OAuthErrorType.UserCancelled);
    mockLoginHandler({
      clientId: 'ios-apple-client',
      login: jest.fn().mockRejectedValue(cancel),
    });

    await expect(loginViaHandlers(AuthConnection.Apple)).rejects.toBe(cancel);
  });

  it('passes the telegramLoginEnabled remote flag through', async () => {
    mockSelectTelegramLoginEnabled.mockReturnValue(false);
    const { login } = mockLoginHandler({
      clientId: 'ios-telegram-client',
      userInfo: { userId: 'auth-sub', accountName: '' },
    });

    await loginViaHandlers(AuthConnection.Telegram);

    expect(mockCreateLoginHandler).toHaveBeenCalledWith(
      Platform.OS,
      AuthConnection.Telegram,
      false,
      { telegramLoginEnabled: false },
    );
    expect(login).toHaveBeenCalledWith('0xabc');
  });

  describe('on Android Google', () => {
    const previousOs = Platform.OS;

    beforeEach(() => {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: 'android',
      });
    });

    afterEach(() => {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: previousOs,
      });
    });

    it('uses native sign-in when it succeeds, taking the provider token from the login result', async () => {
      // Native sign-in returns only the ID token, so the auth server response
      // has no provider_id_token.
      const providerIdToken = tokenFor('0xabc');
      const { login } = mockLoginHandler({
        providerIdToken,
        clientId: 'android-google-client',
        authResponse: authServerResponse(undefined),
      });

      const result = await loginViaHandlers();

      expect(result.providerIdToken).toBe(providerIdToken);

      expect(mockCreateLoginHandler).toHaveBeenCalledTimes(1);
      expect(mockCreateLoginHandler).toHaveBeenCalledWith(
        'android',
        AuthConnection.Google,
        false,
        {},
      );
      expect(login).toHaveBeenCalledWith('0xabc');
    });

    it('retries in the browser with the same nonce when native sign-in cannot be used', async () => {
      const providerIdToken = tokenFor('0xabc');
      const { getAuthTokens, login: browserLogin } = mockLoginHandler({
        providerIdToken,
        clientId: 'android-google-client',
      });
      const nativeLogin = jest
        .fn()
        .mockRejectedValue(
          new OAuthError(
            'Credential Manager failed',
            OAuthErrorType.GoogleLoginOneTapFailure,
          ),
        );
      mockCreateLoginHandler.mockReturnValueOnce({
        login: nativeLogin,
        getAuthTokens: jest.fn(),
        getUserInfo: jest.fn(),
        options: { clientId: 'android-google-client' },
      } as never);

      const result = await loginViaHandlers();

      expect(nativeLogin).toHaveBeenCalledTimes(1);
      expect(nativeLogin).toHaveBeenCalledWith('0xabc');
      expect(mockCreateLoginHandler).toHaveBeenNthCalledWith(
        1,
        'android',
        AuthConnection.Google,
        false,
        {},
      );
      expect(mockCreateLoginHandler).toHaveBeenNthCalledWith(
        2,
        'android',
        AuthConnection.Google,
        true,
        {},
      );
      expect(browserLogin).toHaveBeenCalledWith('0xabc');
      expect(getAuthTokens).toHaveBeenCalledTimes(1);
      expect(result.providerIdToken).toBe(providerIdToken);
      // The retry replaces the native error, so it is recorded before retrying.
      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.OnboardingOAuthProviderLoginError,
          tags: expect.objectContaining({
            errorCode: String(OAuthErrorType.GoogleLoginOneTapFailure),
            fallback: 'browser',
          }),
        }),
      );
    });

    it('records the browser fallback for the attempt in progress', async () => {
      resetOAuthLifecycleTrackingForTests();
      await startOAuthLifecycleTracking(AuthConnection.Google);
      mockLoginHandler({ clientId: 'android-google-client' });
      mockCreateLoginHandler.mockReturnValueOnce({
        login: jest
          .fn()
          .mockRejectedValue(
            new OAuthError(
              'Credential Manager failed',
              OAuthErrorType.GoogleLoginOneTapFailure,
            ),
          ),
        getAuthTokens: jest.fn(),
        getUserInfo: jest.fn(),
        options: { clientId: 'android-google-client' },
      } as never);

      await loginViaHandlers();

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: true,
      });
    });

    it('does not record a browser fallback when native sign-in succeeds', async () => {
      resetOAuthLifecycleTrackingForTests();
      await startOAuthLifecycleTracking(AuthConnection.Google);
      mockLoginHandler({
        clientId: 'android-google-client',
        providerIdToken: tokenFor('0xabc'),
      });

      await loginViaHandlers();

      expect(getOAuthBrowserFallbackAnalyticsProperties()).toStrictEqual({
        used_browser_fallback: false,
      });
    });

    it('does not retry in the browser when the user cancels', async () => {
      const cancel = new OAuthError(
        'user cancelled',
        OAuthErrorType.UserCancelled,
      );
      mockLoginHandler({
        clientId: 'android-google-client',
        login: jest.fn().mockRejectedValue(cancel),
      });

      await expect(loginViaHandlers()).rejects.toBe(cancel);
      expect(mockCreateLoginHandler).toHaveBeenCalledTimes(1);
    });
  });

  it('rethrows OAuthError from getAuthTokens unchanged', async () => {
    const oauthError = new OAuthError(
      'auth server down',
      OAuthErrorType.AuthServerError,
    );
    mockLoginHandler({
      providerIdToken: 'raw',
      clientId: 'ios-apple-client',
      getAuthTokens: jest.fn().mockRejectedValue(oauthError),
      getUserInfo: jest.fn(),
    });

    await expect(loginViaHandlers(AuthConnection.Apple)).rejects.toBe(
      oauthError,
    );
  });

  it('wraps non-OAuth getAuthTokens errors as LoginError', async () => {
    mockLoginHandler({
      providerIdToken: 'raw',
      clientId: 'ios-apple-client',
      getAuthTokens: jest.fn().mockRejectedValue(new Error('network')),
      getUserInfo: jest.fn(),
    });

    await expect(loginViaHandlers(AuthConnection.Apple)).rejects.toMatchObject({
      code: OAuthErrorType.LoginError,
      message: expect.stringContaining('network'),
    });
  });

  it('fails when provider ID token is missing from auth response and login result', async () => {
    mockLoginHandler({
      clientId: 'ios-apple-client',
      userInfo: { userId: 'auth-sub', accountName: 'a@b.com' },
      login: jest.fn().mockResolvedValue({
        code: 'auth-code',
        clientId: 'ios-apple-client',
        authConnection: AuthConnection.Apple,
      }),
      authResponse: authServerResponse(undefined),
    });

    await expect(loginViaHandlers(AuthConnection.Apple)).rejects.toMatchObject({
      code: OAuthErrorType.LoginError,
      message: expect.stringContaining(
        'MFA recovery: auth server did not return the apple ID token',
      ),
    });
  });

  it.each(['id_token', 'access_token', 'metadata_access_token'])(
    'fails when auth server omits %s',
    async (missingField) => {
      const providerIdToken = tokenFor('0xabc');
      mockLoginHandler({
        providerIdToken,
        clientId: 'ios-apple-client',
        userInfo: anonymousUser,
        authResponse: authServerResponse(providerIdToken, {
          [missingField]: undefined,
        }),
      });

      await expect(
        loginViaHandlers(AuthConnection.Apple),
      ).rejects.toMatchObject({
        code: OAuthErrorType.LoginError,
        message: expect.stringContaining(
          `MFA recovery: auth server did not return ${missingField}`,
        ),
      });
    },
  );

  it('fails when auth server user id is empty', async () => {
    mockLoginHandler({
      clientId: 'ios-apple-client',
      userInfo: { userId: '', accountName: '' },
    });

    await expect(loginViaHandlers(AuthConnection.Apple)).rejects.toMatchObject({
      code: OAuthErrorType.LoginError,
      message: expect.stringContaining(
        'MFA recovery: auth server response missing user id',
      ),
    });
  });

  describe('get-auth-tokens trace span', () => {
    const parentTraceContext = {
      _name: 'Onboarding - Social Login Attempt',
    } as unknown as TraceContext;

    it('wraps only the auth-server exchange, nested under the parent trace context', async () => {
      const { getAuthTokens } = mockLoginHandler({
        clientId: 'ios-apple-client',
      });

      await withIdentifierLoginParentTraceContext(
        parentTraceContext,
        async () => await loginViaHandlers(AuthConnection.Apple),
      );

      expect(mockTrace).toHaveBeenCalledTimes(1);
      expect(mockTrace).toHaveBeenCalledWith({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        op: TraceOperation.OnboardingSecurityOp,
        parentContext: parentTraceContext,
      });
      expect(mockEndTrace).toHaveBeenCalledTimes(1);
      expect(mockEndTrace).toHaveBeenCalledWith({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        data: { success: true },
      });
      expect(mockTrace.mock.invocationCallOrder[0]).toBeLessThan(
        getAuthTokens.mock.invocationCallOrder[0],
      );
      expect(mockEndTrace.mock.invocationCallOrder[0]).toBeGreaterThan(
        getAuthTokens.mock.invocationCallOrder[0],
      );
    });

    it('starts the span without a parent when no trace context is set', async () => {
      mockLoginHandler({ clientId: 'ios-apple-client' });

      await loginViaHandlers(AuthConnection.Apple);

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
          parentContext: undefined,
        }),
      );
    });

    it('records an error span and ends the span unsuccessfully when the exchange fails', async () => {
      mockLoginHandler({
        clientId: 'ios-apple-client',
        getAuthTokens: jest.fn().mockRejectedValue(new Error('network')),
        getUserInfo: jest.fn(),
      });

      await expect(
        withIdentifierLoginParentTraceContext(
          parentTraceContext,
          async () => await loginViaHandlers(AuthConnection.Apple),
        ),
      ).rejects.toMatchObject({ code: OAuthErrorType.LoginError });

      expect(mockTrace).toHaveBeenCalledWith({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokensError,
        op: TraceOperation.OnboardingError,
        tags: { errorMessage: 'network' },
        parentContext: parentTraceContext,
      });
      expect(mockEndTrace).toHaveBeenCalledWith({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokensError,
      });
      expect(mockEndTrace).toHaveBeenCalledWith({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        data: { success: false },
      });
    });

    it('ends the span unsuccessfully when the exchange returns an unusable response', async () => {
      const providerIdToken = tokenFor('0xabc');
      mockLoginHandler({
        providerIdToken,
        clientId: 'ios-apple-client',
        authResponse: authServerResponse(providerIdToken, {
          refresh_token: undefined,
        }),
      });

      await expect(
        loginViaHandlers(AuthConnection.Apple),
      ).rejects.toMatchObject({ code: OAuthErrorType.LoginError });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.OnboardingOAuthBYOAServerGetAuthTokensError,
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        data: { success: false },
      });
    });

    it('does not start the span when the provider login fails first', async () => {
      mockLoginHandler({
        clientId: 'ios-apple-client',
        login: jest
          .fn()
          .mockRejectedValue(
            new OAuthError('apple failed', OAuthErrorType.AppleLoginError),
          ),
      });

      await expect(
        loginViaHandlers(AuthConnection.Apple),
      ).rejects.toMatchObject({ code: OAuthErrorType.AppleLoginError });

      expect(mockTrace).not.toHaveBeenCalled();
      expect(mockEndTrace).not.toHaveBeenCalled();
    });
  });

  describe('failure category for analytics', () => {
    const getFailureCategory = async (
      authConnection = AuthConnection.Apple,
    ) => {
      const error: unknown = await loginViaHandlers(authConnection).catch(
        (caught: unknown) => caught,
      );
      return getIdentifierLoginErrorCategory(error);
    };

    it.each([
      [
        'an OAuthError with a non-auth-server code',
        () => new OAuthError('no token', OAuthErrorType.LoginError),
      ],
      ['a plain Error', () => new Error('network')],
    ])(
      'reports getAuthTokens failing with %s as get_auth_tokens',
      async (_label, createError) => {
        mockLoginHandler({
          providerIdToken: 'raw',
          clientId: 'ios-apple-client',
          getAuthTokens: jest.fn().mockRejectedValue(createError()),
          getUserInfo: jest.fn(),
        });

        await expect(getFailureCategory()).resolves.toBe('get_auth_tokens');
      },
    );

    it('reports an auth-server response missing seedless tokens as get_auth_tokens', async () => {
      const providerIdToken = tokenFor('0xabc');
      mockLoginHandler({
        providerIdToken,
        clientId: 'ios-apple-client',
        userInfo: anonymousUser,
        authResponse: authServerResponse(providerIdToken, {
          refresh_token: undefined,
        }),
      });

      await expect(getFailureCategory()).resolves.toBe('get_auth_tokens');
    });

    it('reports a missing provider ID token as get_auth_tokens', async () => {
      mockLoginHandler({
        clientId: 'ios-apple-client',
        login: jest.fn().mockResolvedValue({
          code: 'auth-code',
          clientId: 'ios-apple-client',
          authConnection: AuthConnection.Apple,
        }),
        authResponse: authServerResponse(undefined),
      });

      await expect(getFailureCategory()).resolves.toBe('get_auth_tokens');
    });

    it('reports a missing auth-server user id as get_auth_tokens', async () => {
      mockLoginHandler({
        clientId: 'ios-apple-client',
        userInfo: { userId: '', accountName: '' },
      });

      await expect(getFailureCategory()).resolves.toBe('get_auth_tokens');
    });

    it('reports provider login failures as provider_login', async () => {
      mockLoginHandler({
        clientId: 'ios-apple-client',
        login: jest
          .fn()
          .mockRejectedValue(
            new OAuthError('apple failed', OAuthErrorType.AppleLoginError),
          ),
      });

      await expect(getFailureCategory()).resolves.toBe('provider_login');
    });

    it('reports an empty login result as provider_login', async () => {
      mockLoginHandler({
        clientId: 'ios-apple-client',
        login: jest.fn().mockResolvedValue(undefined),
      });

      await expect(getFailureCategory()).resolves.toBe('provider_login');
    });
  });
});

describe('SocialIdentifierAuthProvider', () => {
  // The escrow's key-bound nonce: SHA-256 of [proofPublicKey, requestHash, notAfter].
  const expectedNonce = bytesToHex(
    sha256(
      stringToBytes(
        JSON.stringify([PROOF_PUBLIC_KEY_HEX, REQUEST_HASH, NOT_AFTER]),
      ),
    ),
  );

  const mockSeedlessLogin = (
    providerIdToken: string,
    overrides: Record<string, unknown> = {},
  ): jest.MockedFunction<LoginWithNonceAndSeedlessAuth> =>
    jest.fn().mockResolvedValue({
      providerIdToken,
      seedlessAuthData: {
        idTokens: ['auth-jwt'],
        accessToken: 'access',
        metadataAccessToken: 'metadata',
        refreshToken: 'refresh',
        revokeToken: 'revoke',
        authConnection: AuthConnection.Google,
        authConnectionId: 'ios-google',
        userId: 'auth-sub',
        ...overrides,
      },
    });

  /**
   * Builds a provider with the given social login and requests a key-bound
   * login for `identifier`, so each test shows only its token and expectation.
   */
  const requestKeyBoundLogin = async (
    identifier: Identifier,
    loginWithNonceAndSeedlessAuth: LoginWithNonceAndSeedlessAuth = jest.fn(),
  ) =>
    new SocialIdentifierAuthProvider({
      loginWithNonceAndSeedlessAuth,
    }).getKeyBoundIdentifierLogin({
      identifier,
      proofPublicKey: PROOF_PUBLIC_KEY,
      requestHash: REQUEST_HASH,
      notAfter: NOT_AFTER,
    });

  const nonceMismatchError =
    'MFA recovery: ID token nonce does not match the request';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('exposes only getKeyBoundIdentifierLogin', () => {
    const provider = new SocialIdentifierAuthProvider();

    expect(provider.getKeyBoundIdentifierLogin).toEqual(expect.any(Function));
    expect(provider).not.toHaveProperty('getKeyBoundIdentifierToken');
  });

  it('returns seedlessAuthData and key-bound token from one login', async () => {
    const providerIdToken = tokenFor(expectedNonce);
    const loginWithNonceAndSeedlessAuth = mockSeedlessLogin(providerIdToken);

    const login = await requestKeyBoundLogin(
      googleIdentifier,
      loginWithNonceAndSeedlessAuth,
    );

    expect(loginWithNonceAndSeedlessAuth).toHaveBeenCalledWith({
      authConnection: AuthConnection.Google,
      nonce: expectedNonce,
    });
    expect(Object.keys(login.token).sort()).toStrictEqual([
      'identifier',
      'notAfter',
      'proofPublicKey',
      'providerAssertion',
      'requestHash',
    ]);
    expect(login.token.providerAssertion).toBe(providerIdToken);
    expect(login.token.proofPublicKey).toBe(PROOF_PUBLIC_KEY);
    expect(login.token.notAfter).toBe(NOT_AFTER);
    expect(login.seedlessAuthData).toMatchObject({
      idTokens: ['auth-jwt'],
      accessToken: 'access',
      authConnection: AuthConnection.Google,
      userId: 'auth-sub',
    });
  });

  it('maps the Apple issuer to Apple login', async () => {
    const loginWithNonceAndSeedlessAuth = mockSeedlessLogin(
      appleTokenFor(expectedNonce),
      appleSeedlessAuthData,
    );

    await requestKeyBoundLogin(appleIdentifier, loginWithNonceAndSeedlessAuth);

    expect(loginWithNonceAndSeedlessAuth).toHaveBeenCalledWith({
      authConnection: AuthConnection.Apple,
      nonce: expectedNonce,
    });
  });

  it('accepts Apple ID tokens whose nonce claim is SHA-256 of the request nonce', async () => {
    const appleHashedNonce = bytesToHex(
      sha256(stringToBytes(expectedNonce)),
    ).slice(2);
    const providerIdToken = appleTokenFor(appleHashedNonce);

    const login = await requestKeyBoundLogin(
      appleIdentifier,
      mockSeedlessLogin(providerIdToken, appleSeedlessAuthData),
    );

    expect(login.token.providerAssertion).toBe(providerIdToken);
    expect(login.token.identifier.value).toBe('apple-auth-sub');
  });

  it('accepts Apple ID tokens with a double-hashed nonce claim', async () => {
    const onceHex = bytesToHex(sha256(stringToBytes(expectedNonce))).slice(2);
    const doubleHashed = bytesToHex(sha256(stringToBytes(onceHex))).slice(2);
    expect(appleNonceClaimCandidates(expectedNonce)).toContain(doubleHashed);

    const login = await requestKeyBoundLogin(
      appleIdentifier,
      mockSeedlessLogin(appleTokenFor(doubleHashed), appleSeedlessAuthData),
    );

    expect(login.token.identifier.value).toBe('apple-auth-sub');
  });

  it('rejects Google ID tokens that only match Apple hashed-nonce encoding', async () => {
    const appleHashedNonce = bytesToHex(
      sha256(stringToBytes(expectedNonce)),
    ).slice(2);

    await expect(
      requestKeyBoundLogin(
        googleIdentifier,
        mockSeedlessLogin(tokenFor(appleHashedNonce)),
      ),
    ).rejects.toThrow(nonceMismatchError);
  });

  describe('matchesKeyBoundClientNonce (auth-server combined claim)', () => {
    it('accepts exact client nonce and <server>.<client> suffix', () => {
      expect(matchesKeyBoundClientNonce(expectedNonce, expectedNonce)).toBe(
        true,
      );
      expect(
        matchesKeyBoundClientNonce(
          `server-nonce.${expectedNonce}`,
          expectedNonce,
        ),
      ).toBe(true);
      expect(
        matchesKeyBoundClientNonce(`a.b.${expectedNonce}`, expectedNonce),
      ).toBe(true);
    });

    it('rejects missing separator, empty server prefix, or wrong client', () => {
      expect(
        matchesKeyBoundClientNonce(`.${expectedNonce}`, expectedNonce),
      ).toBe(false);
      expect(
        matchesKeyBoundClientNonce(`prefix${expectedNonce}`, expectedNonce),
      ).toBe(false);
      expect(
        matchesKeyBoundClientNonce(
          `server-nonce.wrong-${expectedNonce}`,
          expectedNonce,
        ),
      ).toBe(false);
      expect(matchesKeyBoundClientNonce(expectedNonce, '')).toBe(false);
    });
  });

  it('accepts Telegram ID tokens with <server-nonce>.<client-nonce> claim', async () => {
    const providerIdToken = telegramTokenFor(`tg-server.${expectedNonce}`);

    const login = await requestKeyBoundLogin(
      telegramIdentifier,
      mockSeedlessLogin(providerIdToken, telegramSeedlessAuthData),
    );

    expect(login.token.providerAssertion).toBe(providerIdToken);
    expect(login.token.identifier.value).toBe('telegram-auth-sub');
  });

  it('accepts Apple ID tokens with plaintext <server-nonce>.<client-nonce> claim', async () => {
    const providerIdToken = appleTokenFor(`apple-server.${expectedNonce}`);

    const login = await requestKeyBoundLogin(
      appleIdentifier,
      mockSeedlessLogin(providerIdToken, appleSeedlessAuthData),
    );

    expect(login.token.identifier.value).toBe('apple-auth-sub');
  });

  it('rejects combined claims whose client suffix does not match', async () => {
    await expect(
      requestKeyBoundLogin(
        telegramIdentifier,
        mockSeedlessLogin(
          telegramTokenFor(`server-nonce.not-${expectedNonce}`),
          telegramSeedlessAuthData,
        ),
      ),
    ).rejects.toThrow(nonceMismatchError);
  });

  it('rejects when the ID token nonce does not match', async () => {
    await expect(
      requestKeyBoundLogin(
        googleIdentifier,
        mockSeedlessLogin(tokenFor('wrong-nonce')),
      ),
    ).rejects.toThrow(nonceMismatchError);
  });

  it('rejects non-string Apple nonce claims', async () => {
    await expect(
      requestKeyBoundLogin(
        appleIdentifier,
        mockSeedlessLogin(appleTokenFor(expectedNonce, { nonce: 12345 })),
      ),
    ).rejects.toThrow(nonceMismatchError);
  });

  it('uses the auth-service subject, not the provider subject, as the identifier value', async () => {
    const login = await requestKeyBoundLogin(
      { ...googleIdentifier, value: '' },
      mockSeedlessLogin(tokenFor(expectedNonce)),
    );

    expect(login.token.identifier.value).toBe('auth-sub');
    expect(login.token.identifier.value).not.toBe('google-sub-1');
  });

  it('accepts a pre-known identifier value that matches the auth-service subject', async () => {
    const login = await requestKeyBoundLogin(
      { ...googleIdentifier, value: 'auth-sub' },
      mockSeedlessLogin(tokenFor(expectedNonce)),
    );

    expect(login.token.identifier.value).toBe('auth-sub');
  });

  it('rejects when a pre-known identifier value does not match the auth-service subject', async () => {
    await expect(
      requestKeyBoundLogin(
        { ...googleIdentifier, value: 'other-auth-sub' },
        mockSeedlessLogin(tokenFor(expectedNonce)),
      ),
    ).rejects.toThrow('MFA recovery: signed in with a different account');
  });

  it('rejects a pre-known value that only matches the provider subject', async () => {
    await expect(
      requestKeyBoundLogin(
        { ...googleIdentifier, value: 'google-sub-1' },
        mockSeedlessLogin(tokenFor(expectedNonce)),
      ),
    ).rejects.toThrow('MFA recovery: signed in with a different account');
  });

  it.each([
    ['a nonce mismatch', () => googleIdentifier, () => tokenFor('wrong-nonce')],
    [
      'a missing subject',
      () => googleIdentifier,
      () => tokenFor(expectedNonce, { sub: '' }),
    ],
    [
      'a different pre-known account',
      () => ({ ...googleIdentifier, value: 'other-google-sub' }),
      () => tokenFor(expectedNonce),
    ],
  ])(
    'reports %s as identifier_validation, not provider_login',
    async (_label, identifier, idToken) => {
      const error: unknown = await requestKeyBoundLogin(
        identifier(),
        mockSeedlessLogin(idToken()),
      ).catch((caught: unknown) => caught);

      expect(getIdentifierLoginErrorCategory(error)).toBe(
        'identifier_validation',
      );
    },
  );

  it('rejects unsupported identifier types', async () => {
    await expect(
      requestKeyBoundLogin({ ...googleIdentifier, type: 'passkey' }),
    ).rejects.toThrow('MFA recovery: unsupported identifier type passkey');
  });

  it('rejects unsupported OIDC issuers', async () => {
    await expect(
      requestKeyBoundLogin({
        ...googleIdentifier,
        namespace: 'https://example.com',
      }),
    ).rejects.toThrow(
      'MFA recovery: unsupported OIDC issuer https://example.com',
    );
  });

  it('rejects ID tokens missing subject', async () => {
    await expect(
      requestKeyBoundLogin(
        googleIdentifier,
        mockSeedlessLogin(tokenFor(expectedNonce, { sub: '' })),
      ),
    ).rejects.toThrow('MFA recovery: ID token is missing subject');
  });

  it('rejects ID tokens with mismatched issuer', async () => {
    await expect(
      requestKeyBoundLogin(
        googleIdentifier,
        mockSeedlessLogin(
          tokenFor(expectedNonce, { iss: 'https://appleid.apple.com' }),
        ),
      ),
    ).rejects.toThrow('MFA recovery: ID token issuer does not match');
  });
});
