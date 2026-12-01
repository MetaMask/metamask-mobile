import type { Json } from '@metamask/utils';
import Engine from '../Engine';
import { AuthConnection, type AuthResponse } from './OAuthInterface';
import { SOCIAL_IDENTIFIER_ISSUERS } from '../Engine/controllers/mfa-recovery-controller/auth/social-identifier-auth-provider';
import type {
  Identifier,
  IdentifierSession,
  SeedlessAuthData,
} from '@metamask/mfa-recovery-controller';

export interface IdentifierLoginOptions {
  authConnection: AuthConnection;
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

const getMfaRecoveryController = () => {
  const controller = Engine.context.MfaRecoveryController;
  if (!controller) {
    throw new Error(
      'MfaRecoveryController is not on Engine.context (init may have failed).',
    );
  }
  return controller;
};

const toAuthResponse = (seedlessAuthData: SeedlessAuthData): AuthResponse => {
  const idToken = seedlessAuthData.idTokens[0];
  if (!idToken) {
    throw new Error('MFA recovery: seedlessAuthData is missing idTokens');
  }
  if (!seedlessAuthData.revokeToken) {
    throw new Error('MFA recovery: seedlessAuthData is missing revokeToken');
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
 *
 * Requires `Engine.context.MfaRecoveryController` (`@metamask/mfa-recovery-controller`).
 */
export async function getSeedlessTokensViaIdentifierLogin({
  authConnection,
  expectedSeedlessUserId,
}: IdentifierLoginOptions): Promise<IdentifierLoginTokens> {
  const MfaRecoveryController = getMfaRecoveryController();

  const { seedlessAuthData, ...recoverySession } =
    await MfaRecoveryController.authenticateIdentifier(
      buildOidcIdentifier({ authConnection }),
    );

  if (!seedlessAuthData) {
    throw new Error(
      'MFA recovery: authenticateIdentifier did not return seedlessAuthData',
    );
  }

  if (
    expectedSeedlessUserId &&
    seedlessAuthData.userId !== expectedSeedlessUserId
  ) {
    throw new Error('MFA recovery: signed in with a different account');
  }

  return {
    authResponse: toAuthResponse(seedlessAuthData),
    userId: seedlessAuthData.userId,
    accountName: seedlessAuthData.socialLoginEmail,
    recoverySession,
  };
}

/**
 * Builds an OIDC recovery identifier. `providerSubject` must be the provider ID
 * token `sub` (Google / Apple / Telegram), not the auth-server / seedless
 * `userId`, unless those values are known to match.
 *
 * Pass an empty `providerSubject` when only the seedless auth-server subject is
 * known (or for wallet creation); the identifier auth provider discovers the
 * real provider `sub` from the ID token after login.
 */
export function buildOidcIdentifier(params: {
  authConnection: AuthConnection;
  providerSubject?: string;
  verifier?: Json;
}): Identifier {
  return {
    // Core registry uses `social` (not legacy `oidc`) for key-bound OIDC.
    type: 'social',
    namespace: SOCIAL_IDENTIFIER_ISSUERS[params.authConnection],
    value: params.providerSubject ?? '',
    verifier: params.verifier ?? null,
  };
}
