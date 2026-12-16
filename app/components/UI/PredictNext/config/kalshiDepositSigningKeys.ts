import {
  array,
  boolean,
  coerce,
  literal,
  mask,
  object,
  optional,
  refine,
  string,
  unknown,
  type Infer,
} from '@metamask/superstruct';
import {
  base64ToBytes,
  bytesToBase64,
  concatBytes,
  stringToBytes,
} from '@metamask/utils';
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { timestamp } from '../contracts/v1/primitives';

export const nonBlankString = refine(
  string(),
  'NonBlankString',
  (value) => value.trim().length > 0,
);

// 32 bytes in unpadded base64url. The last character must have zero pad bits.
const base64Url32 = refine(string(), 'Base64Url32', (value) =>
  /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/u.test(value),
);

// Date.parse has millisecond precision. Reject bounds it would round down.
const keyWindowTimestamp = refine(
  timestamp,
  'KalshiKeyWindowTimestamp',
  (value) => value.length <= 24,
);

const signingKeySchema = refine(
  object({
    kid: nonBlankString,
    alg: literal('ES256'),
    kty: literal('EC'),
    crv: literal('P-256'),
    x: base64Url32,
    y: base64Url32,
    thumbprint: base64Url32,
    notBefore: optional(keyWindowTimestamp),
    expiresAt: optional(keyWindowTimestamp),
    revoked: boolean(),
  }),
  'KalshiKeyValidityWindow',
  ({ notBefore, expiresAt }) =>
    notBefore === undefined ||
    expiresAt === undefined ||
    Date.parse(notBefore) < Date.parse(expiresAt),
);

export type KalshiDepositSigningKey = Readonly<Infer<typeof signingKeySchema>>;

/** Decode a validated 32-byte coordinate with standard base64 and one pad. */
const decodeCoordinate = (value: string): Uint8Array =>
  base64ToBytes(`${value.replaceAll('-', '+').replaceAll('_', '/')}=`);

/** Check the curve point and compare the RFC 7638 hash of the public JWK. */
function matchesPublicKey({
  crv,
  kty,
  x,
  y,
  thumbprint,
}: KalshiDepositSigningKey): boolean {
  const point = concatBytes([
    Uint8Array.of(4),
    decodeCoordinate(x),
    decodeCoordinate(y),
  ]);
  if (!p256.utils.isValidPublicKey(point, false)) {
    return false;
  }

  const canonicalJwk = JSON.stringify({ crv, kty, x, y });
  const computed = bytesToBase64(sha256(stringToBytes(canonicalJwk)))
    .slice(0, -1) // SHA-256 has exactly one padding character.
    .replaceAll('+', '-')
    .replaceAll('/', '_');
  return thumbprint === computed;
}

/** Drop malformed entries without converting their fields or rejecting rollout flags. */
export const allowedKeysSchema = coerce(
  optional(array(signingKeySchema)),
  unknown(),
  (value) => {
    if (!Array.isArray(value)) {
      return undefined;
    }

    const keysById = new Map<string, KalshiDepositSigningKey | null>();
    for (const entry of value as unknown[]) {
      try {
        const key = mask(entry, signingKeySchema);
        if (matchesPublicKey(key)) {
          // Reject all otherwise valid entries for an ambiguous kid.
          keysById.set(key.kid, keysById.has(key.kid) ? null : key);
        }
      } catch {
        // Keep this parser side-effect free. The verifier owns alerts.
      }
    }
    return [...keysById.values()].filter((key) => key !== null);
  },
);
