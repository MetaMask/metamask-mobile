import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import ReactQueryService from '../../../../core/ReactQueryService';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectMoneyAccountDisplayAddress } from '../../../../selectors/moneyAccountLifecycleController';
import {
  MONEY_BALANCE_POLL_INTERVAL_MS,
  MONEY_VAULT_POLL_INTERVAL_MS,
} from '../constants/polling';
import {
  MoneyAccountApiDataServiceQueryKeys,
  MoneyAccountBalanceServiceQueryKeys,
} from '../queryKeys';

/**
 * Revalidates overdue Money queries once when a mounted tab is selected again.
 * Normal query fetches keep cached values visible and respect service caches.
 *
 * @param isTabSelected - Selection in the tab navigator; undefined outside it.
 * @param canRefresh - Whether the screen is focused and not known offline.
 * @param positionsInterval - This screen's positions cadence, or false if paused.
 */
export function useRefreshMoneyOnTabReturn(
  isTabSelected: boolean | undefined,
  canRefresh: boolean,
  positionsInterval: number | false = MONEY_VAULT_POLL_INTERVAL_MS,
): void {
  const balanceAddress = useSelector(selectMoneyAccountDisplayAddress);
  const positionsAddress = useSelector(selectPrimaryMoneyAccount)?.address;
  const wasDeselected = useRef(false);

  useEffect(() => {
    if (isTabSelected !== true) {
      wasDeselected.current = isTabSelected === false;
      return;
    }
    if (!wasDeselected.current || !canRefresh) {
      return;
    }
    wasDeselected.current = false;

    const now = Date.now();
    const normalizedPositionsAddress = positionsAddress?.toLowerCase();
    void ReactQueryService.queryClient.refetchQueries(
      {
        type: 'active',
        fetchStatus: 'idle',
        predicate: ({ queryKey: [method, address], state }) => {
          let maxAge: number;
          if (method === MoneyAccountApiDataServiceQueryKeys.FETCH_VAULTS) {
            maxAge = MONEY_VAULT_POLL_INTERVAL_MS;
          } else if (
            method ===
              MoneyAccountBalanceServiceQueryKeys.FETCH_BALANCE_WITH_FALLBACK &&
            balanceAddress &&
            address === balanceAddress
          ) {
            maxAge = MONEY_BALANCE_POLL_INTERVAL_MS;
          } else if (
            method === MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS &&
            normalizedPositionsAddress &&
            address === normalizedPositionsAddress &&
            positionsInterval !== false
          ) {
            maxAge = positionsInterval;
          } else {
            return false;
          }
          return state.dataUpdatedAt > 0 && now - state.dataUpdatedAt >= maxAge;
        },
      },
      { cancelRefetch: false },
    );
  }, [
    balanceAddress,
    canRefresh,
    isTabSelected,
    positionsAddress,
    positionsInterval,
  ]);
}
