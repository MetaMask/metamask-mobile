import {
  boolean,
  coerce,
  is,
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
import {
  allowedKeysSchema,
  nonBlankString,
  type KalshiDepositSigningKey,
} from './kalshiDepositSigningKeys';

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
     * only choose among bundled profiles; it cannot change how the device
     * signs requests. An omitted id selects
     * `DEFAULT_KALSHI_AUTH_PROFILE_ID`. An id this build does not bundle
     * leaves Kalshi authentication off.
     */
    kalshi: {
      enabled: boolean;
      authProfileId?: string;
      /** Kalshi's deposit response keys, separate from device authentication. */
      allowedKeys?: readonly KalshiDepositSigningKey[];
      /** Expected audience of a signed deposit response in this environment. */
      aud?: string;
    };
  };
  /** Whether a Venue Selection Preference is honored. */
  venueSelection: { enabled: boolean };
}

export const DEFAULT_PREDICT_CONFIG: PredictConfig = {
  enabled: false,
  venues: {
    polymarket: { enabled: true },
    kalshi: { enabled: false },
  },
  venueSelection: { enabled: false },
};

const enabledSchema = object({ enabled: boolean() });
// Keep response-signing keys in the flag so rotation needs neither a release
// nor a JWKS fetch. A flag write alone cannot redirect a deposit: the address
// comes in the funding plan from the build-time Predict API host. Never read
// that host from remote config, and the API must never accept a deposit
// destination supplied by the client. An attacker would also need to rewrite
// the API response.
const kalshiSchema = object({
  enabled: boolean(),
  authProfileId: optional(string()),
  allowedKeys: allowedKeysSchema,
  aud: coerce(optional(nonBlankString), unknown(), (value) =>
    is(value, nonBlankString) ? value : undefined,
  ),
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
    return mask(value, predictConfigSchema);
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
