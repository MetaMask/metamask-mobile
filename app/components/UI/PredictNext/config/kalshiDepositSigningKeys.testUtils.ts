// Use Node's crypto in tests to generate keys and independently hash their JWKs.
// eslint-disable-next-line import-x/no-nodejs-modules
import { createHash, generateKeyPairSync } from 'node:crypto';
import type { KalshiDepositSigningKey } from './kalshiDepositSigningKeys';

/** Compute a fixture thumbprint independently of the mobile parser. */
export function fixtureThumbprint({ kty, crv, x, y }: JsonWebKey): string {
  return createHash('sha256')
    .update(JSON.stringify({ crv, kty, x, y }))
    .digest('base64url');
}

/** Generate a real P-256 public key for tests without retaining its private key. */
export function createDepositSigningKey(kid: string): KalshiDepositSigningKey {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const { kty, crv, x, y } = publicKey.export({ format: 'jwk' });
  if (kty !== 'EC' || crv !== 'P-256' || !x || !y) {
    throw new Error('Expected a P-256 public JWK');
  }
  return {
    kty,
    crv,
    x,
    y,
    kid,
    alg: 'ES256',
    thumbprint: fixtureThumbprint({ kty, crv, x, y }),
    revoked: false,
  };
}
