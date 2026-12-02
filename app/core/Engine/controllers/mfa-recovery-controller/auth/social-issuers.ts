import { AUTH_CONNECTION_BY_NAMESPACE } from '@metamask/seedless-onboarding-controller';
import { AuthConnection } from '../../../../OAuthService/OAuthInterface';

const isAuthConnection = (value: unknown): value is AuthConnection =>
  (Object.values(AuthConnection) as unknown[]).includes(value);

/**
 * Returns the auth connection for a social identifier's OIDC issuer
 * namespace, or `undefined` when the issuer is not a supported provider.
 */
export function getSocialAuthConnection(
  issuer: string,
): AuthConnection | undefined {
  if (!Object.hasOwn(AUTH_CONNECTION_BY_NAMESPACE, issuer)) {
    return undefined;
  }
  const authConnection: unknown = AUTH_CONNECTION_BY_NAMESPACE[issuer];
  return isAuthConnection(authConnection) ? authConnection : undefined;
}

/**
 * Returns the OIDC issuer namespace of a seedless auth connection, or
 * `undefined` when the connection is not a supported provider.
 */
export function getSocialIdentifierIssuer(
  authConnection: string,
): string | undefined {
  return Object.keys(AUTH_CONNECTION_BY_NAMESPACE).find(
    (issuer) => AUTH_CONNECTION_BY_NAMESPACE[issuer] === authConnection,
  );
}
