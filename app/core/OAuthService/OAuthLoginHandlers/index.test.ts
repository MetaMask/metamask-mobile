import { AppState, Platform } from 'react-native';
import {
  AuthConnection,
  HandleFlowParams,
  LoginHandlerCodeResult,
} from '../OAuthInterface';
import { createLoginHandler, type CreateLoginHandlerOptions } from './index';
import { OAuthError, OAuthErrorType } from '../error';
import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import { MfaLoginHandler } from './shared/MfaLoginHandler';

/**
 * Most suite cases expect Telegram login to be allowed; the factory no longer reads Redux,
 * so tests opt in explicitly (mirrors UI passing `useSelector` state).
 */
function createLoginHandlerWithTelegramEnabledForTests(
  os: Platform['OS'],
  provider: AuthConnection,
  fallback = false,
  options?: CreateLoginHandlerOptions,
) {
  return createLoginHandler(os, provider, fallback, {
    ...(provider === AuthConnection.Telegram
      ? { telegramLoginEnabled: true, ...options }
      : options),
  });
}

const mockExpoAuthSessionPromptAsync = jest.fn().mockResolvedValue({
  type: 'success',
  params: {
    code: 'googleCode',
  },
});
const mockOpenAuthSessionAsync = jest.fn().mockResolvedValue({
  type: 'success',
  url: 'https://link.metamask.io/oauth-redirect?code=telegramCode&state=telegram-state',
});
const mockDeviceIsIos = jest.fn();
const mockComparePlatformVersionTo = jest.fn();
const mockGetIosGoogleConfig = jest.fn();

jest.mock('./constants', () => ({
  AuthConnectionConfig: {
    android: {
      google: {},
      apple: {},
      telegram: { clientId: 'mock-telegram-client-id' },
    },
    ios: {
      google: {},
      apple: {},
      telegram: { clientId: 'mock-telegram-client-id' },
    },
  },
  SupportedPlatforms: {
    Android: 'android',
    IOS: 'ios',
  },
  AuthServerUrl: 'https://auth.example.com',
  w3aAuthServerUrl: 'https://auth.example.com',
  AppRedirectUri: 'https://link.metamask.io/oauth-redirect',
  GoogleWebGID: 'mock-android-google-client-id',
  GoogleRedirectUri: 'https://link.metamask.io/oauth-redirect',
  AppleWebClientId: 'mock-android-apple-client-id',
  AppleServerRedirectUri: 'https://auth.example.com/api/v1/oauth/callback',
  getIosGoogleConfig: (...args: unknown[]) => mockGetIosGoogleConfig(...args),
  profileSyncEnv: 'dev',
}));

/** JWT-shaped string (payload decodes to JSON) for Telegram verify `token` field */
const MOCK_TELEGRAM_VERIFY_JWT = 'x.eyJpZHBfc3ViIjoidGVsZWdyYW0tdGVzdCJ9.y';

/** Each mock must return a fresh `Response` — body streams are consumed by `response.json()` */
function createMintAuthSuccessResponse(): Response {
  return new Response(
    JSON.stringify({
      access_token: 'access-token',
      metadata_access_token: 'metadata-access-token',
      refresh_token: 'refresh-token',
      revoke_token: 'revoke-token',
      id_token: 'id-token',
      indexes: [1, 2, 3],
      endpoints: {
        'https://example.com': 'https://endpoint.example.com',
      },
    }),
    {
      status: 200,
    },
  );
}

jest.mock('expo-auth-session', () => ({
  // Must be constructable (`new AuthRequest(...)`): RN 0.85's babel preset no
  // longer downlevels arrow functions, so a plain arrow mock throws under `new`.
  AuthRequest: jest.fn(() => ({
    promptAsync: mockExpoAuthSessionPromptAsync,
    makeAuthUrlAsync: jest.fn().mockResolvedValue({
      url: 'https://example.com',
    }),
  })),
  CodeChallengeMethod: jest.fn(),
  ResponseType: jest.fn(),
  Prompt: {
    SelectAccount: 'select_account',
    Login: 'login',
    Consent: 'consent',
    None: 'none',
  },
}));

jest.mock('expo-web-browser', () => ({
  __esModule: true,
  openAuthSessionAsync: (...args: unknown[]) =>
    mockOpenAuthSessionAsync(...args),
}));

const mockSignInAsync = jest.fn().mockResolvedValue({
  identityToken: 'appleIdToken',
});
jest.mock('expo-apple-authentication', () => ({
  signInAsync: () => mockSignInAsync(),
  AppleAuthenticationScope: {
    FULL_NAME: 'full_name',
    EMAIL: 'email',
  },
}));

const mockRandomUUID = jest.fn();
jest.mock('react-native-quick-crypto', () => ({
  randomBytes: jest.fn().mockReturnValue(new Uint8Array(32)),
  createHash: jest.fn().mockReturnValue({
    update: jest.fn().mockReturnValue({
      digest: jest.fn().mockReturnValue(new Uint8Array(32)),
    }),
  }),
  randomUUID: () => mockRandomUUID(),
}));

const mockSignInWithGoogle = jest.fn().mockResolvedValue({
  type: 'google-signin',
  idToken: 'googleIdToken',
});
jest.mock('@metamask/react-native-acm', () => ({
  signInWithGoogle: () => mockSignInWithGoogle(),
}));

jest.mock('../../../util/device', () => ({
  __esModule: true,
  default: {
    isIos: (...args: unknown[]) => mockDeviceIsIos(...args),
    comparePlatformVersionTo: (...args: unknown[]) =>
      mockComparePlatformVersionTo(...args),
  },
}));

const mockedOAuthConstants = jest.requireMock('./constants') as {
  GoogleWebGID: string;
};

describe('OAuth login handlers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'active',
    });
    mockDeviceIsIos.mockReturnValue(false);
    mockComparePlatformVersionTo.mockReturnValue(0);
    mockGetIosGoogleConfig.mockReturnValue({
      clientId: 'mock-android-google-client-id',
      redirectUri: 'https://link.metamask.io/oauth-redirect',
    });
  });

  for (const os of ['ios', 'android']) {
    for (const provider of Object.values(AuthConnection)) {
      it(`creates the correct login handler for ${os} and ${provider}`, async () => {
        if (provider === AuthConnection.Telegram) {
          mockOpenAuthSessionAsync.mockResolvedValueOnce({
            type: 'success',
            url: 'https://link.metamask.io/oauth-redirect?code=telegramCode&state=telegram-state',
          });
        }

        const handler = createLoginHandlerWithTelegramEnabledForTests(
          os as Platform['OS'],
          provider,
        );
        const result = await handler.login();

        expect(result?.authConnection).toBe(provider);

        switch (os) {
          case 'ios': {
            switch (provider) {
              case AuthConnection.Apple:
                expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(0);
                expect(mockSignInWithGoogle).toHaveBeenCalledTimes(0);
                expect(mockSignInAsync).toHaveBeenCalledTimes(1);
                break;
              case AuthConnection.Google:
                expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(1);
                expect(mockSignInWithGoogle).toHaveBeenCalledTimes(0);
                expect(mockSignInAsync).toHaveBeenCalledTimes(0);
                break;
              case AuthConnection.Telegram:
                expect(mockOpenAuthSessionAsync).toHaveBeenCalledTimes(1);
                expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(0);
                expect(mockSignInWithGoogle).toHaveBeenCalledTimes(0);
                expect(mockSignInAsync).toHaveBeenCalledTimes(0);
                break;
            }
            break;
          }
          case 'android': {
            switch (provider) {
              case AuthConnection.Apple:
                expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(1);
                expect(mockSignInWithGoogle).toHaveBeenCalledTimes(0);
                expect(mockSignInAsync).toHaveBeenCalledTimes(0);
                break;
              case AuthConnection.Google:
                expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(0);
                expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1);
                expect(mockSignInAsync).toHaveBeenCalledTimes(0);
                break;
              case AuthConnection.Telegram:
                expect(mockOpenAuthSessionAsync).toHaveBeenCalledTimes(1);
                expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(0);
                expect(mockSignInWithGoogle).toHaveBeenCalledTimes(0);
                expect(mockSignInAsync).toHaveBeenCalledTimes(0);
                break;
            }
            break;
          }
        }
      });

      it(`has correct scope and authServerPath for ${os} ${provider} handler`, async () => {
        const handler = createLoginHandlerWithTelegramEnabledForTests(
          os as Platform['OS'],
          provider,
        );

        switch (os) {
          case 'ios': {
            switch (provider) {
              case AuthConnection.Apple:
                expect(handler.scope).toEqual(['full_name', 'email']);
                expect(handler.authServerPath).toBe('api/v1/oauth/id_token');
                break;
              case AuthConnection.Google:
                expect(handler.scope).toEqual(['email', 'profile', 'openid']);
                expect(handler.authServerPath).toBe('api/v1/oauth/token');
                break;
              case AuthConnection.Telegram:
                expect(handler.scope).toEqual(['openid']);
                expect(handler.authServerPath).toBe('api/v1/oauth/mint');
                break;
            }
            break;
          }
          case 'android': {
            switch (provider) {
              case AuthConnection.Apple:
                expect(handler.scope).toEqual(['name', 'email']);
                // Apple BBF flow
                expect(handler.authServerPath).toBe(
                  'api/v1/oauth/callback/verify',
                );
                break;
              case AuthConnection.Google:
                expect(handler.scope).toEqual(['email', 'profile', 'openid']);
                expect(handler.authServerPath).toBe('api/v1/oauth/id_token');
                break;
              case AuthConnection.Telegram:
                expect(handler.scope).toEqual(['openid']);
                expect(handler.authServerPath).toBe('api/v1/oauth/mint');
                break;
            }
            break;
          }
        }

        const telegramVerifyResponse = new Response(
          JSON.stringify({
            token: MOCK_TELEGRAM_VERIFY_JWT,
            expires_in: 3600,
            profile: {
              id: 'profile-id',
              identifier_id: 'identifier-id',
              identifier_type: 'TELEGRAM',
            },
          }),
          { status: 200 },
        );

        const hydraSuccessResponse = new Response(
          JSON.stringify({
            access_token: 'hydra-access-token',
            expires_in: 3600,
            scope: 'openid',
            token_type: 'Bearer',
          }),
          { status: 200 },
        );

        const fetchSpy = jest.spyOn(global, 'fetch');

        if (provider === AuthConnection.Telegram) {
          fetchSpy
            .mockResolvedValueOnce(telegramVerifyResponse)
            .mockResolvedValueOnce(hydraSuccessResponse)
            .mockResolvedValueOnce(createMintAuthSuccessResponse());
        } else {
          fetchSpy
            .mockResolvedValueOnce(createMintAuthSuccessResponse())
            .mockResolvedValueOnce(createMintAuthSuccessResponse());
        }

        const mockAuthTokenParams: HandleFlowParams = {
          idToken: 'id-token',
          code: 'code',
          state: 'telegram-state',
          authConnection: provider,
          clientId: 'mock-client-id',
          redirectUri: 'https://app.example.com',
          codeVerifier: 'mock-code-verifier',
          web3AuthNetwork: Web3AuthNetwork.Mainnet,
        };

        const authTokens = await handler.getAuthTokens(
          mockAuthTokenParams as HandleFlowParams,
          'https://auth.example.com',
        );

        expect(authTokens).toBeDefined();
      });
    }
  }

  describe('Android Google with fallback', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('creates browser-based fallback handler when fallback is true', async () => {
      const handler = createLoginHandler(
        'android',
        AuthConnection.Google,
        true,
      );
      const result = await handler.login();

      expect(result?.authConnection).toBe(AuthConnection.Google);
      expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(1);
      expect(mockSignInWithGoogle).toHaveBeenCalledTimes(0);
    });

    it('uses ACM handler when fallback is false (default)', async () => {
      const handler = createLoginHandler(
        'android',
        AuthConnection.Google,
        false,
      );
      const result = await handler.login();

      expect(result?.authConnection).toBe(AuthConnection.Google);
      expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1);
      expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(0);
    });

    it('has correct scope and authServerPath for fallback handler', async () => {
      const handler = createLoginHandler(
        'android',
        AuthConnection.Google,
        true,
      );

      expect(handler.scope).toEqual(['email', 'profile', 'openid']);
      // Fallback uses token endpoint (code flow)
      expect(handler.authServerPath).toBe('api/v1/oauth/token');
    });
  });

  describe('Error handling', () => {
    describe('iOS Apple handler', () => {
      beforeEach(() => {
        jest.clearAllMocks();
      });

      it('throw UserCancelled error when user cancels', async () => {
        mockSignInAsync.mockRejectedValue(
          new Error('The user canceled the authorization attempt'),
        );

        const handler = createLoginHandler('ios', AuthConnection.Apple);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UserCancelled);
          expect((error as OAuthError).message).toContain(
            'handleIosAppleLogin: User canceled the authorization attempt',
          );
        }
      });

      it('throw UnknownError for other errors', async () => {
        mockSignInAsync.mockRejectedValue(new Error('Network error'));

        const handler = createLoginHandler('ios', AuthConnection.Apple);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(
            OAuthErrorType.AppleLoginError,
          );
        }
      });

      it('throw UnknownError when no identity token is returned', async () => {
        mockSignInAsync.mockResolvedValue({ identityToken: null });

        const handler = createLoginHandler('ios', AuthConnection.Apple);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(
            OAuthErrorType.AppleLoginError,
          );
        }
      });

      it('re-throw existing OAuthError instances', async () => {
        const existingError = new OAuthError(
          'Test error',
          OAuthErrorType.LoginError,
        );
        mockSignInAsync.mockRejectedValue(existingError);

        const handler = createLoginHandler('ios', AuthConnection.Apple);

        await expect(handler.login()).rejects.toThrow(existingError);
      });
    });

    describe('iOS Google handler', () => {
      beforeEach(() => {
        jest.clearAllMocks();
        mockDeviceIsIos.mockReturnValue(true);
        mockComparePlatformVersionTo.mockReturnValue(0);
        mockGetIosGoogleConfig.mockReturnValue({
          clientId: 'mock-ios-google-client-id',
          redirectUri: 'mock-ios-google-redirect-uri',
        });
      });

      it('throw UserCancelled error when user cancels', async () => {
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'cancel',
        });

        const handler = createLoginHandler('ios', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UserCancelled);
          expect((error as OAuthError).message).toContain(
            'User cancelled - IosGoogleLoginHandler: User cancelled the login process',
          );
        }
      });

      it('throw UserDismissed error when user dismisses', async () => {
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'dismiss',
        });

        const handler = createLoginHandler('ios', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UserDismissed);
          expect((error as OAuthError).message).toContain(
            'User dismissed - IosGoogleLoginHandler: User dismissed the login process',
          );
        }
      });

      it('throw UnknownError for other result types', async () => {
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'error',
          error: 'Some error',
        });

        const handler = createLoginHandler('ios', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(
            OAuthErrorType.GoogleLoginError,
          );
        }
      });

      it('throw error when promptAsync throws exception', async () => {
        mockExpoAuthSessionPromptAsync.mockRejectedValue(
          new Error('Network error'),
        );

        const handler = createLoginHandler('ios', AuthConnection.Google);

        await expect(handler.login()).rejects.toThrow('Network error');
      });

      it('uses the legacy iOS Google config returned by the shared config helper', async () => {
        mockGetIosGoogleConfig.mockReturnValue({
          clientId: 'mock-ios-google-client-id',
          redirectUri: 'mock-ios-google-redirect-uri',
        });
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'success',
          params: {
            code: 'test-auth-code',
          },
        });

        const handler = createLoginHandler('ios', AuthConnection.Google);
        const result = await handler.login();

        expect(result?.authConnection).toBe(AuthConnection.Google);
        expect((result as LoginHandlerCodeResult)?.code).toBe('test-auth-code');
        expect((result as LoginHandlerCodeResult)?.clientId).toBe(
          'mock-ios-google-client-id',
        );
        expect((result as LoginHandlerCodeResult)?.redirectUri).toBe(
          'mock-ios-google-redirect-uri',
        );
        expect(mockGetIosGoogleConfig).toHaveBeenCalledTimes(1);
        expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(1);
      });

      it('uses the web Google config returned by the shared config helper', async () => {
        mockGetIosGoogleConfig.mockReturnValue({
          clientId: 'mock-android-google-client-id',
          redirectUri: 'https://link.metamask.io/oauth-redirect',
        });
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'success',
          params: {
            code: 'test-auth-code',
          },
        });

        const handler = createLoginHandler('ios', AuthConnection.Google);

        await expect(handler.login()).resolves.toMatchObject({
          authConnection: AuthConnection.Google,
          code: 'test-auth-code',
          clientId: 'mock-android-google-client-id',
          redirectUri: 'https://link.metamask.io/oauth-redirect',
        });
        expect(mockGetIosGoogleConfig).toHaveBeenCalledTimes(1);
        expect(mockExpoAuthSessionPromptAsync).toHaveBeenCalledTimes(1);
      });
    });

    describe('Android Apple handler', () => {
      beforeEach(() => {
        jest.clearAllMocks();
      });

      it('throw UserCancelled error when user cancels', async () => {
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'cancel',
        });

        const handler = createLoginHandler('android', AuthConnection.Apple);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UserCancelled);
          expect((error as OAuthError).message).toContain(
            'User cancelled - handleAndroidAppleLogin: User cancelled the login process',
          );
        }
      });

      it('throw UserDismissed error when user dismisses', async () => {
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'dismiss',
        });

        const handler = createLoginHandler('android', AuthConnection.Apple);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UserDismissed);
          expect((error as OAuthError).message).toContain(
            'User dismissed - handleAndroidAppleLogin: User dismissed the login process',
          );
        }
      });

      it('throw LoginError when error with message is returned', async () => {
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'error',
          error: { message: 'Authentication failed' },
        });

        const handler = createLoginHandler('android', AuthConnection.Apple);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.LoginError);
          expect((error as OAuthError).message).toContain(
            'Login error - Authentication failed',
          );
        }
      });

      it('throw UnknownError when error without message is returned', async () => {
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'error',
          error: null,
        });

        const handler = createLoginHandler('android', AuthConnection.Apple);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(
            OAuthErrorType.AppleLoginError,
          );
        }
      });

      it('throw UnknownError for unexpected result types', async () => {
        mockExpoAuthSessionPromptAsync.mockResolvedValue({
          type: 'unknown',
        });

        const handler = createLoginHandler('android', AuthConnection.Apple);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(
            OAuthErrorType.AppleLoginError,
          );
        }
      });

      it('throw error when promptAsync throws exception', async () => {
        mockExpoAuthSessionPromptAsync.mockRejectedValue(
          new Error('Network error'),
        );

        const handler = createLoginHandler('android', AuthConnection.Apple);

        await expect(handler.login()).rejects.toThrow('Network error');
      });

      it('forwards caller nonce into AuthRequest extraParams when provided', async () => {
        const { AuthRequest } = jest.requireMock<{ AuthRequest: jest.Mock }>(
          'expo-auth-session',
        );
        mockExpoAuthSessionPromptAsync.mockResolvedValue({ type: 'success' });
        const recoveryNonce = `0x${'ab'.repeat(32)}`;

        const handler = createLoginHandler(
          'android',
          AuthConnection.Apple,
          false,
          { nonce: recoveryNonce },
        );
        await handler.login();

        expect(AuthRequest).toHaveBeenCalledWith(
          expect.objectContaining({
            extraParams: expect.objectContaining({
              response_mode: 'form_post',
              nonce: recoveryNonce,
            }),
          }),
        );
      });

      it('omits nonce from AuthRequest extraParams when caller nonce is absent', async () => {
        const { AuthRequest } = jest.requireMock<{ AuthRequest: jest.Mock }>(
          'expo-auth-session',
        );
        mockExpoAuthSessionPromptAsync.mockResolvedValue({ type: 'success' });

        const handler = createLoginHandler('android', AuthConnection.Apple);
        await handler.login();

        expect(AuthRequest).toHaveBeenCalledWith(
          expect.objectContaining({
            extraParams: { response_mode: 'form_post' },
          }),
        );
      });
    });

    describe('Android Google handler', () => {
      beforeEach(() => {
        jest.clearAllMocks();
      });

      it('throw UserCancelled error when user cancels', async () => {
        mockSignInWithGoogle.mockRejectedValue(new Error('User cancelled'));

        const handler = createLoginHandler('android', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UserCancelled);
          expect((error as OAuthError).message).toContain(
            'User cancelled - handleGoogleLogin: User cancelled the login process',
          );
        }
      });

      it('throw UnknownError for other errors', async () => {
        mockSignInWithGoogle.mockRejectedValue(new Error('Network error'));

        const handler = createLoginHandler('android', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UnknownError);
          expect((error as OAuthError).message).toContain(
            'Unknown error - Network error',
          );
        }
      });

      it('throw UnknownError when result type is not google-signin', async () => {
        mockSignInWithGoogle.mockResolvedValue({
          type: 'unknown',
        });

        const handler = createLoginHandler('android', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UnknownError);
          expect((error as OAuthError).message).toContain(
            'Unknown error - handleGoogleLogin: Unknown error',
          );
        }
      });

      it('treats "no credential" as UserCancelled', async () => {
        const message = 'e1 error Mo.m: No credential available';
        mockSignInWithGoogle.mockRejectedValue(new Error(message));

        const handler = createLoginHandler('android', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(OAuthErrorType.UserCancelled);
        }
      });

      it('throw GoogleLoginNoMatchingCredential when no matching credential is found', async () => {
        const message =
          'During begin signin, failure response from one tap. 16: [28433] Cannot find matching credential error';
        mockSignInWithGoogle.mockRejectedValue(new Error(message));

        const handler = createLoginHandler('android', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(
            OAuthErrorType.GoogleLoginNoMatchingCredential,
          );
          expect((error as OAuthError).message).toContain(
            `Google login has no matching credential - handleGoogleLogin: Google login has no matching credential`,
          );
        }
      });

      it('re-throw existing OAuthError instances', async () => {
        const existingError = new OAuthError(
          'Test error',
          OAuthErrorType.LoginError,
        );
        mockSignInWithGoogle.mockRejectedValue(existingError);

        const handler = createLoginHandler('android', AuthConnection.Google);

        await expect(handler.login()).rejects.toThrow(existingError);
      });

      // One Tap failure tests
      it('throw GoogleLoginOneTapFailure when one tap fails without matching credential error', async () => {
        // This message contains "failure response from one tap" but NOT "matching credential"
        const message =
          'During begin signin, failure response from one tap. 16: [28434] Unknown error';
        mockSignInWithGoogle.mockRejectedValue(new Error(message));

        const handler = createLoginHandler('android', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          expect((error as OAuthError).code).toBe(
            OAuthErrorType.GoogleLoginOneTapFailure,
          );
          // Error message should include original error context for debugging
          expect((error as OAuthError).message).toContain(
            'Google login one tap failure',
          );
          expect((error as OAuthError).message).toContain(message);
        }
      });

      it('throw GoogleLoginNoMatchingCredential (not OneTapFailure) when message contains both patterns', async () => {
        // This message contains BOTH "failure response from one tap" AND "matching credential"
        // NO_MATCHING_CREDENTIAL should take precedence due to check order
        const message =
          'During begin signin, failure response from one tap. 16: [28433] Cannot find matching credential error';
        mockSignInWithGoogle.mockRejectedValue(new Error(message));

        const handler = createLoginHandler('android', AuthConnection.Google);
        try {
          await handler.login();
        } catch (error) {
          expect(error).toBeInstanceOf(OAuthError);
          // Should be NO_MATCHING_CREDENTIAL, not ONE_TAP_FAILURE, due to check order
          expect((error as OAuthError).code).toBe(
            OAuthErrorType.GoogleLoginNoMatchingCredential,
          );
        }
      });
    });
  });

  describe('Seedless Telegram login feature flag', () => {
    it('throws OAuthError when Telegram is disabled', () => {
      expect(() => createLoginHandler('ios', AuthConnection.Telegram)).toThrow(
        OAuthError,
      );
      expect(() => createLoginHandler('ios', AuthConnection.Telegram)).toThrow(
        'Telegram login is not available',
      );
    });

    it('throws OAuthError when Telegram flag option is explicitly false', () => {
      expect(() =>
        createLoginHandler('ios', AuthConnection.Telegram, false, {
          telegramLoginEnabled: false,
        }),
      ).toThrow(OAuthError);
    });

    it('constructs Telegram handler when telegramLoginEnabled is true', () => {
      const handler = createLoginHandler(
        'ios',
        AuthConnection.Telegram,
        false,
        {
          telegramLoginEnabled: true,
        },
      );
      expect(handler.authConnection).toBe(AuthConnection.Telegram);
    });

    it('forwards the caller nonce to the Telegram handler', () => {
      const recoveryNonce = `0x${'cd'.repeat(32)}`;

      const handler = createLoginHandler(
        'ios',
        AuthConnection.Telegram,
        false,
        {
          telegramLoginEnabled: true,
          nonce: recoveryNonce,
        },
      );

      expect(handler.nonce).toBe(recoveryNonce);
    });
  });

  describe('MFA login wrapping', () => {
    const mfaLogin = {
      identifier: {
        type: 'social' as const,
        namespace: 'https://accounts.google.com',
        value: '',
        verifier: null,
      },
      expectedSeedlessUserId: 'seedless-user-id',
    };

    it('returns the plain provider handler when mfaLogin is omitted', () => {
      const handler = createLoginHandler('android', AuthConnection.Google);

      expect(handler).not.toBeInstanceOf(MfaLoginHandler);
    });

    it('wraps the provider handler in an MfaLoginHandler when mfaLogin is set', () => {
      const providerHandler = createLoginHandler(
        'android',
        AuthConnection.Google,
      );

      const handler = createLoginHandler(
        'android',
        AuthConnection.Google,
        false,
        {
          mfaLogin,
        },
      );

      expect(handler).toBeInstanceOf(MfaLoginHandler);
      expect(handler.authConnection).toBe(AuthConnection.Google);
      expect(handler.authServerPath).toBe(providerHandler.authServerPath);
      expect(handler.options.clientId).toBe(providerHandler.options.clientId);
    });

    it('wraps the browser fallback handler too', () => {
      const providerHandler = createLoginHandler(
        'android',
        AuthConnection.Google,
        true,
      );

      const handler = createLoginHandler(
        'android',
        AuthConnection.Google,
        true,
        {
          mfaLogin,
        },
      );

      expect(handler).toBeInstanceOf(MfaLoginHandler);
      expect(handler.authConnection).toBe(AuthConnection.Google);
      expect(handler.authServerPath).toBe(providerHandler.authServerPath);
    });

    it('does not wrap a handler built for a recovery nonce', () => {
      const handler = createLoginHandler(
        'android',
        AuthConnection.Google,
        false,
        {
          nonce: '0xabc',
        },
      );

      expect(handler).not.toBeInstanceOf(MfaLoginHandler);
      expect(handler.nonce).toBe('0xabc');
    });

    it('still rejects Telegram when it is not enabled', () => {
      expect(() =>
        createLoginHandler('ios', AuthConnection.Telegram, false, { mfaLogin }),
      ).toThrow(OAuthError);
    });
  });

  describe('factory validation', () => {
    it('throws when required environment variables are missing', () => {
      const originalGoogleWebGID = mockedOAuthConstants.GoogleWebGID;

      try {
        mockedOAuthConstants.GoogleWebGID = '';

        expect(() => createLoginHandler('ios', AuthConnection.Google)).toThrow(
          'Missing environment variables',
        );
      } finally {
        mockedOAuthConstants.GoogleWebGID = originalGoogleWebGID;
      }
    });

    it('throws OAuthError for invalid iOS providers', () => {
      expect(() =>
        createLoginHandler('ios', 'invalid' as AuthConnection),
      ).toThrow(OAuthError);
    });

    it('throws OAuthError for invalid Android providers', () => {
      expect(() =>
        createLoginHandler('android', 'invalid' as AuthConnection),
      ).toThrow(OAuthError);
    });
  });
});
