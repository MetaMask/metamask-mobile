import { ApiEnv, getApiEnv } from '../../../../core/apiEnv';
import {
  resolvePredictCluster,
  type ClusterReading,
} from '../config/predictClusterUrls';

/**
 * The public keys Kalshi signs deposit addresses with, bundled in the build
 * and selected by API environment.
 *
 * Kalshi returns each `deposit_addresses[]` entry with a compact JWS (RFC
 * 7515) over its claims. Verifying that signature is only worth anything if
 * the key was not handed over by the same service that handed over the
 * address, so the key set ships in the app. Remote configuration may pick a
 * profile id and revoke a `kid`; it can never supply key material. That is
 * the same rule `predictConfig.ts` states for authentication profiles and
 * `venueAuthProfiles.ts` enforces for device keys.
 *
 * The consequence of bundling is deliberate: a compromised remote config can
 * only cause a denial of service, because subtracting keys is all it can do.
 * Verification itself is PRED-1669; this module only makes the material
 * exist, typed and selectable.
 */

/**
 * A P-256 public key as a JWK. These four members in lexicographic order are
 * exactly what the RFC 7638 thumbprint hashes, so the JWK carries no other
 * member. A PEM string has no place here: Kalshi publishes a JWK, and a PEM
 * would invite an algorithm identifier of its own.
 */
export interface KalshiDepositSigningKeyJwk {
  readonly kty: 'EC';
  readonly crv: 'P-256';
  readonly x: string;
  readonly y: string;
}

/**
 * One trusted public key.
 *
 * The shape is fixed. There is no algorithm negotiation: `alg` is the literal
 * `ES256`, one of only two signature algorithms the JWS profile allows for a
 * P-256 key, and Kalshi signs with the other one never.
 */
export interface KalshiDepositSigningKey {
  /** The `kid` the JWS protected header must name. Required. */
  readonly kid: string;
  readonly alg: 'ES256';
  readonly publicKey: KalshiDepositSigningKeyJwk;
  /** RFC 7638 SHA-256 thumbprint, base64url. The key's canonical identity. */
  readonly thumbprint: string;
  /** ISO 8601. The key is not usable before this instant. */
  readonly notBefore?: string;
  /** ISO 8601. The key is not usable at or after this instant. */
  readonly expiresAt?: string;
}

/** Everything one API environment ships for Kalshi deposit verification. */
export interface KalshiDepositSigningKeySet {
  /** Label of the bundled document, for logs and alert context. */
  readonly revision: string;
  /**
   * The JWS `aud` claim to accept, or `undefined` where Kalshi has not
   * confirmed one. An environment without an audience cannot verify a
   * deposit at all, so a key alone is not enough.
   */
  readonly audience: string | undefined;
  /**
   * Keys bundled in the build, before revocation and the time window. At
   * least two must be usable at once for a rotation to need no release; the
   * rotation ships both, then drops the old one once it stops signing.
   */
  readonly keys: readonly KalshiDepositSigningKey[];
}

/**
 * Demo, published by Kalshi in `#ext-kalshi-metamask` on 2026-12-08 as "now
 * on demo". Its RFC 7638 thumbprint is
 * `ajhCN8jm2akqTB5zopY3diEt3V_3VtlMHhjzKiBGXEI`; the unit tests recompute the
 * thumbprint from the JWK so a mistyped coordinate cannot ship.
 *
 * Kalshi stated no expiry, so the key carries no window. It is retired by
 * bundling a replacement and revoking this `kid`, not by a date nobody
 * promised.
 */
const KALSHI_DEMO_DEPOSIT_SIGNING_KEY: KalshiDepositSigningKey = {
  kid: 'kalshi-demo-isv-deposit-2026-12',
  alg: 'ES256',
  publicKey: {
    kty: 'EC',
    crv: 'P-256',
    x: 'KI_19GcJbwUZ89nXxbwno002wHRg7aztdI8voiFiS3Q',
    y: 'iMkMpQjWuE0dW8LsgUt-c38rVNtq4JFhuKm_ZV1xxdw',
  },
  thumbprint: 'ajhCN8jm2akqTB5zopY3diEt3V_3VtlMHhjzKiBGXEI',
};

/**
 * The demo ISV admin id every signed demo deposit carries in `aud`. Kalshi
 * never published it; it was observed on 2026-12-09. It is admin-instance
 * identity, not key material, so it is safe to bundle and safe to state.
 */
const KALSHI_DEMO_ISV_AUDIENCE = 'c5515c51-4f8a-493e-80e2-c876a4110c42';

/**
 * One set per API environment, keyed by the same `ApiEnv` reading the rest of
 * the app uses for hosts.
 *
 * Production and UAT are present and empty on purpose. Kalshi has published
 * only the demo key and has not confirmed either environment's `aud` (tracked
 * in PRED-1698). An empty set is a legible state this module reports as a
 * refusal, never a crash and never a silently empty array, because PRED-1669
 * has to fail closed and alert on it. Filling either entry is a code change
 * with a real key in it, which is the whole point.
 */
export const BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS: Readonly<
  Record<ApiEnv, KalshiDepositSigningKeySet>
> = {
  [ApiEnv.Dev]: {
    revision: 'kalshi-deposit-signing-keys-demo-2026-12',
    audience: KALSHI_DEMO_ISV_AUDIENCE,
    keys: [KALSHI_DEMO_DEPOSIT_SIGNING_KEY],
  },
  [ApiEnv.Uat]: {
    revision: 'kalshi-deposit-signing-keys-uat-unpublished',
    audience: undefined,
    keys: [],
  },
  [ApiEnv.Prod]: {
    revision: 'kalshi-deposit-signing-keys-prod-unpublished',
    audience: undefined,
    keys: [],
  },
};

/**
 * The API environment whose key set matches the Predict host this build talks
 * to.
 *
 * It defers to `resolvePredictCluster` rather than reading `getApiEnv()`
 * alone, because that function already encodes the local-development case
 * where `MM_API_ENV` is unset but the Predict host is still dev. Reading
 * `getApiEnv()` alone would send a local build to the demo API and the
 * production key set, and the key set must describe the host the app actually
 * calls. `undefined` from `resolvePredictCluster` means prod, so prod is the
 * fail-closed fallback.
 */
export const resolveKalshiDepositSigningKeyEnv = (
  reading: ClusterReading,
): ApiEnv => {
  switch (resolvePredictCluster(reading)) {
    case 'dev':
      return ApiEnv.Dev;
    case 'uat':
      return ApiEnv.Uat;
    default:
      return ApiEnv.Prod;
  }
};

/** Reads the cluster the same way `getPredictApiUrl` does, at call time. */
export const getKalshiDepositSigningKeyEnv = (): ApiEnv =>
  resolveKalshiDepositSigningKeyEnv({
    rawApiEnv: process.env.MM_API_ENV,
    apiEnv: getApiEnv(),
    isDevelopment: __DEV__,
  });

/**
 * Why a set is not usable. Every value is a state PRED-1669 fails closed on;
 * none of them is "assume no signature is expected".
 */
export type KalshiDepositSigningKeySetRefusal =
  /** The caller is not verifying deposits, so no key set is asked for. */
  | 'verification-disabled'
  /** This build ships no key for the environment. */
  | 'no-bundled-keys'
  /** Keys ship, but Kalshi has not confirmed the expected `aud`. */
  | 'no-audience'
  /** Every bundled key is revoked, not yet valid, or expired. */
  | 'no-usable-keys';

interface KalshiDepositSigningKeySetUsable {
  readonly usable: true;
  readonly env: ApiEnv;
  readonly revision: string;
  readonly audience: string;
  readonly keys: readonly KalshiDepositSigningKey[];
  /** Never true for a usable set. Present so callers read one field. */
  readonly alert: false;
}

interface KalshiDepositSigningKeySetUnusable {
  readonly usable: false;
  readonly env: ApiEnv;
  readonly revision: string;
  readonly refusal: KalshiDepositSigningKeySetRefusal;
  /**
   * Verification is meant to run and the set cannot satisfy it. This is the
   * signal PRED-1669 alerts on and refuses the deposit with: an unusable set
   * under a running verifier is a defect, not an empty array to walk past.
   */
  readonly alert: boolean;
}

/**
 * A key set plus the reason it cannot be used.
 *
 * Discriminated on `usable`, so a caller cannot reach `keys` or `audience`
 * without first handling the refusal. That is the type-level half of failing
 * closed: an empty array is not expressible on the usable branch.
 */
export type KalshiDepositSigningKeySetResult =
  | KalshiDepositSigningKeySetUsable
  | KalshiDepositSigningKeySetUnusable;

const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** A P-256 coordinate is 32 bytes, which is 43 base64url characters. */
const P256_COORDINATE_BYTES = 32;

const isBase64UrlCoordinate = (value: unknown): value is string =>
  typeof value === 'string' &&
  BASE64URL.test(value) &&
  // Buffer decodes lazily and tolerates length; compare both to be sure.
  value.length === 43 &&
  Buffer.from(value, 'base64url').length === P256_COORDINATE_BYTES;

/**
 * Whether an entry is the fixed shape, checked at runtime even though the
 * type already says so.
 *
 * Bundled key material is hand-edited data, and a hand-edited `alg` or curve
 * is exactly the kind of mistake that would otherwise be caught only by a
 * production signature failure. Anything that is not a P-256 ES256 key is
 * dropped, not negotiated.
 */
const isFixedShapeKey = (
  key: KalshiDepositSigningKey,
): key is KalshiDepositSigningKey =>
  typeof key.kid === 'string' &&
  key.kid.length > 0 &&
  key.alg === 'ES256' &&
  typeof key.publicKey === 'object' &&
  key.publicKey?.kty === 'EC' &&
  key.publicKey.crv === 'P-256' &&
  isBase64UrlCoordinate(key.publicKey.x) &&
  isBase64UrlCoordinate(key.publicKey.y) &&
  typeof key.thumbprint === 'string' &&
  key.thumbprint.length > 0;

/** `Date.parse` of an ISO 8601 bound, or `undefined` when it is unusable. */
const parseBound = (value: string | undefined): number | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
};

/**
 * A key is inside its window when it has started and has not ended. An
 * unreadable bound fails closed: a window nobody can evaluate is not a window
 * that permits the key.
 */
const isWithinWindow = (key: KalshiDepositSigningKey, now: number): boolean => {
  const notBefore =
    key.notBefore === undefined ? undefined : parseBound(key.notBefore);
  if (key.notBefore !== undefined && notBefore === undefined) {
    return false;
  }
  const expiresAt =
    key.expiresAt === undefined ? undefined : parseBound(key.expiresAt);
  if (key.expiresAt !== undefined && expiresAt === undefined) {
    return false;
  }
  if (notBefore !== undefined && now < notBefore) {
    return false;
  }
  if (expiresAt !== undefined && now >= expiresAt) {
    return false;
  }
  return true;
};

/**
 * The bundled keys that are usable now, in bundled order.
 *
 * Two things subtract from the bundled set and nothing ever adds to it. The
 * time window owns every case Kalshi states as a date: `notBefore` admits a
 * key, `expiresAt` retires one. The remote revocation list owns every case we
 * have to react to before a release ships. A `kid` the build does not bundle
 * matches nothing, so a revocation can never make an unbundled key trusted,
 * and an unknown `kid` is a no-op rather than an error.
 *
 * Revocation is not a substitute for expiry: it is a manual switch that
 * needs a person, while `expiresAt` retires a key on its own. Both are
 * subtractive, so order between them does not matter.
 */
export const selectUsableKalshiDepositSigningKeys = (
  keys: readonly KalshiDepositSigningKey[],
  { revokedKeyIds, now }: { revokedKeyIds: readonly string[]; now: number },
): readonly KalshiDepositSigningKey[] =>
  keys.filter(
    (key) =>
      isFixedShapeKey(key) &&
      !revokedKeyIds.includes(key.kid) &&
      isWithinWindow(key, now),
  );

/**
 * The usable key set and expected `aud` for one bundled set, computed
 * synchronously and without a network read.
 *
 * `revokedKeyIds` comes from remote configuration and is the only remote
 * input; it is applied as a subtraction over bundled `kid` values. Refusal
 * precedence is: verification off, then no keys bundled, then no audience,
 * then every key filtered out. An environment that ships neither keys nor an
 * audience reports the missing keys, because that is the absence the build
 * owner has to fix first; keys without an audience is its own refusal because
 * Kalshi can publish a UAT key before confirming that environment's `aud`
 * (PRED-1698).
 */
export const evaluateKalshiDepositSigningKeySet = ({
  env,
  bundled,
  revokedKeyIds,
  verificationEnabled,
  now,
}: {
  env: ApiEnv;
  bundled: KalshiDepositSigningKeySet;
  revokedKeyIds: readonly string[];
  verificationEnabled: boolean;
  now: number;
}): KalshiDepositSigningKeySetResult => {
  if (!verificationEnabled) {
    return {
      usable: false,
      env,
      revision: bundled.revision,
      refusal: 'verification-disabled',
      alert: false,
    };
  }

  const unusable = (
    refusal: KalshiDepositSigningKeySetRefusal,
  ): KalshiDepositSigningKeySetUnusable => ({
    usable: false,
    env,
    revision: bundled.revision,
    refusal,
    alert: true,
  });

  if (bundled.keys.length === 0) {
    return unusable('no-bundled-keys');
  }

  if (bundled.audience === undefined) {
    return unusable('no-audience');
  }

  const keys = selectUsableKalshiDepositSigningKeys(bundled.keys, {
    revokedKeyIds,
    now,
  });

  if (keys.length === 0) {
    return unusable('no-usable-keys');
  }

  return {
    usable: true,
    env,
    revision: bundled.revision,
    audience: bundled.audience,
    keys,
    alert: false,
  };
};

/**
 * `evaluateKalshiDepositSigningKeySet` for the set this build bundles for
 * `env`. This is the call the deposit flow makes; the evaluation is exported
 * separately so every refusal stays reachable in tests.
 */
export const resolveKalshiDepositSigningKeySet = (options: {
  env: ApiEnv;
  revokedKeyIds: readonly string[];
  verificationEnabled: boolean;
  now: number;
}): KalshiDepositSigningKeySetResult =>
  evaluateKalshiDepositSigningKeySet({
    ...options,
    bundled: BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[options.env],
  });
