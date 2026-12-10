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

export function useTokensSlice(): BalanceSlice {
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

  return useMemo(() => {
    let delta: SliceDelta | undefined;
    if (status === 'ready' && balanceChange1d) {
      delta = {
        amount: balanceChange1d.amountChangeInUserCurrency,
        percent: balanceChange1d.percentChange / 100,
      };
    }

    return {
      key: 'tokens' as const,
      isVisible: true,
      valueFiat:
        status === 'ready' && groupBalance
          ? groupBalance.totalBalanceInUserCurrency
          : 0,
      delta,
      status,
    };
  }, [balanceChange1d, groupBalance, status]);
}
