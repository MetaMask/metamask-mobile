import {
  base64ToBytes,
  concatBytes,
  stringToBytes,
} from '@metamask/byte-utils';
import { isPlainObject } from '@metamask/type-utils';
import { p256 } from '@noble/curves/nist';
import { sha256 } from '@noble/hashes/sha2';
import Logger from '../../../../../util/Logger';
import type { KalshiDepositSigningKey } from '../../config/kalshiDepositSigningKeys';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../../config/depositEnvironment';
import type { KalshiDepositSigningKeySet } from '../../selectors/predictConfig';
import type { PredictFundingPlan } from '../../types';
import { toUsdcBaseUnits } from './usdcTransfer';

const MAX_TOKEN_LIFETIME_SECONDS = 900;
const CLOCK_SKEW_MS = 30_000;
const NON_BASE64URL = /[^A-Za-z0-9_-]/u;

type UnverifiedKeySetReason = Extract<
  KalshiDepositSigningKeySet,
  { status: 'unverified' }
>['reason'];

type SignatureFailureReason =
  | UnverifiedKeySetReason
  | 'missing-signature'
  | 'missing-signature-type'
  | 'unsupported-signature-type'
  | 'malformed-signature'
  | 'unsupported-algorithm'
  | 'unsupported-header'
  | 'unknown-kid'
  | 'key-revoked'
  | 'key-not-yet-valid'
  | 'key-expired'
  | 'invalid-signature'
  | 'malformed-claims'
  | 'audience-mismatch'
  | 'missing-expected-subject'
  | 'user-mismatch'
  | 'deposit-id-mismatch'
  | 'address-mismatch'
  | 'network-mismatch'
  | 'token-contract-mismatch'
  | 'amount-mismatch'
  | 'invalid-token-window'
  | 'token-not-yet-valid'
  | 'invalid-plan-expiry'
  | 'expired';

export type KalshiDepositSignatureVerification =
  | { status: 'verified' }
  | { status: 'unverified'; reason: SignatureFailureReason };

interface VerificationContext {
  /** Predict's operation ID, for the configuration alert only. */
  operationId: string;
  /** Client-trusted Kalshi subject for the active user; never from the plan or Predict API. */
  expectedSubject: string | undefined;
  /** Current device time in milliseconds; defaults to Date.now(). */
  now?: number;
}

/** Decode a JWS segment using the repo's standard base64 decoder. */
function decodeBase64Url(segment: string): Uint8Array {
  return base64ToBytes(
    segment
      .replaceAll('-', '+')
      .replaceAll('_', '/')
      .padEnd(Math.ceil(segment.length / 4) * 4, '='),
  );
}

/** JSON in a compact JWT must be a UTF-8 object. */
function decodeJsonObject(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
    return isPlainObject(value) ? value : null;
  } catch {
    return null;
  }
}

/** Only loaded but unusable signing configuration merits an alert. */
function alertOnKeySetFailure(
  reason: UnverifiedKeySetReason,
  operationId: string,
): void {
  if (reason === 'no-usable-keys' || reason === 'missing-audience') {
    Logger.error(
      new Error('PredictNext: Kalshi deposit signing config unavailable'),
      {
        tags: { feature: 'predict', venue: 'kalshi', reason },
        extras: { operationId },
      },
    );
  }
}

/** Bind the signed destination and integer-cent amount to the actual transfer. */
function checkPlanClaims(
  claims: Record<string, unknown>,
  plan: PredictFundingPlan,
): SignatureFailureReason | undefined {
  if (!plan.venueDepositId || claims.deposit_id !== plan.venueDepositId) {
    return 'deposit-id-mismatch';
  }
  if (
    typeof claims.address !== 'string' ||
    claims.address.toLowerCase() !== plan.depositAddress.toLowerCase()
  ) {
    return 'address-mismatch';
  }
  const network = [BASE_DEPOSIT_NETWORK, BASE_SEPOLIA_DEPOSIT_NETWORK].find(
    ({ chainId }) => chainId === plan.chainId,
  );
  if (claims.network !== 'base' || !network) {
    return 'network-mismatch';
  }
  const contract = plan.tokenContract.toLowerCase();
  if (
    typeof claims.token_contract_address !== 'string' ||
    claims.token_contract_address.toLowerCase() !== contract ||
    // Both environments say "base". The contract binds the signature to one chain.
    network.usdc.address.toLowerCase() !== contract ||
    (claims.token_currency !== undefined &&
      (typeof claims.token_currency !== 'string' ||
        claims.token_currency.toLowerCase() !== 'usdc'))
  ) {
    return 'token-contract-mismatch';
  }
  const cents = claims.amount_cents;
  // 1 cent of USDC is 10,000 of its 6-decimal base units. Never round.
  if (
    typeof cents !== 'number' ||
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    BigInt(cents) * 10_000n !== toUsdcBaseUnits(plan.amount)
  ) {
    return 'amount-mismatch';
  }
  return undefined;
}

/** Check both deadlines. Skew allows a slow device to see a slightly future
 * issuance time, but never extends a deadline or a key's validity window. */
function checkTimeClaims(
  { iat, exp, nbf }: Record<string, unknown>,
  planExpiresAt: string,
  now: number,
): SignatureFailureReason | undefined {
  if (
    typeof iat !== 'number' ||
    !Number.isSafeInteger(iat) ||
    iat <= 0 ||
    typeof exp !== 'number' ||
    !Number.isSafeInteger(exp) ||
    exp <= iat ||
    exp - iat > MAX_TOKEN_LIFETIME_SECONDS ||
    (nbf !== undefined &&
      (typeof nbf !== 'number' ||
        !Number.isSafeInteger(nbf) ||
        nbf <= 0 ||
        nbf >= exp))
  ) {
    return 'invalid-token-window';
  }
  const deadline = Date.parse(planExpiresAt);
  if (!Number.isFinite(deadline) || deadline > exp * 1000) {
    return 'invalid-plan-expiry';
  }
  if (now >= exp * 1000 || now >= deadline) {
    return 'expired';
  }
  if (Math.max(iat, nbf ?? iat) * 1000 > now + CLOCK_SKEW_MS) {
    return 'token-not-yet-valid';
  }
  return undefined;
}

interface CompactDepositJws {
  kid: unknown;
  signingInput: string;
  payloadBytes: Uint8Array;
  signatureBytes: Uint8Array;
}

/** Parse and validate compact-JWS framing and the protected header, without selecting a key. */
function parseDepositJws(
  signature: string,
): CompactDepositJws | SignatureFailureReason {
  const parts = signature.split('.');
  const [header, payload, rawSignature] = parts;
  if (
    parts.length !== 3 ||
    parts.some((part) => !part || NON_BASE64URL.test(part))
  ) {
    return 'malformed-signature';
  }
  let protectedHeader: Record<string, unknown> | null;
  try {
    protectedHeader = decodeJsonObject(decodeBase64Url(header));
  } catch {
    return 'malformed-signature';
  }
  if (!protectedHeader) {
    return 'malformed-signature';
  }
  if (protectedHeader.alg !== 'ES256') {
    return 'unsupported-algorithm';
  }
  // This verifier supports only ordinary compact JWTs, not JWS extensions.
  if (
    protectedHeader.crit !== undefined ||
    protectedHeader.b64 !== undefined ||
    (protectedHeader.typ !== undefined && protectedHeader.typ !== 'JWT')
  ) {
    return 'unsupported-header';
  }
  if (rawSignature.length !== 86) {
    return 'malformed-signature';
  }
  try {
    return {
      kid: protectedHeader.kid,
      signingInput: `${header}.${payload}`,
      payloadBytes: decodeBase64Url(payload),
      signatureBytes: decodeBase64Url(rawSignature),
    };
  } catch {
    return 'malformed-signature';
  }
}

/** Check the matching trusted key at the point of use and authenticate the payload bytes. */
function authenticateDepositJws(
  {
    kid: headerKid,
    signingInput,
    payloadBytes,
    signatureBytes,
  }: CompactDepositJws,
  keys: readonly KalshiDepositSigningKey[],
  now: number,
): Record<string, unknown> | SignatureFailureReason {
  const key = keys.find(({ kid }) => kid === headerKid);
  if (!key) {
    return 'unknown-kid';
  }
  // A fresh selector filters unusable keys out. Check again so an older
  // selection cannot outlive a key's expiry.
  if (key.revoked) {
    return 'key-revoked';
  }
  if (key.notBefore !== undefined && now < Date.parse(key.notBefore)) {
    return 'key-not-yet-valid';
  }
  if (key.expiresAt !== undefined && now >= Date.parse(key.expiresAt)) {
    return 'key-expired';
  }

  try {
    const publicKey = concatBytes([
      Uint8Array.of(4),
      decodeBase64Url(key.x),
      decodeBase64Url(key.y),
    ]);
    // JWS signs the original ASCII segments, and ES256 accepts both S forms.
    const digest = sha256(stringToBytes(signingInput));
    if (
      !p256.verify(signatureBytes, digest, publicKey, {
        format: 'compact',
        prehash: false,
        lowS: false,
      })
    ) {
      return 'invalid-signature';
    }
  } catch {
    return 'invalid-signature';
  }
  return decodeJsonObject(payloadBytes) ?? 'malformed-claims';
}

/** Verify the relayed JWS against the exact plan that would be paid. Select
 * keys at the point of use. Pass the parsed wallet-transfer step (`deposit.next`)
 * before projecting it to transfer fields only. This does not replace the
 * wallet's intent or minimum remaining time checks. Never pass an API-provided
 * subject here. */
export function verifyKalshiDepositSignature(
  plan: PredictFundingPlan,
  keySet: KalshiDepositSigningKeySet,
  { operationId, expectedSubject, now = Date.now() }: VerificationContext,
): KalshiDepositSignatureVerification {
  const unverified = (
    reason: SignatureFailureReason,
  ): KalshiDepositSignatureVerification => ({ status: 'unverified', reason });

  if (keySet.status === 'unverified') {
    alertOnKeySetFailure(keySet.reason, operationId);
    return unverified(keySet.reason);
  }
  if (!Number.isFinite(now)) {
    return unverified('invalid-token-window');
  }
  const { signature, signatureType } = plan;
  if (signatureType != null && signatureType !== 'JWT') {
    return unverified('unsupported-signature-type');
  }
  if (!signature) {
    return unverified('missing-signature');
  }
  if (signatureType == null) {
    return unverified('missing-signature-type');
  }

  const jws = parseDepositJws(signature);
  if (typeof jws === 'string') {
    return unverified(jws);
  }
  const claims = authenticateDepositJws(jws, keySet.keys, now);
  if (typeof claims === 'string') {
    return unverified(claims);
  }
  if (claims.aud !== keySet.aud) {
    return unverified('audience-mismatch');
  }
  if (!expectedSubject?.trim()) {
    return unverified('missing-expected-subject');
  }
  if (claims.sub !== expectedSubject) {
    return unverified('user-mismatch');
  }
  const reason =
    checkPlanClaims(claims, plan) ??
    checkTimeClaims(claims, plan.planExpiresAt, now);
  return reason ? unverified(reason) : { status: 'verified' };
}
