import { useMemo } from 'react';
import { BigNumber } from 'bignumber.js';
import { useSelector } from 'react-redux';
import {
  InitializationState,
  type ExchangeAccountStatusState,
} from '@metamask/perps-controller';

import { usePerpsLiveAccount } from '../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import {
  selectPerpsBalances,
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../UI/Perps/selectors/perpsController';
import { parseCurrencyString } from '../../../../UI/Perps/utils/formatUtils';
import useFiatFormatter from '../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import type {
  PerpsBalanceStatus,
  PerpsFormattedBalance,
} from '../../utils/perps-balance-display';

export type { PerpsBalanceStatus, PerpsFormattedBalance };

export const toPerpsFiatAmount = (balance: string | undefined): BigNumber =>
  new BigNumber(parseCurrencyString(balance ?? '')).decimalPlaces(
    2,
    BigNumber.ROUND_DOWN,
  );

export function resolveLighterFormattedBalance({
  formatFiat,
  initializationState,
  lighterStatus,
  totalBalance,
}: {
  formatFiat: (amount: BigNumber) => string;
  initializationState: InitializationState;
  lighterStatus: ExchangeAccountStatusState['status'] | undefined;
  totalBalance: string | undefined;
}): PerpsFormattedBalance {
  if (totalBalance !== undefined) {
    return {
      formatted: formatFiat(toPerpsFiatAmount(totalBalance)),
      status: 'loaded',
    };
  }

  if (
    lighterStatus === 'error' ||
    lighterStatus === 'ready' ||
    initializationState === InitializationState.Failed
  ) {
    return { formatted: undefined, status: 'unavailable' };
  }

  return { formatted: undefined, status: 'loading' };
}

/**
 * Hyperliquid uses the live perps account balance. Lighter uses the per-venue
 * balance and account status the controller keeps in `perpsBalances` and
 * `exchangeAccountStatuses`. Both are formatted with the app-locale fiat
 * formatter so they match the other amounts on the screen.
 */
export function usePerpsProviderBalance(): {
  hyperliquid: PerpsFormattedBalance;
  lighter: PerpsFormattedBalance;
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

  const hyperliquid = useMemo<PerpsFormattedBalance>(
    () => ({
      formatted: formatFiat(toPerpsFiatAmount(account?.totalBalance)),
      status: 'loaded',
    }),
    [account?.totalBalance, formatFiat],
  );

  const lighter = useMemo<PerpsFormattedBalance>(
    () =>
      resolveLighterFormattedBalance({
        formatFiat,
        initializationState,
        lighterStatus,
        totalBalance: controllerLighterBalance,
      }),
    [controllerLighterBalance, formatFiat, initializationState, lighterStatus],
  );

  return { hyperliquid, lighter };
}
