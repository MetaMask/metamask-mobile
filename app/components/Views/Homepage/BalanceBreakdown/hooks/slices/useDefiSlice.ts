import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { GroupedDeFiPositions } from '@metamask/assets-controllers';
import type { Hex } from '@metamask/utils';
import { getDeFiV2BalanceAggregate } from '../../../../../../selectors/assets/balances';
import { selectEnabledNetworksByNamespace } from '../../../../../../selectors/networkEnablementController';
import { selectDefiPositionsByChainIds } from '../../../../../../selectors/defiPositionsController';
import { selectDeFiPositionsV2SectionEnabled } from '../../../../../../selectors/deFiPositionsV2SectionEnabled';
import { selectDeFiPositionsSectionEnabled } from '../../../../../../selectors/deFiPositionsSectionEnabled';
import type { RootState } from '../../../../../../reducers';
import { useNetworkEnablement } from '../../../../../hooks/useNetworkEnablement/useNetworkEnablement';
import { useDeFiPositionsV2Lifecycle } from '../../../context/DeFiPositionsV2Context';
import type { BalanceSlice, FiatConverter } from '../../types';

type DeFiPositionsByChain = Partial<Record<Hex, GroupedDeFiPositions>>;

export function sumDefiPositionsUsd(
  positionsByChain: DeFiPositionsByChain,
): number {
  return Object.values(positionsByChain).reduce(
    (chainTotal, chainPositions) => {
      if (!chainPositions) return chainTotal;
      const { protocols = {} } = chainPositions;
      return (
        chainTotal +
        Object.values(protocols).reduce(
          (protocolTotal, protocol) =>
            protocolTotal + (Number(protocol.aggregatedMarketValue) || 0),
          0,
        )
      );
    },
    0,
  );
}

/**
 * V1 DeFi slice: positions fetched by the legacy controller, priced in USD and
 * converted through CurrencyRateController.
 */
function useV1DefiSlice(toUserCurrency: FiatConverter): BalanceSlice {
  const { popularEvmNetworks } = useNetworkEnablement();
  const isEnabled = useSelector(selectDeFiPositionsSectionEnabled);
  const positions = useSelector((state: RootState) =>
    selectDefiPositionsByChainIds(state, popularEvmNetworks),
  );

  return useMemo(() => {
    const base = {
      key: 'defi' as const,
      isVisible: isEnabled,
    };

    if (!isEnabled) {
      return { ...base, valueFiat: 0, status: 'ineligible' as const };
    }
    if (positions === undefined) {
      return { ...base, valueFiat: 0, status: 'loading' as const };
    }
    if (positions === null) {
      return { ...base, valueFiat: 0, status: 'error' as const };
    }

    const valueFiat = toUserCurrency(
      sumDefiPositionsUsd(positions as DeFiPositionsByChain),
    );
    return valueFiat === undefined
      ? { ...base, valueFiat: 0, status: 'error' as const }
      : { ...base, valueFiat, status: 'ready' as const };
  }, [isEnabled, positions, toUserCurrency]);
}

/** Credits only positions whose pricing currency is known for this selection. */
function useV2DefiSlice(isEnabled: boolean): BalanceSlice {
  const lifecycle = useDeFiPositionsV2Lifecycle();
  const { popularNetworks } = useNetworkEnablement();
  const enabledNetworkMap = useSelector(selectEnabledNetworksByNamespace);
  const positions = lifecycle?.positions;
  const hasVerifiedPositions = lifecycle?.hasVerifiedPositions ?? false;
  const isError = lifecycle?.isError ?? false;
  const isOffline = lifecycle?.isOffline ?? false;

  return useMemo<BalanceSlice>(() => {
    const base = { key: 'defi' as const, isVisible: isEnabled, valueFiat: 0 };
    if (!isEnabled || !positions) return { ...base, status: 'ineligible' };
    if (hasVerifiedPositions) {
      return {
        ...base,
        ...getDeFiV2BalanceAggregate({
          positions,
          popularNetworks,
          enabledNetworkMap,
        }),
        status: 'ready',
      };
    }
    return {
      ...base,
      status: isOffline ? 'ineligible' : isError ? 'error' : 'loading',
    };
  }, [
    positions,
    hasVerifiedPositions,
    isEnabled,
    isError,
    isOffline,
    popularNetworks,
    enabledNetworkMap,
  ]);
}

export function useDefiSlice(toUserCurrency: FiatConverter): BalanceSlice {
  const isV2Enabled = useSelector(selectDeFiPositionsV2SectionEnabled);
  const v1Slice = useV1DefiSlice(toUserCurrency);
  const v2Slice = useV2DefiSlice(isV2Enabled);
  return isV2Enabled ? v2Slice : v1Slice;
}
