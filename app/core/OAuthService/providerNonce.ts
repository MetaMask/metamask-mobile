import { bytesToHex, stringToBytes } from '@metamask/utils';
import { sha256 } from '@noble/hashes/sha2';
import { fromByteArray } from 'react-native-quick-base64';
import { AuthConnection } from './OAuthInterface';
import { toBase64UrlSafe } from './OAuthLoginHandlers/utils';

/**
 * Apple writes SHA-256 of the authorize nonce into the ID token. Some stacks
 * hash once more. Accept those digests plus the base64url form of the single digest.
 *
 * @param nonce - The nonce sent to Apple.
 * @returns Claim values that still prove this nonce.
 */
export const appleNonceClaimCandidates = (nonce: string): string[] => {
  const once = sha256(stringToBytes(nonce));
  const onceHex = bytesToHex(once);
  const onceHexNoPrefix = onceHex.slice(2);
  const twiceHex = bytesToHex(sha256(stringToBytes(onceHexNoPrefix)));
  const twiceFromPrefixed = bytesToHex(sha256(stringToBytes(onceHex)));
  return [
    onceHex,
    onceHexNoPrefix,
    twiceHex,
    twiceHex.slice(2),
    twiceFromPrefixed,
    twiceFromPrefixed.slice(2),
    toBase64UrlSafe(fromByteArray(once)),
  ];
};

/**
 * The auth server may echo the client nonce, or put it after a server prefix
 * as `<server-nonce>.<client-nonce>`.
 *
 * @param claimNonce - The ID token `nonce` claim.
 * @param clientNonce - The nonce this client sent.
 * @returns Whether the claim is this client nonce.
 */
export const matchesKeyBoundClientNonce = (
  claimNonce: string,
  clientNonce: string,
): boolean => {
  if (!clientNonce) {
    return false;
  }
  if (claimNonce === clientNonce) {
    return true;
  }
  const separator = claimNonce.lastIndexOf('.');
  return separator > 0 && claimNonce.slice(separator + 1) === clientNonce;
};

/**
 * Whether an ID token nonce claim is the nonce from this one login.
 *
 * @param claimNonce - The ID token `nonce` claim.
 * @param nonce - The nonce sent on this login.
 * @param authConnection - The social provider. Only Apple uses hashed claims.
 * @returns Whether the claim matches.
 */
export const providerNonceMatches = (
  claimNonce: unknown,
  nonce: string,
  authConnection: AuthConnection,
): boolean => {
  if (typeof claimNonce !== 'string' || !claimNonce) {
    return false;
  }
  if (matchesKeyBoundClientNonce(claimNonce, nonce)) {
    return true;
  }
  if (authConnection !== AuthConnection.Apple) {
    return false;
  }
  return appleNonceClaimCandidates(nonce).includes(claimNonce);
};
