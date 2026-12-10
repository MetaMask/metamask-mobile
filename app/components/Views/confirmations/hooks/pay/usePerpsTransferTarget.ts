import { useSelector } from 'react-redux';
import { TransactionType } from '@metamask/transaction-controller';

import { selectPerpsLighterProviderEnabledFlag } from '../../../../UI/Perps/selectors/featureFlags';
import {
  selectPerpsAccountState,
  selectPerpsBalances,
} from '../../../../UI/Perps/selectors/perpsController';
import { isLighterProviderEnabled } from '../../../../UI/Perps/utils/lighterFeatureFlags';
import useFiatFormatter from '../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { toPerpsFiatAmount } from '../../components/rows/usePerpsProviderBalance';
import type { PerpsFormattedBalance } from '../../utils/perps-balance-display';
import {
  getPerpsWithdrawType,
  type PerpsProviderSelection,
} from '../../utils/perps-lighter-transaction-type';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useLighterAccountState } from './useLighterAccountState';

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
 * @returns Structured balance status and formatted amount when loaded.
 */
export function usePerpsTransferBalance(
  provider: PerpsProviderSelection | undefined,
): PerpsFormattedBalance {
  const accountState = useSelector(selectPerpsAccountState);
  const perpsBalances = useSelector(selectPerpsBalances);
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const controllerLighterBalance = perpsBalances.lighter?.totalBalance;
  const { accountState: lighterAccountState, status: lighterStatus } =
    useLighterAccountState({
      enabled: provider === 'lighter' && controllerLighterBalance === undefined,
    });

  if (provider === 'hyperliquid') {
    return {
      formatted: formatFiat(toPerpsFiatAmount(accountState?.totalBalance)),
      status: 'loaded',
    };
  }

  if (provider === 'lighter') {
    if (controllerLighterBalance !== undefined) {
      return {
        formatted: formatFiat(toPerpsFiatAmount(controllerLighterBalance)),
        status: 'loaded',
      };
    }

    if (lighterStatus === 'ready' && lighterAccountState) {
      return {
        formatted: formatFiat(
          toPerpsFiatAmount(lighterAccountState.totalBalance),
        ),
        status: 'loaded',
      };
    }

    if (lighterStatus === 'unavailable') {
      return { formatted: undefined, status: 'unavailable' };
    }

    return { formatted: undefined, status: 'loading' };
  }

  return { formatted: undefined, status: 'loading' };
}
