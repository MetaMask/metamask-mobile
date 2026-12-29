import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { shallowEqual, useSelector } from 'react-redux';
import type { NeoBankPayoutCurrency } from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import type { RootState } from '../../../../../reducers';
import {
  selectRampsControllerState,
  selectUsableVbaAutoramp,
} from '../../../../../selectors/rampsController';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import Logger from '../../../../../util/Logger';
import {
  MONEY_POLL_INTERVAL_MS,
  MONEY_SLOW_POLL_INTERVAL_MS,
} from '../../../Money/constants/polling';
import { selectVbaOfframpMarket } from '../VirtualBankAccount/vbaMarket';
import {
  getBankWithdrawAccounts,
  type BankWithdrawAccount,
} from './savedWithdrawAccounts';
import {
  getBankWithdrawReadiness,
  getPayoutCurrency,
  type BankWithdrawUnavailableReason,
} from './bankWithdrawReadiness';
import type { BankWithdrawRecipient } from './routes';

export type BankWithdrawAccountsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'unavailable'; reason: BankWithdrawUnavailableReason }
  | {
      status: 'loaded';
      currency: NeoBankPayoutCurrency;
      accounts: BankWithdrawAccount[];
    };

/**
 * The saved accounts of a recipient, loaded each time the screen gains focus
 * and again while one is pending. A failed load only shows as an error when
 * nothing has loaded yet.
 *
 * @param recipient - Whose accounts to list.
 * @returns What to show, and `reload` to try again.
 */
export const useBankWithdrawAccounts = (
  recipient: BankWithdrawRecipient,
): { state: BankWithdrawAccountsState; reload: () => Promise<void> } => {
  const [hasLoaded, setHasLoaded] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const currency = getPayoutCurrency(
    useSelector(selectVbaOfframpMarket)?.currency,
  );
  const readiness = useSelector((state: RootState) => {
    const withdrawState = selectRampsControllerState(state);
    return getBankWithdrawReadiness({
      market: selectVbaOfframpMarket(state),
      usableVbaAutoramp: selectUsableVbaAutoramp(state),
      withdrawState,
      isLoaded: hasLoaded || Boolean(withdrawState?.withdrawalStateFetchedAt),
    });
  }, shallowEqual);
  const savedAccounts = useSelector(
    (state: RootState) => selectRampsControllerState(state)?.withdrawalAccounts,
  );
  const autoramps = useSelector(
    (state: RootState) =>
      selectRampsControllerState(state)?.withdrawalAutoramps,
  );
  const accounts = useMemo(
    () =>
      currency
        ? getBankWithdrawAccounts({
            accounts: savedAccounts ?? [],
            autoramps: autoramps ?? [],
            currency,
            recipient,
          })
        : [],
    [autoramps, currency, recipient, savedAccounts],
  );

  const networkTier = useNetworkTier();
  const isOffline = networkTier === 'NONE';
  const pollInterval =
    networkTier === 'SLOW_CELLULAR' || getHardwareTier() === 'LOW'
      ? MONEY_SLOW_POLL_INTERVAL_MS
      : MONEY_POLL_INTERVAL_MS;

  const reload = useCallback(async () => {
    if (!currency) {
      return;
    }
    if (isOffline) {
      setHasFailed(true);
      return;
    }
    setHasFailed(false);
    try {
      const { failed } =
        await Engine.context.RampsController.loadWithdrawalState({
          payoutCurrencies: [currency],
        });
      // The list does not need the limit.
      const isLoaded =
        !failed.includes('accounts') && !failed.includes('abilities');
      setHasFailed(!isLoaded);
      if (isLoaded) {
        setHasLoaded(true);
      }
    } catch (error) {
      setHasFailed(true);
      Logger.error(error as Error, {
        tags: { feature: 'bank-withdraw' },
        context: { name: 'useBankWithdrawAccounts' },
      });
    }
  }, [currency, isOffline]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const isWaiting =
    !isOffline && accounts.some(({ status }) => status === 'pending');
  useFocusEffect(
    useCallback(() => {
      if (!isWaiting) {
        return undefined;
      }
      const timer = setInterval(() => {
        void reload();
      }, pollInterval);
      return () => clearInterval(timer);
    }, [isWaiting, pollInterval, reload]),
  );

  const getState = (): BankWithdrawAccountsState => {
    if (readiness.status === 'loading') {
      return { status: hasFailed ? 'error' : 'loading' };
    }
    if (readiness.status === 'ready' && currency) {
      return { status: 'loaded', currency, accounts };
    }
    return {
      status: 'unavailable',
      reason:
        readiness.status === 'payout-unavailable'
          ? readiness.reason
          : 'unavailable',
    };
  };

  return { state: getState(), reload };
};
