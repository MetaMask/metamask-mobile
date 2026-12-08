import { openAuthSessionAsync } from 'expo-web-browser';
import { AppState, Linking } from 'react-native';
import {
  Env as ProfileSyncEnv,
  getEnvUrls,
  getOidcClientId,
  Platform as ProfileSyncPlatform,
} from '@metamask/profile-sync-controller/sdk';
import {
  AuthConnection,
  AuthRequestParams,
  AuthResponse,
  HandleFlowParams,
  LoginHandlerCodeResult,
  OAuthLoginUserInfo,
} from '../../OAuthInterface';
import {
  BaseHandlerOptions,
  BaseLoginHandler,
  getAuthTokens as requestAuthTokens,
} from '../baseHandler';
import { isRetryableError, retryWithDelay } from '../utils';
import { OAuthError, OAuthErrorType } from '../../error';
import Device from '../../../../util/device';

const TELEGRAM_AUTH_SERVER_INITIATE_PATH = '/api/v2/telegram/login/initiate';
const TELEGRAM_AUTH_SERVER_VERIFY_PATH = '/api/v2/telegram/login/verify';
const TELEGRAM_MINT_PATH = 'api/v1/oauth/mint';
const REDIRECT_LINKING_FALLBACK_TIMEOUT_MS = 1500;
const VERIFY_APP_ACTIVE_TIMEOUT_MS = 5000;
const VERIFY_AFTER_APP_ACTIVE_DELAY_MS = 500;
const VERIFY_NETWORK_RETRY_DELAY_MS = 500;

const waitForRedirectUrl = (
  redirectUrlPromise: Promise<string>,
  timeoutMs: number,
) =>
  new Promise<string | undefined>((resolve) => {
    const timeout = setTimeout(() => resolve(undefined), timeoutMs);

    redirectUrlPromise.then(
      (url) => {
        clearTimeout(timeout);
        resolve(url);
      },
      () => {
        clearTimeout(timeout);
        resolve(undefined);
      },
    );
  });

const wait = (timeoutMs: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));

const isNetworkRequestError = (error: unknown) =>
  error instanceof Error && error.message.includes('Network request failed');

const waitForActiveAppState = async () => {
  if (AppState.currentState === 'active') {
    return;
  }

  await new Promise<void>((resolve) => {
    let didResolve = false;
    const subscriptionRef: {
      current?: ReturnType<typeof AppState.addEventListener>;
    } = {};

    const finish = () => {
      if (didResolve) {
        return;
      }

      didResolve = true;
      subscriptionRef.current?.remove();
      resolve();
    };

    const timeout = setTimeout(() => finish(), VERIFY_APP_ACTIVE_TIMEOUT_MS);

    subscriptionRef.current = AppState.addEventListener(
      'change',
      (nextState) => {
        if (nextState === 'active') {
          clearTimeout(timeout);
          finish();
        }
      },
    );
  });
};

export interface TelegramLoginHandlerParams extends BaseHandlerOptions {
  appRedirectUri: string;
  profileSyncEnv: ProfileSyncEnv;
}

interface TelegramVerifyResponse {
  expires_in: number;
  profile: {
    created_at: string;
    identifier_id: string;
    identifier_type: string;
    profile_id: string;
  };
  /**
   * Auth-server JWT used as the Hydra jwt-bearer assertion
   * (`iss` = authentication.*.cx.metamask.io). Not Telegram's ID token.
   */
  token: string;
  /**
   * Raw Telegram OIDC ID token (`iss` = oauth.telegram.org), including the
   * initiate `nonce` when one was sent. Used by MFA recovery as
   * `provider_id_token`.
   */
  id_token?: string;
}

interface TelegramVerifyTokenPayload {
  idp_sub?: string;
  sub?: string;
}

interface TelegramHydraTokenResponse {
  access_token: string;
  expires_in: number;
  scope: string;
  token_type: string;
}

export class TelegramLoginHandler extends BaseLoginHandler {
  readonly #scope = ['openid'];
  protected clientId: string;
  protected redirectUri: string;
  readonly #profileSyncEnv: ProfileSyncEnv;

  get authConnection() {
    return AuthConnection.Telegram;
  }

  get scope() {
    return this.#scope;
  }

  get authServerPath() {
    return TELEGRAM_MINT_PATH;
  }

  constructor(params: TelegramLoginHandlerParams) {
    super(params);
    this.clientId = params.clientId;
    this.redirectUri = params.appRedirectUri;
    this.#profileSyncEnv = params.profileSyncEnv;
  }

  #getProfileSyncUrls() {
    return getEnvUrls(this.#profileSyncEnv);
  }

  #getAuthenticationServerUrl() {
    return this.#getProfileSyncUrls().authApiUrl;
  }

  #getHydraTokenUrl() {
    return `${this.#getProfileSyncUrls().oidcApiUrl}/oauth2/token`;
  }

  #getHydraClientId() {
    return getOidcClientId(this.#profileSyncEnv, ProfileSyncPlatform.MOBILE);
  }

  /**
   * Opens the Telegram login flow via a Chrome Custom Tab / Safari View Controller.
   *
   * The backend-mediated flow:
   * 1. Browser opens GET /api/v2/telegram/login/initiate?code_challenge=<...>&app_redirect_uri=<...>
   * 2. Backend 302s to Telegram, user authenticates
   * 3. Backend exchanges Telegram code and stores the result under a one-time code
   * 4. Backend 302s to app_redirect_uri?state=<state>&code=<one-time code>
   * 5. App intercepts deep link — promptAsync resolves with success, and the one-time code is read from the redirect URL
   *
   * When a nonce is passed (MFA recovery), it is sent as the OIDC `nonce` so the
   * Telegram ID token is bound to the recovery proof key. CSRF `state` is always
   * the handler's random nonce.
   *
   * @param nonce - Optional OIDC nonce to bind into the Telegram ID token.
   * @returns LoginHandlerCodeResult with codeVerifier for the verify step
   */
  async login(nonce?: string): Promise<LoginHandlerCodeResult> {
    const { codeVerifier, challenge } = this.generateCodeVerifierChallenge();
    const initiateUrl = new URL(
      `${this.#getAuthenticationServerUrl()}${TELEGRAM_AUTH_SERVER_INITIATE_PATH}`,
    );

    initiateUrl.searchParams.set('state', this.nonce);
    initiateUrl.searchParams.set('app_redirect_uri', this.redirectUri);
    initiateUrl.searchParams.set('code_challenge', challenge);
    if (nonce) {
      initiateUrl.searchParams.set('nonce', nonce);
    }

    const redirectUrl = await this.loginWithAuthSession(initiateUrl.toString());
    const loginCode = this.#getLoginCode(redirectUrl);

    return {
      authConnection: this.authConnection,
      code: challenge,
      clientId: this.clientId,
      redirectUri: this.redirectUri,
      codeVerifier,
      ...(loginCode ? { loginCode } : {}),
    };
  }

  /**
   * Reads the one-time `code` from the redirect URL. Returns undefined
   * when it is absent or the URL cannot be parsed.
   *
   * @param redirectUrl - The URL the auth session redirected to.
   */
  #getLoginCode(redirectUrl: string): string | undefined {
    try {
      return new URL(redirectUrl).searchParams.get('code') ?? undefined;
    } catch {
      return undefined;
    }
  }

  async loginWithAuthSession(authorizationUrl: string): Promise<string> {
    let removeRedirectListener: (() => void) | undefined;
    const redirectUrlPromise = new Promise<string>((resolve) => {
      const subscription = Linking.addEventListener('url', ({ url }) => {
        const matchesRedirectUri = url.startsWith(this.redirectUri);

        if (matchesRedirectUri) {
          resolve(url);
        }
      });

      removeRedirectListener = () => subscription.remove();
    });

    try {
      const authSessionOptions = {
        createTask: false,
        preferUniversalLinks: true,
      };

      const result = await openAuthSessionAsync(
        authorizationUrl,
        this.redirectUri,
        authSessionOptions,
      );

      if (result.type === 'success') {
        return result.url;
      }

      const linkingRedirectUrl = await waitForRedirectUrl(
        redirectUrlPromise,
        REDIRECT_LINKING_FALLBACK_TIMEOUT_MS,
      );

      if (linkingRedirectUrl) {
        return linkingRedirectUrl;
      }

      const initialUrl = await Linking.getInitialURL();

      if (initialUrl?.startsWith(this.redirectUri)) {
        return initialUrl;
      }

      // Temporary workaround for Android 16 Safer Intents which prevents Chrome from handling custom scheme URLs directly
      // Currently Telegram login flow is not using params in the redirect url
      if (Device.isAndroid()) {
        return this.redirectUri;
      }

      if (result.type === 'cancel') {
        throw new OAuthError(
          'TelegramLoginHandler: User cancelled the login process',
          OAuthErrorType.UserCancelled,
        );
      }

      if (result.type === 'dismiss') {
        throw new OAuthError(
          'TelegramLoginHandler: User dismissed the login process',
          OAuthErrorType.UserDismissed,
        );
      }

      throw new OAuthError(
        'TelegramLoginHandler: Unknown error',
        OAuthErrorType.TelegramLoginError,
      );
    } finally {
      removeRedirectListener?.();
    }
  }

  /**
   * Exchanges the PKCE code_verifier and the one-time code for the Telegram OIDC token via the verify endpoint,
   * exchanges that token through Hydra's JWT bearer grant,
   * then mints the standard auth-service token set used by seedless onboarding.
   *
   * Verify also returns Telegram's raw `id_token` (separate from auth-server
   * `token`). That value is exposed as `provider_id_token` for MFA recovery
   * without changing the Hydra mint path for normal login.
   *
   * The backend recomputes sha256(code_verifier) == code_challenge, consumes
   * the stored one-time login record, and returns the full auth response.
   * This is single-use and expires 5 minutes after the callback redirect.
   */
  async getAuthTokens(
    params: HandleFlowParams,
    w3aTokenServiceUrl: string,
  ): Promise<AuthResponse> {
    if (!('codeVerifier' in params) || !params.codeVerifier) {
      throw new OAuthError(
        'TelegramLoginHandler: Missing code_verifier',
        OAuthErrorType.InvalidGetAuthTokenParams,
      );
    }

    const loginCode =
      'loginCode' in params && params.loginCode ? params.loginCode : undefined;
    const verifyUrl = `${this.#getAuthenticationServerUrl()}${TELEGRAM_AUTH_SERVER_VERIFY_PATH}`;

    await waitForActiveAppState();
    await wait(VERIFY_AFTER_APP_ACTIVE_DELAY_MS);

    const requestVerify = () =>
      fetch(verifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code_verifier: params.codeVerifier,
          ...(loginCode ? { code: loginCode } : {}),
        }),
      });

    let verifyResponse: Response;
    try {
      verifyResponse = await requestVerify();
    } catch (error) {
      if (!isNetworkRequestError(error)) {
        throw error;
      }

      await wait(VERIFY_NETWORK_RETRY_DELAY_MS);
      verifyResponse = await requestVerify();
    }

    if (!verifyResponse.ok) {
      const errorText = await verifyResponse.text();
      throw new OAuthError(
        `Telegram verify failed with status ${verifyResponse.status}: ${errorText}`,
        OAuthErrorType.AuthServerError,
      );
    }

    const verifyData = (await verifyResponse.json()) as TelegramVerifyResponse;

    if (!verifyData.token) {
      throw new OAuthError(
        'Telegram verify response did not include a token',
        OAuthErrorType.LoginError,
      );
    }

    const verifyTokenPayload = JSON.parse(
      this.decodeIdToken(verifyData.token),
    ) as TelegramVerifyTokenPayload;

    const hydraFormBody = new URLSearchParams();
    hydraFormBody.append(
      'grant_type',
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    );
    hydraFormBody.append('client_id', this.#getHydraClientId());
    hydraFormBody.append('assertion', verifyData.token);

    const hydraTokenUrl = this.#getHydraTokenUrl();

    const hydraResponse = await fetch(hydraTokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: hydraFormBody.toString(),
    });

    if (!hydraResponse.ok) {
      const errorText = await hydraResponse.text();
      throw new OAuthError(
        `Telegram hydra token exchange failed with status ${hydraResponse.status}: ${errorText}`,
        OAuthErrorType.AuthServerError,
      );
    }

    const hydraData =
      (await hydraResponse.json()) as TelegramHydraTokenResponse;

    if (!hydraData.access_token) {
      throw new OAuthError(
        'Telegram hydra token exchange did not include access_token',
        OAuthErrorType.LoginError,
      );
    }

    const mintResponse = await retryWithDelay(
      () =>
        requestAuthTokens(
          {
            id_token: hydraData.access_token,
          },
          this.authServerPath,
          w3aTokenServiceUrl,
        ),
      {
        maxRetries: 3,
        baseDelayMs: 500,
        maxDelayMs: 5000,
        jitterFactor: 0.25,
        shouldRetry: isRetryableError,
      },
    );

    mintResponse.account_name = verifyTokenPayload.idp_sub
      ? `Telegram ${verifyTokenPayload.idp_sub}`
      : 'Telegram account';
    // Auth-server `token` is the Hydra assertion — not Telegram's ID token.
    // MFA recovery needs verify's separate Telegram `id_token`.
    const providerIdToken = verifyData.id_token?.trim();
    if (providerIdToken) {
      mintResponse.provider_id_token = providerIdToken;
    }

    return mintResponse;
  }

  getUserInfo(authResponse: AuthResponse): OAuthLoginUserInfo {
    const userInfo = super.getUserInfo(authResponse);

    return {
      userId: userInfo.userId,
      accountName:
        authResponse.account_name ??
        (userInfo.userId ? `Telegram ${userInfo.userId}` : 'Telegram account'),
    };
  }

  getAuthTokenRequestData(params: HandleFlowParams): AuthRequestParams {
    if (!('code' in params)) {
      throw new OAuthError(
        'TelegramLoginHandler: Invalid params',
        OAuthErrorType.InvalidGetAuthTokenParams,
      );
    }

    const { code, clientId, codeVerifier, web3AuthNetwork, redirectUri } =
      params;
    return {
      client_id: clientId,
      code,
      login_provider: this.authConnection,
      network: web3AuthNetwork,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
    };
  }
}
