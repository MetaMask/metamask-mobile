import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { PerpsActiveProviderMode } from '@metamask/perps-controller';
import BigNumber from 'bignumber.js';
import { usePerpsBalanceAccount } from '../../../../../UI/Perps/hooks/usePerpsBalanceAccount';
import { usePerpsConnection } from '../../../../../UI/Perps/hooks/usePerpsConnection';
import { selectPerpsEnabledFlag } from '../../../../../UI/Perps/selectors/featureFlags';
import {
  selectPerpsBalances,
  selectPerpsProvider,
} from '../../../../../UI/Perps/selectors/perpsController';
import type { BalanceSlice, FiatConverter } from '../../types';
import { PERPS_HOMEPAGE_THROTTLE_MS } from '../../constants';
import { getBaselineVenueIds } from '../../../../../UI/Perps/utils/getBaselineVenueIds';
import { PROVIDER_CONFIG } from '../../../../../UI/Perps/constants/perpsConfig';

export function usePerpsSlice(toUserCurrency: FiatConverter): BalanceSlice {
  const isEnabled = useSelector(selectPerpsEnabledFlag);
  const perpsBalances = useSelector(selectPerpsBalances);
  const activeProvider = useSelector(selectPerpsProvider) as
    | PerpsActiveProviderMode
    | undefined;
  const { account, aggregate, isInitialLoading, isLive, hasError } =
    usePerpsBalanceAccount({
      enabled: isEnabled,
      throttleMs: PERPS_HOMEPAGE_THROTTLE_MS,
    });
  const { error: connectionError } = usePerpsConnection();

  // Trading eligibility must not hide funds because geo-blocked users can
  // still view and withdraw their Perps balance.
  const isIneligible = !isEnabled;

  const totalBalanceUsd = parseFloat(account?.totalBalance ?? '0') || 0;
  const convertedValue = toUserCurrency(totalBalanceUsd);
  const isPartial = aggregate?.status === 'partial';
  const totalBalance1dAgoFiat = useMemo(() => {
    // Only the stream refreshes the stored baseline.
    if (!isLive) {
      return undefined;
    }
    // Match the baseline to the venues represented in the live total. A
    // missing or non-finite observation makes the change figure unavailable.
    const venueIds = getBaselineVenueIds(
      account,
      activeProvider && activeProvider !== 'aggregated'
        ? activeProvider
        : PROVIDER_CONFIG.DefaultProvider,
    );
    if (venueIds.length === 0) {
      return undefined;
    }
    let totalUsd = 0;
    for (const providerId of venueIds) {
      const row = perpsBalances[providerId];
      const value1dAgo =
        row?.accountValue1dAgo === undefined
          ? undefined
          : new BigNumber(row.accountValue1dAgo);
      if (!value1dAgo?.isFinite()) {
        return undefined;
      }
      totalUsd += value1dAgo.toNumber();
    }
    return toUserCurrency(totalUsd);
  }, [account, perpsBalances, activeProvider, isLive, toUserCurrency]);

  const status = useMemo(() => {
    if (isIneligible) return 'ineligible' as const;
    if (!account && (connectionError || hasError)) return 'error' as const;
    if (isInitialLoading) return 'loading' as const;
    if (!account) return 'loading' as const;
    if (convertedValue === undefined) return 'error' as const;
    // TAT-4407: a partial total (a venue failed to report) is degraded, not
    // the complete portfolio value — surface it through the slice's status so
    // the homepage does not present a subtotal as the full balance.
    if (isPartial) return 'partial' as const;
    return 'ready' as const;
  }, [
    account,
    connectionError,
    convertedValue,
    hasError,
    isIneligible,
    isInitialLoading,
    isPartial,
  ]);

  return useMemo<BalanceSlice>(
    () => ({
      key: 'perps',
      isVisible: isEnabled,
      // A partial total is real money on the venues that reported, so it is
      // shown; the 1-day change is withheld until every venue reports.
      valueFiat:
        status === 'ready' || status === 'partial' ? (convertedValue ?? 0) : 0,
      status,
      value1dAgoFiat: status === 'ready' ? totalBalance1dAgoFiat : undefined,
    }),
    [convertedValue, isEnabled, status, totalBalance1dAgoFiat],
  );
}
