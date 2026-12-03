import type { Identifier } from '@metamask/mfa-recovery-controller';
import {
  clearCachedIdentifierSession,
  getCachedIdentifierSession,
  getCachedSocialIdentifier,
  setCachedIdentifierSession,
  type CachedIdentifierSession,
} from './identifierSessionCache';

const NOW = 1_000_000;
const NOT_AFTER = NOW + 300;

const GOOGLE: Identifier = {
  type: 'social',
  namespace: 'https://accounts.google.com',
  value: 'auth-user',
};

const createSession = (
  overrides: Partial<Identifier> = {},
  notAfter: number = NOT_AFTER,
): CachedIdentifierSession => ({
  token: {
    identifier: { ...GOOGLE, ...overrides },
    proofPublicKey: new Uint8Array(32),
    requestHash: 'request-hash',
    notAfter,
    providerAssertion: 'provider-id-token',
  },
  proofPrivateKey: new Uint8Array(32),
  requestId: 'request-id',
  ephemeralPrivateKey: new Uint8Array(32),
  pkE: new Uint8Array(32),
});

describe('identifierSessionCache', () => {
  beforeEach(() => {
    clearCachedIdentifierSession();
  });

  it('returns nothing when no session is cached', () => {
    const result = getCachedIdentifierSession(GOOGLE, NOW);

    expect(result).toBeUndefined();
  });

  it('returns the cached session for a social identifier with the same issuer and value', () => {
    const session = createSession();
    setCachedIdentifierSession(session);

    const result = getCachedIdentifierSession(GOOGLE, NOW);

    expect(result).toBe(session);
  });

  it('returns nothing when the identifier value differs without clearing the cache', () => {
    const session = createSession();
    setCachedIdentifierSession(session);

    const mismatched = getCachedIdentifierSession(
      { ...GOOGLE, value: 'different-value' },
      NOW,
    );
    const matched = getCachedIdentifierSession(GOOGLE, NOW);

    expect(mismatched).toBeUndefined();
    expect(matched).toBe(session);
  });

  it('returns nothing when the issuer differs', () => {
    setCachedIdentifierSession(createSession());

    const result = getCachedIdentifierSession(
      { ...GOOGLE, namespace: 'https://appleid.apple.com' },
      NOW,
    );

    expect(result).toBeUndefined();
  });

  it('returns nothing when the issuer differs only by a trailing slash', () => {
    setCachedIdentifierSession(createSession());

    const result = getCachedIdentifierSession(
      { ...GOOGLE, namespace: 'https://accounts.google.com/' },
      NOW,
    );

    expect(result).toBeUndefined();
  });

  it('returns nothing for a non-social identifier', () => {
    setCachedIdentifierSession(createSession());

    const result = getCachedIdentifierSession(
      {
        type: 'passkey',
        namespace: GOOGLE.namespace,
        value: 'credential',
        verifier: { rpId: 'auth.example' },
      },
      NOW,
    );

    expect(result).toBeUndefined();
  });

  it('returns nothing and clears the session once the token has expired', () => {
    setCachedIdentifierSession(createSession());

    const expired = getCachedIdentifierSession(GOOGLE, NOT_AFTER);
    const laterLookup = getCachedIdentifierSession(GOOGLE, NOW);

    expect(expired).toBeUndefined();
    expect(laterLookup).toBeUndefined();
  });

  it('stops reusing the session within the expiry margin', () => {
    setCachedIdentifierSession(createSession());

    const result = getCachedIdentifierSession(GOOGLE, NOT_AFTER - 30);

    expect(result).toBeUndefined();
  });

  it('keeps reusing the session until the expiry margin', () => {
    const session = createSession();
    setCachedIdentifierSession(session);

    const result = getCachedIdentifierSession(GOOGLE, NOT_AFTER - 31);

    expect(result).toBe(session);
  });

  it('replaces the previously cached session', () => {
    setCachedIdentifierSession(createSession());
    const newer = createSession({}, NOT_AFTER + 60);

    setCachedIdentifierSession(newer);

    expect(getCachedIdentifierSession(GOOGLE, NOW)).toBe(newer);
  });

  it('empties the cache when cleared', () => {
    setCachedIdentifierSession(createSession());

    clearCachedIdentifierSession();

    expect(getCachedIdentifierSession(GOOGLE, NOW)).toBeUndefined();
  });

  describe('getCachedSocialIdentifier', () => {
    it('returns nothing when no session is cached', () => {
      expect(getCachedSocialIdentifier(NOW)).toBeUndefined();
    });

    it('returns the social identifier the cached session proves', () => {
      setCachedIdentifierSession(createSession());

      expect(getCachedSocialIdentifier(NOW)).toStrictEqual(GOOGLE);
    });

    it('returns nothing once the session is inside the expiry margin', () => {
      setCachedIdentifierSession(createSession());

      expect(getCachedSocialIdentifier(NOT_AFTER - 30)).toBeUndefined();
    });

    it('does not clear the cached session', () => {
      const session = createSession();
      setCachedIdentifierSession(session);

      getCachedSocialIdentifier(NOT_AFTER - 30);

      expect(getCachedIdentifierSession(GOOGLE, NOW)).toBe(session);
    });
  });
});
