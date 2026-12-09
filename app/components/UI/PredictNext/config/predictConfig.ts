import {
  array,
  boolean,
  coerce,
  mask,
  object,
  optional,
  string,
  unknown,
} from '@metamask/superstruct';
import {
  resolveBundledAuthenticationProfile,
  type VenueAuthenticationProfile,
} from '../auth/venueAuthProfiles';

export const DEFAULT_KALSHI_AUTH_PROFILE_ID = 'kalshi-a2t-v1';

/**
 * Rollout input to Active Venue resolution. See `docs/active-venue.md`.
 */
export interface PredictConfig {
  /**
   * `false` selects the legacy Polymarket lane. It is not a kill switch:
   * legacy availability stays with `predictTradingEnabled`.
   */
  enabled: boolean;
  /** Per-Venue rollout; turning a Venue off is also its kill switch. */
  venues: {
    polymarket: { enabled: boolean };
    /**
     * `authProfileId` selects a bundled authentication profile (see
     * `resolveBundledAuthenticationProfile`) by id. Remote configuration may
     * only choose among bundled profiles; it cannot supply or override
     * cryptographic instructions. An omitted id selects
     * `DEFAULT_KALSHI_AUTH_PROFILE_ID`. An id this build does not bundle
     * leaves Kalshi authentication off.
     *
     * The same rule holds for `revokedPayloadSigningKeyIds` and the deposit
     * signing keys in `auth/kalshiDepositSigningKeys.ts`: the keys ship in
     * the build, and remote configuration can only revoke a bundled `kid`.
     * No field here can add, replace or re-point key material, which is why
     * this list is the shape it is and why the schema above strips anything
     * that is not a `kid`.
     */
    kalshi: {
      enabled: boolean;
      authProfileId?: string;
      /**
       * `kid` values to stop trusting immediately, so a compromised deposit
       * signing key can be killed in seconds without a release. This is the
       * only remote input the bundled key set accepts, and it only subtracts:
       * see `selectUsableKalshiDepositSigningKeys`. An unknown `kid` matches
       * nothing and is ignored.
       *
       * Optional in the flag, where `parsePredictConfig` always resolves it to
       * an array (empty when omitted). A config built by hand may leave it
       * out, so readers default it rather than assuming presence.
       */
      revokedPayloadSigningKeyIds?: readonly string[];
    };
  };
  /** Whether a Venue Selection Preference is honored. */
  venueSelection: { enabled: boolean };
}

export const DEFAULT_PREDICT_CONFIG: PredictConfig = {
  enabled: false,
  venues: {
    polymarket: { enabled: true },
    kalshi: { enabled: false, revokedPayloadSigningKeyIds: [] },
  },
  venueSelection: { enabled: false },
};

/**
 * A `kid` is a short label, not a document. Narrowing it here is what keeps
 * the revocation list from becoming a second channel for key material: a PEM
 * block, a serialized JWK or a base64 blob is not a `kid`, so it never
 * survives parsing. The regex is deliberately loose enough for any plausible
 * Kalshi identifier and tight enough to exclude whitespace and `+/=`.
 */
const REVOCATION_KID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/**
 * The revocation list as the config carries it: an array of `kid` strings.
 *
 * The coercion is the whole reason this field cannot be a plain
 * `optional(array(string()))`: that throws on a non-array or on one junk
 * entry, which would drop the entire `predictConfig` and break unrelated
 * consumers like the Venue rollout flags. Here, anything that is not a `kid`
 * string is dropped instead, and an absent field reads as no revocations.
 */
const revokedPayloadSigningKeyIdsSchema = coerce(
  array(string()),
  unknown(),
  (value) =>
    Array.isArray(value)
      ? value.filter(
          (entry): entry is string =>
            typeof entry === 'string' && REVOCATION_KID.test(entry),
        )
      : [],
);

const enabledSchema = object({ enabled: boolean() });
const kalshiSchema = object({
  enabled: boolean(),
  authProfileId: optional(string()),
  revokedPayloadSigningKeyIds: revokedPayloadSigningKeyIdsSchema,
});
const predictConfigSchema = object({
  enabled: boolean(),
  venues: object({
    polymarket: enabledSchema,
    kalshi: kalshiSchema,
  }),
  venueSelection: enabledSchema,
});

export const parsePredictConfig = (value: unknown): PredictConfig => {
  try {
    // `mask`, not `assert`: it keeps only the fields the schema names, so a
    // flag payload cannot smuggle a key, a `kid` or a document past the type.
    // The cast is the one place the schema and the interface meet; the runtime
    // shape is the schema's.
    return mask(value, predictConfigSchema) as PredictConfig;
  } catch {
    return DEFAULT_PREDICT_CONFIG;
  }
};

/**
 * Resolves the bundled Kalshi authentication profile the config selects,
 * independent of whether Predict or the Kalshi venue is enabled. An omitted
 * id selects the default profile. An id this build does not bundle returns
 * undefined.
 */
export const resolveSelectedAuthProfile = (
  config: PredictConfig,
): VenueAuthenticationProfile | undefined =>
  resolveBundledAuthenticationProfile(
    config.venues.kalshi.authProfileId ?? DEFAULT_KALSHI_AUTH_PROFILE_ID,
  );

/**
 * Resolves the bundled Kalshi authentication profile the current config
 * selects, or undefined when Predict, the Kalshi venue, or the selected
 * profile id is not available.
 */
export const resolveVenueAuthProfile = (
  config: PredictConfig,
): VenueAuthenticationProfile | undefined => {
  if (!config.enabled || !config.venues.kalshi.enabled) {
    return undefined;
  }
  return resolveSelectedAuthProfile(config);
};
