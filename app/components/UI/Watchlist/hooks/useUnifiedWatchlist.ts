import { useCallback, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { selectPerpsWatchlistMarkets } from '../../Perps/selectors/perpsController';
import { usePerpsMarkets } from '../../Perps/hooks';
import {
  selectIsUnifiedWatchlistActive,
  selectTokenWatchlistEnabled,
} from '../../Assets/selectors/featureFlags';
import { useTokenWatchlistQuery } from '../../Assets/watchlist/hooks/useTokenWatchlistQuery';
import { tokenWatchlistQueryKeys } from '../../../../core/ReactQueryService/watchlistQueryKeys';
import { useTokenWatchlistMembershipQuery } from '../../Assets/watchlist/hooks/useTokenWatchlist';
import { mapWatchlistTokenToTrendingAsset } from '../../../Views/Homepage/Sections/Watchlist/utils/mapWatchlistTokenToTrendingAsset';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import type {
  UnifiedWatchlistPerp,
  UnifiedWatchlistResult,
  UnifiedWatchlistToken,
} from '../types';
import {
  buildWatchlistItems,
  canUseWatchlistLivePrices,
  canUseWatchlistMotion,
  createUnavailableWatchlistPerp,
  createUnifiedWatchlistPerp,
  createUnifiedWatchlistToken,
  getPerpsWatchlistKey,
  getTokenWatchlistKey,
} from '../utils';
import { useWatchlistOrder } from './useWatchlistOrder';

const EMPTY_SYMBOLS: string[] = [];
const EMPTY_ASSET_IDS: string[] = [];

const runRefreshTask = async (task: () => Promise<unknown>): Promise<unknown> =>
  task();

/**
 * Resolves independently-owned token and Perps memberships into rows for the
 * shared watchlist presentation.
 */
export const useUnifiedWatchlist = (): UnifiedWatchlistResult => {
  const queryClient = useQueryClient();
  const isTokenWatchlistEnabled = useSelector(selectTokenWatchlistEnabled);
  const isPerpsEnabled = useSelector(selectIsUnifiedWatchlistActive);
  const watchlistSymbols =
    useSelector(selectPerpsWatchlistMarkets) ?? EMPTY_SYMBOLS;
  const networkTier = useNetworkTier();
  const [hardwareTier] = useState(() => getHardwareTier());
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isOffline = networkTier === 'NONE';

  const {
    data: tokenMembershipBlob,
    isLoading: isTokenMembershipLoading,
    error: tokenMembershipError,
    refetch: refetchTokenMembership,
  } = useTokenWatchlistMembershipQuery(isTokenWatchlistEnabled);
  const {
    data: tokenData,
    isLoading: isTokenLoading,
    error: tokenError,
    refetch: refetchTokens,
  } = useTokenWatchlistQuery({ skipRemoteFetch: isOffline });
  const hasTokenData = tokenData !== undefined;
  const {
    markets,
    isLoading: isPerpsLoading,
    error: perpsError,
    refresh: refreshPerps,
    hasResolvedInitialData: hasResolvedPerpsData,
  } = usePerpsMarkets({
    skipInitialFetch: !isPerpsEnabled || isOffline,
    showZeroVolume: true,
    showZeroOpenInterest: true,
  });

  const tokens = useMemo<UnifiedWatchlistToken[]>(
    () =>
      (isTokenWatchlistEnabled ? (tokenData ?? []) : [])
        .map(mapWatchlistTokenToTrendingAsset)
        .map(createUnifiedWatchlistToken),
    [isTokenWatchlistEnabled, tokenData],
  );
  const tokenMembershipAssetIds = isTokenWatchlistEnabled
    ? (tokenMembershipBlob?.assets ?? EMPTY_ASSET_IDS)
    : EMPTY_ASSET_IDS;
  const isTokenHydrationUnavailable =
    isTokenWatchlistEnabled &&
    isOffline &&
    tokenMembershipAssetIds.length > 0 &&
    tokenData === undefined &&
    !tokenError;
  const isPerpsMetadataTerminal = [
    !isPerpsEnabled,
    isOffline,
    hasResolvedPerpsData,
    perpsError !== null,
  ].includes(true);

  const perps = useMemo<UnifiedWatchlistPerp[]>(() => {
    if (!isPerpsEnabled || !isPerpsMetadataTerminal) {
      return [];
    }

    const marketsBySymbol = new Map(
      markets.map((market) => [market.symbol.toLowerCase(), market]),
    );

    return watchlistSymbols.map((symbol) => {
      const market = marketsBySymbol.get(symbol.toLowerCase());
      return market
        ? createUnifiedWatchlistPerp(market)
        : createUnavailableWatchlistPerp(symbol);
    });
  }, [isPerpsEnabled, isPerpsMetadataTerminal, markets, watchlistSymbols]);

  const memberKeys = useMemo(() => {
    if (
      isTokenWatchlistEnabled &&
      (isTokenMembershipLoading ||
        tokenMembershipError !== null ||
        tokenMembershipBlob === undefined)
    ) {
      return undefined;
    }

    return new Set([
      ...tokenMembershipAssetIds.map(getTokenWatchlistKey),
      ...(isPerpsEnabled ? watchlistSymbols.map(getPerpsWatchlistKey) : []),
    ]);
  }, [
    isPerpsEnabled,
    isTokenMembershipLoading,
    isTokenWatchlistEnabled,
    tokenMembershipAssetIds,
    tokenMembershipBlob,
    tokenMembershipError,
    watchlistSymbols,
  ]);

  const availableItems = useMemo(
    () => buildWatchlistItems(tokens, perps),
    [perps, tokens],
  );
  const {
    orderedItems: items,
    isLoading: isOrderLoading,
    isReady: isOrderReady,
    error: orderError,
    retry: retryOrder,
    persistOrder,
    appendOrderKey,
  } = useWatchlistOrder(availableItems, {
    enabled: isPerpsEnabled,
    memberKeys,
  });

  const suggestedPerps = useMemo(() => {
    if (!isPerpsEnabled || isOffline) {
      return [];
    }
    const watchedSymbols = new Set(
      watchlistSymbols.map((symbol) => symbol.toLowerCase()),
    );
    return markets.filter(
      (market) => !watchedSymbols.has(market.symbol.toLowerCase()),
    );
  }, [isOffline, isPerpsEnabled, markets, watchlistSymbols]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    const refreshes: Promise<unknown>[] = [];
    if (isTokenWatchlistEnabled) {
      refreshes.push(runRefreshTask(refetchTokenMembership));
    }
    if (!isOffline) {
      // Invalidate the blob cache so the hydrated query re-fetches from server.
      await queryClient.invalidateQueries({
        queryKey: tokenWatchlistQueryKeys.blob,
      });
      refreshes.push(runRefreshTask(refetchTokens));
    }
    if (isPerpsEnabled && !isOffline) {
      refreshes.push(runRefreshTask(refreshPerps));
    }
    if (isPerpsEnabled && orderError) {
      refreshes.push(runRefreshTask(retryOrder));
    }
    await Promise.allSettled(refreshes);
    setIsRefreshing(false);
  }, [
    isOffline,
    isPerpsEnabled,
    isTokenWatchlistEnabled,
    orderError,
    queryClient,
    refetchTokenMembership,
    refetchTokens,
    refreshPerps,
    retryOrder,
  ]);

  const offlineTokenError = isTokenHydrationUnavailable
    ? 'Watchlist metadata is unavailable offline'
    : null;
  const resolvedTokenError = isTokenWatchlistEnabled
    ? (tokenMembershipError?.message ??
      tokenError?.message ??
      offlineTokenError)
    : null;

  return {
    items,
    isOrderReady,
    orderError,
    tokens: {
      items: tokens,
      error: resolvedTokenError,
    },
    perps: {
      items: perps,
      error: isPerpsEnabled ? perpsError : null,
    },
    suggestedPerps,
    canUseLivePerpsPrices:
      isPerpsEnabled && canUseWatchlistLivePrices(hardwareTier, networkTier),
    canUseMotion: canUseWatchlistMotion(hardwareTier, networkTier),
    canRefresh: !isOffline || Boolean(orderError),
    canFetchSuggestions: !isOffline && hardwareTier !== 'LOW',
    tokenMembershipAssetIds,
    perpsMembershipSymbols: isPerpsEnabled ? watchlistSymbols : EMPTY_SYMBOLS,
    // Intentionally counts hydrated visible tokens rather than raw membership
    // IDs so stale/unhydrated blob entries don't skew analytics or suggestions.
    tokenCount: isTokenWatchlistEnabled ? tokens.length : 0,
    perpsCount: isPerpsEnabled ? watchlistSymbols.length : 0,
    hasTokenData,
    isInitialLoading:
      isRefreshing ||
      (isTokenWatchlistEnabled &&
        !hasTokenData &&
        (isTokenMembershipLoading || (!isOffline && isTokenLoading))) ||
      (isPerpsEnabled && isPerpsLoading && !isOffline) ||
      isOrderLoading,
    persistOrder,
    appendOrderKey,
    refresh,
  };
};
