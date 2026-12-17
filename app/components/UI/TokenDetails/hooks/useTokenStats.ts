import { useMemo } from 'react';
import type { TokenSecurityData } from '@metamask/assets-controllers';
import type { TokenStatValues } from '../constants/tokenStats';
import { resolveTokenStats } from '../utils/tokenStats/resolveTokenStats';
import { formatTokenStats } from '../utils/tokenStats/formatTokenStats';
import type {
  RawTokenStats,
  TokenStatsMarketData,
} from '../utils/tokenStats/types';
import type { LaunchpadLiveStats } from './useLaunchpadTokenDetails';

export interface UseTokenStatsParams {
  /** Resolved by `useTokenMarketData`, in the user's selected currency. */
  marketData: TokenStatsMarketData;
  /** True while the market-data fetch is in flight. */
  isMarketDataLoading: boolean;
  securityData?: TokenSecurityData | null;
  /** `holders.count` from the token API. Blockaid is the fallback. */
  tokenApiHoldersCount?: number | null;
  currentCurrency: string;
  /**
   * Live readings from the launchpad stream. Where present, each field
   * replaces its fetched counterpart; absent fields fall back to fetched data.
   */
  launchpadLiveStats?: LaunchpadLiveStats | null;
}

/**
 * Every statistic Token Details V1 renders, formatted and keyed by stat.
 *
 * Three steps: `resolveTokenStats` reads the fetched sources into plain
 * numbers, the launchpad stream's live readings overlay the fields it covers
 * (liquidity, holders), and `formatTokenStats` converts and formats the result.
 * Liq/MC is calculated during formatting, so it follows live liquidity too.
 *
 * Every field on both sources is optional, so each stat falls back to the gray
 * dash on its own rather than a surface emptying as a unit.
 *
 * Both the stat bar and the Security tab read this record, each picking the
 * keys it shows. That is the point: ten of these appear on both surfaces, and
 * while each derived its own the two disagreed — Liq/MC was computed here and
 * hardcoded `null` there, and liquidity was labelled in two currencies. The
 * only intended difference is `launchpadLiveStats`, which the stat bar passes
 * and the Security tab does not.
 */
export const useTokenStats = ({
  marketData,
  isMarketDataLoading,
  securityData,
  tokenApiHoldersCount,
  currentCurrency,
  launchpadLiveStats,
}: UseTokenStatsParams): TokenStatValues =>
  useMemo(() => {
    const fetched = resolveTokenStats({
      marketData,
      securityData,
      tokenApiHoldersCount,
    });

    const merged: RawTokenStats = {
      ...fetched,
      liquidityUsd: launchpadLiveStats?.liquidityUsd ?? fetched.liquidityUsd,
      holders: launchpadLiveStats?.holderCount ?? fetched.holders,
    };

    return formatTokenStats(merged, { currentCurrency, isMarketDataLoading });
  }, [
    marketData,
    isMarketDataLoading,
    securityData,
    tokenApiHoldersCount,
    currentCurrency,
    launchpadLiveStats,
  ]);

export default useTokenStats;
