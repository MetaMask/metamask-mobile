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

const currentSeconds = (): number => Math.floor(Date.now() / 1000);

/**
 * Holds the single key-bound social-login session that recovery reads may
 * reuse. The session is kept in memory only.
 */
export class IdentifierSessionStore {
  #session: CachedIdentifierSession | undefined;

  /** Replaces any cached session with `session`. */
  set(session: CachedIdentifierSession): void {
    this.#session = session;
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
  get(
    identifier: Identifier,
    nowSeconds: number = currentSeconds(),
  ): CachedIdentifierSession | undefined {
    const session = this.#session;
    if (!session) {
      return undefined;
    }
    if (!this.#isLive(session, nowSeconds)) {
      this.#session = undefined;
      return undefined;
    }
    return this.#proves(session, identifier) ? session : undefined;
  }

  /**
   * Returns the social identifier the cached session proves, when that session
   * is still valid. Read-only: it never clears the cache, so the cache is only
   * cleared by {@link IdentifierSessionStore.get} or {@link IdentifierSessionStore.clear}.
   *
   * @param nowSeconds - Current Unix time in seconds.
   * @returns The cached social identifier, or `undefined` when none applies.
   */
  socialIdentifier(
    nowSeconds: number = currentSeconds(),
  ): Identifier | undefined {
    const session = this.#session;
    if (
      !session ||
      !this.#isLive(session, nowSeconds) ||
      session.token.identifier.type !== 'social'
    ) {
      return undefined;
    }
    return session.token.identifier;
  }

  /** Zeroes and drops the cached session, if any. */
  clear(): void {
    this.#session?.ephemeralPrivateKey?.fill(0);
    this.#session = undefined;
  }

  #isLive(session: CachedIdentifierSession, nowSeconds: number): boolean {
    return session.token.notAfter - EXPIRY_MARGIN_SECONDS > nowSeconds;
  }

  #proves(session: CachedIdentifierSession, identifier: Identifier): boolean {
    const cached = session.token.identifier;
    return (
      identifier.type === 'social' &&
      cached.type === 'social' &&
      cached.namespace === identifier.namespace &&
      cached.value === identifier.value
    );
  }
}

/** The one session cache shared by the OAuth login, controller and recovery. */
export const identifierSessionStore = new IdentifierSessionStore();
