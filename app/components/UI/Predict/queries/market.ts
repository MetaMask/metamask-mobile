import { queryOptions } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import type { PredictMarket } from '../types';
import { shouldRetryPredictQuery } from './retry';

/**
 * Query key factory for Predict single-market queries.
 *
 * - `all()` — prefix key for invalidating every market entry at once.
 * - `detail(marketId)` — unique key for a specific market.
 */
export const predictMarketKeys = {
  all: () => ['predict', 'market'] as const,
  detail: (marketId: string) => [...predictMarketKeys.all(), marketId] as const,
};

export const predictMarketOptions = ({ marketId }: { marketId: string }) =>
  queryOptions<PredictMarket | null, Error>({
    queryKey: predictMarketKeys.detail(marketId),
    queryFn: async (): Promise<PredictMarket | null> => {
      const controller = Engine.context.PredictController;
      const marketData = await controller.getMarket({ marketId });
      return marketData ?? null;
    },
    staleTime: 10_000,
    retry: shouldRetryPredictQuery,
  });
