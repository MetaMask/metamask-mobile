import { BigNumber } from 'bignumber.js';
import { useSelector } from 'react-redux';

import { usePerpsLiveAccount } from '../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import { selectPerpsBalances } from '../../../../UI/Perps/selectors/perpsController';
import { parseCurrencyString } from '../../../../UI/Perps/utils/formatUtils';
import useFiatFormatter from '../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { useLighterAccountState } from '../../hooks/pay/useLighterAccountState';

export type PerpsBalanceStatus = 'loaded' | 'loading' | 'unavailable';

export interface PerpsFormattedBalance {
  formatted: string | undefined;
  status: PerpsBalanceStatus;
}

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
export function usePerpsProviderBalance({
  enableLighterFallback = true,
}: {
  enableLighterFallback?: boolean;
} = {}): {
  hyperliquid: PerpsFormattedBalance;
  lighter: PerpsFormattedBalance;
} {
  const { account } = usePerpsLiveAccount();
  const perpsBalances = useSelector(selectPerpsBalances);
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const controllerLighterBalance = perpsBalances.lighter?.totalBalance;
  const { accountState: lighterAccountState, status: lighterStatus } =
    useLighterAccountState({
      enabled: enableLighterFallback && controllerLighterBalance === undefined,
    });

  let lighter: PerpsFormattedBalance;
  if (controllerLighterBalance !== undefined) {
    lighter = {
      formatted: formatFiat(toPerpsFiatAmount(controllerLighterBalance)),
      status: 'loaded',
    };
  } else if (lighterStatus === 'ready' && lighterAccountState) {
    lighter = {
      formatted: formatFiat(
        toPerpsFiatAmount(lighterAccountState.totalBalance),
      ),
      status: 'loaded',
    };
  } else if (lighterStatus === 'loading' || lighterStatus === 'idle') {
    lighter = { formatted: undefined, status: 'loading' };
  } else {
    lighter = { formatted: undefined, status: 'unavailable' };
  }

  return {
    hyperliquid: {
      formatted: formatFiat(toPerpsFiatAmount(account?.totalBalance)),
      status: 'loaded',
    },
    lighter,
  };
}
