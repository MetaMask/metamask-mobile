import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { CaipChainId } from '@metamask/utils';
import {
  selectBalanceBySelectedAccountGroup,
  selectBalanceChangeBySelectedAccountGroup,
} from '../../../../../../selectors/assets/balances';
import { useAccountGroupBalanceFetchState } from '../../../../../UI/Assets/components/Balance/useAccountGroupBalanceFetchState';
import { useNetworkEnablement } from '../../../../../hooks/useNetworkEnablement/useNetworkEnablement';
import type { BalanceSlice, SliceDelta } from '../../types';

/**
 * @param overlappingDeFiFiat - Token value already counted by the DeFi slice
 * (same holdings reported as a DeFi position), in AssetsController currency.
 * Removed from the Tokens subtotal so the aggregate counts each holding once.
 * @param overlappingDeFiPreviousFiat - The same holdings' value one day ago, on
 * the AssetsController 1d baseline. Removed from the Tokens delta so the 24h
 * change matches the deducted subtotal.
 */
export function useTokensSlice(
  overlappingDeFiFiat = 0,
  overlappingDeFiPreviousFiat = 0,
): BalanceSlice {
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
  const previousDeduction = Number.isFinite(overlappingDeFiPreviousFiat)
    ? Math.max(overlappingDeFiPreviousFiat, 0)
    : 0;
  const valueFiat =
    status === 'ready'
      ? Math.max((groupBalance?.totalBalanceInUserCurrency ?? 0) - deduction, 0)
      : 0;

  return useMemo(() => {
    let delta: SliceDelta | undefined;
    if (status === 'ready' && balanceChange1d) {
      // Deduct the overlap from both ends of the 1d window so the percentage is
      // relative to the value the row actually shows.
      const previous = Math.max(
        balanceChange1d.previousTotalInUserCurrency - previousDeduction,
        0,
      );
      const current = Math.max(
        balanceChange1d.currentTotalInUserCurrency - deduction,
        0,
      );
      const amount = current - previous;
      delta = { amount, percent: previous > 0 ? amount / previous : undefined };
    }

    return {
      key: 'tokens' as const,
      isVisible: true,
      valueFiat,
      delta,
      status,
    };
  }, [balanceChange1d, deduction, previousDeduction, status, valueFiat]);
}
