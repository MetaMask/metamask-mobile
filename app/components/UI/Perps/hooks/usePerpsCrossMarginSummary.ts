import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  getCrossMarginRatioTone,
  type CrossMarginRatioTone,
  type PerpsAccountSummary,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { selectPerpsCrossMarginEnabledFlag } from '../selectors/featureFlags';
import { selectPerpsOrderProvider } from '../selectors/perpsController';
import { usePerpsLiveAccount, usePerpsLivePositions } from './stream';
import {
  calculateCrossMarginAccountSummaryFromAccount,
  getCrossMarginSummaryThrottleMs,
} from '../utils/crossMarginSummary';
import {
  CROSS_MARGIN_SUMMARY_THROTTLE_MS,
  PROVIDER_CONFIG,
} from '../constants/perpsConfig';
import { matchesPerpsProvider } from '../utils/marketUtils';

export interface UsePerpsCrossMarginSummaryOptions {
  /** Whether to subscribe to account and position updates. */
  enabled?: boolean;
  /**
   * Throttle for account and position updates on a product-default
   * connection (default: `CROSS_MARGIN_SUMMARY_THROTTLE_MS`). A 2G or 3G
   * connection raises it.
   */
  throttleMs?: number;
  /**
   * Venue whose margin is summarized when several venues are aggregated
   * (default: the venue orders route to).
   */
  providerId?: PerpsProviderType;
}

export interface UsePerpsCrossMarginSummaryReturn extends PerpsAccountSummary {
  /** Venue the metrics describe when several venues are aggregated. */
  providerId: PerpsProviderType;
  /** Whether the cross margin feature flag is on. */
  isCrossMarginEnabled: boolean;
  /** Whether the account holds cross margin exposure. */
  hasCrossExposure: boolean;
  /** Color tone for the account ratio. */
  tone?: CrossMarginRatioTone;
}

/**
 * Live cross margin metrics for the selected perps account: account ratio,
 * maintenance margin, account leverage and cross margin usage.
 */
export const usePerpsCrossMarginSummary = (
  options: UsePerpsCrossMarginSummaryOptions = {},
): UsePerpsCrossMarginSummaryReturn => {
  const { enabled = true, throttleMs = CROSS_MARGIN_SUMMARY_THROTTLE_MS } =
    options;
  const orderProviderId = useSelector(selectPerpsOrderProvider);
  // Before the controller resolves a venue, read the product default, as the
  // streams do: otherwise an aggregated account has no venue to summarize
  // while every venue's cross positions still count as exposure.
  const liveProviderId = orderProviderId ?? PROVIDER_CONFIG.DefaultProvider;
  const providerId = options.providerId ?? liveProviderId;
  const isCrossMarginEnabled = useSelector(selectPerpsCrossMarginEnabledFlag);
  const isActive = enabled && isCrossMarginEnabled;
  // UX matrix (app/util/deviceCapability/README.md): the tiers are read
  // separately, and a `null` tier keeps the product default.
  const networkTier = useNetworkTier();
  const streamThrottleMs = getCrossMarginSummaryThrottleMs({
    throttleMs,
    hardwareTier: getHardwareTier(),
    networkTier,
  });

  const { account } = usePerpsLiveAccount({
    enabled: isActive,
    throttleMs: streamThrottleMs,
  });
  const { positions } = usePerpsLivePositions({
    enabled: isActive,
    throttleMs: streamThrottleMs,
  });

  const hasCrossPosition = useMemo(
    () =>
      positions.some(
        (position) =>
          position.leverage?.type === 'cross' &&
          matchesPerpsProvider(position.providerId, providerId),
      ),
    [positions, providerId],
  );

  return useMemo(() => {
    const summary = calculateCrossMarginAccountSummaryFromAccount(
      isActive ? account : null,
      providerId,
      liveProviderId,
    );
    const hasMaintenanceMargin =
      summary.maintenanceMargin !== undefined && summary.maintenanceMargin > 0;
    const hasCrossExposure =
      isActive && (hasCrossPosition || hasMaintenanceMargin);

    return {
      ...summary,
      providerId,
      isCrossMarginEnabled,
      hasCrossExposure,
      tone: getCrossMarginRatioTone(summary.accountRatio),
    };
  }, [
    account,
    hasCrossPosition,
    isActive,
    isCrossMarginEnabled,
    liveProviderId,
    providerId,
  ]);
};
