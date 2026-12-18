import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import Logger from '#app/util/Logger';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import LeaderboardShellTabPage from './LeaderboardShellTabPage';
import { DEFAULT_FILTERS } from './filters';
import { TopTradersViewSelectorsIDs } from '../TopTradersView/TopTradersView.testIds';
import { getTypeFilterOptionTestId } from '../components/Filters';
import type { SocialTabPageHandle } from '../shared/tabPageScroll';
import { PullToRefreshTestIds } from '../../../../component-library/components-temp/PullToRefresh';

const LEADERBOARD_TEST_ID = 'social-leaderboard-mock';

const mockLeaderboardProps = jest.fn();
const mockRefresh = jest.fn().mockResolvedValue(undefined);
const mockScrollToOffset = jest.fn();
const mockTrack = jest.fn();
let mockIsPerpsEnabled = true;

jest.mock('../../../UI/SocialLeaderboard', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    SocialLeaderboard: ({
      ref,
      virtualizedListProps,
      ...props
    }: Record<string, unknown> & {
      ref?: React.Ref<unknown>;
      virtualizedListProps?: Record<string, unknown>;
    }) => {
      mockLeaderboardProps({ ...props, virtualizedListProps });
      ReactActual.useImperativeHandle(ref, () => ({
        refresh: mockRefresh,
        scrollToOffset: mockScrollToOffset,
      }));
      return ReactActual.createElement(
        View,
        { testID: 'social-leaderboard-mock' },
        ReactActual.createElement(
          View,
          {
            testID: virtualizedListProps?.testID,
            style: virtualizedListProps?.style,
            contentContainerStyle: virtualizedListProps?.contentContainerStyle,
            refreshControl: virtualizedListProps?.refreshControl,
            renderScrollComponent: virtualizedListProps?.renderScrollComponent,
            accessibilityActions: virtualizedListProps?.accessibilityActions,
            accessibilityState: virtualizedListProps?.accessibilityState,
            onAccessibilityAction: virtualizedListProps?.onAccessibilityAction,
            onScroll: virtualizedListProps?.onScroll,
            scrollEventThrottle: virtualizedListProps?.scrollEventThrottle,
          },
          virtualizedListProps?.listHeaderComponent,
        ),
      );
    },
  };
});

jest.mock(
  '../../../../selectors/featureFlagController/socialLeaderboard',
  () => ({
    ...jest.requireActual(
      '../../../../selectors/featureFlagController/socialLeaderboard',
    ),
    selectSocialLeaderboardPerpsEnabled: () => mockIsPerpsEnabled,
  }),
);

jest.mock('../analytics', () => ({
  ...jest.requireActual('../analytics'),
  useSocialLeaderboardAnalytics: () => ({ track: mockTrack }),
  useSocialScreenAnalytics: jest.fn(() => jest.fn()),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
  useRoute: () => ({ params: { source: 'home_banner' } }),
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => 'WIFI'),
}));

jest.mock('../../../../util/deviceCapability', () => ({
  ...jest.requireActual('../../../../util/deviceCapability'),
  getHardwareTier: jest.fn(() => 'HIGH'),
}));

jest.mock('../../../../util/haptics', () => ({
  ...jest.requireActual('../../../../util/haptics'),
  fireImpact: jest.fn(),
  playSelection: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

const lastLeaderboardProps = () =>
  mockLeaderboardProps.mock.calls[
    mockLeaderboardProps.mock.calls.length - 1
  ][0];

describe('LeaderboardShellTabPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsPerpsEnabled = true;
  });

  it('renders the combined ranking with the viewer card by default', () => {
    renderWithProvider(
      <LeaderboardShellTabPage containerTestID="leaderboard-page" />,
    );

    expect(lastLeaderboardProps()).toEqual(
      expect.objectContaining({
        source: { kind: 'all', assetClass: 'all' },
        location: 'social_leaderboard',
        showViewerRow: true,
        filters: {
          timeframe: '30d',
          ranking: 'pnl',
          cohort: 'all',
        },
      }),
    );
    expect(
      screen.getByTestId(TopTradersViewSelectorsIDs.TYPE_SELECTOR),
    ).toBeOnTheScreen();
  });

  it('maps the applied shell filters onto the leaderboard', () => {
    renderWithProvider(
      <LeaderboardShellTabPage
        containerTestID="leaderboard-page"
        appliedFilters={{
          ...DEFAULT_FILTERS,
          type: 'perps',
          timeframe: '30d',
          traderCohort: 'whale',
        }}
      />,
    );

    expect(lastLeaderboardProps()).toEqual(
      expect.objectContaining({
        source: { kind: 'all', assetClass: 'perps' },
        filters: { timeframe: '30d', ranking: 'pnl', cohort: 'whale' },
      }),
    );
  });

  it('stays on the combined ranking when perps are off', () => {
    mockIsPerpsEnabled = false;

    renderWithProvider(
      <LeaderboardShellTabPage
        containerTestID="leaderboard-page"
        appliedFilters={{ ...DEFAULT_FILTERS, type: 'perps' }}
      />,
    );

    expect(lastLeaderboardProps().source).toEqual({
      kind: 'all',
      assetClass: 'all',
    });
  });

  it('changes the applied type from the V1 type filter', () => {
    const onTypeChange = jest.fn();

    renderWithProvider(
      <LeaderboardShellTabPage
        containerTestID="leaderboard-page"
        onTypeChange={onTypeChange}
      />,
    );

    fireEvent.press(
      screen.getByTestId(TopTradersViewSelectorsIDs.TYPE_SELECTOR),
    );
    fireEvent.press(screen.getByTestId(getTypeFilterOptionTestId('perps')));

    expect(onTypeChange).toHaveBeenCalledWith('perps');
  });

  it('holds the list back until the tab is opened', () => {
    const { rerender } = renderWithProvider(
      <LeaderboardShellTabPage
        isActive={false}
        containerTestID="leaderboard-page"
      />,
    );

    expect(screen.queryByTestId(LEADERBOARD_TEST_ID)).toBeNull();
    expect(mockTrack).not.toHaveBeenCalled();

    rerender(
      <LeaderboardShellTabPage isActive containerTestID="leaderboard-page" />,
    );

    expect(screen.getByTestId(LEADERBOARD_TEST_ID)).toBeOnTheScreen();
  });

  it('keeps the list mounted once the tab has been opened', () => {
    const { rerender } = renderWithProvider(
      <LeaderboardShellTabPage isActive containerTestID="leaderboard-page" />,
    );

    rerender(
      <LeaderboardShellTabPage
        isActive={false}
        containerTestID="leaderboard-page"
      />,
    );

    expect(screen.getByTestId(LEADERBOARD_TEST_ID)).toBeOnTheScreen();
  });

  it('tracks the screen view once, with the route source', () => {
    const { rerender } = renderWithProvider(
      <LeaderboardShellTabPage containerTestID="leaderboard-page" />,
    );
    rerender(
      <LeaderboardShellTabPage
        containerTestID="leaderboard-page"
        appliedFilters={{ ...DEFAULT_FILTERS, type: 'tokens' }}
      />,
    );

    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.SOCIAL_TRADER_LEADERBOARD_SCREEN_VIEWED,
      { source: 'home_banner', chain_filter: 'all' },
    );
  });

  it('pads the ranking filter bar 16px below the tabs and above the rows', () => {
    renderWithProvider(
      <LeaderboardShellTabPage containerTestID="leaderboard-page" />,
    );

    expect(
      StyleSheet.flatten(
        screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST).props
          .contentContainerStyle,
      ),
    ).toEqual(expect.objectContaining({ paddingTop: 16 }));
    expect(
      StyleSheet.flatten(
        screen.getByTestId(TopTradersViewSelectorsIDs.FILTER_BAR).props.style,
      ),
    ).toEqual(expect.objectContaining({ paddingBottom: 16 }));
  });

  describe('pull to refresh', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      jest.restoreAllMocks();
      jest.useRealTimers();
    });

    const refresh = async (): Promise<void> => {
      renderWithProvider(
        <LeaderboardShellTabPage containerTestID="leaderboard-page" />,
      );
      const scroll = screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST);
      await act(async () => {
        scroll.props.onAccessibilityAction({
          nativeEvent: { actionName: 'activate' },
        });
        await Promise.resolve();
        jest.advanceTimersByTime(1000);
        await Promise.resolve();
      });
    };

    it('refreshes the leaderboard', async () => {
      await refresh();

      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });

    it('redacts refresh errors before reporting them', async () => {
      mockRefresh.mockRejectedValueOnce(new Error('private leaderboard URL'));

      await refresh();

      expect(Logger.error).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledWith(
        new Error('Social operation failed'),
        {
          tags: {
            feature: 'social',
            operation: 'pull_to_refresh',
            kind: 'unknown',
          },
        },
      );
    });

    it('reports a final refresh failure once with its HTTP status', async () => {
      mockRefresh.mockRejectedValueOnce({ httpStatus: 503 });

      await refresh();

      expect(mockRefresh).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledWith(
        new Error('Social operation failed'),
        {
          tags: {
            feature: 'social',
            operation: 'pull_to_refresh',
            kind: 'http',
            httpStatus: 503,
          },
        },
      );
    });
  });

  it('forwards imperative scrolling to the virtualized leaderboard', () => {
    const pageRef = React.createRef<SocialTabPageHandle>();
    renderWithProvider(
      <LeaderboardShellTabPage
        pageRef={pageRef}
        containerTestID="leaderboard-page"
      />,
    );

    pageRef.current?.scrollToOffset(24, true);

    expect(mockScrollToOffset).toHaveBeenCalledWith(24, true);
  });

  it('adds contentTopInset to list padding and refresh offset', () => {
    renderWithProvider(
      <LeaderboardShellTabPage
        containerTestID="leaderboard-page"
        contentTopInset={132}
      />,
    );
    const scroll = screen.getByTestId(TopTradersViewSelectorsIDs.TRADER_LIST);

    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toEqual(
      expect.objectContaining({ paddingTop: 148 }),
    );
    expect(
      StyleSheet.flatten(
        screen.getByTestId(PullToRefreshTestIds.INDICATOR).props.style,
      ),
    ).toEqual(expect.objectContaining({ top: 132, height: 96 }));
    expect(typeof scroll.props.renderScrollComponent).toBe('function');
  });

  it('unmounts the Rive indicator when the tab becomes inactive', () => {
    const { rerender } = renderWithProvider(
      <LeaderboardShellTabPage isActive containerTestID="leaderboard-page" />,
    );

    expect(screen.getByTestId(PullToRefreshTestIds.RIVE)).toBeTruthy();

    rerender(
      <LeaderboardShellTabPage
        isActive={false}
        containerTestID="leaderboard-page"
      />,
    );

    expect(screen.queryByTestId(PullToRefreshTestIds.RIVE)).toBeNull();
  });
});
