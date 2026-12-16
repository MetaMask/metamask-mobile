import { hasProperty } from '@metamask/utils';
import { createSelector } from 'reselect';
import { selectRemoteFeatureFlags } from '..';
import { FeatureFlagNames } from '../../../constants/featureFlags';
import { validatedVersionGatedFeatureFlag } from '../../../util/remoteFeatureFlag';

const DEFAULT_WALLET_CONNECT_SOLANA_ENABLED = false;

/**
 * Selector for the WalletConnect Solana multichain adapter feature flag.
 *
 * Resolution order:
 * 1. Returns `false` when basic functionality is disabled (via `selectRemoteFeatureFlags`).
 * 2. Boolean dev-tool local override (or boolean remote flag) takes precedence.
 * 3. Remote version-gated flag via `validatedVersionGatedFeatureFlag`.
 * 4. Default (`false`) when absent, undefined, or invalid.
 */
export const selectWalletConnectSolanaEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): boolean => {
    if (
      !hasProperty(
        remoteFeatureFlags,
        FeatureFlagNames.walletConnectSolanaEnabled,
      )
    ) {
      return DEFAULT_WALLET_CONNECT_SOLANA_ENABLED;
    }

    const rawFlag =
      remoteFeatureFlags[FeatureFlagNames.walletConnectSolanaEnabled];

    if (typeof rawFlag === 'boolean') {
      return rawFlag;
    }

    return (
      validatedVersionGatedFeatureFlag(rawFlag) ??
      DEFAULT_WALLET_CONNECT_SOLANA_ENABLED
    );
  },
);
