import type { QueryClient } from '@tanstack/react-query';
import { predictQueries } from '../queries';
import { Side, type PredictPosition } from '../types';

export const POSITIONS_SETTLING_TIMEOUT_MS = 60_000;

interface SettlingTarget {
  side: Side;
  outcomeTokenId: string;
  baselineSize: number;
}

interface PositionsSettling extends SettlingTarget {
  unsubscribe: () => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

const settlingByAddress = new Map<string, PositionsSettling>();

const findPosition = (
  positions: PredictPosition[] | undefined,
  outcomeTokenId: string,
): PredictPosition | undefined =>
  positions?.find((p) => p.outcomeTokenId === outcomeTokenId && !p.claimable);

const isSettled = (
  target: SettlingTarget,
  positions: PredictPosition[] | undefined,
): boolean => {
  const position = findPosition(positions, target.outcomeTokenId);
  if (target.side === Side.BUY) {
    return Boolean(
      position && !position.optimistic && position.size > target.baselineSize,
    );
  }
  return !position || position.size < target.baselineSize;
};

/**
 * Whether an order response carries the filled amounts. Without them the
 * provider cannot create an optimistic position, so nothing polls for it.
 */
export const hasOrderFillAmounts = (response: unknown): boolean => {
  const { spentAmount, receivedAmount } = (response ?? {}) as {
    spentAmount?: string;
    receivedAmount?: string;
  };
  return Number(spentAmount) > 0 && Number(receivedAmount) > 0;
};

export const isPositionsSettling = (
  address: string,
  positions: PredictPosition[] | undefined,
): boolean => {
  const settling = settlingByAddress.get(address);
  return Boolean(settling && !isSettled(settling, positions));
};

export const stopPositionsSettling = (address: string): void => {
  const settling = settlingByAddress.get(address);
  if (!settling) {
    return;
  }
  settling.unsubscribe();
  clearTimeout(settling.timeoutId);
  settlingByAddress.delete(address);
};

/**
 * Keeps `usePredictPositions` polling until the API reflects an order that
 * left no optimistic position: the bought position grows, or the sold one
 * shrinks or disappears. Ends after `POSITIONS_SETTLING_TIMEOUT_MS` either way
 * and then refreshes positions and balance.
 */
export const startPositionsSettling = ({
  queryClient,
  address,
  side,
  outcomeTokenId,
  positionsBeforeOrder,
}: {
  queryClient: QueryClient;
  address: string;
  side: Side;
  outcomeTokenId: string;
  positionsBeforeOrder: PredictPosition[] | undefined;
}): void => {
  stopPositionsSettling(address);

  const target: SettlingTarget = {
    side,
    outcomeTokenId,
    baselineSize: findPosition(positionsBeforeOrder, outcomeTokenId)?.size ?? 0,
  };
  if (side === Side.SELL && target.baselineSize === 0) {
    return;
  }

  const queryCache = queryClient.getQueryCache();
  const positionsKey = predictQueries.positions.keys.byAddress(address);

  const finish = (): void => {
    stopPositionsSettling(address);
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: predictQueries.positions.keys.all(),
      }),
      queryClient.invalidateQueries({
        queryKey: predictQueries.balance.keys.all(),
      }),
    ]).catch(() => undefined);
  };

  const unsubscribe = queryCache.subscribe((event) => {
    if (
      event.type === 'updated' &&
      event.action.type === 'success' &&
      event.query ===
        queryCache.find({ queryKey: positionsKey, exact: true }) &&
      isSettled(target, event.query.state.data as PredictPosition[])
    ) {
      finish();
    }
  });

  settlingByAddress.set(address, {
    ...target,
    unsubscribe,
    timeoutId: setTimeout(finish, POSITIONS_SETTLING_TIMEOUT_MS),
  });
};
