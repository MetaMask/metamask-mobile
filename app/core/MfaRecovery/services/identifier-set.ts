import {
  MIN_IDENTIFIERS,
  type Identifier,
} from '@metamask/mfa-recovery-controller';
import { MfaRecoveryControllerError } from '../../Engine/controllers/mfa-recovery-controller/errors';
import { isSameIdentifier } from './recovery-setup';

/** An escrow may hold several passkeys but one identifier of each other type. */
export function isIdentifierEnrolled(
  enrolled: readonly Identifier[],
  candidate: Identifier,
): boolean {
  return enrolled.some((identifier) =>
    candidate.type === 'passkey'
      ? isSameIdentifier(identifier, candidate)
      : identifier.type === candidate.type,
  );
}

/** Reuses Auth's copy of each enrolled identifier, which keeps its verifier. */
export function withAuthCopies(
  enrolled: readonly Identifier[],
  authIdentifiers: readonly Identifier[],
): Identifier[] {
  return enrolled.map(
    (identifier) =>
      authIdentifiers.find((authIdentifier) =>
        isSameIdentifier(authIdentifier, identifier),
      ) ?? identifier,
  );
}

export function findMissingIdentifiers(
  enrolled: readonly Identifier[],
  desired: readonly Identifier[],
): Identifier[] {
  return desired.filter(
    (candidate) => !isIdentifierEnrolled(enrolled, candidate),
  );
}

export function withIdentifiersAdded(
  current: readonly Identifier[],
  additions: readonly Identifier[],
): Identifier[] {
  return additions.reduce<Identifier[]>(
    (next, identifier) => {
      if (isIdentifierEnrolled(next, identifier)) {
        throw new MfaRecoveryControllerError(
          `The ${identifier.type} identifier is already enrolled in the escrow`,
          'identifier_already_enrolled',
        );
      }
      return [...next, identifier];
    },
    [...current],
  );
}

export function withIdentifierRemoved(
  current: readonly Identifier[],
  target: Identifier,
): Identifier[] {
  const remaining = current.filter(
    (identifier) => !isSameIdentifier(identifier, target),
  );
  if (remaining.length === current.length) {
    throw new MfaRecoveryControllerError(
      `The ${target.type} identifier is not enrolled in the escrow`,
      'identifier_not_enrolled',
    );
  }
  if (remaining.length < MIN_IDENTIFIERS) {
    throw new MfaRecoveryControllerError(
      `The escrow needs at least ${MIN_IDENTIFIERS} identifiers`,
      'too_few_identifiers',
    );
  }
  return remaining;
}

/**
 * Picks an identifier enrolled both before and after the change to authorize
 * it, preferring SIWE because it needs no platform sheet.
 */
export function pickAuthorizingIdentifier(
  before: readonly Identifier[],
  after: readonly Identifier[],
): Identifier {
  const kept = before.filter((identifier) =>
    after.some((other) => isSameIdentifier(other, identifier)),
  );
  const authorizing =
    kept.find((identifier) => identifier.type === 'siwe') ?? kept[0];
  if (authorizing === undefined) {
    throw new MfaRecoveryControllerError(
      'The escrow has no enrolled identifier to authorize with',
      'no_enrolled_identifier',
    );
  }
  return authorizing;
}
