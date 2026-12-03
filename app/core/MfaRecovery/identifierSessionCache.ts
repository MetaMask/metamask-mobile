import type {
  Identifier,
  IdentifierSession,
} from '@metamask/mfa-recovery-controller';

/**
 * The key-bound session from the social login, without `seedlessAuthData`.
 * Holds ephemeral private keys, so it lives in memory only.
 */
export type CachedIdentifierSession = Omit<
  IdentifierSession,
  'seedlessAuthData'
>;

/**
 * Stop reusing a session this many seconds before its token expires, so a read
 * never starts with a token that lapses mid-flight.
 */
const EXPIRY_MARGIN_SECONDS = 30;

let cachedSession: CachedIdentifierSession | undefined;

/** Replaces any cached session with `session`. */
export function setCachedIdentifierSession(
  session: CachedIdentifierSession,
): void {
  cachedSession = session;
}

/**
 * Returns the cached session when it proves a social `identifier` and its
 * token is still valid. Both the issuer and `value` (the auth-service subject)
 * must match exactly. An expired session is cleared.
 *
 * @param identifier - The identifier a recovery read wants to prove.
 * @param nowSeconds - Current Unix time in seconds.
 * @returns The cached session, or `undefined` when none applies.
 */
export function getCachedIdentifierSession(
  identifier: Identifier,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): CachedIdentifierSession | undefined {
  const session = cachedSession;
  if (!session) {
    return undefined;
  }
  if (session.token.notAfter - EXPIRY_MARGIN_SECONDS <= nowSeconds) {
    cachedSession = undefined;
    return undefined;
  }
  if (
    identifier.type !== 'social' ||
    session.token.identifier.type !== 'social' ||
    session.token.identifier.namespace !== identifier.namespace ||
    session.token.identifier.value !== identifier.value
  ) {
    return undefined;
  }
  return session;
}

/**
 * Returns the social identifier the cached session proves, when that session
 * is still valid. Read-only: it never clears the cache, so the cache is only
 * cleared by {@link getCachedIdentifierSession} or the explicit clear calls.
 *
 * @param nowSeconds - Current Unix time in seconds.
 * @returns The cached social identifier, or `undefined` when none applies.
 */
export function getCachedSocialIdentifier(
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Identifier | undefined {
  const session = cachedSession;
  if (
    !session ||
    session.token.notAfter - EXPIRY_MARGIN_SECONDS <= nowSeconds ||
    session.token.identifier.type !== 'social'
  ) {
    return undefined;
  }
  return session.token.identifier;
}

/** Drops the cached session, if any. */
export function clearCachedIdentifierSession(): void {
  cachedSession = undefined;
}
