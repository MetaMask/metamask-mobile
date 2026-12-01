import { bytesToHex } from '@metamask/utils';
import { Platform } from 'react-native';
import type { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import type {
  Identifier,
  KeyBoundIdentifierLogin,
  KeyBoundIdentifierTokenRequest,
  RecoveryIdentifierAuthProvider,
  SeedlessAuthData,
} from '@metamask/mfa-recovery-controller';
import ReduxService from '../../../../redux';
import { selectTelegramLoginEnabled } from '../../../../../selectors/featureFlagController/seedlessTelegramLogin';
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
import { OAuthError, OAuthErrorType } from '../../../../OAuthService/error';
import { getAuthConnectionIdFromClientId } from '../../../../OAuthService/OAuthService';
import { keyBoundDigest } from './key-bound-digest';

/**
 * Maps a social identifier's OIDC issuer URL to its auth connection. A Map
 * keeps lookups to own entries only, so keys like `constructor` never match.
 */
const OIDC_ISSUER_CONNECTIONS: ReadonlyMap<string, AuthConnection> = new Map([
  ['https://accounts.google.com', AuthConnection.Google],
  ['https://appleid.apple.com', AuthConnection.Apple],
  ['https://oauth.telegram.org', AuthConnection.Telegram],
]);

const isAuthConnection = (value: unknown): value is AuthConnection =>
  (Object.values(AuthConnection) as unknown[]).includes(value);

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

/** Builds the seedless auth data the controller keeps for password unlock. */
const buildSeedlessAuthData = (
  authConnection: AuthConnection,
  authResponse: AuthResponse,
  userId: string,
  clientId: string,
  socialLoginEmail?: string,
): SeedlessAuthData => {
  if (!userId) {
    throw new OAuthError(
      'MFA recovery: auth server response missing user id',
      OAuthErrorType.LoginError,
    );
  }
  const config = getAuthConnectionIdFromClientId({
    clientId,
    authConnection,
    authConnectionConfig: AuthConnectionConfig,
  });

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

/** Resolves a social identifier's issuer to its auth connection. */
const resolveSocialAuthConnection = (
  identifier: Identifier,
): AuthConnection => {
  if (identifier.type !== 'social') {
    throw new Error(
      `MFA recovery: unsupported identifier type ${identifier.type}`,
    );
  }

  const issuer = identifier.namespace.replace(/\/$/u, '');
  const authConnection = OIDC_ISSUER_CONNECTIONS.get(issuer);

  if (!isAuthConnection(authConnection)) {
    throw new Error(`MFA recovery: unsupported OIDC issuer ${issuer}`);
  }

  return authConnection;
};

/**
 * Proves social identifiers with a provider ID token bound to the key-bound
 * nonce. The login runs through the OAuth handlers, so the escrow receives an
 * ID token whose `nonce` claim is the recovery digest.
 */
export class SocialIdentifierAuthProvider
  implements RecoveryIdentifierAuthProvider
{
  async getKeyBoundIdentifierLogin(
    params: KeyBoundIdentifierTokenRequest,
  ): Promise<KeyBoundIdentifierLogin> {
    const authConnection = resolveSocialAuthConnection(params.identifier);
    const nonce = bytesToHex(
      await keyBoundDigest(
        params.proofPublicKey,
        params.requestHash,
        params.notAfter,
      ),
    );

    // Android Google falls back to legacy Sign-In when Credential Manager has
    // no account, and that path drops the OIDC nonce. Force browser OAuth.
    const useBrowserFallback =
      Platform.OS === 'android' && authConnection === AuthConnection.Google;
    const telegramLoginEnabled =
      authConnection === AuthConnection.Telegram
        ? selectTelegramLoginEnabled(ReduxService.store.getState())
        : undefined;

    const handler = createLoginHandler(
      Platform.OS,
      authConnection,
      useBrowserFallback,
      {
        ...(telegramLoginEnabled !== undefined ? { telegramLoginEnabled } : {}),
      },
    );
    const result = await handler.login(nonce);
    if (!result) {
      throw new OAuthError(
        `MFA recovery: ${authConnection} login was cancelled`,
        OAuthErrorType.UserCancelled,
      );
    }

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

    return {
      token: {
        identifier: params.identifier,
        proofPublicKey: params.proofPublicKey,
        requestHash: params.requestHash,
        notAfter: params.notAfter,
        providerAssertion: providerIdToken,
      },
      seedlessAuthData,
    };
  }
}
