import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import Engine from '../../../../../core/Engine';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { selectUsableVbaAutoramp } from '../../../../../selectors/rampsController';
import Logger from '../../../../../util/Logger';
import { selectVbaOfframpMarket } from '../VirtualBankAccount/vbaMarket';
import { getPayoutCurrency } from './bankWithdrawReadiness';

/**
 * Loads the bank withdrawal state (saved accounts, payout abilities, limit)
 * when a Money surface gains focus, so the "Withdraw to bank" entry can route
 * without waiting. Only for users the entry is open to. Best-effort: a failed
 * load leaves the previous state and the entry loads again when tapped.
 */
export function useLoadBankWithdrawState(): void {
  // Primitives, so a refreshed autoramp does not trigger another load.
  const currency = getPayoutCurrency(
    useSelector(selectVbaOfframpMarket)?.currency,
  );
  const hasVba = Boolean(useSelector(selectUsableVbaAutoramp));
  const networkTier = useNetworkTier();

  useFocusEffect(
    useCallback(() => {
      // Device-capability matrix: skip network work when known offline;
      // `null` (unknown) takes the default.
      if (!currency || !hasVba || networkTier === 'NONE') {
        return;
      }
      Engine.context.RampsController.loadWithdrawalState({
        payoutCurrencies: [currency],
      }).catch((error) => {
        Logger.error(error as Error, {
          tags: { feature: 'bank-withdraw' },
          context: { name: 'useLoadBankWithdrawState' },
        });
      });
    }, [currency, hasVba, networkTier]),
  );
}
