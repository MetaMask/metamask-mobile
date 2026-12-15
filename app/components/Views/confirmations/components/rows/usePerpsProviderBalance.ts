import { useMemo } from 'react';
import { BigNumber } from 'bignumber.js';
import { useSelector } from 'react-redux';
import { InitializationState } from '@metamask/perps-controller';

import { strings } from '../../../../../../locales/i18n';
import { usePerpsLiveAccount } from '../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import {
  selectPerpsBalances,
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../UI/Perps/selectors/perpsController';
import { parseCurrencyString } from '../../../../UI/Perps/utils/formatUtils';
import useFiatFormatter from '../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';

export const toPerpsFiatAmount = (balance: string | undefined): BigNumber =>
  new BigNumber(parseCurrencyString(balance ?? '')).decimalPlaces(
    2,
    BigNumber.ROUND_DOWN,
  );

/**
 * Hyperliquid uses the live perps account balance. Lighter uses the per-venue
 * balance and account status the controller keeps in `perpsBalances` and
 * `exchangeAccountStatuses`. Both are formatted with the app-locale fiat
 * formatter so they match the other amounts on the screen.
 */
export function usePerpsProviderBalance(): {
  hyperliquid: string;
  lighter: string;
} {
  const { account } = usePerpsLiveAccount();
  const perpsBalances = useSelector(selectPerpsBalances);
  const exchangeAccountStatuses = useSelector(
    selectPerpsExchangeAccountStatuses,
  );
  const initializationState = useSelector(selectPerpsInitializationState);
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const controllerLighterBalance = perpsBalances.lighter?.totalBalance;
  const lighterStatus = exchangeAccountStatuses.lighter?.status;
  const hyperliquid = useMemo(
    () => formatFiat(toPerpsFiatAmount(account?.totalBalance)),
    [account?.totalBalance, formatFiat],
  );
  const lighter = useMemo(() => {
    if (controllerLighterBalance !== undefined) {
      return formatFiat(toPerpsFiatAmount(controllerLighterBalance));
    }

    if (
      lighterStatus === 'error' ||
      initializationState === InitializationState.Failed
    ) {
      return strings('transactions.unavailable');
    }

    return '--';
  }, [
    controllerLighterBalance,
    formatFiat,
    initializationState,
    lighterStatus,
  ]);

  return { hyperliquid, lighter };
}
