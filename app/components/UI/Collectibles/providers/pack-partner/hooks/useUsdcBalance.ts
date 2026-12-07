import { useQuery } from '@tanstack/react-query';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { FUNGIBLE_ASSET_TYPES } from '../../../../../../core/Assets/accountGroupAssetLoader';
import { SolScope } from '@metamask/keyring-api';
import type { RootState } from '../../../../../../reducers';
import { getPackPartnerSettlement } from '../utils/network';
import {
  getPackPartnerUsdcAmount,
  selectPackPartnerInternalAccount,
  selectPackPartnerUsdcAmount,
} from '../selectors/account';
import { formatUsdcAmount, parseUsdcAmount } from '../utils/format';
import { readDevnetUsdcBalance } from '../services/devnetBalance';
import { toPackPartnerError } from '../services/errors';

export interface UsdcBalance {
  /** Balance in USDC base units (6 decimals). */
  baseUnits: bigint;
  /** Display amount without unit, e.g. "12.50". */
  formatted: string;
  /** Refreshes and returns the selected account's USDC balance; undefined on failure. */
  refresh: () => Promise<bigint | undefined>;
}

/** USDC balance of the selected Solana account. */
export const useUsdcBalance = (
  assetId: string | undefined,
  reviewedAccountId?: string,
): UsdcBalance => {
  const settlement = getPackPartnerSettlement(assetId);
  const scope = settlement?.chainId;
  const mint = settlement?.mint;
  const selected = useSelector((state: RootState) =>
    selectPackPartnerInternalAccount(state, scope),
  );
  const account =
    scope && (!reviewedAccountId || reviewedAccountId === selected?.id)
      ? selected
      : undefined;
  const amount = useSelector((state: RootState) =>
    selectPackPartnerUsdcAmount(state, assetId),
  );
  const networkTier = useNetworkTier();
  const isDevnet = scope === SolScope.Devnet;
  const devnetBalance = useQuery({
    queryKey: ['packPartner', assetId, 'usdc', account?.id, account?.address],
    queryFn: async () =>
      account && mint ? readDevnetUsdcBalance(account.address, mint) : '0',
    enabled: isDevnet && Boolean(account) && networkTier !== 'NONE',
    staleTime: 15_000,
    retry: 1,
  });
  const baseUnits = useMemo(() => {
    if (!account) return 0n;
    return isDevnet
      ? BigInt(devnetBalance.data ?? '0')
      : parseUsdcAmount(amount);
  }, [account, amount, isDevnet, devnetBalance.data]);

  const { refetch: refreshDevnetBalance } = devnetBalance;
  const refresh = useCallback(async (): Promise<bigint | undefined> => {
    if (!scope || !account || networkTier === 'NONE') {
      return;
    }
    try {
      if (isDevnet) {
        const result = await refreshDevnetBalance();
        if (result.isError) throw result.error;
        return result.data === undefined ? undefined : BigInt(result.data);
      }
      const { AssetsController } = Engine.context;
      await AssetsController.getAssets([account], {
        forceUpdate: true,
        bypassServerCache: true,
        chainIds: [scope],
        assetTypes: FUNGIBLE_ASSET_TYPES,
      });
      // getAssets() omits hidden or metadata-less USDC. Read the raw balance
      // the header displays instead, from the controller (Redux lags behind).
      return parseUsdcAmount(
        getPackPartnerUsdcAmount(
          AssetsController.state.assetsBalance,
          account.id,
          assetId,
        ),
      );
    } catch (error) {
      // A balance refresh can fail on normal mobile connectivity changes.
      // Keep diagnostic context, without creating a standalone Sentry report.
      Logger.log(
        'PackPartner: USDC balance refresh failed',
        toPackPartnerError(error),
      );
    }
  }, [account, assetId, scope, networkTier, isDevnet, refreshDevnetBalance]);

  return useMemo(
    () => ({ baseUnits, formatted: formatUsdcAmount(baseUnits), refresh }),
    [baseUnits, refresh],
  );
};
