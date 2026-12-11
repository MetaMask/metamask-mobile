import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import type {
  PositionResponse,
  VaultsResponse,
} from '@metamask/money-account-api-data-service';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';
import { selectHasMoneyAccountPremiumApyEntitlement } from '../../../../selectors/subscriptionController';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { selectMoneyVaultApyRemoteConfig } from '../selectors/featureFlags';
import { parseApy, toApyPercent } from '../utils/apy';
import { findVault } from '../utils/moneyVaultState';
import useMoneyPremiumVaultRate from './useMoneyPremiumVaultRate';
import { MONEY_VAULT_POLL_INTERVAL_MS } from '../constants/polling';
import type { MoneyRefetchInterval } from '../utils/moneyPolling';

export type MoneyApySource =
  | 'override'
  | 'premium'
  | 'live'
  | 'fallback'
  | 'none';

export interface UseMoneyVaultApyResult {
  /**
   * Query that backs the displayed APY: the premium positions query when the
   * user is entitled, otherwise the base vault APY query.
   */
  vaultApyQuery:
    | UseQueryResult<VaultsResponse>
    | UseQueryResult<PositionResponse>;
  /** Effective APY decimal shown across Money surfaces. */
  apyDecimal: number | undefined;
  apyPercent: number | undefined;
  apySource: MoneyApySource;
  apyPercentFormatted: string | undefined;
  /** Base vault APY as a decimal (before entitlement override). */
  baseApyDecimal: number | undefined;
  /** Base vault APY as a one-decimal percentage. */
  baseApyPercent: number | undefined;
  /**
   * True while `FETCH_VAULTS` is in its first load and no base rate is
   * available yet. An override, a cached service value, or a settled fallback
   * clears this even if a refetch is in flight. Entitled users still need it:
   * `vaultApyQuery` switches to the premium rate and hides this query.
   */
  isBaseApyLoading: boolean;
}

export interface UseMoneyVaultApyOptions {
  enabled?: boolean;
  /** Base vault APY poll interval. Pass false to pause interval refetches. */
  baseVaultRefetchInterval?: MoneyRefetchInterval;
  /**
   * Premium positions poll interval. Omit to keep the five-minute default.
   * Money home passes false because its positions query already polls that key.
   */
  positionsRefetchInterval?: MoneyRefetchInterval;
}

/**
 * Resolves the APY the Money surfaces should show.
 *
 * Non-subscribers keep the base vault APY. Subscribers with the `premiumApy`
 * entitlement see the premium vault rate from `useMoneyPremiumVaultRate`.
 * While that rate is still loading the APY stays blank so the base rate does
 * not flash for a newly entitled user.
 *
 * @param options - Optional enable flag and polling intervals.
 * @returns Effective APY values and the query backing the displayed rate.
 */
const useMoneyVaultApy = ({
  enabled = true,
  baseVaultRefetchInterval = MONEY_VAULT_POLL_INTERVAL_MS,
  positionsRefetchInterval,
}: UseMoneyVaultApyOptions = {}): UseMoneyVaultApyResult => {
  const { vaultApyFallback, vaultApyOverride } = useSelector(
    selectMoneyVaultApyRemoteConfig,
  );
  const isEntitled = useSelector(selectHasMoneyAccountPremiumApyEntitlement);
  const premiumVaultConfig = useSelector(selectMoneyAccountPremiumVaultConfig);
  const baseVaultConfig = useSelector(selectMoneyAccountVaultConfig);

  const baseVaultApyQuery = useQuery({
    queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_VAULTS],
    enabled,
    refetchInterval: baseVaultRefetchInterval,
  }) as UseQueryResult<VaultsResponse>;

  const baseVault = findVault(
    baseVaultApyQuery.data?.vaults,
    baseVaultConfig?.boringVault,
    'standard',
  );
  const serviceApy = parseApy(baseVault?.current_apy);

  // During first load with no cache, do not show fallback to avoid flicker.
  // Show fallback on explicit APY query errors (service outage path) or when
  // a settled query still yields no APY value.
  const shouldUseFallback =
    !baseVaultApyQuery.isLoading &&
    (baseVaultApyQuery.isError || serviceApy === undefined);

  // Override always wins when set; otherwise use live service value; then use
  // fallback only when the APY query is settled/error and no live APY exists.
  const baseApyDecimal =
    vaultApyOverride ??
    serviceApy ??
    (shouldUseFallback ? vaultApyFallback : undefined);

  const { rate, vaultRateQuery } = useMoneyPremiumVaultRate({
    enabled: enabled && isEntitled,
    vaultAddress: premiumVaultConfig?.boringVault,
    ...(positionsRefetchInterval !== undefined && {
      refetchInterval: positionsRefetchInterval,
    }),
  });
  // Entitled users never fall back to the base APY (including while the
  // premium rate is loading), so the base rate does not flash after subscribe.
  const apyDecimal = isEntitled ? parseApy(rate) : baseApyDecimal;
  const apyPercent = toApyPercent(apyDecimal);
  const apyPercentFormatted =
    apyPercent !== undefined ? `${apyPercent}%` : undefined;
  const baseApyPercent = toApyPercent(baseApyDecimal);
  const isBaseApyLoading =
    baseVaultApyQuery.isLoading && baseApyDecimal === undefined;
  const apySource: MoneyApySource = isEntitled
    ? apyDecimal !== undefined
      ? 'premium'
      : 'none'
    : vaultApyOverride !== undefined
      ? 'override'
      : serviceApy !== undefined
        ? 'live'
        : baseApyDecimal !== undefined
          ? 'fallback'
          : 'none';

  return {
    vaultApyQuery: isEntitled ? vaultRateQuery : baseVaultApyQuery,
    apyDecimal,
    apyPercent,
    apySource,
    apyPercentFormatted,
    baseApyDecimal,
    baseApyPercent,
    isBaseApyLoading,
  };
};

export default useMoneyVaultApy;
