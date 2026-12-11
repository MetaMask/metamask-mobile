import { BigNumber } from 'bignumber.js';
import { useSelector } from 'react-redux';

import { selectSelectedInternalAccountAddress } from '../../../../../selectors/accountsController';
import { usePerpsLiveAccount } from '../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import { selectPerpsBalances } from '../../../../UI/Perps/selectors/perpsController';
import { parseCurrencyString } from '../../../../UI/Perps/utils/formatUtils';
import useFiatFormatter from '../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { useLighterTotalBalance } from '../../temp-lighter/useLighterWithdrawableBalance';

export const toPerpsFiatAmount = (balance: string | undefined): BigNumber =>
  new BigNumber(parseCurrencyString(balance ?? '')).decimalPlaces(
    2,
    BigNumber.ROUND_DOWN,
  );

/**
 * Hyperliquid uses the live perps account balance. Lighter uses the per-venue
 * balance the controller keeps in `perpsBalances`. Both are formatted with the
 * app-locale fiat formatter so they match the other amounts on the screen.
 */
export function usePerpsProviderBalance(): {
  hyperliquid: string;
  lighter: string;
} {
  const { account } = usePerpsLiveAccount();
  const perpsBalances = useSelector(selectPerpsBalances);
  const address = useSelector(selectSelectedInternalAccountAddress);
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const controllerLighterBalance = perpsBalances.lighter?.totalBalance;
  // TEMPORARY FALLBACK. Remove it once the Perps code fills `perpsBalances`
  // for Lighter in every provider mode. The controller only does so in
  // aggregated mode, so in direct Hyperliquid mode it has no Lighter entry.
  // It is the total balance, like the controller entry and the Hyperliquid
  // balance, not the withdrawable one.
  const fallbackLighterBalance = useLighterTotalBalance(
    address,
    controllerLighterBalance === undefined,
  );

  return {
    hyperliquid: formatFiat(toPerpsFiatAmount(account?.totalBalance)),
    lighter: formatFiat(
      toPerpsFiatAmount(controllerLighterBalance ?? fallbackLighterBalance),
    ),
  };
}
