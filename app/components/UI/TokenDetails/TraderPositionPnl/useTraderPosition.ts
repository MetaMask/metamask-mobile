import { useCallback } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import {
  isTraderDataUnavailable,
  positionByIdOptions,
  useSocialReady,
  useSocialScope,
} from '#app/core/Social';
import { formatSocialQueryErrorMessage } from '#app/components/UI/SocialLeaderboard/errors/formatSocialQueryErrorMessage';
import {
  toTraderPosition,
  TraderPositionMalformedError,
} from './positionProjection';
import type { TraderPosition } from './types';

/**
 * How often to refresh an open position while the screen is focused.
 * currentValueUSD is live. The interval is provisional until product agrees one.
 */
export const TRADER_POSITION_POLL_INTERVAL_MS = 30_000;

export interface UseTraderPositionResult {
  position: TraderPosition | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/**
 * One social position, polled only while this screen is focused.
 * A 404 is "no position" (`null`), not an error.
 */
export const useTraderPosition = (
  positionId: string | undefined,
): UseTraderPositionResult => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const isFocused = useIsFocused();
  const enabled = Boolean(positionId) && ready;

  const { data, isLoading, error, refetch } = useQuery({
    ...positionByIdOptions(positionId ?? '', scope),
    select: toTraderPosition,
    enabled,
    refetchInterval: isFocused ? TRADER_POSITION_POLL_INTERVAL_MS : false,
  });

  const refetchPosition = useCallback(async () => {
    if (enabled) {
      await refetch();
    }
  }, [enabled, refetch]);

  return {
    position:
      enabled &&
      !isTraderDataUnavailable(error) &&
      !(error instanceof TraderPositionMalformedError)
        ? (data ?? null)
        : null,
    isLoading: enabled && isLoading,
    error: formatSocialQueryErrorMessage(error),
    refetch: refetchPosition,
  };
};
