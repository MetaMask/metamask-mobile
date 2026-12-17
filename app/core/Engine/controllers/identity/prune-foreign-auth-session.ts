import type { AuthenticationControllerState } from '@metamask/profile-sync-controller/auth';
import { type Env, getEnvUrls } from '@metamask/profile-sync-controller/sdk';

function normalizeIssuer(value: string): string | undefined {
  try {
    return new URL(value).toString().replace(/\/+$/u, '');
  } catch {
    return undefined;
  }
}

function tokenIssuer(token: string): string | undefined {
  const segment = token.split('.')[1];
  if (!segment) {
    return undefined;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(segment, 'base64url').toString('utf8'),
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
  };
}
