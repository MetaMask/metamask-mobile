import { Platform } from 'react-native';
import { AuthConnection, OAuthLoginResultType } from './OAuthInterface';
import ReduxService, { ReduxStore } from '../redux';
import Engine from '../Engine';
import { OAuthError, OAuthErrorType } from './error';
import { markIdentifierLoginErrorCategory } from './socialLoginAnalytics';
import {
  recordOAuthBrowserFallback,
  resetOAuthLifecycleTrackingForTests,
  startOAuthLifecycleTracking,
} from './oauthLifecycleTracking';
import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import { TraceName, TraceOperation, TraceContext } from '../../util/trace';
import { signOut as acmSignOut } from '@metamask/react-native-acm';
import { SET_SEEDLESS_ONBOARDING } from '../../actions/onboarding';
import {
  getSeedlessTokensViaIdentifierLogin,
  type IdentifierLoginTokens,
} from './seedlessTokensViaIdentifierLogin';
import {
  clearCachedIdentifierSession,
  getCachedIdentifierSession,
} from '../MfaRecovery/identifierSessionCache';

const MOCK_JWT_TOKEN =
  'eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6InN3bmFtOTA5QGdtYWlsLmNvbSIsInN1YiI6InN3bmFtOTA5QGdtYWlsLmNvbSIsImlzcyI6Im1ldGFtYXNrIiwiYXVkIjoibWV0YW1hc2siLCJpYXQiOjE3NDUyMDc1NjYsImVhdCI6MTc0NTIwNzg2NiwiZXhwIjoxNzQ1MjA3ODY2fQ.nXRRLB7fglRll7tMzFFCU0u7Pu6EddqEYf_DMyRgOENQ6tJ8OLtVknNf83_5a67kl_YKHFO-0PEjvJviPID6xg';

const mockDeviceIsAndroid = jest.fn();

jest.mock('./OAuthLoginHandlers/constants', () => ({
  web3AuthNetwork: 'sapphire_mainnet',
  AuthServerUrl: 'https://auth.example.com',
  E2E_QA_MOCK_OAUTH_TOKEN_URL:
    'https://auth-service.uat-api.cx.metamask.io/api/v1/qa/mock/oauth/token',
  AUTH_SERVER_MARKETING_OPT_IN_PATH: '/api/v1/oauth/marketing_opt_in_status',
  SupportedPlatforms: {
    Android: 'android',
    IOS: 'ios',
  },
  IosGID: 'mock-ios-google-client-id',
  IosGoogleRedirectUri: 'mock-ios-google-redirect-uri',
  GoogleWebGID: 'mock-android-google-client-id',
  AppleWebClientId: 'mock-android-apple-client-id',
  AuthConnectionConfig: {
    android: {
      google: {
        authConnectionId: 'mock-android-auth-connection-id',
        groupedAuthConnectionId: 'mock-android-grouped-auth-connection-id',
      },
      apple: {
        authConnectionId: 'mock-android-apple-auth-connection-id',
        groupedAuthConnectionId:
          'mock-android-apple-grouped-auth-connection-id',
      },
    },
    ios: {
      google: {
        authConnectionId: 'mock-ios-auth-connection-id',
        groupedAuthConnectionId: 'mock-ios-grouped-auth-connection-id',
      },
      apple: {
        authConnectionId: 'mock-ios-apple-auth-connection-id',
        groupedAuthConnectionId: 'mock-ios-apple-grouped-auth-connection-id',
      },
    },
  },
  AppleServerRedirectUri: 'https://auth.example.com/api/v1/oauth/callback',
}));

jest.mock('@metamask/react-native-acm', () => ({
  signOut: jest.fn().mockResolvedValue(undefined),
  signInWithGoogle: jest.fn(),
}));

jest.mock('../../util/analytics/whenEngineReady', () => ({
  whenEngineReady: jest.fn().mockResolvedValue(undefined),
}));

const mockTrace = jest.fn();
const mockEndTrace = jest.fn();

jest.mock('../../util/trace', () => ({
  ...jest.requireActual('../../util/trace'),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  trace: (...args: any[]) => mockTrace(...args),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  endTrace: (...args: any[]) => mockEndTrace(...args),
}));

jest.mock('../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: jest.fn(),
  },
}));

jest.mock('../../util/device', () => ({
  __esModule: true,
  default: {
    isAndroid: (...args: unknown[]) => mockDeviceIsAndroid(...args),
  },
}));

const mockIsE2EMockOAuth = jest.fn().mockReturnValue(false);
const mockGetE2EByoaAuthSecret = jest.fn<string | undefined, []>(
  () => undefined,
);

jest.mock('../../util/environment', () => ({
  ...jest.requireActual('../../util/environment'),
  isE2EMockOAuth: () => mockIsE2EMockOAuth(),
  getE2EByoaAuthSecret: () => mockGetE2EByoaAuthSecret(),
}));

jest.mock('./seedlessTokensViaIdentifierLogin', () => ({
  getSeedlessTokensViaIdentifierLogin: jest.fn(),
}));

import { analytics } from '../../util/analytics/analytics';
import { AccountType } from '../../constants/onboarding';
import OAuthLoginService from './OAuthService';

const mockGetSeedlessTokensViaIdentifierLogin = jest.mocked(
  getSeedlessTokensViaIdentifierLogin,
);
const defaultIdentifierLoginTokens = (): IdentifierLoginTokens => ({
  authResponse: {
    id_token: MOCK_JWT_TOKEN,
    access_token: 'mock-access-token',
    metadata_access_token: 'mock-metadata-access-token',
    refresh_token: 'mock-refresh-token',
    revoke_token: 'mock-revoke-token',
    indexes: [],
    endpoints: {},
  },
  userId: 'swnam909@gmail.com',
  accountName: 'swnam909@gmail.com',
  recoverySession: {
    token: {} as IdentifierLoginTokens['recoverySession']['token'],
    proofPrivateKey: new Uint8Array(32),
    requestId: 'request-id',
    ephemeralPrivateKey: new Uint8Array(32),
    pkE: new Uint8Array(32),
  },
});
const defaultLoginHandlerResponse = () => ({
  idToken: MOCK_JWT_TOKEN,
  authConnection: AuthConnection.Google,
  clientId: 'clientId',
  web3AuthNetwork: Web3AuthNetwork.Mainnet,
});

const mockLoginHandlerResponse = jest
  .fn()
  .mockImplementation(defaultLoginHandlerResponse);

const mockGetAuthTokens = jest.fn().mockImplementation(() => ({
  id_token: MOCK_JWT_TOKEN,
  access_token: 'mock-access-token',
  indexes: [1, 2, 3],
  endpoints: { endpoint1: 'value1' },
  refresh_token: 'mock-refresh-token',
  revoke_token: 'mock-revoke-token',
}));

const mockCreateLoginHandler = jest.fn().mockImplementation(() => ({
  authConnection: AuthConnection.Google,
  options: {
    clientId: 'e2e-mock-google-client-id',
    authServerUrl: 'https://auth.example.com',
    web3AuthNetwork: 'sapphire_mainnet',
  },
  login: () => mockLoginHandlerResponse(),
  getAuthTokens: () => mockGetAuthTokens(),
  decodeIdToken: () =>
    JSON.stringify({
      email: 'swnam909@gmail.com',
      sub: 'swnam909@gmail.com',
      iss: 'metamask',
      aud: 'metamask',
      iat: 1745207566,
      eat: 1745207866,
      exp: 1745207866,
    }),
  getUserInfo: () => ({
    userId: 'swnam909@gmail.com',
    accountName: 'swnam909@gmail.com',
  }),
}));
const mockCreateLoginHandlerWithClientId = (clientId: string) => {
  const loginHandler = mockCreateLoginHandler();
  return { ...loginHandler, options: { ...loginHandler.options, clientId } };
};

jest.mock('../Engine', () => ({
  context: {
    SeedlessOnboardingController: {
      preloadToprfNodeDetails: jest.fn().mockResolvedValue(undefined),
      clearState: jest.fn().mockResolvedValue(undefined),
      authenticate: jest.fn().mockImplementation(() => ({
        nodeAuthTokens: [],
        isNewUser: false,
      })),
      refreshAuthTokens: jest.fn().mockResolvedValue(undefined),
      getAccessToken: jest.fn(),
      state: {
        accessToken: undefined,
        socialBackupsMetadata: [],
        isSeedlessOnboardingUserAuthenticated: false,
      },
    },
  },
}));

const mockAuthenticate = jest.fn().mockImplementation(() => ({
  nodeAuthTokens: [],
  isNewUser: true,
}));
const mockPreloadToprfNodeDetails = jest.fn().mockResolvedValue(undefined);
jest
  .spyOn(Engine.context.SeedlessOnboardingController, 'preloadToprfNodeDetails')
  .mockImplementation(mockPreloadToprfNodeDetails);
jest
  .spyOn(Engine.context.SeedlessOnboardingController, 'authenticate')
  .mockImplementation(mockAuthenticate);

const expectOAuthError = async (
  promiseFunc: Promise<unknown>,
  errorType: OAuthErrorType,
) => {
  await expect(promiseFunc).rejects.toThrow(OAuthError);
  try {
    await promiseFunc;
  } catch (error) {
    if (error instanceof OAuthError) {
      expect(error.code).toBe(errorType);
    } else {
      fail('Expected OAuthError');
    }
  }
};

describe('OAuth login service', () => {
  let mockDispatch: jest.Mock;

  const rejectIdentifierLogin = (error: unknown) =>
    mockGetSeedlessTokensViaIdentifierLogin.mockRejectedValue(error);

  beforeEach(() => {
    jest.clearAllMocks();
    OAuthLoginService.resetOauthState();
    mockLoginHandlerResponse.mockImplementation(defaultLoginHandlerResponse);
    mockGetSeedlessTokensViaIdentifierLogin.mockReset();
    mockGetSeedlessTokensViaIdentifierLogin.mockResolvedValue(
      defaultIdentifierLoginTokens(),
    );
    mockPreloadToprfNodeDetails.mockResolvedValue(undefined);
    mockDispatch = jest.fn();
    mockDeviceIsAndroid.mockReturnValue(false);
    jest.spyOn(ReduxService, 'store', 'get').mockReturnValue({
      getState: () => ({
        security: { allowLoginWithRememberMe: true },
        onboarding: {},
      }),
      dispatch: mockDispatch,
    } as unknown as ReduxStore);
  });

  it('return a type success', async () => {
    const loginHandler = mockCreateLoginHandler();
    const result = (await OAuthLoginService.handleOAuthLogin(
      loginHandler,
      false,
    )) as {
      type: string;
      existingUser: boolean;
    };
    expect(result).toBeDefined();
    expect(result.type).toBe('success');
    expect(result.existingUser).toBe(false);

    expect(mockGetSeedlessTokensViaIdentifierLogin).toHaveBeenCalledTimes(1);
    expect(mockLoginHandlerResponse).not.toHaveBeenCalled();
    expect(mockGetAuthTokens).not.toHaveBeenCalled();
    expect(mockAuthenticate).toHaveBeenCalledTimes(1);
    expect(mockAuthenticate).toHaveBeenCalledWith(
      expect.objectContaining({
        idTokens: [MOCK_JWT_TOKEN],
        userId: 'swnam909@gmail.com',
        authConnectionId: 'mock-ios-auth-connection-id',
        groupedAuthConnectionId: 'mock-ios-grouped-auth-connection-id',
      }),
    );
    expect(OAuthLoginService.localState).toMatchObject({
      loginInProgress: false,
      oauthLoginSuccess: true,
      userId: 'swnam909@gmail.com',
      accountName: 'swnam909@gmail.com',
    });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: SET_SEEDLESS_ONBOARDING,
      clientId: loginHandler.options.clientId,
      authConnection: AuthConnection.Google,
    });
  });

  it('preloads TOPRF node details while the identifier login is pending', async () => {
    let resolveIdentifierLogin!: (
      value: ReturnType<typeof defaultIdentifierLoginTokens>,
    ) => void;
    mockGetSeedlessTokensViaIdentifierLogin.mockReturnValue(
      new Promise((resolve) => {
        resolveIdentifierLogin = resolve;
      }),
    );
    const loginHandler = mockCreateLoginHandler();

    const loginPromise = OAuthLoginService.handleOAuthLogin(
      loginHandler,
      false,
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(mockPreloadToprfNodeDetails).toHaveBeenCalledTimes(1);
    expect(mockAuthenticate).not.toHaveBeenCalled();

    resolveIdentifierLogin(defaultIdentifierLoginTokens());
    await loginPromise;
  });

  it('waits for TOPRF node details before seedless authentication', async () => {
    let resolvePreload!: () => void;
    const preloadPromise = new Promise<void>((resolve) => {
      resolvePreload = resolve;
    });
    mockPreloadToprfNodeDetails.mockReturnValue(preloadPromise);
    const loginHandler = mockCreateLoginHandler();

    const loginPromise = OAuthLoginService.handleOAuthLogin(
      loginHandler,
      false,
    );
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(mockPreloadToprfNodeDetails).toHaveBeenCalledTimes(1);
    expect(mockGetSeedlessTokensViaIdentifierLogin).toHaveBeenCalledTimes(1);
    expect(mockAuthenticate).not.toHaveBeenCalled();

    resolvePreload();
    await loginPromise;

    expect(mockAuthenticate).toHaveBeenCalledTimes(1);
  });

  it('continues when TOPRF preload fails and still logs in', async () => {
    mockPreloadToprfNodeDetails.mockRejectedValueOnce(
      new Error('preload failed'),
    );

    const result = await OAuthLoginService.handleOAuthLogin(
      mockCreateLoginHandler(),
      false,
    );

    expect(result).toMatchObject({ type: OAuthLoginResultType.SUCCESS });
    expect(mockAuthenticate).toHaveBeenCalledTimes(1);
  });

  it('nests auth spans under the provided parent trace context', async () => {
    const loginHandler = mockCreateLoginHandler();
    const parentTraceContext = {
      _name: 'Onboarding - Social Login Attempt',
    } as unknown as TraceContext;

    await OAuthLoginService.handleOAuthLogin(
      loginHandler,
      false,
      parentTraceContext,
    );

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthProviderLogin,
        parentContext: parentTraceContext,
      }),
    );
    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        parentContext: parentTraceContext,
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        data: { success: true },
      }),
    );
  });

  it('passes the parent trace context to the identifier login for its token-exchange span', async () => {
    const parentTraceContext = {
      _name: 'Onboarding - Social Login Attempt',
    } as unknown as TraceContext;

    await OAuthLoginService.handleOAuthLogin(
      mockCreateLoginHandler(),
      false,
      parentTraceContext,
    );

    expect(mockGetSeedlessTokensViaIdentifierLogin).toHaveBeenCalledWith(
      expect.objectContaining({ parentTraceContext }),
    );
  });

  it('return a type success, existing user', async () => {
    const loginHandler = mockCreateLoginHandler();
    mockAuthenticate.mockImplementation(() => ({
      nodeAuthTokens: [],
      isNewUser: false,
    }));
    jest
      .spyOn(Engine.context.SeedlessOnboardingController, 'authenticate')
      .mockImplementation(mockAuthenticate);

    const result = await OAuthLoginService.handleOAuthLogin(
      loginHandler,
      false,
    );

    expect(result).toMatchObject({
      type: OAuthLoginResultType.SUCCESS,
      existingUser: true,
    });
    expect(mockGetSeedlessTokensViaIdentifierLogin).toHaveBeenCalledTimes(1);
    expect(mockAuthenticate).toHaveBeenCalledTimes(1);
  });

  describe('account check on the identifier login', () => {
    const seedlessState = (
      Engine.context.SeedlessOnboardingController as unknown as {
        state: { userId?: string; authConnection?: string; vault?: string };
      }
    ).state;

    beforeEach(() => {
      seedlessState.userId = 'auth-sub';
      seedlessState.authConnection = AuthConnection.Google;
      seedlessState.vault = 'encrypted-vault';
    });

    afterEach(() => {
      delete seedlessState.userId;
      delete seedlessState.authConnection;
      delete seedlessState.vault;
    });

    it('expects the stored seedless account when the device holds its vault and the provider matches', async () => {
      await OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), true);

      expect(mockGetSeedlessTokensViaIdentifierLogin).toHaveBeenCalledWith({
        authConnection: AuthConnection.Google,
        expectedSeedlessUserId: 'auth-sub',
      });
    });

    it.each([
      ['this is wallet creation', false, {}],
      ['there is no seedless user', true, { userId: undefined }],
      [
        'the device holds no vault for the seedless user (account not found earlier)',
        true,
        { vault: undefined },
      ],
      [
        'the seedless state is for another provider',
        true,
        { authConnection: AuthConnection.Apple },
      ],
    ])(
      'skips the account check when %s',
      async (_label, userClickedRehydration, stateOverride) => {
        Object.assign(seedlessState, stateOverride);

        await OAuthLoginService.handleOAuthLogin(
          mockCreateLoginHandler(),
          userClickedRehydration,
        );

        expect(mockGetSeedlessTokensViaIdentifierLogin).toHaveBeenCalledWith({
          authConnection: AuthConnection.Google,
          expectedSeedlessUserId: undefined,
        });
      },
    );
  });

  describe('identifier session cache', () => {
    const cachedIdentifier = {
      type: 'social' as const,
      namespace: 'https://accounts.google.com',
      value: '',
    };
    const recoverySessionFor =
      (): IdentifierLoginTokens['recoverySession'] => ({
        ...defaultIdentifierLoginTokens().recoverySession,
        token: {
          identifier: { ...cachedIdentifier, value: 'provider-subject' },
          proofPublicKey: new Uint8Array(32),
          requestHash: 'request-hash',
          notAfter: Math.floor(Date.now() / 1000) + 300,
          providerAssertion: MOCK_JWT_TOKEN,
        },
      });

    beforeEach(() => {
      clearCachedIdentifierSession();
    });

    it('caches the recovery session once seedless authenticate succeeds', async () => {
      const recoverySession = recoverySessionFor();
      mockGetSeedlessTokensViaIdentifierLogin.mockResolvedValue({
        ...defaultIdentifierLoginTokens(),
        recoverySession,
      });

      await OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false);

      expect(getCachedIdentifierSession(cachedIdentifier)).toBe(
        recoverySession,
      );
    });

    it('does not cache the recovery session when seedless authenticate fails', async () => {
      mockAuthenticate.mockRejectedValueOnce(new Error('authenticate failed'));

      await expect(
        OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      ).rejects.toThrow('authenticate failed');

      expect(getCachedIdentifierSession(cachedIdentifier)).toBeUndefined();
    });

    it('clears the cached session when a new login starts', async () => {
      mockGetSeedlessTokensViaIdentifierLogin.mockResolvedValueOnce({
        ...defaultIdentifierLoginTokens(),
        recoverySession: recoverySessionFor(),
      });
      await OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false);
      expect(getCachedIdentifierSession(cachedIdentifier)).toBeDefined();
      rejectIdentifierLogin(new Error('identifier login failed'));

      await expect(
        OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      ).rejects.toThrow();

      expect(getCachedIdentifierSession(cachedIdentifier)).toBeUndefined();
    });
  });

  it('rejects when a login is already in progress', async () => {
    OAuthLoginService.updateLocalState({ loginInProgress: true });

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.LoginInProgress,
    );
    expect(mockGetSeedlessTokensViaIdentifierLogin).not.toHaveBeenCalled();
  });

  it('uses Android auth connection config when the device is Android', async () => {
    mockDeviceIsAndroid.mockReturnValue(true);
    const loginHandler = mockCreateLoginHandler();

    await OAuthLoginService.handleOAuthLogin(loginHandler, false);

    expect(mockAuthenticate).toHaveBeenCalledWith(
      expect.objectContaining({
        authConnectionId: 'mock-android-auth-connection-id',
        groupedAuthConnectionId: 'mock-android-grouped-auth-connection-id',
      }),
    );
  });

  it('uses Android auth connection config for iOS Google web credential login before onboarding state is persisted', async () => {
    const loginHandler = mockCreateLoginHandlerWithClientId(
      'mock-android-google-client-id',
    );

    await OAuthLoginService.handleOAuthLogin(loginHandler, false);

    expect(mockAuthenticate).toHaveBeenCalledWith(
      expect.objectContaining({
        authConnectionId: 'mock-android-auth-connection-id',
        groupedAuthConnectionId: 'mock-android-grouped-auth-connection-id',
      }),
    );
  });

  it('uses Android auth connection config when persisted onboarding clientId matches the web Google client', async () => {
    jest.spyOn(ReduxService, 'store', 'get').mockReturnValue({
      getState: () => ({
        security: { allowLoginWithRememberMe: true },
        onboarding: {
          seedlessOnboarding: {
            clientId: 'mock-android-google-client-id',
          },
        },
      }),
      dispatch: mockDispatch,
    } as unknown as ReduxStore);
    const loginHandler = mockCreateLoginHandlerWithClientId(
      'mock-android-google-client-id',
    );

    await OAuthLoginService.handleOAuthLogin(loginHandler, false);

    expect(mockAuthenticate).toHaveBeenCalledWith(
      expect.objectContaining({
        authConnectionId: 'mock-android-auth-connection-id',
        groupedAuthConnectionId: 'mock-android-grouped-auth-connection-id',
      }),
    );
  });

  it('clears stale seedless state before authenticating', async () => {
    const loginHandler = mockCreateLoginHandler();
    const callOrder: string[] = [];
    const { SeedlessOnboardingController } = Engine.context;
    const clearStateSpy = jest
      .spyOn(SeedlessOnboardingController, 'clearState')
      .mockImplementation(async () => {
        callOrder.push('clearState');
      });
    mockAuthenticate.mockImplementation(() => {
      callOrder.push('authenticate');
      return { nodeAuthTokens: [], isNewUser: true };
    });

    await OAuthLoginService.handleOAuthLogin(loginHandler, false);

    expect(clearStateSpy).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['clearState', 'authenticate']);
  });

  it('throw on SeedlessOnboardingController error', async () => {
    const loginHandler = mockCreateLoginHandler();
    mockAuthenticate.mockImplementation(() => {
      throw new Error('Test error');
    });
    jest
      .spyOn(Engine.context.SeedlessOnboardingController, 'authenticate')
      .mockImplementation(mockAuthenticate);

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(loginHandler, false),
      OAuthErrorType.LoginError,
    );

    expect(mockGetSeedlessTokensViaIdentifierLogin).toHaveBeenCalledTimes(1);
    expect(mockAuthenticate).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
        properties: expect.objectContaining({
          error_category: 'seedless_auth',
        }),
      }),
    );
  });

  it('throw on AuthServerError and tracks it as get_auth_tokens', async () => {
    rejectIdentifierLogin(
      new OAuthError('Auth server error', OAuthErrorType.AuthServerError),
    );
    const loginHandler = mockCreateLoginHandler();

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(loginHandler, false),
      OAuthErrorType.AuthServerError,
    );

    expect(mockAuthenticate).toHaveBeenCalledTimes(0);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
        properties: expect.objectContaining({
          error_category: 'get_auth_tokens',
        }),
      }),
    );
  });

  it('throw on dismiss', async () => {
    rejectIdentifierLogin(
      new OAuthError('Login dismissed', OAuthErrorType.UserDismissed),
    );

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.UserDismissed,
    );

    expect(mockAuthenticate).toHaveBeenCalledTimes(0);
  });

  it('throw on login error', async () => {
    rejectIdentifierLogin(
      new OAuthError('Login error', OAuthErrorType.LoginError),
    );

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.LoginError,
    );

    expect(mockAuthenticate).toHaveBeenCalledTimes(0);
    expect(OAuthLoginService.localState.oauthLoginSuccess).toBe(false);
  });

  it('wraps non-OAuth identifier login errors as LoginError', async () => {
    rejectIdentifierLogin(new Error('identifier login failed'));

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.LoginError,
    );
    expect(OAuthLoginService.localState.oauthLoginSuccess).toBe(false);
  });

  it('wraps non-Error throw values as LoginError', async () => {
    rejectIdentifierLogin('boom');

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.LoginError,
    );
  });

  it('tracks plain identifier login errors with the LoginError oauth_error_code', async () => {
    rejectIdentifierLogin(new Error('identifier login failed'));

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.LoginError,
    );

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
        properties: expect.objectContaining({
          failure_type: 'error',
          error_category: 'provider_login',
          oauth_error_code: String(OAuthErrorType.LoginError),
        }),
      }),
    );
  });

  it.each(['get_auth_tokens', 'identifier_validation'] as const)(
    'tracks an identifier login error marked as %s with that category',
    async (category) => {
      rejectIdentifierLogin(
        markIdentifierLoginErrorCategory(
          new OAuthError('No token found', OAuthErrorType.LoginError),
          category,
        ),
      );

      await expectOAuthError(
        OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
        OAuthErrorType.LoginError,
      );

      expect(analytics.trackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Social Login Failed',
          properties: expect.objectContaining({
            error_category: category,
            oauth_error_code: String(OAuthErrorType.LoginError),
          }),
        }),
      );
    },
  );

  it('tracks SOCIAL_LOGIN_FAILED with new-user account_type when not rehydrating', async () => {
    rejectIdentifierLogin(
      new OAuthError('Login error', OAuthErrorType.LoginError),
    );

    await expect(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
    ).rejects.toMatchObject({ code: OAuthErrorType.LoginError });

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
        properties: expect.objectContaining({
          account_type: AccountType.MetamaskGoogle,
          is_rehydration: 'false',
          error_category: 'provider_login',
          resume_outcome: 'failed',
        }),
      }),
    );
  });

  it('tracks Social Login Failed for Android Google One Tap errors, since the provider already retried in the browser', async () => {
    const originalPlatform = Platform.OS;
    Platform.OS = 'android';
    rejectIdentifierLogin(
      new OAuthError('No credential', OAuthErrorType.GoogleLoginNoCredential),
    );

    await expect(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
    ).rejects.toMatchObject({ code: OAuthErrorType.GoogleLoginNoCredential });

    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
        properties: expect.objectContaining({
          error_category: 'provider_login',
        }),
      }),
    );

    Platform.OS = originalPlatform;
  });

  it('SOCIAL_LOGIN_FAILED uses existing-user account_type when rehydrating', async () => {
    rejectIdentifierLogin(
      new OAuthError('Login error', OAuthErrorType.LoginError),
    );

    await expect(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), true),
    ).rejects.toMatchObject({ code: OAuthErrorType.LoginError });

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
        properties: expect.objectContaining({
          account_type: AccountType.ImportedGoogle,
          is_rehydration: 'true',
          resume_outcome: 'failed',
        }),
      }),
    );
  });

  it('tracks SOCIAL_LOGIN_AUTH_BROWSER_DISMISSED when provider login is dismissed', async () => {
    rejectIdentifierLogin(
      new OAuthError('Login dismissed', OAuthErrorType.UserDismissed),
    );

    await expect(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
    ).rejects.toMatchObject({ code: OAuthErrorType.UserDismissed });

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Auth Browser Dismissed',
        properties: expect.objectContaining({
          auth_connection: AuthConnection.Google,
          account_type: AccountType.MetamaskGoogle,
          surface: 'onboarding',
          elapsed_ms: expect.any(Number),
          resume_outcome: 'dismissed',
        }),
      }),
    );
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
      }),
    );
  });

  it('tracks SOCIAL_LOGIN_AUTH_BROWSER_DISMISSED for native provider cancel', async () => {
    rejectIdentifierLogin(
      new OAuthError('Login cancelled', OAuthErrorType.UserCancelled),
    );

    await expect(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
    ).rejects.toMatchObject({ code: OAuthErrorType.UserCancelled });

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Auth Browser Dismissed',
        properties: expect.objectContaining({
          auth_connection: AuthConnection.Google,
          account_type: AccountType.MetamaskGoogle,
          surface: 'onboarding',
          elapsed_ms: expect.any(Number),
          resume_outcome: 'dismissed',
        }),
      }),
    );
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
      }),
    );
  });

  it('tracks rehydration surface on SOCIAL_LOGIN_AUTH_BROWSER_DISMISSED when rehydrating', async () => {
    rejectIdentifierLogin(
      new OAuthError('Login cancelled', OAuthErrorType.UserCancelled),
    );

    await expect(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), true),
    ).rejects.toMatchObject({ code: OAuthErrorType.UserCancelled });

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Auth Browser Dismissed',
        properties: expect.objectContaining({
          auth_connection: AuthConnection.Google,
          account_type: AccountType.ImportedGoogle,
          surface: 'rehydration',
          elapsed_ms: expect.any(Number),
          resume_outcome: 'dismissed',
        }),
      }),
    );
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
      }),
    );
  });

  it('tracks SOCIAL_LOGIN_AUTH_BROWSER_DISMISSED for provider cancel mapped to AppleLoginError', async () => {
    rejectIdentifierLogin(
      new OAuthError(
        'Apple login error - The user canceled the authorization attempt',
        OAuthErrorType.AppleLoginError,
      ),
    );

    await expect(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
    ).rejects.toMatchObject({ code: OAuthErrorType.AppleLoginError });

    expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Auth Browser Dismissed',
      }),
    );
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
      }),
    );
  });

  it.each([
    ['UserCancelled', OAuthErrorType.UserCancelled],
    ['UserDismissed', OAuthErrorType.UserDismissed],
  ])(
    'does not trace OnboardingOAuthProviderLoginError when login throws %s',
    async (_label, code) => {
      rejectIdentifierLogin(new OAuthError('User action', code));

      await expectOAuthError(
        OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
        code,
      );

      expect(mockTrace).not.toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.OnboardingOAuthProviderLoginError,
        }),
      );
      expect(mockEndTrace).not.toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.OnboardingOAuthProviderLoginError,
        }),
      );
      expect(mockTrace).not.toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.OnboardingOAuthProviderLogin,
          data: { success: false },
        }),
      );
    },
  );

  it('does not repeat a get_auth_tokens failure as a provider-login error span', async () => {
    rejectIdentifierLogin(
      markIdentifierLoginErrorCategory(
        new OAuthError('No token found', OAuthErrorType.LoginError),
        'get_auth_tokens',
      ),
    );

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.LoginError,
    );

    expect(mockTrace).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthProviderLoginError,
      }),
    );
    expect(mockEndTrace).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthProviderLoginError,
      }),
    );
    expect(analytics.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Social Login Failed',
        properties: expect.objectContaining({
          error_category: 'get_auth_tokens',
        }),
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthProviderLogin,
        data: { success: false },
      }),
    );
  });

  it('still traces OnboardingOAuthProviderLoginError for an identifier_validation failure', async () => {
    rejectIdentifierLogin(
      markIdentifierLoginErrorCategory(
        new OAuthError('Different account', OAuthErrorType.LoginError),
        'identifier_validation',
      ),
    );

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.LoginError,
    );

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthProviderLoginError,
      }),
    );
  });

  describe('browser fallback analytics', () => {
    beforeEach(() => {
      resetOAuthLifecycleTrackingForTests();
    });

    it('reports no browser fallback on Social Login Failed by default', async () => {
      await startOAuthLifecycleTracking(AuthConnection.Google);
      rejectIdentifierLogin(
        new OAuthError('Login error', OAuthErrorType.LoginError),
      );

      await expectOAuthError(
        OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
        OAuthErrorType.LoginError,
      );

      expect(analytics.trackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Social Login Failed',
          properties: expect.objectContaining({ used_browser_fallback: false }),
        }),
      );
    });

    it('reports the browser fallback on Social Login Failed', async () => {
      await startOAuthLifecycleTracking(AuthConnection.Google);
      recordOAuthBrowserFallback();
      rejectIdentifierLogin(
        new OAuthError('Login error', OAuthErrorType.LoginError),
      );

      await expectOAuthError(
        OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
        OAuthErrorType.LoginError,
      );

      expect(analytics.trackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Social Login Failed',
          properties: expect.objectContaining({ used_browser_fallback: true }),
        }),
      );
    });

    it('reports the browser fallback on Social Login Auth Browser Dismissed', async () => {
      await startOAuthLifecycleTracking(AuthConnection.Google);
      recordOAuthBrowserFallback();
      rejectIdentifierLogin(
        new OAuthError('Login dismissed', OAuthErrorType.UserDismissed),
      );

      await expectOAuthError(
        OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
        OAuthErrorType.UserDismissed,
      );

      expect(analytics.trackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Social Login Auth Browser Dismissed',
          properties: expect.objectContaining({ used_browser_fallback: true }),
        }),
      );
    });
  });

  it('traces OnboardingOAuthProviderLoginError when login throws a non-user-action error', async () => {
    rejectIdentifierLogin(
      new OAuthError('Login error', OAuthErrorType.LoginError),
    );

    await expectOAuthError(
      OAuthLoginService.handleOAuthLogin(mockCreateLoginHandler(), false),
      OAuthErrorType.LoginError,
    );

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthProviderLoginError,
        op: TraceOperation.OnboardingError,
        tags: { errorMessage: 'Login error - Login error' },
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingOAuthProviderLoginError,
      }),
    );
  });

  describe('acmSignOut on Android Google login', () => {
    const originalPlatform = Platform.OS;

    beforeEach(() => {
      mockAuthenticate.mockImplementation(() => ({
        nodeAuthTokens: [],
        isNewUser: true,
      }));
    });

    afterEach(() => {
      Platform.OS = originalPlatform;
      (acmSignOut as jest.Mock).mockClear();
    });

    it('calls acmSignOut after successful Google login on Android', async () => {
      Platform.OS = 'android';
      const loginHandler = mockCreateLoginHandler();

      await OAuthLoginService.handleOAuthLogin(loginHandler, false);

      expect(acmSignOut).toHaveBeenCalledTimes(1);
    });

    it('does not call acmSignOut on iOS Google login', async () => {
      Platform.OS = 'ios';
      const loginHandler = mockCreateLoginHandler();

      await OAuthLoginService.handleOAuthLogin(loginHandler, false);

      expect(acmSignOut).not.toHaveBeenCalled();
    });

    it('does not call acmSignOut for Apple login on Android', async () => {
      Platform.OS = 'android';
      const loginHandler = {
        ...mockCreateLoginHandler(),
        authConnection: AuthConnection.Apple,
      };

      await OAuthLoginService.handleOAuthLogin(loginHandler, false);

      expect(acmSignOut).not.toHaveBeenCalled();
    });

    it('calls acmSignOut even when provider login fails on Android', async () => {
      Platform.OS = 'android';
      rejectIdentifierLogin(
        new OAuthError('User cancelled', OAuthErrorType.UserCancelled),
      );
      const loginHandler = mockCreateLoginHandler();

      await expect(
        OAuthLoginService.handleOAuthLogin(loginHandler, false),
      ).rejects.toThrow();

      expect(acmSignOut).toHaveBeenCalledTimes(1);
    });

    it('handles acmSignOut failure gracefully', async () => {
      Platform.OS = 'android';
      (acmSignOut as jest.Mock).mockRejectedValueOnce(
        new Error('signOut failed'),
      );
      const loginHandler = mockCreateLoginHandler();

      const result = await OAuthLoginService.handleOAuthLogin(
        loginHandler,
        false,
      );

      expect(result).toBeDefined();
      expect(result.type).toBe('success');
      expect(acmSignOut).toHaveBeenCalledTimes(1);
    });
  });

  it('resets local OAuth state when OAuth state is reset', () => {
    OAuthLoginService.localState = {
      ...OAuthLoginService.localState,
      loginInProgress: true,
      oauthLoginSuccess: true,
      oauthLoginError: 'previous error',
    };

    OAuthLoginService.resetOauthState();

    expect(OAuthLoginService.localState.loginInProgress).toBe(false);
    expect(OAuthLoginService.localState.oauthLoginSuccess).toBe(false);
    expect(OAuthLoginService.localState.oauthLoginError).toBeNull();
  });

  describe('E2E_MOCK_OAUTH mode', () => {
    let fetchSpy: jest.SpiedFunction<typeof fetch>;

    const qaMockTokenEnvelope = () => ({
      success: true,
      data: {
        tokens: {
          jwt_token: MOCK_JWT_TOKEN,
          access_token: 'mock-access-token',
          metadata_access_token: 'mock-metadata-access-token',
          refresh_token: 'mock-refresh-token',
          revoke_token: 'mock-revoke-token',
          indexes: [1, 2, 3],
          endpoints: { endpoint1: 'value1' },
        },
      },
    });

    beforeEach(() => {
      mockIsE2EMockOAuth.mockReturnValue(true);
      mockGetE2EByoaAuthSecret.mockReturnValue('test-byoa-secret');
      fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(qaMockTokenEnvelope()),
      } as Response);
    });

    afterEach(() => {
      fetchSpy.mockRestore();
      mockIsE2EMockOAuth.mockReturnValue(false);
      mockGetE2EByoaAuthSecret.mockReturnValue(undefined);
      delete process.env.E2E_MOCK_OAUTH_EMAIL;
    });

    it('exchanges QA mock tokens, calls seedless authenticate, and dispatches seedless onboarding', async () => {
      const loginHandler = mockCreateLoginHandler();

      const result = await OAuthLoginService.handleOAuthLogin(
        loginHandler,
        false,
      );

      expect(result.type).toBe('success');
      expect(result.existingUser).toBe(false);
      expect(result.accountName).toBe('swnam909@gmail.com');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://auth-service.uat-api.cx.metamask.io/api/v1/qa/mock/oauth/token',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'byoa-auth-secret': 'test-byoa-secret',
          },
        }),
      );
      const body = JSON.parse(
        (fetchSpy.mock.calls[0][1] as RequestInit).body as string,
      );
      expect(body).toMatchObject({
        client_id: 'e2e-mock-google-client-id',
        login_provider: AuthConnection.Google,
        access_type: 'offline',
      });
      expect(body.email_id).toMatch(/^[a-f0-9]+\d+\+e2e@web3auth\.io$/);
      expect(mockAuthenticate).toHaveBeenCalledTimes(1);
      expect(mockLoginHandlerResponse).toHaveBeenCalledTimes(1);
      expect(mockGetAuthTokens).not.toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith({
        type: SET_SEEDLESS_ONBOARDING,
        clientId: 'e2e-mock-google-client-id',
        authConnection: AuthConnection.Google,
      });
    });

    it('uses E2E_MOCK_OAUTH_EMAIL for email_id when set', async () => {
      process.env.E2E_MOCK_OAUTH_EMAIL = 'custom+e2e@web3auth.io';
      const loginHandler = mockCreateLoginHandler();

      await OAuthLoginService.handleOAuthLogin(loginHandler, false);

      const body = JSON.parse(
        (fetchSpy.mock.calls[0][1] as RequestInit).body as string,
      );
      expect(body.email_id).toBe('custom+e2e@web3auth.io');
    });

    it('rejects when QA mock token response is non-OK', async () => {
      fetchSpy.mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: () => Promise.resolve({}),
      } as Response);
      const loginHandler = mockCreateLoginHandler();

      await expectOAuthError(
        OAuthLoginService.handleOAuthLogin(loginHandler, false),
        OAuthErrorType.LoginError,
      );

      expect(mockAuthenticate).not.toHaveBeenCalled();
    });

    it('rejects when QA mock response omits refresh_token (seedless authenticate requires it)', async () => {
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              tokens: {
                jwt_token: MOCK_JWT_TOKEN,
                access_token: 'mock-access-token',
                metadata_access_token: 'mock-metadata-access-token',
              },
            },
          }),
      } as Response);
      const loginHandler = mockCreateLoginHandler();

      await expectOAuthError(
        OAuthLoginService.handleOAuthLogin(loginHandler, false),
        OAuthErrorType.LoginError,
      );

      expect(mockAuthenticate).not.toHaveBeenCalled();
    });

    it('calls provider login for email but skips getAuthTokens, and calls seedless authenticate', async () => {
      const loginHandler = mockCreateLoginHandler();

      await OAuthLoginService.handleOAuthLogin(loginHandler, false);

      expect(mockLoginHandlerResponse).toHaveBeenCalledTimes(1);
      expect(mockGetAuthTokens).not.toHaveBeenCalled();
      expect(mockAuthenticate).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith({
        type: SET_SEEDLESS_ONBOARDING,
        clientId: 'e2e-mock-google-client-id',
        authConnection: AuthConnection.Google,
      });
    });
  });
});

describe('updateMarketingOptInStatus', () => {
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;
  const mockGetAccessToken = Engine.context.SeedlessOnboardingController
    .getAccessToken as jest.Mock;
  const mockRefreshAuthTokens = Engine.context.SeedlessOnboardingController
    .refreshAuthTokens as jest.Mock;

  beforeEach(() => {
    global.fetch = mockFetch;
    mockFetch.mockClear();
    mockGetAccessToken.mockClear();
    mockRefreshAuthTokens.mockClear();
    mockGetAccessToken.mockImplementation(
      async () => Engine.context.SeedlessOnboardingController.state.accessToken,
    );
    // Reset the Engine state to default
    Engine.context.SeedlessOnboardingController.state = {
      accessToken: undefined,
      socialBackupsMetadata: [],
      isSeedlessOnboardingUserAuthenticated: false,
      migrationVersion: 0,
    };
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should successfully update marketing opt-in status to true', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
    });

    // Act
    await OAuthLoginService.updateMarketingOptInStatus(true);

    // Assert
    expect(mockFetch).toHaveBeenCalledWith(
      'https://auth.example.com/api/v1/oauth/marketing_opt_in_status',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockAccessToken}`,
        },
        body: JSON.stringify({ opt_in_status: true }),
      },
    );
    expect(mockGetAccessToken).toHaveBeenCalled();
    expect(mockRefreshAuthTokens).not.toHaveBeenCalled();
  });

  it('should successfully update marketing opt-in status to false', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
    });

    // Act
    await OAuthLoginService.updateMarketingOptInStatus(false);

    // Assert
    expect(mockFetch).toHaveBeenCalledWith(
      'https://auth.example.com/api/v1/oauth/marketing_opt_in_status',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockAccessToken}`,
        },
        body: JSON.stringify({ opt_in_status: false }),
      },
    );
  });

  it('should throw error when no access token is available', async () => {
    // Arrange
    Engine.context.SeedlessOnboardingController.state.accessToken = undefined;

    // Act & Assert
    await expect(
      OAuthLoginService.updateMarketingOptInStatus(true),
    ).rejects.toThrow('No access token found. User must be authenticated.');

    expect(mockGetAccessToken).toHaveBeenCalled();
    expect(mockRefreshAuthTokens).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('should throw error when access token is null', async () => {
    // Arrange
    Engine.context.SeedlessOnboardingController.state.accessToken = undefined;

    // Act & Assert
    await expect(
      OAuthLoginService.updateMarketingOptInStatus(true),
    ).rejects.toThrow('No access token found. User must be authenticated.');

    expect(mockGetAccessToken).toHaveBeenCalled();
    expect(mockRefreshAuthTokens).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('should throw error when API request fails with 400 status', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: jest.fn().mockResolvedValue({ message: 'Invalid request' }),
    });

    // Act & Assert
    await expect(
      OAuthLoginService.updateMarketingOptInStatus(true),
    ).rejects.toThrow(
      'Failed to update marketing opt-in status: 400 - Invalid request',
    );
  });

  it('should throw error when API request fails with 401 status', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: jest.fn().mockResolvedValue({ message: 'Token expired' }),
    });

    // Act & Assert
    await expect(
      OAuthLoginService.updateMarketingOptInStatus(false),
    ).rejects.toThrow(
      'Failed to update marketing opt-in status: 401 - Token expired',
    );

    expect(mockGetAccessToken).toHaveBeenCalledTimes(1);
    expect(mockRefreshAuthTokens).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('should throw error when API request fails with 500 status', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: jest.fn().mockResolvedValue({ message: 'Server error' }),
    });

    // Act & Assert
    await expect(
      OAuthLoginService.updateMarketingOptInStatus(true),
    ).rejects.toThrow(
      'Failed to update marketing opt-in status: 500 - Server error',
    );
  });

  it('should handle API error without JSON response', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: jest.fn().mockRejectedValue(new Error('Invalid JSON')),
    });

    // Act & Assert
    await expect(
      OAuthLoginService.updateMarketingOptInStatus(true),
    ).rejects.toThrow(
      'Failed to update marketing opt-in status: 500 - Internal Server Error',
    );
  });

  it('should handle API error with empty JSON response', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 422,
      statusText: 'Unprocessable Entity',
      json: jest.fn().mockResolvedValue({}),
    });

    // Act & Assert
    await expect(
      OAuthLoginService.updateMarketingOptInStatus(false),
    ).rejects.toThrow(
      'Failed to update marketing opt-in status: 422 - Unprocessable Entity',
    );
  });

  it('should handle network error during fetch', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    // Act & Assert
    await expect(
      OAuthLoginService.updateMarketingOptInStatus(true),
    ).rejects.toThrow('Network error');
  });

  it('should use correct URL and headers for the API request', async () => {
    // Arrange
    const mockAccessToken = 'test-token-123';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
    });

    // Act
    await OAuthLoginService.updateMarketingOptInStatus(true);

    // Assert
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];

    expect(url).toBe(
      'https://auth.example.com/api/v1/oauth/marketing_opt_in_status',
    );
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer test-token-123',
    });
    expect(options.body).toBe(JSON.stringify({ opt_in_status: true }));
  });

  it('should handle multiple consecutive calls correctly', async () => {
    // Arrange
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    mockFetch
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: true, status: 200 });

    // Act
    await OAuthLoginService.updateMarketingOptInStatus(true);
    await OAuthLoginService.updateMarketingOptInStatus(false);
    await OAuthLoginService.updateMarketingOptInStatus(true);

    // Assert
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({ opt_in_status: true }),
      }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({ opt_in_status: false }),
      }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      3,
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({ opt_in_status: true }),
      }),
    );
  });
});

describe('getMarketingOptInStatus', () => {
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;
  const mockGetAccessToken = Engine.context.SeedlessOnboardingController
    .getAccessToken as jest.Mock;
  const mockRefreshAuthTokens = Engine.context.SeedlessOnboardingController
    .refreshAuthTokens as jest.Mock;

  beforeEach(() => {
    global.fetch = mockFetch;
    mockFetch.mockClear();
    mockGetAccessToken.mockClear();
    mockRefreshAuthTokens.mockClear();
    mockGetAccessToken.mockImplementation(
      async () => Engine.context.SeedlessOnboardingController.state.accessToken,
    );
    Engine.context.SeedlessOnboardingController.state = {
      accessToken: undefined,
      socialBackupsMetadata: [],
      isSeedlessOnboardingUserAuthenticated: false,
      migrationVersion: 0,
    };
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should successfully get marketing opt-in status when user is opted in', async () => {
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    const mockResponse = {
      is_opt_in: true,
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(mockResponse),
    });

    const result = await OAuthLoginService.getMarketingOptInStatus();

    expect(mockFetch).toHaveBeenCalledWith(
      'https://auth.example.com/api/v1/oauth/marketing_opt_in_status',
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockAccessToken}`,
        },
      },
    );
    expect(result).toEqual(mockResponse);
    expect(mockGetAccessToken).toHaveBeenCalled();
    expect(mockRefreshAuthTokens).not.toHaveBeenCalled();
  });

  it('should successfully get marketing opt-in status when user is not opted in', async () => {
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    const mockResponse = {
      is_opt_in: false,
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(mockResponse),
    });

    const result = await OAuthLoginService.getMarketingOptInStatus();

    expect(mockFetch).toHaveBeenCalledWith(
      'https://auth.example.com/api/v1/oauth/marketing_opt_in_status',
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockAccessToken}`,
        },
      },
    );
    expect(result).toEqual(mockResponse);
  });

  it('should throw error when no access token is available', async () => {
    Engine.context.SeedlessOnboardingController.state.accessToken = undefined;

    await expect(OAuthLoginService.getMarketingOptInStatus()).rejects.toThrow(
      'No access token found. User must be authenticated.',
    );

    expect(mockGetAccessToken).toHaveBeenCalled();
    expect(mockRefreshAuthTokens).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('should throw error when access token is null', async () => {
    Engine.context.SeedlessOnboardingController.state.accessToken = undefined;

    await expect(OAuthLoginService.getMarketingOptInStatus()).rejects.toThrow(
      'No access token found. User must be authenticated.',
    );

    expect(mockGetAccessToken).toHaveBeenCalled();
    expect(mockRefreshAuthTokens).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('should use correct URL and headers for the API request', async () => {
    const mockAccessToken = 'test-token-123';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    const mockResponse = {
      is_opt_in: true,
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(mockResponse),
    });

    const result = await OAuthLoginService.getMarketingOptInStatus();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];

    expect(url).toBe(
      'https://auth.example.com/api/v1/oauth/marketing_opt_in_status',
    );
    expect(options.method).toBe('GET');
    expect(options.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer test-token-123',
    });
    expect(result).toEqual(mockResponse);
  });

  it('should handle multiple consecutive calls correctly', async () => {
    const mockAccessToken = 'mock-access-token';
    Engine.context.SeedlessOnboardingController.state.accessToken =
      mockAccessToken;

    const mockResponse1 = { is_opt_in: true };
    const mockResponse2 = { is_opt_in: false };
    const mockResponse3 = { is_opt_in: true };

    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(mockResponse1),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(mockResponse2),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(mockResponse3),
      });

    const result1 = await OAuthLoginService.getMarketingOptInStatus();
    const result2 = await OAuthLoginService.getMarketingOptInStatus();
    const result3 = await OAuthLoginService.getMarketingOptInStatus();

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(result1).toEqual(mockResponse1);
    expect(result2).toEqual(mockResponse2);
    expect(result3).toEqual(mockResponse3);
  });
});
