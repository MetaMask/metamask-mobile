import type { AuthenticationControllerState } from '@metamask/profile-sync-controller/auth';
import { type Env, getEnvUrls } from '@metamask/profile-sync-controller/sdk';

function normalizeIssuer(value: string): string | undefined {
  try {
    const normalized = new URL(value).toString();
    let end = normalized.length;
    while (end > 0 && normalized[end - 1] === '/') {
      end -= 1;
    }
    return normalized.slice(0, end);
  } catch {
    return undefined;
  }
}

const BASE64URL_SEGMENT = /^[A-Za-z0-9_-]+={0,2}$/u;

function tokenIssuer(token: unknown): string | undefined {
  if (typeof token !== 'string') {
    return undefined;
  }
  const segments = token.split('.');
  if (
    segments.length !== 3 ||
    !segments.every((segment) => BASE64URL_SEGMENT.test(segment))
  ) {
    return undefined;
  }
  try {
    // Normalize base64url manually: `buffer@6.x` throws on the `base64url`
    // encoding, which some polyfill resolution paths can still hit.
    const payload = JSON.parse(
      Buffer.from(
        segments[1].replace(/-/gu, '+').replace(/_/gu, '/'),
        'base64',
      ).toString('utf8'),
    ) as { iss?: unknown };
    return typeof payload.iss === 'string' ? payload.iss : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Drop persisted SRP sessions whose access token was issued by another
 * environment's OIDC issuer.
 *
 * `AuthenticationController` caches access tokens for ~90% of their lifetime
 * without scoping the cache to the configured environment. Upgrading from a
 * dev/UAT/exp build to a prod build on the same app storage can therefore
 * reuse a token the target API rejects with `JWKSNoMatchingKey`.
 *
 * Sessions without a cached access token are preserved because they carry no
 * token that could be reused against another environment.
 *
 * @param state - Persisted AuthenticationController state.
 * @param env - Environment the controller is being initialized for.
 * @returns The state with foreign sessions removed, or `undefined` when none
 * remain so the controller starts from its default state.
 */
export function pruneForeignAuthSession(
  state: Partial<AuthenticationControllerState> | undefined,
  env: Env,
): Partial<AuthenticationControllerState> | undefined {
  if (!state?.srpSessionData) {
    return state;
  }

  const expectedIssuer = normalizeIssuer(getEnvUrls(env).oidcApiUrl);
  const entries = Object.entries(state.srpSessionData);
  const matchingEntries = entries.filter(([, session]) => {
    const accessToken = session?.token?.accessToken;
    if (!accessToken) {
      return true;
    }
    const issuer = tokenIssuer(accessToken);
    return (
      expectedIssuer !== undefined &&
      issuer !== undefined &&
      normalizeIssuer(issuer) === expectedIssuer
    );
  });

  if (matchingEntries.length === entries.length) {
    return state;
  }
  if (matchingEntries.length === 0) {
    return undefined;
  }
  return {
    ...state,
    srpSessionData: Object.fromEntries(matchingEntries),
    // Only part of the cache was pruned: a remaining secondary session can
    // keep `isSignedIn` true while the primary profile is gone, which would
    // stop `useAutoSignIn` from restoring it unless pairing is requested.
    needsProfilePairing: true,
  };
}
