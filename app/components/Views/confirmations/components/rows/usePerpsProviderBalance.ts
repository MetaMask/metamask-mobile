import { useMemo } from 'react';
import { BigNumber } from 'bignumber.js';
import { useSelector } from 'react-redux';

import { strings } from '../../../../../../locales/i18n';
import { usePerpsLiveAccount } from '../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import { selectPerpsBalances } from '../../../../UI/Perps/selectors/perpsController';
import { parseCurrencyString } from '../../../../UI/Perps/utils/formatUtils';
import useFiatFormatter from '../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { useLighterAccountState } from '../../hooks/pay/useLighterAccountState';

export const toPerpsFiatAmount = (balance: string | undefined): BigNumber =>
  new BigNumber(parseCurrencyString(balance ?? '')).decimalPlaces(
    2,
    BigNumber.ROUND_DOWN,
  );

/**
 * Hyperliquid uses the live perps account balance. Lighter uses the per-venue
 * balance the controller keeps in `perpsBalances`, falling back to
 * `PerpsController:getAccountState` when `perpsBalances` has no Lighter entry
 * (e.g. direct Hyperliquid mode). Both are formatted with the app-locale fiat
 * formatter so they match the other amounts on the screen.
 */
export function usePerpsProviderBalance(): {
  hyperliquid: string;
  lighter: string;
} {
  const { account } = usePerpsLiveAccount();
  const perpsBalances = useSelector(selectPerpsBalances);
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const controllerLighterBalance = perpsBalances.lighter?.totalBalance;
  const { accountState: lighterAccountState, status: lighterStatus } =
    useLighterAccountState({
      enabled: controllerLighterBalance === undefined,
    });
  const hyperliquid = useMemo(
    () => formatFiat(toPerpsFiatAmount(account?.totalBalance)),
    [account?.totalBalance, formatFiat],
  );
  const lighter = useMemo(() => {
    if (controllerLighterBalance !== undefined) {
      return formatFiat(toPerpsFiatAmount(controllerLighterBalance));
    }

    if (lighterStatus === 'ready' && lighterAccountState) {
      return formatFiat(toPerpsFiatAmount(lighterAccountState.totalBalance));
    }

    if (lighterStatus === 'loading' || lighterStatus === 'idle') {
      return '--';
    }

    return strings('transactions.unavailable');
  }, [controllerLighterBalance, formatFiat, lighterAccountState, lighterStatus]);

  return { hyperliquid, lighter };
}
