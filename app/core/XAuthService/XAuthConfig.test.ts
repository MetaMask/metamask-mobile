import {
  isAllowedXRedirectUrl,
  matchesXRedirectUri,
  resolveXRedirectUri,
  X_ALLOWED_REDIRECT_URIS,
  X_LEGACY_REDIRECT_URI,
  X_REDIRECT_URI,
} from './XAuthConfig';

describe('XAuthConfig', () => {
  it('uses the metamask://x-oauth-redirect deeplink as the primary redirect URI', () => {
    expect(X_REDIRECT_URI).toBe('metamask://x-oauth-redirect');
  });

  it('retains the legacy universal link for backwards compatibility', () => {
    expect(X_LEGACY_REDIRECT_URI).toBe(
      'https://link.metamask.io/x-oauth-redirect',
    );
    expect(X_ALLOWED_REDIRECT_URIS).toEqual([
      'metamask://x-oauth-redirect',
      'https://link.metamask.io/x-oauth-redirect',
    ]);
  });

  describe('matchesXRedirectUri', () => {
    it.each([
      ['metamask://x-oauth-redirect?code=123&state=abc', X_REDIRECT_URI, true],
      ['metamask://x-oauth-redirect/?code=123&state=abc', X_REDIRECT_URI, true],
      ['METAMASK://X-OAUTH-REDIRECT?code=123&state=abc', X_REDIRECT_URI, true],
      [
        'https://link.metamask.io/x-oauth-redirect?code=123&state=abc',
        X_LEGACY_REDIRECT_URI,
        true,
      ],
      [
        'https://link.metamask.io/x-oauth-redirect/?code=123&state=abc',
        X_LEGACY_REDIRECT_URI,
        true,
      ],
      [
        'metamask://x-oauth-redirect-evil?code=123&state=abc',
        X_REDIRECT_URI,
        false,
      ],
      [
        'metamask://x-oauth-redirect/subpath?code=123&state=abc',
        X_REDIRECT_URI,
        false,
      ],
      [
        'metamask://user@x-oauth-redirect?code=123&state=abc',
        X_REDIRECT_URI,
        false,
      ],
      ['metamask://home?code=123&state=abc', X_REDIRECT_URI, false],
      [
        'https://link.metamask.io.evil.com/x-oauth-redirect?code=123&state=abc',
        X_LEGACY_REDIRECT_URI,
        false,
      ],
      [
        'http://link.metamask.io/x-oauth-redirect?code=123&state=abc',
        X_LEGACY_REDIRECT_URI,
        false,
      ],
      ['not-a-valid-url', X_REDIRECT_URI, false],
    ])('matches %s against %s -> %s', (candidate, expected, shouldMatch) => {
      expect(matchesXRedirectUri(candidate, expected)).toBe(shouldMatch);
    });
  });

  describe('isAllowedXRedirectUrl', () => {
    it('accepts both metamask:// and legacy universal link callbacks', () => {
      expect(
        isAllowedXRedirectUrl('metamask://x-oauth-redirect?code=123&state=abc'),
      ).toBe(true);
      expect(
        isAllowedXRedirectUrl(
          'https://link.metamask.io/x-oauth-redirect?code=123&state=abc',
        ),
      ).toBe(true);
    });

    it('rejects unrelated metamask:// and spoofed URLs', () => {
      expect(isAllowedXRedirectUrl('metamask://send?value=1')).toBe(false);
      expect(
        isAllowedXRedirectUrl('metamask://x-oauth-redirect-other?code=123'),
      ).toBe(false);
      expect(
        isAllowedXRedirectUrl(
          'https://evil.example.com/x-oauth-redirect?code=123',
        ),
      ).toBe(false);
    });
  });

  describe('resolveXRedirectUri', () => {
    it('returns the metamask:// redirect URI when embedded in authorizationUrl', () => {
      const authUrl = `https://x.com/i/oauth2/authorize?redirect_uri=${encodeURIComponent(X_REDIRECT_URI)}&state=abc`;

      expect(resolveXRedirectUri(authUrl)).toBe(X_REDIRECT_URI);
    });

    it('returns the legacy universal link when embedded in authorizationUrl', () => {
      const authUrl = `https://x.com/i/oauth2/authorize?redirect_uri=${encodeURIComponent(X_LEGACY_REDIRECT_URI)}&state=abc`;

      expect(resolveXRedirectUri(authUrl)).toBe(X_LEGACY_REDIRECT_URI);
    });

    it('falls back to X_REDIRECT_URI when authorizationUrl omits or uses an unallowlisted redirect_uri', () => {
      expect(
        resolveXRedirectUri(
          'https://backend.example.com/x/authorize?state=abc',
        ),
      ).toBe(X_REDIRECT_URI);
      expect(
        resolveXRedirectUri(
          'https://x.com/i/oauth2/authorize?redirect_uri=https%3A%2F%2Fevil.example.com%2Fx-oauth-redirect',
        ),
      ).toBe(X_REDIRECT_URI);
      expect(resolveXRedirectUri('not-a-valid-url')).toBe(X_REDIRECT_URI);
    });
  });
});
