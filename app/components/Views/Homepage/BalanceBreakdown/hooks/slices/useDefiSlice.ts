import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { GroupedDeFiPositions } from '@metamask/assets-controllers';
import type { CaipChainId, Hex } from '@metamask/utils';
import {
  selectDeFiV2BalanceAggregateBySelectedAccountGroup,
  type DeFiV2BalanceAggregate,
} from '../../../../../../selectors/assets/balances';
import { selectDefiPositionsByChainIds } from '../../../../../../selectors/defiPositionsController';
import { selectDeFiPositionsV2SectionEnabled } from '../../../../../../selectors/deFiPositionsV2SectionEnabled';
import { selectDeFiPositionsSectionEnabled } from '../../../../../../selectors/deFiPositionsSectionEnabled';
import type { RootState } from '../../../../../../reducers';
import { useNetworkEnablement } from '../../../../../hooks/useNetworkEnablement/useNetworkEnablement';
import { useNetworkTierState } from '../../../../../../hooks/useNetworkTier';
import { useDeFiPositionsV2Lifecycle } from '../../../context/DeFiPositionsV2Context';
import type { BalanceSlice, FiatConverter } from '../../types';

type DeFiPositionsByChain = Partial<Record<Hex, GroupedDeFiPositions>>;

export interface DefiSlice extends BalanceSlice {
  /**
   * Token value the Tokens slice already counts for these DeFi holdings, in
   * AssetsController `selectedCurrency`. Always 0 for the V1 source.
   */
  overlappingTokensFiat: number;
  /**
   * The same token value one day ago, in AssetsController `selectedCurrency`,
   * so the Tokens 24h delta can be deducted consistently. Always 0 for V1.
   */
  overlappingTokensPreviousFiat: number;
}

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

/**
 * V2 DeFi slice. Values come from the shared homepage lifecycle and the
 * overlap projection, both already in AssetsController `selectedCurrency`, so
 * no fiat conversion is applied.
 *
 * Status rules:
 * - Offline before a settled fetch for this group and currency: `ineligible`,
 * so a cached Tokens total stands alone instead of crediting positions that
 * may be priced in another currency. The same applies without a homepage
 * provider, because nothing would settle the fetch.
 * - Failed with no cached positions: `error`, which stays local to the row.
 * - No settled fetch for this group and currency yet: `loading`.
 * - Settled (including confirmed empty): `ready`.
 *
 * A failed refresh, or going offline, after a settled fetch keeps showing that
 * fetch's values.
 */
function useV2DefiSlice(): DefiSlice {
  const lifecycle = useDeFiPositionsV2Lifecycle();
  const isEnabled = useSelector(selectDeFiPositionsV2SectionEnabled);
  const { popularNetworks } = useNetworkEnablement();
  const { tier: networkTier } = useNetworkTierState();

  const chainIdsKey = (popularNetworks ?? []).join(',');
  const chainIds = useMemo<CaipChainId[]>(
    () => (chainIdsKey ? (chainIdsKey.split(',') as CaipChainId[]) : []),
    [chainIdsKey],
  );

  const aggregateSelector = useMemo(
    () => selectDeFiV2BalanceAggregateBySelectedAccountGroup(chainIds),
    [chainIds],
  );
  const aggregate: DeFiV2BalanceAggregate = useSelector(aggregateSelector);

  const isOffline = networkTier === 'NONE';
  const hasFetched = lifecycle?.hasFetched ?? false;
  const isError = lifecycle?.isError ?? false;
  const base = useMemo(
    () => ({
      key: 'defi' as const,
      isVisible: isEnabled,
      overlappingTokensFiat: aggregate.overlappingTokensFiat,
      overlappingTokensPreviousFiat: aggregate.overlappingTokensPreviousFiat,
    }),
    [
      aggregate.overlappingTokensFiat,
      aggregate.overlappingTokensPreviousFiat,
      isEnabled,
    ],
  );

  return useMemo(() => {
    if (!isEnabled) {
      return { ...base, valueFiat: 0, status: 'ineligible' as const };
    }

    const hasCachedPositions = aggregate.hasPositions;
    const ready = {
      ...base,
      valueFiat: aggregate.valueFiat,
      status: 'ready' as const,
      hasPositions: hasCachedPositions,
    };

    if (!lifecycle) {
      // Nothing drives the fetch outside the homepage provider, so cached
      // values cannot be shown without knowing which currency they were
      // priced in.
      return { ...base, valueFiat: 0, status: 'ineligible' as const };
    }

    if (hasFetched) {
      return isError && !hasCachedPositions
        ? { ...base, valueFiat: 0, status: 'error' as const }
        : ready;
    }

    // Without a settled fetch for this group and currency, persisted positions
    // may have been priced in another currency, so they are not credited even
    // offline — a wrong-currency subtotal is worse than no subtotal. Going
    // offline after a settled fetch keeps showing that fetch's values.
    if (isOffline) {
      return { ...base, valueFiat: 0, status: 'ineligible' as const };
    }

    return { ...base, valueFiat: 0, status: 'loading' as const };
  }, [
    aggregate.hasPositions,
    aggregate.valueFiat,
    base,
    hasFetched,
    isEnabled,
    isError,
    isOffline,
    lifecycle,
  ]);
}

export function useDefiSlice(toUserCurrency: FiatConverter): DefiSlice {
  const isV2Enabled = useSelector(selectDeFiPositionsV2SectionEnabled);
  const v1Slice = useV1DefiSlice(toUserCurrency);
  const v2Slice = useV2DefiSlice();

  return useMemo(
    () =>
      isV2Enabled
        ? v2Slice
        : {
            ...v1Slice,
            overlappingTokensFiat: 0,
            overlappingTokensPreviousFiat: 0,
          },
    [isV2Enabled, v1Slice, v2Slice],
  );
}
