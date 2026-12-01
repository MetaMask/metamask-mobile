import Engine from '../Engine';
import { AuthConnection, type AuthResponse } from './OAuthInterface';
import { createSocialIdentifier } from '../Engine/controllers/mfa-recovery-controller/auth/identifier-auth-provider';
import {
  MfaRecoveryError,
  type IdentifierSession,
  type SeedlessAuthData,
} from '@metamask/mfa-recovery-controller';
import type { TraceContext } from '../../util/trace';
import { withIdentifierLoginParentTraceContext } from './identifierLoginTraceContext';
import { markIdentifierLoginErrorCategory } from './socialLoginAnalytics';

/**
 * Controller errors raised when what the provider returned does not check out
 * (token not bound to the request, seedless auth data malformed or for another
 * provider). They are validation failures, not provider login failures.
 */
const IDENTIFIER_VALIDATION_ERROR_CODES: ReadonlySet<string> = new Set([
  'invalid_identifier_token',
  'invalid_seedless_auth_data',
]);

const identifierValidationError = (message: string): Error =>
  markIdentifierLoginErrorCategory(new Error(message), 'identifier_validation');

interface IdentifierLoginOptions {
  authConnection: AuthConnection;
  /**
   * Parent of the spans the identifier auth provider emits during login (the
   * auth-token exchange), so they nest under the social-login attempt.
   */
  parentTraceContext?: TraceContext;
  /**
   * Auth-server subject stored on SeedlessOnboardingController. Checked against
   * `seedlessAuthData.userId` after login so rehydration cannot continue as a
   * different social account. Not the provider ID-token `sub`. Omit when there
   * is no existing seedless account to match (e.g. wallet creation).
   */
  expectedSeedlessUserId?: string;
}

export interface IdentifierLoginTokens {
  /** Auth-server tokens for `OAuthService.handleSeedlessAuthenticate`. */
  authResponse: AuthResponse;
  userId: string;
  accountName?: string;
  /**
   * Key-bound session from the same login, without `seedlessAuthData`. Meant
   * for `MfaRecoveryController.getRecoverySecret` once recovery with MFA
   * factors is wired; social login does not use it yet. It holds ephemeral
   * private keys and expires minutes after login, so do not persist it.
   */
  recoverySession: Omit<IdentifierSession, 'seedlessAuthData'>;
}

const toAuthResponse = (seedlessAuthData: SeedlessAuthData): AuthResponse => {
  const idToken = seedlessAuthData.idTokens[0];
  if (!idToken) {
    throw identifierValidationError(
      'MFA recovery: seedlessAuthData is missing idTokens',
    );
  }
  if (!seedlessAuthData.revokeToken) {
    throw identifierValidationError(
      'MFA recovery: seedlessAuthData is missing revokeToken',
    );
  }

  return {
    id_token: idToken,
    access_token: seedlessAuthData.accessToken,
    metadata_access_token: seedlessAuthData.metadataAccessToken,
    refresh_token: seedlessAuthData.refreshToken,
    revoke_token: seedlessAuthData.revokeToken,
    indexes: [],
    endpoints: {},
    ...(seedlessAuthData.socialLoginEmail
      ? { account_name: seedlessAuthData.socialLoginEmail }
      : {}),
  };
};

/**
 * Runs the social login as a key-bound identifier login
 * (`MfaRecoveryController.authenticateIdentifier`) and returns the auth-server
 * tokens that {@link OAuthService.handleOAuthLogin} feeds into seedless
 * authenticate, plus the key-bound recovery session.
 *
 * Mobile checks that `seedlessAuthData` (including `revokeToken`) is present
 * and, when `expectedSeedlessUserId` is set, that the account matches.
 *
 * Does not authenticate with seedless or touch `oauthLoginSuccess` /
 * `setSeedlessOnboarding`; `OAuthService` owns that lifecycle so success is
 * only marked after authenticate completes.
 */
export async function getSeedlessTokensViaIdentifierLogin({
  authConnection,
  expectedSeedlessUserId,
  parentTraceContext,
}: IdentifierLoginOptions): Promise<IdentifierLoginTokens> {
  const { seedlessAuthData, ...recoverySession } =
    await withIdentifierLoginParentTraceContext(
      parentTraceContext,
      async () => {
        try {
          return await Engine.context.MfaRecoveryController.authenticateIdentifier(
            createSocialIdentifier(authConnection),
          );
        } catch (error) {
          if (
            error instanceof MfaRecoveryError &&
            IDENTIFIER_VALIDATION_ERROR_CODES.has(error.code)
          ) {
            markIdentifierLoginErrorCategory(error, 'identifier_validation');
          }
          throw error;
        }
      },
    );

  if (!seedlessAuthData) {
    throw identifierValidationError(
      'MFA recovery: authenticateIdentifier did not return seedlessAuthData',
    );
  }

  if (
    expectedSeedlessUserId &&
    seedlessAuthData.userId !== expectedSeedlessUserId
  ) {
    throw identifierValidationError(
      'MFA recovery: signed in with a different account',
    );
  }

  return {
    authResponse: toAuthResponse(seedlessAuthData),
    userId: seedlessAuthData.userId,
    accountName: seedlessAuthData.socialLoginEmail,
    recoverySession,
  };
}
