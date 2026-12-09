import type { RootState } from '../../../../reducers';
import {
  getKalshiDepositSigningKeyEnv,
  resolveKalshiDepositSigningKeySet,
  type KalshiDepositSigningKeySetResult,
} from '../auth/kalshiDepositSigningKeys';
import type { PredictConfig } from '../config/predictConfig';
import { selectPredictConfig } from './predictConfig';

/**
 * Whether a deposit destination is meant to be verified against Kalshi's
 * signature.
 *
 * Verification itself lands in PRED-1669, which owns the switch that turns it
 * on. Until that exists, the honest reading of "we are verifying" is that the
 * Kalshi lane is live, because a live lane will read deposit addresses. That
 * makes an unshipped production key set an alert the moment Kalshi is turned
 * on rather than a silent empty array, and it raises nothing while the lane is
 * off, which is today's default. PRED-1669 should replace this body, not its
 * call site.
 */
export const isKalshiDepositVerificationEnabled = (
  config: PredictConfig,
): boolean => config.enabled && config.venues.kalshi.enabled;

/**
 * The usable Kalshi deposit signing keys and expected `aud` for this build's
 * environment, minus revoked, expired and not-yet-valid entries.
 *
 * Synchronous and offline: the key set is part of the build, so this never
 * reads the network, never waits, and cannot be told a different answer by the
 * Predict API. The only remote input is `revokedPayloadSigningKeyIds`, which
 * subtracts.
 *
 * Not memoised on purpose. Both the environment and `now` are read per call,
 * and a cached result would freeze an `expiresAt` decision at whatever time it
 * was first asked for. It is a handful of keys, so the recomputation is free.
 *
 * Returns a result discriminated on `usable`, so a caller cannot read an empty
 * key array as "nothing to verify here". `alert` is the signal PRED-1669 fails
 * closed and reports on.
 */
export const selectKalshiDepositSigningKeySet = (
  state: RootState,
): KalshiDepositSigningKeySetResult => {
  const config = selectPredictConfig(state);
  return resolveKalshiDepositSigningKeySet({
    env: getKalshiDepositSigningKeyEnv(),
    revokedKeyIds: config.venues.kalshi.revokedPayloadSigningKeyIds ?? [],
    verificationEnabled: isKalshiDepositVerificationEnabled(config),
    now: Date.now(),
  });
};
