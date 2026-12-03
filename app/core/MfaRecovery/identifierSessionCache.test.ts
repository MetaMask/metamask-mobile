import type { Identifier } from '@metamask/mfa-recovery-controller';
import {
  IdentifierSessionStore,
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

describe('IdentifierSessionStore', () => {
  let store: IdentifierSessionStore;

  beforeEach(() => {
    store = new IdentifierSessionStore();
  });

  describe('get', () => {
    it('returns nothing when no session is cached', () => {
      expect(store.get(GOOGLE, NOW)).toBeUndefined();
    });

    it('returns the cached session for a social identifier with the same issuer and value', () => {
      const session = createSession();
      store.set(session);

      expect(store.get(GOOGLE, NOW)).toBe(session);
    });

    it('returns nothing when the identifier value differs without clearing the cache', () => {
      const session = createSession();
      store.set(session);

      const mismatched = store.get(
        { ...GOOGLE, value: 'different-value' },
        NOW,
      );
      const matched = store.get(GOOGLE, NOW);

      expect(mismatched).toBeUndefined();
      expect(matched).toBe(session);
    });

    it('returns nothing when the issuer differs', () => {
      store.set(createSession());

      expect(
        store.get({ ...GOOGLE, namespace: 'https://appleid.apple.com' }, NOW),
      ).toBeUndefined();
    });

    it('returns nothing when the issuer differs only by a trailing slash', () => {
      store.set(createSession());

      expect(
        store.get(
          { ...GOOGLE, namespace: 'https://accounts.google.com/' },
          NOW,
        ),
      ).toBeUndefined();
    });

    it('returns nothing for a non-social identifier', () => {
      store.set(createSession());

      const passkey: Identifier = {
        type: 'passkey',
        namespace: GOOGLE.namespace,
        value: 'credential',
        verifier: { rpId: 'auth.example' },
      };

      expect(store.get(passkey, NOW)).toBeUndefined();
    });

    it('returns nothing and clears the session once the token has expired', () => {
      store.set(createSession());

      expect(store.get(GOOGLE, NOT_AFTER)).toBeUndefined();
      expect(store.get(GOOGLE, NOW)).toBeUndefined();
    });

    it('stops reusing the session within the expiry margin', () => {
      store.set(createSession());

      expect(store.get(GOOGLE, NOT_AFTER - 30)).toBeUndefined();
    });

    it('keeps reusing the session until the expiry margin', () => {
      const session = createSession();
      store.set(session);

      expect(store.get(GOOGLE, NOT_AFTER - 31)).toBe(session);
    });
  });

  describe('set and clear', () => {
    it('replaces the previously cached session', () => {
      store.set(createSession());
      const newer = createSession({}, NOT_AFTER + 60);

      store.set(newer);

      expect(store.get(GOOGLE, NOW)).toBe(newer);
    });

    it('empties the cache when cleared', () => {
      store.set(createSession());

      store.clear();

      expect(store.get(GOOGLE, NOW)).toBeUndefined();
    });

    it('zeroes the ephemeral private key when cleared', () => {
      const session = createSession();
      store.set(session);

      store.clear();

      expect(session.ephemeralPrivateKey).toStrictEqual(new Uint8Array(32));
    });
  });

  describe('socialIdentifier', () => {
    it('returns nothing when no session is cached', () => {
      expect(store.socialIdentifier(NOW)).toBeUndefined();
    });

    it('returns the social identifier the cached session proves', () => {
      store.set(createSession());

      expect(store.socialIdentifier(NOW)).toStrictEqual(GOOGLE);
    });

    it('returns nothing once the session is inside the expiry margin', () => {
      store.set(createSession());

      expect(store.socialIdentifier(NOT_AFTER - 30)).toBeUndefined();
    });

    it('does not clear the cached session', () => {
      const session = createSession();
      store.set(session);

      store.socialIdentifier(NOT_AFTER - 30);

      expect(store.get(GOOGLE, NOW)).toBe(session);
    });
  });
});
