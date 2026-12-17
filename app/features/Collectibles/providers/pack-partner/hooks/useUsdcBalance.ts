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

export interface UsdcBalance {
  status: 'loading' | UsdcBalanceResult['status'];
  /** Last successful balance in base units; display only unless status is ready. */
  baseUnits: bigint | undefined;
  /** Last successful display amount without unit, e.g. "12.50". */
  formatted: string | undefined;
  /** Verify the balance before buying; never return stale data after a failed read. */
  refresh: () => Promise<UsdcBalanceResult>;
}

/** USDC balance for Collectibles, independent of the portfolio's token visibility. */
export const useUsdcBalance = (
  assetId: string | undefined,
  reviewedAccountId?: string,
): UsdcBalance => {
  const settlement = getPackPartnerSettlement(assetId);
  const scope = settlement?.chainId;
  const mint = settlement?.mint;
  const selected = useSelector((state: RootState) =>
    scope ? selectPackPartnerInternalAccount(state, scope) : undefined,
  );
  const account =
    scope && (!reviewedAccountId || reviewedAccountId === selected?.id)
      ? selected
      : undefined;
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
        // Connectivity failures are expected, even after retrying. Keep only
        // sanitized breadcrumbs, never a standalone Sentry report or raw payload.
        Logger.log(
          'PackPartner: USDC balance refresh failed',
          toPackPartnerError(error),
        );
        // Signal failure to TanStack Query; this does not report to Sentry.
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

  let status: UsdcBalance['status'] = 'unavailable';
  if (queryOptions.enabled) {
    if (balance.isFetching || balance.isPending) status = 'loading';
    else if (balance.isSuccess) status = 'ready';
  }
  return {
    status,
    baseUnits: balance.data,
    formatted:
      balance.data === undefined ? undefined : formatUsdcAmount(balance.data),
    refresh,
  };
};
