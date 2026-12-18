/**
 * The rail and the Trending feed observe one TanStack query. These cases render
 * the real `TrendingView` and `useSocialFeed`, so they prove the feed, not the
 * rail, starts the shared fetch with the initial data-fetch trace.
 */
import { act, cleanup, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import {
  clearSocialTestSession,
  setupSocialTestSession,
  jsonResponse,
} from '#app/core/Social/testUtils';
import {
  measureSocialDataFetch,
  type SocialPerformanceContext,
} from '#app/components/UI/SocialLeaderboard/socialPerformance';
import {
  mockFeedResponse,
  mockPerpFeedItem,
} from '../../../../UI/SocialFeed/mocks/coreFeed.mock';
import TrendingView from '../TrendingView';

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: { controllerMessenger: {}, context: {} },
}));

jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    queryClient: new (jest.requireActual(
      '@tanstack/react-query',
    ).QueryClient)(),
  },
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => true),
}));

jest.mock('#app/components/UI/SocialLeaderboard/socialPerformance', () => ({
  ...jest.requireActual(
    '#app/components/UI/SocialLeaderboard/socialPerformance',
  ),
  measureSocialDataFetch: jest.fn(
    ({ request }: { request: () => Promise<unknown> }) => request(),
  ),
}));

jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
  useNavigation: () => ({ navigate: jest.fn() }),
}));

jest.mock('../../analytics', () => ({
  ...jest.requireActual('../../analytics/socialEvents'),
  useSocialInteraction: () => jest.fn(),
}));

jest.mock('../../MyProfileView/hooks', () => ({
  useMyProfile: () => ({ profile: null }),
}));

jest.mock('../../SocialV1View/feed/components', () => ({
  HotTokensCarousel: () => null,
}));

jest.mock('../../SocialV1View/feed/components/PopularTradersCarousel', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));

jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: () => null,
}));

jest.mock('../../../../UI/SocialFeed/live/SocialLivePricesContext', () => ({
  useSocialLivePrices: () => null,
}));

jest.mock(
  '../../../../UI/SocialFeed/components/SocialEntryOptionsBottomSheet',
  () => ({
    useSocialEntryModeration: () => ({ isEntryHidden: () => false }),
  }),
);

jest.mock('../../../../UI/SocialFeed/socialFeedTracking', () => ({
  SocialFeedTrackingProvider: ({ children }: { children: React.ReactNode }) =>
    children,
  useSocialFeedTracking: () => ({}),
  useSocialFeedScreenView: jest.fn(),
  useSocialFeedSessionAnalytics: () => ({ recordScroll: jest.fn() }),
  socialFeedTracksLocation: () => false,
}));

jest.mock(
  '../../SocialV1View/performance/useSocialTabFirstContentTrace',
  () => ({ useSocialTabFirstContentTrace: jest.fn() }),
);

jest.mock('../../../../UI/SocialFeed/components/SocialFeedPostShell', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock(
  '../../../../UI/SocialFeed/components/FeedItemEntryAnimation',
  () => ({
    __esModule: true,
    default: ({ children }: { children: React.ReactNode }) => children,
    createFeedItemEntryScheduler: () => () => 0,
  }),
);

jest.mock('react-native-reanimated', () => {
  const Reanimated = jest.requireActual('react-native-reanimated/mock');
  return {
    ...Reanimated,
    useReducedMotion: jest.fn(() => false),
    useAnimatedScrollHandler: jest.fn(() => undefined),
    useComposedEventHandler: jest.fn(() => undefined),
  };
});

const mockMeasureSocialDataFetch = jest.mocked(measureSocialDataFetch);

const performance: SocialPerformanceContext = {
  enabled: true,
  hardwareTier: null,
  isActive: true,
  isFocused: true,
  networkTier: 'WIFI',
};

describe('useTrendingHotTokens with the Trending feed mounted', () => {
  let client: QueryClient;
  const renderWithClient = (
    ui: React.ReactElement,
  ): ReturnType<typeof render> =>
    render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

  beforeEach(async () => {
    jest.clearAllMocks();
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    await setupSocialTestSession();
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        jsonResponse(mockFeedResponse([mockPerpFeedItem()])),
      );
  });

  afterEach(() => {
    cleanup();
    client.clear();
    clearSocialTestSession();
    jest.restoreAllMocks();
  });

  it('records the initial data-fetch trace exactly once', async () => {
    renderWithClient(<TrendingView performance={performance} />);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(mockMeasureSocialDataFetch).toHaveBeenCalledTimes(1);
    expect(mockMeasureSocialDataFetch).toHaveBeenCalledWith(
      expect.objectContaining({ tab: 'trending', cacheState: 'cold' }),
    );
  });

  it('records it once when Trending is opened after the app lands elsewhere', async () => {
    const view = renderWithClient(
      <TrendingView isActive={false} performance={performance} />,
    );
    const callsWhileClosed = jest.mocked(fetch).mock.calls.length;

    act(() => {
      view.rerender(
        <QueryClientProvider client={client}>
          <TrendingView isActive performance={performance} />
        </QueryClientProvider>,
      );
    });

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(callsWhileClosed).toBe(0);
    expect(mockMeasureSocialDataFetch).toHaveBeenCalledTimes(1);
  });
});
