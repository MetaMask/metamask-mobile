import { Platform } from 'react-native';
import { AuthConnection } from '../OAuthInterface';
import { IosGoogleLoginHandler } from './iosHandlers/google';
import { IosAppleLoginHandler } from './iosHandlers/apple';
import { AndroidGoogleLoginHandler } from './androidHandlers/google';
import { AndroidGoogleFallbackLoginHandler } from './androidHandlers/googleFallback';
import { AndroidAppleLoginHandler } from './androidHandlers/apple';
import { TelegramLoginHandler } from './shared/TelegramLoginHandler';
import { MfaLoginHandler } from './shared/MfaLoginHandler';
import {
  w3aAuthServerUrl,
  profileSyncEnv,
  GoogleWebGID,
  GoogleRedirectUri,
  AppleWebClientId,
  AppRedirectUri,
  TelegramRedirectUri,
  web3AuthNetwork,
  getIosGoogleConfig,
  AuthConnectionConfig,
  SupportedPlatforms,
} from './constants';
import { OAuthErrorType, OAuthError } from '../error';
import { BaseLoginHandler } from './baseHandler';
import type { MfaIdentifierLoginOptions } from '../../MfaRecovery/mfaIdentifierLogin';

export interface CreateLoginHandlerOptions {
  /**
   * For {@link AuthConnection.Telegram}: when false/omitted, constructing a handler throws
   * (onboarding hides Telegram). Set true from UI via {@link selectTelegramLoginEnabled},
   * or from {@link AuthTokenHandler} for refresh/renew/revoke when the session is already
   * Telegram (independent of the onboarding feature flag).
   */
  telegramLoginEnabled?: boolean;
  /**
   * OIDC nonce to embed in the provider ID token. Honoured by native ID-token
   * handlers (iOS Apple, Android Google) and by Telegram initiate when set for
   * MFA recovery.
   */
  nonce?: string;
  /**
   * Set by the UI when the MFA recovery flag is on. The returned handler then
   * runs the whole social login through one
   * `MfaRecoveryController.authenticateIdentifier` call (see
   * {@link MfaLoginHandler}) instead of the provider's own login. Omitted for
   * the legacy provider login. Must not be set together with `nonce`.
   */
  mfaLogin?: MfaIdentifierLoginOptions;
}

const getTelegramClientId = (platform: SupportedPlatforms) => {
  const clientId =
    AuthConnectionConfig[platform][AuthConnection.Telegram].clientId;

  if (!clientId) {
    throw new Error('Missing Telegram client ID');
  }

  return clientId;
};

/**
 * This factory pattern function is used to create a login handler based on the platform and provider.
 *
 * @param platformOS - The platform of the device (ios, android)
 * @param provider - The provider of the login (Google, Apple)
 * @param fallback - Whether to use browser fallback for Google login on Android (default: false)
 * @param options - Optional behavior overrides for internal callers
 * @returns The login handler. When `options.mfaLogin` is set, the provider
 * handler is wrapped in an {@link MfaLoginHandler}.
 */
export function createLoginHandler(
  platformOS: Platform['OS'],
  provider: AuthConnection,
  fallback = false,
  options?: CreateLoginHandlerOptions,
): BaseLoginHandler {
  const providerHandler = createProviderLoginHandler(
    platformOS,
    provider,
    fallback,
    options,
  );

  return options?.mfaLogin
    ? new MfaLoginHandler(providerHandler, options.mfaLogin)
    : providerHandler;
}

/**
 * Builds the handler of the given provider for the platform.
 */
function createProviderLoginHandler(
  platformOS: Platform['OS'],
  provider: AuthConnection,
  fallback: boolean,
  options?: CreateLoginHandlerOptions,
): BaseLoginHandler {
  if (
    !w3aAuthServerUrl ||
    !GoogleWebGID ||
    !AppleWebClientId ||
    !GoogleRedirectUri
  ) {
    throw new Error('Missing environment variables');
  }
  if (provider === AuthConnection.Telegram && !options?.telegramLoginEnabled) {
    throw new OAuthError(
      'Telegram login is not available',
      OAuthErrorType.InvalidProvider,
    );
  }
  switch (platformOS) {
    case 'ios':
      switch (provider) {
        case AuthConnection.Google: {
          const { clientId, redirectUri } = getIosGoogleConfig();
          return new IosGoogleLoginHandler({
            clientId,
            redirectUri,
            authServerUrl: w3aAuthServerUrl,
            web3AuthNetwork,
            nonce: options?.nonce,
          });
        }
        case AuthConnection.Apple:
          if (!AppleWebClientId) {
            throw new Error('Missing environment variables');
          }
          return new IosAppleLoginHandler({
            clientId: AppleWebClientId,
            authServerUrl: w3aAuthServerUrl,
            web3AuthNetwork,
            nonce: options?.nonce,
          });
        case AuthConnection.Telegram:
          return new TelegramLoginHandler({
            clientId: getTelegramClientId(SupportedPlatforms.IOS),
            appRedirectUri: TelegramRedirectUri,
            authServerUrl: w3aAuthServerUrl,
            profileSyncEnv,
            web3AuthNetwork,
            nonce: options?.nonce,
          });
        default:
          throw new OAuthError(
            'Invalid provider',
            OAuthErrorType.InvalidProvider,
          );
      }
    case 'android':
      switch (provider) {
        case AuthConnection.Google:
          return fallback
            ? new AndroidGoogleFallbackLoginHandler({
                clientId: GoogleWebGID,
                redirectUri: GoogleRedirectUri,
                authServerUrl: w3aAuthServerUrl,
                web3AuthNetwork,
                nonce: options?.nonce,
              })
            : new AndroidGoogleLoginHandler({
                clientId: GoogleWebGID,
                authServerUrl: w3aAuthServerUrl,
                web3AuthNetwork,
                nonce: options?.nonce,
              });
        case AuthConnection.Apple:
          if (!AppleWebClientId) {
            throw new Error('Missing environment variables');
          }
          return new AndroidAppleLoginHandler({
            clientId: AppleWebClientId,
            appRedirectUri: GoogleRedirectUri,
            authServerUrl: w3aAuthServerUrl,
            web3AuthNetwork,
            nonce: options?.nonce,
          });
        case AuthConnection.Telegram:
          return new TelegramLoginHandler({
            clientId: getTelegramClientId(SupportedPlatforms.Android),
            appRedirectUri: TelegramRedirectUri,
            authServerUrl: w3aAuthServerUrl,
            profileSyncEnv,
            web3AuthNetwork,
            nonce: options?.nonce,
          });
        default:
          throw new OAuthError(
            'Invalid provider',
            OAuthErrorType.InvalidProvider,
          );
      }
    default:
      throw new OAuthError(
        'Unsupported Platform',
        OAuthErrorType.UnsupportedPlatform,
      );
  }
}
