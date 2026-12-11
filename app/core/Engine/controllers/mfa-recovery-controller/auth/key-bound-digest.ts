import { bytesToHex, sha256, stringToBytes } from '@metamask/utils';

/**
 * Computes the SHA-256 digest binding a recovery request's proof public key,
 * request hash, and expiry, as the escrow verifies in SIWE and social nonces.
 */
export async function keyBoundDigest(
  proofPublicKey: Uint8Array,
  requestHash: string,
  notAfter: number,
): Promise<Uint8Array> {
  return await sha256(
    stringToBytes(
      JSON.stringify([bytesToHex(proofPublicKey), requestHash, notAfter]),
    ),
  );
}
