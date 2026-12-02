import { queryOptions } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import type { PredictPosition } from '../types';
import { shouldRetryPredictQuery } from './retry';

export const predictPositionsKeys = {
  all: () => ['predict', 'positions'] as const,
  byAddress: (address: string) =>
    [...predictPositionsKeys.all(), address] as const,
};

export const predictPositionsOptions = ({ address }: { address: string }) =>
  queryOptions<PredictPosition[], Error>({
    queryKey: predictPositionsKeys.byAddress(address),
    queryFn: async (): Promise<PredictPosition[]> =>
      Engine.context.PredictController.getPositions({ address }),
    staleTime: 5_000,
    retry: shouldRetryPredictQuery,
  });
