import type { RemoteFeatureFlagControllerState } from '@metamask/remote-feature-flag-controller';
import { createSelector } from 'reselect';
import {
  selectRemoteFeatureFlagControllerState,
  selectRemoteFeatureFlags,
} from '../../../../selectors/featureFlagController';
import type { StateWithPartialEngine } from '../../../../selectors/featureFlagController/types';
import type { KalshiDepositSigningKey } from '../config/kalshiDepositSigningKeys';
import {
  parsePredictConfig,
  type SigningProfilePin,
} from '../config/predictConfig';

/** Reads the controller's already version-resolved, override-aware value. */
export const selectPredictConfig = createSelector(
  selectRemoteFeatureFlags,
  (flags) => parsePredictConfig(flags.predictConfig),
);

// Only a successful flag fetch renews this window.
export const SIGNING_FLAG_MAX_AGE_MS = 60 * 60 * 1000;

export const isSigningFlagFresh = (timestamp: number): boolean => {
  const age = Date.now() - timestamp;
  return (
    Number.isSafeInteger(timestamp) &&
    timestamp > 0 &&
    age >= 0 &&
    age < SIGNING_FLAG_MAX_AGE_MS
  );
};

/** Recheck at each signing boundary, even when the flag state is unchanged. */
export const selectSigningProfilePin = (
  flags: RemoteFeatureFlagControllerState | undefined,
): SigningProfilePin | undefined => {
  if (
    !flags ||
    !isSigningFlagFresh(flags.cacheTimestamp) ||
    Object.hasOwn(flags.localOverrides ?? {}, 'predictConfig')
  ) {
    return undefined;
  }
  const config = parsePredictConfig(flags.remoteFeatureFlags?.predictConfig);
  const { kalshi } = config.venues;
  return config.enabled && kalshi.enabled ? kalshi.signingProfile : undefined;
};

export type KalshiDepositSigningKeySet =
  | {
      status: 'ready';
      aud: string;
      keys: readonly [KalshiDepositSigningKey, ...KalshiDepositSigningKey[]];
    }
  | { status: 'unverified'; reason: 'flags-not-loaded' | 'venue-disabled' }
  | { status: 'unverified'; reason: 'no-usable-keys' | 'missing-audience' };

/**
 * Read the current environment's signing keys and expected audience without
 * fetching. PRED-1669 must refuse every `unverified` result and alert on
 * `no-usable-keys` or `missing-audience`. No result lets it skip verification.
 *
 * Call at the verification boundary, not in `useSelector`: the result is
 * recomputed from the clock on each call and does not have stable identity.
 * A loaded snapshot can be cached; it does not prove a recent flag refresh.
 */
export const selectKalshiDepositSigningKeySet = (
  state: StateWithPartialEngine,
): KalshiDepositSigningKeySet => {
  // Before the flags load, the rollout defaults are not permission to deposit.
  if (
    (selectRemoteFeatureFlagControllerState(state)?.cacheTimestamp ?? 0) <= 0
  ) {
    return { status: 'unverified', reason: 'flags-not-loaded' };
  }

  const config = selectPredictConfig(state);
  const { enabled, aud, allowedKeys } = config.venues.kalshi;
  if (!config.enabled || !enabled) {
    return { status: 'unverified', reason: 'venue-disabled' };
  }

  // Evaluate time on every call so the same flag can admit or retire a key.
  const now = Date.now();
  const [first, ...rest] =
    allowedKeys?.filter(
      ({ revoked, notBefore, expiresAt }) =>
        !revoked &&
        (notBefore === undefined || Date.parse(notBefore) <= now) &&
        (expiresAt === undefined || now < Date.parse(expiresAt)),
    ) ?? [];
  if (!first) {
    return { status: 'unverified', reason: 'no-usable-keys' };
  }
  if (!aud) {
    return { status: 'unverified', reason: 'missing-audience' };
  }

  return { status: 'ready', aud, keys: [first, ...rest] };
};
