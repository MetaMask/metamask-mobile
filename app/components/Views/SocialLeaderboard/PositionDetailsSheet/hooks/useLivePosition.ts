import { useEffect, useMemo, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  acquireLivePosition,
  isTraderDataUnavailable,
  livePositionOptions,
  mergeLivePosition,
  positionByIdOptions,
  useSocialRealtimeActive,
  useSocialScope,
  type Position,
  type SocialScope,
} from '#app/core/Social';
import { useNetworkTier } from '#app/hooks/useNetworkTier';

export interface UseLivePositionParams {
  positionId: string;
  /** The tapped card's position, rendered until something newer arrives. */
  snapshot?: Position;
  isSnapshotLive?: boolean;
}

export interface UseLivePositionResult {
  position: Position | undefined;
  isRefreshed: boolean;
  isLoading: boolean;
}

export const useLivePosition = ({
  positionId,
  snapshot,
  isSnapshotLive = false,
}: UseLivePositionParams): UseLivePositionResult => {
  const client = useQueryClient();
  const scope = useSocialScope();
  const generation = useRef(scope.generation);
  const focused = useIsFocused();
  const available = useSocialRealtimeActive();
  const offline = useNetworkTier() === 'NONE';
  const active = focused && available && !offline && Boolean(positionId);
  const tapped =
    generation.current === scope.generation &&
    snapshot?.positionId === positionId
      ? snapshot
      : undefined;
  const liveSnapshot = Boolean(tapped && isSnapshotLive);
  const lastReader = useRef<{ scope: SocialScope; positionId: string } | null>(
    null,
  );

  const { data, isFetchedAfterMount, isLoading, error, refetch } = useQuery({
    ...positionByIdOptions(positionId, scope),
    enabled: active && !liveSnapshot,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const { data: live } = useQuery(livePositionOptions(positionId, scope));
  const snapshotTime = tapped?.lastTradeAt;

  useEffect(() => {
    const returning =
      lastReader.current?.scope === scope &&
      lastReader.current.positionId === positionId;
    lastReader.current = { scope, positionId };
    if (!active) {
      return undefined;
    }
    return acquireLivePosition({
      client,
      scope,
      positionId,
      snapshotTime,
      liveSnapshot,
      returning,
      refetch,
    });
  }, [active, client, scope, positionId, snapshotTime, liveSnapshot, refetch]);

  // A disabled observer can still expose a previous sheet's cached HTTP copy.
  const fetched = !liveSnapshot || isFetchedAfterMount ? data : undefined;
  const base =
    fetched && (!tapped || fetched.lastTradeAt >= tapped.lastTradeAt)
      ? fetched
      : tapped;
  const hidden = data === null || isTraderDataUnavailable(error);
  const position = useMemo(
    () => (hidden ? undefined : mergeLivePosition(base, live?.patch)),
    [hidden, base, live?.patch],
  );

  return {
    position,
    isRefreshed: Boolean(position && position !== tapped),
    isLoading: !position && isLoading,
  };
};
