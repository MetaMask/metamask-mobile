import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { CaipChainId } from '@metamask/utils';
import {
  selectBalanceBySelectedAccountGroup,
  selectBalanceChangeBySelectedAccountGroup,
} from '../../../../../../selectors/assets/balances';
import { useAccountGroupBalanceFetchState } from '../../../../../UI/Assets/components/Balance/useAccountGroupBalanceFetchState';
import { useNetworkEnablement } from '../../../../../hooks/useNetworkEnablement/useNetworkEnablement';
import type { BalanceSlice } from '../../types';

/**
 * @param overlappingDeFiFiat - Token value already counted by the DeFi slice
 * (same holdings reported as a DeFi position), in AssetsController currency.
 * Removed from the Tokens subtotal so the aggregate counts each holding once.
 */
export function useTokensSlice(overlappingDeFiFiat = 0): BalanceSlice {
  const { popularNetworks } = useNetworkEnablement();
  const chainIdsKey = (popularNetworks ?? []).join(',');
  const chainIds = useMemo<CaipChainId[]>(
    () => (chainIdsKey ? (chainIdsKey.split(',') as CaipChainId[]) : []),
    [chainIdsKey],
  );

  const balanceSelector = useMemo(
    () => selectBalanceBySelectedAccountGroup(chainIds),
    [chainIds],
  );
  const balanceChangeSelector = useMemo(
    () => selectBalanceChangeBySelectedAccountGroup('1d', chainIds),
    [chainIds],
  );

  const groupBalance = useSelector(balanceSelector);
  const balanceChange1d = useSelector(balanceChangeSelector);
  const hasBalanceFetched = useAccountGroupBalanceFetchState();

  const status = !groupBalance || !hasBalanceFetched ? 'loading' : 'ready';
  const deduction = Number.isFinite(overlappingDeFiFiat)
    ? Math.max(overlappingDeFiFiat, 0)
    : 0;
  const valueFiat =
    status === 'ready'
      ? Math.max((groupBalance?.totalBalanceInUserCurrency ?? 0) - deduction, 0)
      : 0;

  return useMemo(
    () => ({
      key: 'tokens' as const,
      isVisible: true,
      valueFiat,
      delta:
        status === 'ready' && balanceChange1d
          ? {
              amount: balanceChange1d.amountChangeInUserCurrency,
              percent: balanceChange1d.percentChange / 100,
            }
          : undefined,
      status,
    }),
    [balanceChange1d, status, valueFiat],
  );
}
