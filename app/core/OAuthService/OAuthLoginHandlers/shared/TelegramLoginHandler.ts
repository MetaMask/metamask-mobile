import { AuthRequest, ResponseType } from 'expo-auth-session';
import { AppState, Linking } from 'react-native';
import branch from 'react-native-branch';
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
const TELEGRAM_AUTH_SERVER_INITIATE_PATH = '/api/v2/telegram/login/initiate';
const TELEGRAM_AUTH_SERVER_VERIFY_PATH = '/api/v2/telegram/login/verify';
const TELEGRAM_MINT_PATH = 'api/v1/oauth/mint';
const VERIFY_APP_ACTIVE_TIMEOUT_MS = 5000;
const VERIFY_AFTER_APP_ACTIVE_DELAY_MS = 500;
const VERIFY_NETWORK_RETRY_DELAY_MS = 500;
/**
 * On Android, expo-auth-session's Custom Tabs polyfill resolves `dismiss` as soon
 * as the app becomes active again, which can happen before React Native `Linking`
 * delivers the redirect deep link. This window gives the `url` event time to arrive.
 */
const REDIRECT_LINKING_FALLBACK_TIMEOUT_MS = 10000;

const wait = (timeoutMs: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));

/**
 * Resolves with the redirect URL, or `undefined` if none arrives within `timeoutMs`.
 */
const waitForRedirectUrl = async (
  redirectUrlPromise: Promise<string>,
  timeoutMs: number,
): Promise<string | undefined> => {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<undefined>((resolve) => {
    timeout = setTimeout(() => resolve(undefined), timeoutMs);
  });

  try {
    return await Promise.race([redirectUrlPromise, timedOut]);
  } finally {
    clearTimeout(timeout);
  }
};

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

    const authRequest = new AuthRequest({
      clientId: this.clientId,
      redirectUri: this.redirectUri,
      responseType: ResponseType.Code,
      usePKCE: false,
      state: this.nonce,
      extraParams: {
        app_redirect_uri: this.redirectUri,
        code_challenge: challenge,
        ...(nonce ? { nonce } : {}),
      },
    });

    const buildResult = (loginCode?: string): LoginHandlerCodeResult => ({
      authConnection: this.authConnection,
      code: challenge,
      clientId: this.clientId,
      redirectUri: this.redirectUri,
      codeVerifier,
      ...(loginCode ? { loginCode } : {}),
    });

    // Listen before prompting: the redirect deep link can arrive while the
    // auth session is still resolving, and must not be missed.
    const linkingRedirect = this.#watchForLinkingRedirect();
    let result: Awaited<ReturnType<AuthRequest['promptAsync']>>;
    try {
      result = await authRequest.promptAsync(
        {
          authorizationEndpoint: `${this.#getAuthenticationServerUrl()}${TELEGRAM_AUTH_SERVER_INITIATE_PATH}`,
        },
        { createTask: false, preferUniversalLinks: true },
      );

      if (result.type === 'dismiss') {
        const redirectUrl = await waitForRedirectUrl(
          linkingRedirect.redirectUrl,
          REDIRECT_LINKING_FALLBACK_TIMEOUT_MS,
        );
        if (redirectUrl) {
          return buildResult(this.#getLoginCode(redirectUrl));
        }
      }
    } finally {
      linkingRedirect.stop();
    }

    if (result.type === 'success') {
      return buildResult(result.params?.code ?? this.#getLoginCode(result.url));
    }

    if (result.type === 'error') {
      if (result.error) {
        throw new OAuthError(result.error.message, OAuthErrorType.LoginError);
      }
      throw new OAuthError(
        'TelegramLoginHandler: Unknown error',
        OAuthErrorType.TelegramLoginError,
      );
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

  /**
   * Subscribes to the redirect deep link for this login attempt. Only a URL on
   * the redirect URI whose `state` equals this handler's nonce is accepted, so
   * an unrelated or stale redirect cannot complete the login.
   *
   * @returns The `redirectUrl` promise (resolves with the matching URL) and `stop`,
   * which must be called once the login attempt is finished.
   */
  #watchForLinkingRedirect(): {
    redirectUrl: Promise<string>;
    stop: () => void;
  } {
    let resolveRedirect: (url: string) => void = () => undefined;
    const redirectUrl = new Promise<string>((resolve) => {
      resolveRedirect = resolve;
    });

    const handleCandidateUrl = (candidate: unknown) => {
      if (
        typeof candidate === 'string' &&
        this.#isRedirectForThisLogin(candidate)
      ) {
        resolveRedirect(candidate);
      }
    };

    // Android Chrome can rewrite the redirect to metamask://open?link_click_id=...
    // which Linking cannot match. Branch resolves the original URL into
    // ~referring_link / +non_branch_link, so check those candidates as well.
    const subscription = Linking.addEventListener('url', ({ url }) =>
      handleCandidateUrl(url),
    );

    // A replayed cached Branch event cannot match this attempt: its `state` is
    // the per-login nonce, so the state check rejects anything stale.
    const unsubscribeBranch: (() => void) | undefined = branch.subscribe({
      onOpenComplete: (opts) => {
        const params = opts.params as Record<string, unknown> | undefined;
        handleCandidateUrl(opts.uri);
        handleCandidateUrl(params?.['~referring_link']);
        handleCandidateUrl(params?.['+non_branch_link']);
      },
    });

    return {
      redirectUrl,
      stop: () => {
        subscription.remove();
        unsubscribeBranch?.();
      },
    };
  }

  #isRedirectForThisLogin(url: string): boolean {
    if (!url.startsWith(this.redirectUri)) {
      return false;
    }
    try {
      return new URL(url).searchParams.get('state') === this.nonce;
    } catch {
      return false;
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
