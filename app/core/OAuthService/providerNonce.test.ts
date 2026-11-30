import { AuthConnection } from './OAuthInterface';
import {
  appleNonceClaimCandidates,
  matchesKeyBoundClientNonce,
  providerNonceMatches,
} from './providerNonce';

describe('providerNonce', () => {
  const nonce = 'recovery-nonce-value';

  it('accepts the exact client nonce and a server prefix', () => {
    expect(matchesKeyBoundClientNonce(nonce, nonce)).toBe(true);
    expect(matchesKeyBoundClientNonce(`server.${nonce}`, nonce)).toBe(true);
    expect(matchesKeyBoundClientNonce(`.${nonce}`, nonce)).toBe(false);
    expect(matchesKeyBoundClientNonce(`other.${nonce}x`, nonce)).toBe(false);
    expect(matchesKeyBoundClientNonce(nonce, '')).toBe(false);
  });

  it('accepts Apple hashed nonce claims and rejects them for Google', () => {
    const [hashed] = appleNonceClaimCandidates(nonce).slice(1, 2);
    expect(providerNonceMatches(hashed, nonce, AuthConnection.Apple)).toBe(
      true,
    );
    expect(providerNonceMatches(hashed, nonce, AuthConnection.Google)).toBe(
      false,
    );
    expect(providerNonceMatches(1, nonce, AuthConnection.Apple)).toBe(false);
    expect(providerNonceMatches('', nonce, AuthConnection.Apple)).toBe(false);
  });
});
