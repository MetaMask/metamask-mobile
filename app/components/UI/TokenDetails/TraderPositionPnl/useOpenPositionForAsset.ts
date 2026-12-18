import { useCallback } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CaipAssetType } from '@metamask/utils';
import {
  getSocialScope,
  isSocialReady,
  isTraderDataUnavailable,
  openPositionForAssetOptions,
  useSocialReady,
  useSocialScope,
} from '#app/core/Social';
import { ensureError } from '#app/util/errorUtils';
import { useFeedChains } from '../../SocialFeed/data/supportedNetworks';
import { assetChainScope, isOpenPositionChain } from './openPositionWallet';
import { toOpenPositionPnl } from './positionProjection';
import type { OpenPositionPnl, TraderPosition } from './types';
import { TRADER_POSITION_POLL_INTERVAL_MS } from './useTraderPosition';

export interface UseOpenPositionForAssetResult {
  position: OpenPositionPnl | null;
  /** This route has no trade history. The header builds the composer card. */
  sharePosition: TraderPosition | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/**
 * One wallet's open position from `GET /api/v2/traders/{wallet}/{assetId}/open`.
 * `{assetId}` is the CAIP-19 id of the token on screen.
 * Polled on the same interval as `useTraderPosition` while the screen is focused.
 * 404 and 403 are "no ready position" (`null`), not an error. A different
 * wallet is tried once when the first address is not the one the caller holds.
 * No request is sent for an asset on a chain the route does not serve: the
 * chains social-api reports as supported, or the built-in list until that
 * loads.
 */
export const useOpenPositionForAsset = (
  walletAddress: string | undefined,
  assetId: string | undefined,
  fallbackAddress?: string,
): UseOpenPositionForAssetResult => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const client = useQueryClient();
  const isFocused = useIsFocused();
  const supportedChains = useFeedChains(ready);
  const servedChain = isOpenPositionChain(
    assetChainScope(assetId as CaipAssetType | undefined),
    supportedChains,
  );
  const enabled = Boolean(walletAddress && assetId) && ready && servedChain;
  const refetchInterval = isFocused ? TRADER_POSITION_POLL_INTERVAL_MS : false;
  const primary = useQuery({
    ...openPositionForAssetOptions(
      { walletAddress: walletAddress ?? '', assetId: assetId ?? '' },
      scope,
    ),
    select: toOpenPositionPnl,
    refetchInterval,
    enabled,
  });

  // A fallback is a different wallet, never a retry or data for the first key.
  const fallbackEnabled =
    enabled &&
    Boolean(fallbackAddress && fallbackAddress !== walletAddress) &&
    primary.isSuccess &&
    primary.data === null;
  const fallback = useQuery({
    ...openPositionForAssetOptions(
      { walletAddress: fallbackAddress ?? '', assetId: assetId ?? '' },
      scope,
    ),
    select: toOpenPositionPnl,
    refetchInterval,
    enabled: fallbackEnabled,
  });
  const { data, isLoading, error } = fallbackEnabled ? fallback : primary;

  const refetchPosition = useCallback(async () => {
    if (
      !enabled ||
      !walletAddress ||
      !assetId ||
      !isSocialReady() ||
      getSocialScope() !== scope
    ) {
      return;
    }
    const { queryKey } = openPositionForAssetOptions(
      { walletAddress, assetId },
      scope,
    );
    await client.invalidateQueries({ queryKey, exact: true });
    const result = client.getQueryState(queryKey);
    if (
      fallbackEnabled &&
      fallbackAddress &&
      result?.status === 'success' &&
      result.data === null &&
      isSocialReady() &&
      getSocialScope() === scope
    ) {
      await client.invalidateQueries({
        queryKey: openPositionForAssetOptions(
          { walletAddress: fallbackAddress, assetId },
          scope,
        ).queryKey,
        exact: true,
      });
    }
  }, [
    assetId,
    client,
    enabled,
    fallbackAddress,
    fallbackEnabled,
    scope,
    walletAddress,
  ]);

  return {
    position:
      enabled && !isTraderDataUnavailable(error) ? (data ?? null) : null,
    sharePosition: null,
    isLoading: enabled && isLoading,
    error: error ? ensureError(error).message : null,
    refetch: refetchPosition,
  };
};
