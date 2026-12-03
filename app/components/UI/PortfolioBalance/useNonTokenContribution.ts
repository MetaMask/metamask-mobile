import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import type { Hex } from '@metamask/utils';
import { usePerpsLiveAccount } from '../Perps/hooks/stream/usePerpsLiveAccount';
import { usePerpsConnection } from '../Perps/hooks/usePerpsConnection';
import { selectPerpsEnabledFlag } from '../Perps/selectors/featureFlags';
import {
  usePredictAvailability,
  usePredictPortfolioValue,
} from '../PredictNext';
import { getUsdToFiatConversionRate } from '../Money/utils/moneyActivityFiat';
import { useNetworkEnablement } from '../../hooks/useNetworkEnablement/useNetworkEnablement';
import { selectDefiPositionsByChainIds } from '../../../selectors/defiPositionsController';
import { selectDeFiPositionsSectionEnabled } from '../../../selectors/deFiPositionsSectionEnabled';
import {
  selectCurrencyRates,
  selectCurrentCurrency,
} from '../../../selectors/currencyRateController';
import type { RootState } from '../../../reducers';
import { useMoneyContribution } from './moneyContribution';
import {
  nonTokenContribution,
  sumDefiPositionsUsd,
  type NonTokenContribution,
  type PortfolioSlice,
} from './portfolioBalance';

// Same throttle the homepage uses for perps.
const PERPS_BALANCE_THROTTLE_MS = 1000;

const SKIP: PortfolioSlice = { status: 'ineligible', valueFiat: 0 };
const LOADING: PortfolioSlice = { status: 'loading', valueFiat: 0 };

/**
 * Perps, predictions, DeFi, and money for the selected account, in the user's
 * currency. A missing controller is skipped so the profile list still renders.
 */
export const useNonTokenContribution = (): NonTokenContribution => {
  const userCurrency = useSelector(selectCurrentCurrency);
  const currencyRates = useSelector(selectCurrencyRates);
  const toUserCurrency = useCallback(
    (usdAmount: number): number | undefined => {
      if (typeof userCurrency !== 'string' || userCurrency.length === 0) {
        return undefined;
      }
      if (!Number.isFinite(usdAmount)) {
        return 0;
      }
      if (userCurrency.toLowerCase() === 'usd') {
        return usdAmount;
      }
      const rate = getUsdToFiatConversionRate(currencyRates);
      return rate === undefined ? undefined : usdAmount * rate;
    },
    [currencyRates, userCurrency],
  );

  const perpsEnabled = useSelector(selectPerpsEnabledFlag);
  const { account, isInitialLoading } = usePerpsLiveAccount({
    enabled: perpsEnabled,
    throttleMs: PERPS_BALANCE_THROTTLE_MS,
  });
  const { error: connectionError } = usePerpsConnection();
  const perpsUsd = parseFloat(account?.totalBalance ?? '0') || 0;
  const perpsFiat = toUserCurrency(perpsUsd);
  let perps: PortfolioSlice = SKIP;
  if (perpsEnabled) {
    if (!account && connectionError) {
      perps = { status: 'error', valueFiat: 0 };
    } else if (isInitialLoading || !account) {
      perps = LOADING;
    } else if (perpsFiat === undefined) {
      perps = { status: 'error', valueFiat: 0 };
    } else {
      perps = { status: 'ready', valueFiat: perpsFiat };
    }
  }

  const predictAvailable = usePredictAvailability();
  const predictValue = usePredictPortfolioValue();
  let predict: PortfolioSlice = SKIP;
  if (predictAvailable && predictValue.status !== 'unavailable') {
    if (predictValue.status !== 'ready' && predictValue.status !== 'partial') {
      predict = { status: 'error', valueFiat: 0 };
    } else {
      const predictFiat =
        typeof predictValue.valueUsd === 'number'
          ? toUserCurrency(predictValue.valueUsd)
          : undefined;
      predict =
        predictFiat === undefined
          ? { status: 'error', valueFiat: 0 }
          : // A partial Predict total is real money on the part that
            // reported, so it is added like a ready slice (same rule as the
            // homepage's partial Perps total, TAT-4407).
            {
              status: predictValue.status === 'partial' ? 'partial' : 'ready',
              valueFiat: predictFiat,
            };
    }
  }

  const { popularEvmNetworks } = useNetworkEnablement();
  const defiEnabled = useSelector(selectDeFiPositionsSectionEnabled);
  const defiPositions = useSelector((state: RootState) => {
    if (!state.engine.backgroundState.DeFiPositionsController) {
      return null;
    }
    return selectDefiPositionsByChainIds(state, popularEvmNetworks as Hex[]);
  });
  let defi: PortfolioSlice = SKIP;
  if (defiEnabled) {
    if (defiPositions === undefined) {
      defi = LOADING;
    } else if (defiPositions === null) {
      defi = SKIP;
    } else {
      const defiFiat = toUserCurrency(sumDefiPositionsUsd(defiPositions));
      defi =
        defiFiat === undefined
          ? { status: 'error', valueFiat: 0 }
          : { status: 'ready', valueFiat: defiFiat };
    }
  }

  const money = useMoneyContribution();

  return nonTokenContribution({ perps, predict, defi, money });
};
