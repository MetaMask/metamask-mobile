import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type {
  PerpsMarketData,
  PerpsProviderType,
  Position,
} from '@metamask/perps-controller';

import { selectAvailableProviderIds } from '../selectors/marketListPreferences';
import { usePerpsMarkets } from './usePerpsMarkets';
import { usePerpsLivePositions } from './stream';

export interface UsePerpsOtherVenueMarketParams {
  market: Pick<PerpsMarketData, 'symbol' | 'providerId'> | undefined;
}

export interface UsePerpsOtherVenueMarketResult {
  marketKey: string | undefined;
  otherVenueMarket: PerpsMarketData | undefined;
  otherVenuePosition: Position | undefined;
}

export function usePerpsOtherVenueMarket({
  market,
}: UsePerpsOtherVenueMarketParams): UsePerpsOtherVenueMarketResult {
  const availableProviderIds = useSelector(selectAvailableProviderIds);
  const { markets } = usePerpsMarkets({
    selectedProviderIds: availableProviderIds,
    showZeroVolume: true,
  });
  const { positions } = usePerpsLivePositions();

  const symbol = market?.symbol;
  const providerId: PerpsProviderType | undefined = market?.providerId;

  const group = useMemo(() => {
    if (!symbol || !providerId) return undefined;
    return markets.find(
      (row) =>
        Boolean(row.marketKey) &&
        row.venues?.some(
          (venue) => venue.symbol === symbol && venue.providerId === providerId,
        ),
    );
  }, [markets, symbol, providerId]);

  const otherVenueMarket = useMemo(
    () =>
      group?.venues?.find(
        (venue) => venue.providerId && venue.providerId !== providerId,
      ),
    [group, providerId],
  );

  const otherVenuePosition = useMemo(
    () =>
      otherVenueMarket
        ? positions?.find(
            (position) =>
              position.symbol === otherVenueMarket.symbol &&
              position.providerId === otherVenueMarket.providerId,
          )
        : undefined,
    [positions, otherVenueMarket],
  );

  return {
    marketKey: group?.marketKey,
    otherVenueMarket,
    otherVenuePosition,
  };
}
