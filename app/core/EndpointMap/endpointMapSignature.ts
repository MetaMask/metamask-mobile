import { ed25519 } from '@noble/curves/ed25519';
import { hexToBytes, utf8ToBytes } from '@noble/hashes/utils';
import { base64ToBytes } from '@metamask/utils';

const SIGNATURE_FIELDS = new Set(['keyId', 'signature']);

// UTF-16 code unit order, the same as the registry's default `sort()`.
// `localeCompare` would change the signed bytes.
function compareCodeUnits(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  return left > right ? 1 : 0;
}

/**
 * JSON with object keys sorted at every level and no whitespace. Must stay
 * byte-identical to `canonicalJson` in mm-config-registry
 * (`scripts/endpoint-map-utils.js`), which produces the signed bytes.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort(compareCodeUnits);
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The signed bytes: the document without `keyId` and `signature`. */
export function getSigningPayload(document: Record<string, unknown>): string {
  const unsigned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(document)) {
    if (!SIGNATURE_FIELDS.has(key)) {
      unsigned[key] = value;
    }
  }
  return canonicalJson(unsigned);
}

/**
 * Verifies the registry's Ed25519 signature. `publicKeys` maps `keyId` to a
 * raw 32-byte public key in hex. Unknown key ids and malformed input fail.
 */
export function verifyEndpointMapSignature(
  document: Record<string, unknown>,
  publicKeys: Readonly<Record<string, string>>,
): boolean {
  const { keyId, signature } = document;
  if (typeof keyId !== 'string' || typeof signature !== 'string') {
    return false;
  }
  const publicKeyHex = Object.prototype.hasOwnProperty.call(publicKeys, keyId)
    ? publicKeys[keyId]
    : undefined;
  if (!publicKeyHex) {
    return false;
  }
  try {
    return ed25519.verify(
      base64ToBytes(signature),
      utf8ToBytes(getSigningPayload(document)),
      hexToBytes(publicKeyHex),
    );
  } catch {
    return false;
  }
}
