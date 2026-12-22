import { Platform } from 'react-native';
import { bytesToHex, stringToBytes } from '@metamask/byte-utils';
import { sha256 } from '@noble/hashes/sha2';
import type { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import {
  AuthConnection,
  type AuthResponse,
} from '../../../../OAuthService/OAuthInterface';
import { createLoginHandler } from '../../../../OAuthService/OAuthLoginHandlers';
import {
  AuthConnectionConfig,
  AuthServerUrl,
  web3AuthNetwork,
} from '../../../../OAuthService/OAuthLoginHandlers/constants';
import {
  decodeJwtPayload,
  getAuthConnectionIdFromClientId,
  toBase64UrlSafe,
} from '../../../../OAuthService/OAuthLoginHandlers/utils';
import { OAuthError, OAuthErrorType } from '../../../../OAuthService/error';
import { getIdentifierLoginParentTraceContext } from '../../../../OAuthService/identifierLoginTraceContext';
import { recordOAuthBrowserFallback } from '../../../../OAuthService/oauthLifecycleTracking';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../../util/trace';
import {
  EMPTY_SOCIAL_LOGIN_RESULT_MARKER,
  markIdentifierLoginErrorCategory,
  markUnexpectedEmptySocialLoginResult,
  shouldAttemptAndroidGoogleBrowserFallback,
} from '../../../../OAuthService/socialLoginAnalytics';
import { fromByteArray } from 'react-native-quick-base64';
import ReduxService from '../../../../redux';
import { keyBoundDigest } from './key-bound-digest';
import {
  getSocialAuthConnection,
  getSocialIdentifierIssuer,
} from './social-issuers';
import { selectTelegramLoginEnabled } from '../../../../../selectors/featureFlagController/seedlessTelegramLogin';
import type {
  Identifier,
  KeyBoundIdentifierLogin,
  KeyBoundIdentifierToken,
  KeyBoundIdentifierTokenRequest,
  RecoveryIdentifierAuthProvider,
  SeedlessAuthData,
} from '@metamask/mfa-recovery-controller';

/**
 * Builds the social recovery identifier for a login connection. `value` is
 * empty because the provider subject is only known from the ID token, which
 * {@link SocialIdentifierAuthProvider} reads after login.
 */
export function createSocialIdentifier(
  authConnection: AuthConnection,
): Identifier {
  const issuer = getSocialIdentifierIssuer(authConnection);
  if (!issuer) {
    throw new Error(
      `MFA recovery: unsupported auth connection ${authConnection}`,
    );
  }
  return {
    // Core registers key-bound OIDC as `social`, not the legacy `oidc`.
    type: 'social',
    namespace: issuer,
    value: '',
    verifier: null,
  };
}

export type LoginWithNonceAndSeedlessAuth = (params: {
  authConnection: AuthConnection;
  nonce: string;
}) => Promise<{
  providerIdToken: string;
  seedlessAuthData: SeedlessAuthData;
}>;

interface SocialIdentifierAuthProviderOptions {
  /**
   * Override for tests. Production uses
   * {@link loginWithNonceAndSeedlessAuthViaHandlers}.
   */
  loginWithNonceAndSeedlessAuth?: LoginWithNonceAndSeedlessAuth;
}

const parseJwtClaims = (jwt: string): Record<string, unknown> => {
  if (!jwt.split('.')[1]) {
    throw new Error('MFA recovery: provider returned a malformed ID token');
  }
  return JSON.parse(decodeJwtPayload(jwt)) as Record<string, unknown>;
};

const trimTrailingSlash = (value: string) => value.replace(/\/$/u, '');

const requireAuthServerField = (
  value: string | undefined,
  name: string,
): string => {
  if (!value) {
    throw new OAuthError(
      `MFA recovery: auth server did not return ${name}`,
      OAuthErrorType.LoginError,
    );
  }
  return value;
};

const buildSeedlessAuthData = (
  authConnection: AuthConnection,
  authResponse: AuthResponse,
  userId: string,
  clientId: string,
  socialLoginEmail?: string,
): SeedlessAuthData => {
  const config = getAuthConnectionIdFromClientId({
    clientId,
    authConnection,
    authConnectionConfig: AuthConnectionConfig,
  });
  if (!userId) {
    throw new OAuthError(
      'MFA recovery: auth server response missing user id',
      OAuthErrorType.LoginError,
    );
  }

  // Match OAuthService.handleSeedlessAuthenticate — every token is required.
  return {
    idTokens: [requireAuthServerField(authResponse.id_token, 'id_token')],
    accessToken: requireAuthServerField(
      authResponse.access_token,
      'access_token',
    ),
    metadataAccessToken: requireAuthServerField(
      authResponse.metadata_access_token,
      'metadata_access_token',
    ),
    refreshToken: requireAuthServerField(
      authResponse.refresh_token,
      'refresh_token',
    ),
    revokeToken: requireAuthServerField(
      authResponse.revoke_token,
      'revoke_token',
    ),
    authConnection,
    authConnectionId: config.authConnectionId,
    ...(config.groupedAuthConnectionId
      ? { groupedAuthConnectionId: config.groupedAuthConnectionId }
      : {}),
    userId,
    ...(socialLoginEmail ? { socialLoginEmail } : {}),
  };
};

/**
 * One social login with a bound nonce that returns both the provider ID token
 * (for key-bound recovery) and seedless auth-server tokens (for password unlock).
 * Uses offline access so refresh/revoke tokens are present for seedless authenticate.
 */
export const loginWithNonceAndSeedlessAuthViaHandlers: LoginWithNonceAndSeedlessAuth =
  async ({ authConnection, nonce }) => {
    const telegramLoginEnabled =
      authConnection === AuthConnection.Telegram
        ? selectTelegramLoginEnabled(ReduxService.store.getState())
        : undefined;

    const createHandler = (useBrowserFallback: boolean) =>
      createLoginHandler(Platform.OS, authConnection, useBrowserFallback, {
        ...(telegramLoginEnabled !== undefined ? { telegramLoginEnabled } : {}),
      });

    const parentContext = getIdentifierLoginParentTraceContext();
    let handler = createHandler(false);
    let result;
    try {
      result = await handler.login(nonce);
    } catch (error) {
      // Android Google native sign-in rejects instead of using legacy Google
      // Sign-In (which drops the nonce); retry in the browser with the same nonce.
      if (!shouldAttemptAndroidGoogleBrowserFallback(error, authConnection)) {
        throw error;
      }
      // The retry replaces this error, so record it first: without this span
      // the native failure and the fact that the browser fallback ran would
      // not show up in Sentry.
      trace({
        name: TraceName.OnboardingOAuthProviderLoginError,
        op: TraceOperation.OnboardingError,
        tags: {
          errorMessage: error.message,
          errorCode: String(error.code),
          fallback: 'browser',
        },
        parentContext,
      });
      endTrace({ name: TraceName.OnboardingOAuthProviderLoginError });
      // Terminal analytics events report that this attempt used the fallback.
      recordOAuthBrowserFallback();
      handler = createHandler(true);
      result = await handler.login(nonce);
    }
    if (!result) {
      // Cancel/dismiss throws; a missing result is unexpected. LoginError so
      // analytics record Social Login Failed; WeakSet marker so Onboarding
      // can skip the error sheet without parsing the message.
      throw markIdentifierLoginErrorCategory(
        markUnexpectedEmptySocialLoginResult(
          new OAuthError(
            `MFA recovery: ${authConnection} ${EMPTY_SOCIAL_LOGIN_RESULT_MARKER}`,
            OAuthErrorType.LoginError,
          ),
        ),
        'provider_login',
      );
    }

    // From here on the provider login is done: every failure belongs to the
    // auth-token exchange or its response, whatever its error code. The span
    // covers the exchange and the checks on its response, and failures are
    // marked so analytics reports `get_auth_tokens` instead of guessing from
    // the code.
    let getAuthTokensSuccess = false;
    try {
      trace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        op: TraceOperation.OnboardingSecurityOp,
        parentContext,
      });
      const authResponse = await handler.getAuthTokens(
        { ...result, web3AuthNetwork: web3AuthNetwork as Web3AuthNetwork },
        AuthServerUrl,
      );

      const providerIdToken =
        authResponse.provider_id_token ??
        ('idToken' in result ? result.idToken : undefined);
      if (!providerIdToken) {
        throw new OAuthError(
          `MFA recovery: auth server did not return the ${authConnection} ID token`,
          OAuthErrorType.LoginError,
        );
      }

      const { userId, accountName } = handler.getUserInfo(authResponse);
      const seedlessAuthData = buildSeedlessAuthData(
        authConnection,
        authResponse,
        userId,
        handler.options.clientId,
        accountName || undefined,
      );

      getAuthTokensSuccess = true;
      return { providerIdToken, seedlessAuthData };
    } catch (error) {
      trace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokensError,
        op: TraceOperation.OnboardingError,
        tags: {
          errorMessage:
            error instanceof Error ? error.message : 'Unknown error',
        },
        parentContext,
      });
      endTrace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokensError,
      });
      throw markIdentifierLoginErrorCategory(
        error instanceof OAuthError
          ? error
          : new OAuthError(
              error instanceof Error ? error : 'Unknown error',
              OAuthErrorType.LoginError,
            ),
        'get_auth_tokens',
      );
    } finally {
      endTrace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        data: { success: getAuthTokensSuccess },
      });
    }
  };

const resolveAuthConnection = (identifier: Identifier): AuthConnection => {
  // Core IDENTIFIER_AUTH_MODES registers social OIDC as `social` (not `oidc`).
  if (identifier.type !== 'social') {
    throw new Error(
      `MFA recovery: unsupported identifier type ${identifier.type}`,
    );
  }
  const issuer = trimTrailingSlash(identifier.namespace);
  const authConnection = getSocialAuthConnection(issuer);
  if (!authConnection) {
    throw new Error(`MFA recovery: unsupported OIDC issuer ${issuer}`);
  }
  return authConnection;
};

/**
 * Candidate Apple ID-token `nonce` encodings for a caller-bound raw nonce.
 *
 * Apple always SHA-256-hashes the authorize nonce before writing the claim.
 * Some stacks (iOS ASAuthorization / auth-server) pre-hash before Apple hashes
 * again — accept both single and double hex digests. Also accept base64url of
 * the single digest bytes (seen in some OIDC Apple integrations).
 */
export const appleNonceClaimCandidates = (nonce: string): string[] => {
  const once = sha256(stringToBytes(nonce));
  const onceHex = bytesToHex(once);
  const onceHexNoPrefix = onceHex.slice(2);
  const twiceHex = bytesToHex(sha256(stringToBytes(onceHexNoPrefix)));
  const twiceHexNoPrefix = twiceHex.slice(2);
  // Pre-hash with 0x prefix (if a layer hashed the full `0x…` string).
  const twiceFromPrefixed = bytesToHex(sha256(stringToBytes(onceHex)));
  const onceBase64Url = toBase64UrlSafe(fromByteArray(once));
  return [
    onceHex,
    onceHexNoPrefix,
    twiceHex,
    twiceHexNoPrefix,
    twiceFromPrefixed,
    twiceFromPrefixed.slice(2),
    onceBase64Url,
  ];
};

/**
 * Auth-server may put the initiate client nonce in the ID-token claim as-is, or
 * as `<server-nonce>.<client-nonce>` (Telegram + Apple MFA). The key-bound value
 * Mobile sent on initiate is always the client suffix.
 */
export const matchesKeyBoundClientNonce = (
  claimNonce: string,
  clientNonce: string,
): boolean => {
  if (!clientNonce) {
    return false;
  }
  if (claimNonce === clientNonce) {
    return true;
  }
  const separator = claimNonce.lastIndexOf('.');
  // Require a non-empty server prefix: "<server-nonce>.<client-nonce>".
  return separator > 0 && claimNonce.slice(separator + 1) === clientNonce;
};

/**
 * Apple hashes the authorize/request nonce with SHA-256 before writing it into
 * the ID token `nonce` claim (expo-apple-authentication does the same). Google
 * and Telegram echo the raw nonce. Auth-server MFA may set the claim to
 * `<server-nonce>.<client-nonce>` for Telegram/Apple — accept that suffix.
 * Apple digests of the initiate client nonce remain accepted.
 *
 * Note: if Apple hashes the *full* combined authorize string and the JWT only
 * carries that digest (no plaintext `<server>.<client>`), Mobile cannot verify
 * without the server nonce. Auth-server MFA uses the plaintext combined claim.
 */
const isMatchingProviderNonce = (
  claimNonce: unknown,
  nonce: string,
  issuer: string,
): boolean => {
  if (typeof claimNonce !== 'string' || !claimNonce) {
    return false;
  }
  if (matchesKeyBoundClientNonce(claimNonce, nonce)) {
    return true;
  }
  if (getSocialAuthConnection(issuer) !== AuthConnection.Apple) {
    return false;
  }
  return appleNonceClaimCandidates(nonce).includes(claimNonce);
};

/**
 * Validates the nonce, subject presence and issuer of the provider ID token.
 * The identifier value is not read from this token: escrow enrolls the
 * auth-service subject, so the caller takes it from `seedlessAuthData.userId`.
 */
const validateProviderIdToken = (
  idToken: string,
  identifier: Identifier,
  nonce: string,
): void => {
  const issuer = trimTrailingSlash(identifier.namespace);
  const claims = parseJwtClaims(idToken);
  if (!isMatchingProviderNonce(claims.nonce, nonce, issuer)) {
    throw new Error('MFA recovery: ID token nonce does not match the request');
  }
  if (typeof claims.sub !== 'string' || !claims.sub) {
    throw new Error('MFA recovery: ID token is missing subject');
  }
  if (trimTrailingSlash(String(claims.iss)) !== issuer) {
    throw new Error('MFA recovery: ID token issuer does not match');
  }
};

const buildKeyBoundToken = (
  identifier: Identifier,
  proofPublicKey: Uint8Array,
  requestHash: string,
  notAfter: number,
  providerAssertion: string,
  identifierValue: string,
): KeyBoundIdentifierToken => ({
  identifier: {
    ...identifier,
    value: identifierValue,
  },
  proofPublicKey,
  requestHash,
  notAfter,
  providerAssertion,
});

/**
 * Proves Google, Apple, and Telegram identifiers with a provider ID token whose
 * `nonce` claim is the key-bound digest. One social login returns the key-bound
 * token plus the seedless auth-server data, so social login and recovery share
 * this provider.
 *
 * The identifier value is the auth-service subject (`seedlessAuthData.userId`),
 * the value escrow enrolls. The provider token is only the proof of login.
 */
export class SocialIdentifierAuthProvider
  implements RecoveryIdentifierAuthProvider
{
  readonly #loginWithNonceAndSeedlessAuth: LoginWithNonceAndSeedlessAuth;

  constructor({
    loginWithNonceAndSeedlessAuth = loginWithNonceAndSeedlessAuthViaHandlers,
  }: SocialIdentifierAuthProviderOptions = {}) {
    this.#loginWithNonceAndSeedlessAuth = loginWithNonceAndSeedlessAuth;
  }

  async getKeyBoundIdentifierLogin({
    identifier,
    proofPublicKey,
    requestHash,
    notAfter,
  }: KeyBoundIdentifierTokenRequest): Promise<KeyBoundIdentifierLogin> {
    const authConnection = resolveAuthConnection(identifier);

    // Currently, we only support social identifiers with an empty value; the
    // value is filled in from the auth-service subject after login.
    if (identifier.value !== '') {
      throw new Error('MFA recovery: unsupported non-empty identifier value');
    }

    const nonce = bytesToHex(
      await keyBoundDigest(proofPublicKey, requestHash, notAfter),
    );

    const { providerIdToken, seedlessAuthData } =
      await this.#loginWithNonceAndSeedlessAuth({ authConnection, nonce });

    try {
      validateProviderIdToken(providerIdToken, identifier, nonce);
    } catch (error) {
      // The login itself succeeded; the token failed the checks on it.
      throw markIdentifierLoginErrorCategory(error, 'identifier_validation');
    }

    const identifierValue = seedlessAuthData.userId;

    return {
      token: buildKeyBoundToken(
        identifier,
        proofPublicKey,
        requestHash,
        notAfter,
        providerIdToken,
        identifierValue,
      ),
      seedlessAuthData,
    };
  }
}
