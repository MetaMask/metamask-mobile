import { type QueryClient, queryOptions } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import type { PredictPosition } from '../types';
import { predictBalanceKeys } from './balance';

const lastFetchSettlingByClient = new WeakMap<
  QueryClient,
  Map<string, boolean>
>();

const setLastPositionsFetchSettling = (
  client: QueryClient,
  address: string,
  settling: boolean,
): void => {
  let byAddress = lastFetchSettlingByClient.get(client);
  if (!byAddress) {
    byAddress = new Map();
    lastFetchSettlingByClient.set(client, byAddress);
  }
  byAddress.set(address.toLowerCase(), settling);
};

/**
 * Consumes whether the latest completed positions fetch saw settling still
 * active for `address`. Used by `usePredictPositions` to trigger one final
 * refetch if settling expires on a re-render without a fetch having run.
 */
export const consumeLastPositionsFetchSettling = (
  client: QueryClient,
  address: string,
): boolean => {
  const byAddress = lastFetchSettlingByClient.get(client);
  const key = address.toLowerCase();
  const wasSettling = byAddress?.get(key) ?? false;
  if (wasSettling) {
    byAddress?.set(key, false);
  }
  return wasSettling;
};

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
      const isStillSettling = Boolean(
        address && controller?.isPositionsSettling?.(address),
      );
      if (address) {
        setLastPositionsFetchSettling(client, address, isStillSettling);
      }
      // The read that ends settling already returns the fresh positions, so
      // only the balance needs a refresh. Clear the cached optimistic balance
      // first so the refetch actually reaches the chain.
      if (wasSettling && !isStillSettling) {
        controller?.invalidateBalanceCache?.(address);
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
