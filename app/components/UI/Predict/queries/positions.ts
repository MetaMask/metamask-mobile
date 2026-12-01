import { queryOptions } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import type { PredictPosition } from '../types';
import { predictBalanceKeys } from './balance';

export const predictPositionsKeys = {
  all: () => ['predict', 'positions'] as const,
  byAddress: (address: string) =>
    [...predictPositionsKeys.all(), address] as const,
};

export const predictPositionsOptions = ({ address }: { address: string }) =>
  queryOptions<PredictPosition[], Error>({
    queryKey: predictPositionsKeys.byAddress(address),
    queryFn: async ({ client }): Promise<PredictPosition[]> => {
      const controller = Engine.context.PredictController;
      const wasSettling = Boolean(
        address && controller?.isPositionsSettling?.(address),
      );
      const positions = await controller.getPositions({ address });
      // The read that ends settling already returns the fresh positions, so
      // only the balance needs a refresh.
      if (wasSettling && !controller?.isPositionsSettling?.(address)) {
        client
          .invalidateQueries({ queryKey: predictBalanceKeys.all() })
          .catch(() => undefined);
      }
      return positions;
    },
    staleTime: 5_000,
    retry: (failureCount, error) =>
      !error.message.includes('timed out') && failureCount < 2,
  });
