import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { InitializationState } from '@metamask/perps-controller';
import { TransactionType } from '@metamask/transaction-controller';

import { strings } from '../../../../../../locales/i18n';
import { selectPerpsLighterProviderEnabledFlag } from '../../../../UI/Perps/selectors/featureFlags';
import {
  selectPerpsAccountState,
  selectPerpsBalances,
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../UI/Perps/selectors/perpsController';
import { isLighterProviderEnabled } from '../../../../UI/Perps/utils/lighterFeatureFlags';
import useFiatFormatter from '../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { toPerpsFiatAmount } from '../../components/rows/usePerpsProviderBalance';
import {
  getPerpsWithdrawType,
  type PerpsProviderSelection,
} from '../../utils/perps-lighter-transaction-type';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';

/**
 * Perps provider the open Perps withdraw can move its funds to, i.e. the
 * provider that is not the From side. Undefined outside a Perps withdraw and
 * while the Lighter provider is off.
 */
export function usePerpsTransferTarget(): PerpsProviderSelection | undefined {
  const transactionMeta = useTransactionMetadataRequest();
  const providerFlagEnabled = useSelector(
    selectPerpsLighterProviderEnabledFlag,
  );
  const withdrawType = getPerpsWithdrawType(transactionMeta);

  if (!withdrawType || !isLighterProviderEnabled() || !providerFlagEnabled) {
    return undefined;
  }

  return withdrawType === TransactionType.perpsLighterWithdraw
    ? 'hyperliquid'
    : 'lighter';
}

/**
 * Perps provider the open Perps deposit can be paid from, i.e. the provider
 * that is not receiving the funds. Undefined outside a Perps deposit and while
 * the Lighter provider is off.
 */
export function usePerpsTransferSource(): PerpsProviderSelection | undefined {
  const transactionMeta = useTransactionMetadataRequest();
  const providerFlagEnabled = useSelector(
    selectPerpsLighterProviderEnabledFlag,
  );

  if (!isLighterProviderEnabled() || !providerFlagEnabled) {
    return undefined;
  }

  switch (transactionMeta?.type) {
    case TransactionType.perpsDeposit:
      return 'lighter';
    case TransactionType.perpsLighterDeposit:
      return 'hyperliquid';
    default:
      return undefined;
  }
}

/**
 * Total balance of a Perps provider, read from controller state so it also
 * works where `PerpsStreamProvider` is not mounted.
 *
 * @param provider - Provider to read, or undefined to read nothing.
 * @returns Formatted balance, `'Unavailable'` if Lighter is unavailable, or
 * undefined when `provider` is undefined or the Lighter read is loading/failed.
 */
export function usePerpsTransferBalance(
  provider: PerpsProviderSelection | undefined,
): string | undefined {
  const accountState = useSelector(selectPerpsAccountState);
  const perpsBalances = useSelector(selectPerpsBalances);
  const exchangeAccountStatuses = useSelector(
    selectPerpsExchangeAccountStatuses,
  );
  const initializationState = useSelector(selectPerpsInitializationState);
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const controllerLighterBalance = perpsBalances.lighter?.totalBalance;
  const lighterStatus = exchangeAccountStatuses.lighter?.status;

  return useMemo(() => {
    if (provider === 'hyperliquid') {
      return formatFiat(toPerpsFiatAmount(accountState?.totalBalance));
    }

    if (provider === 'lighter') {
      if (controllerLighterBalance !== undefined) {
        return formatFiat(toPerpsFiatAmount(controllerLighterBalance));
      }

      if (
        lighterStatus === 'error' ||
        initializationState === InitializationState.Failed
      ) {
        return strings('transactions.unavailable');
      }

      return undefined;
    }

    return undefined;
  }, [
    accountState?.totalBalance,
    controllerLighterBalance,
    formatFiat,
    initializationState,
    lighterStatus,
    provider,
  ]);
}
