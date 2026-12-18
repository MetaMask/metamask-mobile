import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import type { RootState } from '../../../../../reducers';
import Logger from '../../../../../util/Logger';
import { useCollectiblesQueryOptions } from '../../../hooks/collectibles-api/useCollectiblesQueryOptions';
import { selectPackPartnerInternalAccount } from '../selectors/account';
import { toPackPartnerError } from '../services/errors';
import { readUsdcBalance } from '../services/usdcBalance';
import { formatUsdcAmount } from '../utils/format';
import { getPackPartnerSettlement } from '../utils/network';

export type UsdcBalanceResult =
  | { status: 'ready'; baseUnits: bigint }
  | { status: 'unavailable' };

export type UsdcBalance = {
  refresh: () => Promise<UsdcBalanceResult>;
} & (
  | { status: 'ready'; baseUnits: bigint; formatted: string }
  // Previous values are for display only until a read succeeds.
  | {
      status: 'loading' | 'unavailable';
      baseUnits?: bigint;
      formatted?: string;
    }
);

/** USDC balance for Collectibles, independent of the portfolio's token visibility. */
export const useUsdcBalance = (assetId: string | undefined): UsdcBalance => {
  const settlement = getPackPartnerSettlement(assetId);
  const { chainId: scope, mint } = settlement ?? {};
  const account = useSelector((state: RootState) =>
    scope ? selectPackPartnerInternalAccount(state, scope) : undefined,
  );
  const networkTier = useNetworkTier();
  const queryOptions = useCollectiblesQueryOptions(
    Boolean(account && mint) && networkTier !== 'NONE',
  );
  const balance = useQuery({
    queryKey: ['packPartner', assetId, 'usdc', account?.id, account?.address],
    queryFn: async () => {
      if (!account || !scope || !mint)
        throw new Error('USDC account unavailable');
      try {
        return await readUsdcBalance(account.address, scope, mint);
      } catch (error) {
        // Keep only a sanitized breadcrumb for expected connectivity failures.
        Logger.log(
          'PackPartner: USDC balance refresh failed',
          toPackPartnerError(error),
        );
        throw error;
      }
    },
    ...queryOptions,
    // Recheck on each sheet opening and when returning from funding.
    staleTime: 0,
    // The transport layer owns selective retries.
    retry: false,
    networkMode: 'always',
  });

  const { refetch } = balance;
  const refresh = useCallback(async (): Promise<UsdcBalanceResult> => {
    if (!queryOptions.enabled) return { status: 'unavailable' };
    const result = await refetch({ cancelRefetch: false });
    return result.isError || result.data === undefined
      ? { status: 'unavailable' }
      : { status: 'ready', baseUnits: result.data };
  }, [queryOptions.enabled, refetch]);

  const { data: baseUnits, isFetching, isPending, isSuccess } = balance;
  const loading = queryOptions.enabled && (isFetching || isPending);
  const status = loading ? 'loading' : 'unavailable';
  if (baseUnits === undefined) return { status, refresh };
  const ready = queryOptions.enabled && !loading && isSuccess;
  return {
    status: ready ? 'ready' : status,
    baseUnits,
    formatted: formatUsdcAmount(baseUnits),
    refresh,
  };
};
