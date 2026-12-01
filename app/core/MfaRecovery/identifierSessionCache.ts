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
 * token is still valid. The issuer must match exactly. `value` is not compared,
 * because Auth's copy of the identifier can differ from the provider ID-token
 * subject. An expired session is cleared.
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
    session.token.identifier.namespace !== identifier.namespace
  ) {
    return undefined;
  }
  return session;
}

/** Drops the cached session, if any. */
export function clearCachedIdentifierSession(): void {
  cachedSession = undefined;
}
