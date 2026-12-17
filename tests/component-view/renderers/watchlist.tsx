import '../mocks';
import React from 'react';
import { hashKey } from '@tanstack/react-query';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import {
  renderScreenWithRoutes,
  createComponentViewQueryClient,
} from '../render';
import Routes from '../../../app/constants/navigation/Routes';
import WatchlistSection from '../../../app/components/Views/Homepage/Sections/Watchlist/WatchlistSection';
import WatchlistFullScreenView from '../../../app/components/UI/Assets/watchlist/Views/WatchlistFullScreenView/WatchlistFullScreenView';
import { TokenDetails } from '../../../app/components/UI/TokenDetails/Views/TokenDetails';
import { AccessRestrictedProvider } from '../../../app/components/UI/Compliance';
import { HardwareWalletProvider } from '../../../app/core/HardwareWallet/HardwareWalletProvider';
import { initialStateWatchlist } from '../presets/watchlist';
import { tokenWatchlistQueryKeys } from '../../../app/components/UI/Assets/watchlist/hooks/watchlist-query-keys';
import {
  createQueryCachePersistence,
  QUERY_CACHE_BUSTER,
} from '../../../app/core/ReactQueryService/queryCachePersistence';
import { WATCHLIST_QUERY_STALE_TIME_MS } from '../../../app/components/UI/Assets/watchlist/hooks/useTokenWatchlistQuery';
import type { WatchlistTokenMetadata } from '../../../app/components/UI/Assets/watchlist/utils/getTokens';
import {
  createTestStreamManager,
  type PerpsStreamOverrides,
} from './perpsViewRenderer';
import { PerpsStreamProvider } from '../../../app/components/UI/Perps/providers/PerpsStreamManager';

interface RenderWatchlistOptions {
  overrides?: DeepPartial<RootState>;
  deterministicFiat?: boolean;
  unifiedWatchlist?: boolean;
  perpsWatchlistSymbols?: string[];
  streamOverrides?: PerpsStreamOverrides;
  /**
   * Seeds the hydrated query with a stale disk snapshot before the first
   * paint, as `hydrateWatchlistQueryCache` does on a warm start.
   */
  restoredWatchlistTokens?: readonly WatchlistTokenMetadata[];
}

const createRestoredWatchlistQueryClient = (
  tokens: readonly WatchlistTokenMetadata[],
) => {
  const queryClient = createComponentViewQueryClient();
  const now = Date.now();
  const queryKey = tokenWatchlistQueryKeys.hydrated;
  const dataUpdatedAt = now - WATCHLIST_QUERY_STALE_TIME_MS - 1;
  const snapshot = JSON.stringify({
    buster: QUERY_CACHE_BUSTER,
    timestamp: now,
    clientState: {
      mutations: [],
      queries: [
        {
          queryKey,
          queryHash: hashKey(queryKey),
          state: {
            data: [...tokens],
            dataUpdatedAt,
            status: 'success',
            fetchStatus: 'idle',
            isInvalidated: false,
            error: null,
          },
          meta: { persist: true },
          dehydratedAt: dataUpdatedAt,
        },
      ],
    },
  });
  createQueryCachePersistence({
    storage: {
      read: () => snapshot,
      write: () => undefined,
      remove: () => undefined,
    },
    now: () => now,
    logger: () => undefined,
  }).hydrate(queryClient);
  return queryClient;
};

function TokenDetailsWithProviders() {
  return (
    <AccessRestrictedProvider>
      <HardwareWalletProvider>
        <TokenDetails />
      </HardwareWalletProvider>
    </AccessRestrictedProvider>
  );
}

const ASSET_ROUTE = {
  name: 'Asset',
  Component:
    TokenDetailsWithProviders as unknown as React.ComponentType<object>,
};

const buildWatchlistState = (options: RenderWatchlistOptions = {}) => {
  const {
    overrides,
    deterministicFiat = true,
    unifiedWatchlist = false,
    perpsWatchlistSymbols,
  } = options;
  const builder = initialStateWatchlist({
    deterministicFiat,
    unifiedWatchlist,
    perpsWatchlistSymbols,
  });
  if (overrides) {
    builder.withOverrides(overrides);
  }
  return builder.build();
};

/**
 * Renders WatchlistSection with navigation to the full-screen watchlist and
 * Token Details (Asset) routes for cross-screen journey tests.
 */
export function renderWatchlistSectionWithRoutes(
  options: RenderWatchlistOptions = {},
): ReturnType<typeof renderScreenWithRoutes> {
  const { streamManager } = createTestStreamManager(options.streamOverrides);
  const WatchlistSectionWithPerps = (
    props: React.ComponentProps<typeof WatchlistSection>,
  ) => (
    <PerpsStreamProvider testStreamManager={streamManager}>
      <WatchlistSection {...props} />
    </PerpsStreamProvider>
  );
  const WatchlistFullViewWithPerps = () => (
    <WatchlistFullScreenView testStreamManager={streamManager} />
  );

  const queryClient = options.restoredWatchlistTokens
    ? createRestoredWatchlistQueryClient(options.restoredWatchlistTokens)
    : undefined;

  return renderScreenWithRoutes(
    WatchlistSectionWithPerps as unknown as React.ComponentType,
    { name: 'WatchlistSection' },
    [
      {
        name: Routes.WALLET.WATCHLIST_FULL_VIEW,
        Component: WatchlistFullViewWithPerps,
      },
      ASSET_ROUTE,
    ],
    { state: buildWatchlistState(options) },
    { sectionIndex: 3, totalSectionsLoaded: 5 },
    queryClient,
  );
}

/**
 * Renders WatchlistFullScreenView with navigation to Token Details (Asset).
 */
export function renderWatchlistFullScreenViewWithRoutes(
  options: RenderWatchlistOptions = {},
): ReturnType<typeof renderScreenWithRoutes> {
  const { streamManager } = createTestStreamManager(options.streamOverrides);
  const WatchlistFullViewWithPerps = () => (
    <WatchlistFullScreenView testStreamManager={streamManager} />
  );

  return renderScreenWithRoutes(
    WatchlistFullViewWithPerps,
    { name: Routes.WALLET.WATCHLIST_FULL_VIEW },
    [ASSET_ROUTE],
    { state: buildWatchlistState(options) },
  );
}

/** Alias for cross-screen watchlist journey tests starting on the homepage section. */
export const renderWatchlistJourneyWithRoutes =
  renderWatchlistSectionWithRoutes;
