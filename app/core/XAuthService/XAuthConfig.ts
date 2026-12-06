import { ACTIONS, PREFIXES, PROTOCOLS } from '../../constants/deeplinks';

/**
 * Primary X OAuth redirect target using the `metamask://` custom URL scheme.
 */
export const X_REDIRECT_URI = `${PREFIXES.METAMASK}${ACTIONS.X_OAUTH_REDIRECT}`;

/**
 * Legacy universal link redirect target retained for backwards compatibility
 * while the Profile API and existing clients migrate to `X_REDIRECT_URI`.
 */
export const X_LEGACY_REDIRECT_URI = `${PROTOCOLS.HTTPS}://link.metamask.io/${ACTIONS.X_OAUTH_REDIRECT}`;

/**
 * Allowlisted X OAuth redirect targets accepted by the client.
 */
export const X_ALLOWED_REDIRECT_URIS = [
  X_REDIRECT_URI,
  X_LEGACY_REDIRECT_URI,
] as const;

const normalizePathname = (pathname: string): string =>
  pathname.replace(/\/$/, '');

/**
 * Strictly compares a candidate callback URL against an expected redirect URI
 * by protocol, case-insensitive host, and trailing-slash-normalized pathname.
 * Rejects URLs carrying embedded credentials.
 */
export function matchesXRedirectUri(
  candidateUrl: string,
  expectedUri: string,
): boolean {
  try {
    const candidate = new URL(candidateUrl);
    const expected = new URL(expectedUri);
    if (candidate.username || candidate.password) {
      return false;
    }
    return (
      candidate.protocol === expected.protocol &&
      candidate.host.toLowerCase() === expected.host.toLowerCase() &&
      normalizePathname(candidate.pathname) ===
        normalizePathname(expected.pathname)
    );
  } catch {
    return false;
  }
}

/**
 * Returns `true` when `candidateUrl` matches any allowlisted X OAuth redirect
 * target (`metamask://x-oauth-redirect` or legacy `https://link.metamask.io/x-oauth-redirect`).
 */
export function isAllowedXRedirectUrl(candidateUrl: string): boolean {
  return X_ALLOWED_REDIRECT_URIS.some((allowedUri) =>
    matchesXRedirectUri(candidateUrl, allowedUri),
  );
}

/**
 * Resolves the allowlisted redirect URI embedded in the backend-issued X
 * authorization URL, falling back to `X_REDIRECT_URI` when the URL does not
 * specify an allowlisted `redirect_uri` query parameter.
 */
export function resolveXRedirectUri(authorizationUrl: string): string {
  try {
    const parsed = new URL(authorizationUrl);
    const redirectUriParam = parsed.searchParams.get('redirect_uri');
    if (redirectUriParam) {
      const matched = X_ALLOWED_REDIRECT_URIS.find((allowedUri) =>
        matchesXRedirectUri(redirectUriParam, allowedUri),
      );
      if (matched) {
        return matched;
      }
    }
  } catch {
    // Fall through to the primary redirect URI.
  }
  return X_REDIRECT_URI;
}
