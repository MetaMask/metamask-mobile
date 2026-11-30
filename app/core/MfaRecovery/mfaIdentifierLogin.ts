import type { Json } from '@metamask/utils';
import Engine from '../Engine';
import {
  AuthConnection,
  type AuthResponse,
} from '../OAuthService/OAuthInterface';
import { AUTH_CONNECTION_OIDC_ISSUERS } from './identifierAuthProvider';
import type {
  Identifier,
  SeedlessAuthData,
} from '@metamask/mfa-recovery-controller';

export interface MfaIdentifierLoginOptions {
  identifier: Identifier;
  /**
   * Auth-server subject stored on SeedlessOnboardingController. Checked against
   * `seedlessAuthData.userId` after login so rehydration cannot continue as a
   * different social account. Not the provider ID-token `sub`. Omit when there
   * is no existing seedless account to match (e.g. wallet creation).
   */
  expectedSeedlessUserId?: string;
}

export interface MfaIdentifierLoginResult {
  /** Auth-server tokens for `OAuthService.handleSeedlessAuthenticate`. */
  authResponse: AuthResponse;
  userId: string;
  accountName?: string;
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
 * The only social login: one `authenticateIdentifier` call. Returns the
 * auth-server tokens that {@link OAuthService.handleOAuthLogin} feeds into
 * seedless authenticate. Mobile checks that `seedlessAuthData` (including
 * `revokeToken`) is present and, when `expectedSeedlessUserId` is set, that
 * the account matches.
 *
 * Does not authenticate with seedless or touch `oauthLoginSuccess` /
 * `setSeedlessOnboarding`; `OAuthService` owns that lifecycle so success is
 * only marked after authenticate completes.
 *
 * Requires `Engine.context.MfaRecoveryController` (`@metamask/mfa-recovery-controller`).
 */
export async function authenticateViaMfaIdentifier({
  identifier,
  expectedSeedlessUserId,
}: MfaIdentifierLoginOptions): Promise<MfaIdentifierLoginResult> {
  const MfaRecoveryController = getMfaRecoveryController();

  const { seedlessAuthData } =
    await MfaRecoveryController.authenticateIdentifier(identifier);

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
  };
}

/**
 * Options for the single `authenticateIdentifier` login start, or `undefined`
 * when the legacy provider login should be used. `authenticateIdentifier` is
 * the token step for both wallet creation and an existing-user login. The
 * account check is only attached when rehydrating the same provider the
 * device's seedless state was created with.
 *
 * Returns `undefined` only when the flag is off or the MFA controller is
 * missing.
 */
export function buildMfaIdentifierLogin(params: {
  isMfaEnabled: boolean;
  hasMfaRecoveryController: boolean;
  createWallet: boolean;
  provider: AuthConnection;
  seedlessUserId?: string | null;
  seedlessAuthConnection?: string | null;
}): MfaIdentifierLoginOptions | undefined {
  const {
    isMfaEnabled,
    hasMfaRecoveryController,
    createWallet,
    provider,
    seedlessUserId,
    seedlessAuthConnection,
  } = params;

  if (!isMfaEnabled || !hasMfaRecoveryController) {
    return undefined;
  }

  const matchesExistingAccount =
    !createWallet &&
    Boolean(seedlessUserId) &&
    seedlessAuthConnection === provider;

  return {
    identifier: buildOidcIdentifier({ authConnection: provider }),
    expectedSeedlessUserId: matchesExistingAccount
      ? (seedlessUserId ?? undefined)
      : undefined,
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
    namespace: AUTH_CONNECTION_OIDC_ISSUERS[params.authConnection],
    value: params.providerSubject ?? '',
    verifier: params.verifier ?? null,
  };
}
