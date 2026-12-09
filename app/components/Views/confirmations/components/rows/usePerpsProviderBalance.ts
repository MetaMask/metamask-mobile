import { useMemo } from 'react';
import { useSelector } from 'react-redux';

import { strings } from '../../../../../../locales/i18n';
import { usePerpsLiveAccount } from '../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import { selectPerpsBalances } from '../../../../UI/Perps/selectors/perpsController';
import { formatPerpsBalance } from '../../../../UI/Perps/utils/formatUtils';
import { useLighterAccountState } from '../../hooks/pay/useLighterAccountState';

/**
 * Hyperliquid uses the live perps account balance. Lighter uses the per-venue
 * balance the controller keeps in `perpsBalances`, falling back to
 * `PerpsController:getAccountState` when `perpsBalances` has no Lighter entry
 * (e.g. direct Hyperliquid mode).
 */
export function usePerpsProviderBalance(): {
  hyperliquid: string;
  lighter: string;
} {
  const { account } = usePerpsLiveAccount();
  const perpsBalances = useSelector(selectPerpsBalances);
  const controllerLighterBalance = perpsBalances.lighter?.totalBalance;
  const { accountState: lighterAccountState, status: lighterStatus } =
    useLighterAccountState({
      enabled: controllerLighterBalance === undefined,
    });
  const hyperliquid = useMemo(
    () => formatPerpsBalance(account?.totalBalance),
    [account?.totalBalance],
  );
  const lighter = useMemo(() => {
    if (controllerLighterBalance !== undefined) {
      return formatPerpsBalance(controllerLighterBalance);
    }

    if (lighterStatus === 'ready' && lighterAccountState) {
      return formatPerpsBalance(lighterAccountState.totalBalance);
    }

    if (lighterStatus === 'loading' || lighterStatus === 'idle') {
      return '--';
    }

    return strings('transactions.unavailable');
  }, [controllerLighterBalance, lighterAccountState, lighterStatus]);

  return { hyperliquid, lighter };
}
