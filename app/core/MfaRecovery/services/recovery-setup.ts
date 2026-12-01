import type { Identifier } from '@metamask/mfa-recovery-controller';
import type { SeedlessOnboardingControllerState } from '@metamask/seedless-onboarding-controller';
import { createSiweIdentifier } from '../../Engine/controllers/mfa-recovery-controller/auth/identifier-auth-provider';
import {
  isProvablePasskeyIdentifier,
  withPasskeyVerifier,
} from '../../Engine/controllers/mfa-recovery-controller/auth/passkey-identifier-auth-provider';
import { getSocialIdentifierIssuer } from '../../Engine/controllers/mfa-recovery-controller/auth/social-issuers';
import { MfaRecoveryControllerError } from '../../Engine/controllers/mfa-recovery-controller/errors';

/** Recovery is set up once the vault is envelope-managed. */
export type MfaRecoveryStatus = 'Enabled' | 'NotEnabled';

export type MfaRecoverySetupResult = 'already_enabled' | 'enabled';

export interface CubistIdentifierChangeResult {
  identifierType: string;
  change: 'added' | 'removed';
  epoch: number;
}

export function isSameIdentifier(a: Identifier, b: Identifier): boolean {
  return (
    a.type === b.type && a.namespace === b.namespace && a.value === b.value
  );
}

/** Derives the recovery status from the seedless controller state. */
export function getMfaRecoveryStatus(
  state: Pick<SeedlessOnboardingControllerState, 'envelope'>,
): MfaRecoveryStatus {
  return state.envelope === undefined ? 'NotEnabled' : 'Enabled';
}

/**
 * Auth only approves non-SIWE identifiers; SIWE is proven by the wallet
 * signature, so fall back to the SRP signing key's identifier.
 */
export function resolveSiweIdentifier(
  trustedAuthIdentifiers: readonly Identifier[],
  address: string,
): Identifier {
  return (
    trustedAuthIdentifiers.find((identifier) => identifier.type === 'siwe') ??
    createSiweIdentifier(address)
  );
}

export function findProvablePasskey(
  identifiers: readonly Identifier[],
): Identifier | undefined {
  return identifiers
    .filter((identifier) => identifier.type === 'passkey')
    .map(withPasskeyVerifier)
    .find(isProvablePasskeyIdentifier);
}

/**
 * Picks Auth's social identifier for the seedless social login. The namespace
 * must equal the login's OIDC issuer exactly, because the library validates
 * seedless auth data with an exact lookup. A trailing slash never matches.
 */
export function findSocialIdentifier(
  authIdentifiers: readonly Identifier[],
  seedlessState: { authConnection?: string },
): Identifier | undefined {
  const namespace = seedlessState.authConnection
    ? getSocialIdentifierIssuer(seedlessState.authConnection)
    : undefined;
  return authIdentifiers.find(
    (identifier) =>
      identifier.type === 'social' && identifier.namespace === namespace,
  );
}

/**
 * Returns the identifiers to register: SIWE, Auth's social identifier for the
 * seedless login, then `identifiers`, skipping any already in the list.
 *
 * @throws If Auth approved no social identifier for the seedless login.
 */
export function getRegistrationIdentifiers(
  authIdentifiers: readonly Identifier[],
  siweIdentifier: Identifier,
  identifiers: readonly Identifier[],
  seedlessState: { authConnection?: string },
): Identifier[] {
  const socialIdentifier = findSocialIdentifier(authIdentifiers, seedlessState);
  if (socialIdentifier === undefined) {
    const approved = authIdentifiers
      .map(({ type, namespace }) => `${type}@${namespace}`)
      .join(', ');
    throw new MfaRecoveryControllerError(
      `Auth has no approved social identifier for this login (approved: ${
        approved || 'none'
      })`,
      'social_identifier_not_approved',
    );
  }
  return [siweIdentifier, socialIdentifier, ...identifiers].filter(
    (identifier, index, all) =>
      all.findIndex((other) => isSameIdentifier(other, identifier)) === index,
  );
}
