import React from 'react';
import { AccessibilityInfo, FlatList } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import renderWithProvider from '../../../../util/test/renderWithProvider';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { TrendingViewSelectorsIDs } from '../../TrendingView/TrendingView.testIds';
import {
  getConnectionFollowButtonTestId,
  getConnectionRowTestId,
} from '../FollowConnectionsView/FollowConnectionsView.testIds';
import TraderSearchView from './TraderSearchView';
import { TraderSearchViewSelectorsIDs } from './TraderSearchView.testIds';
import type { TraderSearchItem } from './types';
import type { UseTraderSearchResult } from './useTraderSearch';

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockLoadMore = jest.fn();
const mockRetry = jest.fn();
const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
const mockFollowWithSetup = jest.fn(
  async (_isFollowing: boolean, performFollow: () => Promise<void>) => {
    await performFollow();
  },
);
let mockIsTransitionComplete = true;
let mockProfileId: string | undefined;

jest.mock('../terms/socialTermsAcceptance');
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: (): { goBack: jest.Mock; navigate: jest.Mock } => ({
    goBack: mockGoBack,
    navigate: mockNavigate,
  }),
}));

jest.mock('../hooks/useFollowWithNotificationSetup', () => ({
  useFollowWithNotificationSetup: (): { followWithSetup: jest.Mock } => ({
    followWithSetup: mockFollowWithSetup,
  }),
}));

jest.mock('../../../hooks/useScreenTransitionComplete', () => ({
  useScreenTransitionComplete: (): boolean => mockIsTransitionComplete,
}));

jest.mock(
  '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId',
  () => ({
    useSocialProfileId: (): { profileId: string | undefined } => ({
      profileId: mockProfileId,
    }),
  }),
);

const mockUseTraderSearch = jest.fn<UseTraderSearchResult, [string]>();
jest.mock('./useTraderSearch', () => ({
  useTraderSearch: (query: string): UseTraderSearchResult =>
    mockUseTraderSearch(query),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual<Record<string, unknown>>(
    '@metamask/design-system-react-native',
  );
  const { View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...actual,
    AvatarAccount: ({ testID }: { testID?: string }): React.ReactElement => (
      <View testID={testID} />
    ),
  };
});

const item = (overrides: Partial<TraderSearchItem> = {}): TraderSearchItem => ({
  profileId: 'trader-1',
  username: 'crypto_cat',
  displayName: 'Crypto Cat',
  avatarUrl: null,
  isFollowing: false,
  isFollowReady: true,
  ...overrides,
});

const searchResult = (
  overrides: Partial<UseTraderSearchResult> = {},
): UseTraderSearchResult => ({
  status: 'idle',
  items: [],
  isRefreshing: false,
  isFetchingNextPage: false,
  loadMore: mockLoadMore,
  retry: mockRetry,
  isOffline: false,
  toggleFollow: mockToggleFollow,
  ...overrides,
});

describe('TraderSearchView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsTransitionComplete = true;
    mockProfileId = undefined;
    mockUseTraderSearch.mockReturnValue(searchResult());
  });

  describe('search bar', () => {
    it('shows the search field with an empty body before the user types', () => {
      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByPlaceholderText(
          strings('social_leaderboard.trader_search.placeholder'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(TraderSearchViewSelectorsIDs.LIST),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(TraderSearchViewSelectorsIDs.LOADING),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(TraderSearchViewSelectorsIDs.EMPTY),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(TraderSearchViewSelectorsIDs.ERROR),
      ).not.toBeOnTheScreen();
    });

    it('focuses the field once the screen transition finishes', () => {
      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(
          TrendingViewSelectorsIDs.EXPLORE_VIEW_SEARCH_TEXT_INPUT,
        ).props.autoFocus,
      ).toBe(true);
    });

    it('holds the keyboard back while the screen is still transitioning', () => {
      mockIsTransitionComplete = false;

      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(
          TrendingViewSelectorsIDs.EXPLORE_VIEW_SEARCH_TEXT_INPUT,
        ).props.autoFocus,
      ).toBeFalsy();
    });

    it('searches for what the user types', () => {
      renderWithProvider(<TraderSearchView />);

      fireEvent.changeText(
        screen.getByTestId(
          TrendingViewSelectorsIDs.EXPLORE_VIEW_SEARCH_TEXT_INPUT,
        ),
        'crypto',
      );

      expect(mockUseTraderSearch).toHaveBeenLastCalledWith('crypto');
    });

    it('goes back from the back arrow', () => {
      renderWithProvider(<TraderSearchView />);

      fireEvent.press(
        screen.getByTestId(TrendingViewSelectorsIDs.EXPLORE_SEARCH_BACK_BUTTON),
      );

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('loading', () => {
    it('shows skeleton rows', () => {
      mockUseTraderSearch.mockReturnValue(searchResult({ status: 'loading' }));

      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(TraderSearchViewSelectorsIDs.LOADING),
      ).toBeOnTheScreen();
    });
  });

  describe('no results', () => {
    it('shows a title and description without a button', () => {
      mockUseTraderSearch.mockReturnValue(searchResult({ status: 'empty' }));

      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(TraderSearchViewSelectorsIDs.EMPTY),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          strings('social_leaderboard.trader_search.empty_title'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          strings('social_leaderboard.trader_search.empty_description'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(TraderSearchViewSelectorsIDs.RETRY),
      ).not.toBeOnTheScreen();
    });
  });

  describe('error', () => {
    beforeEach(() => {
      mockUseTraderSearch.mockReturnValue(searchResult({ status: 'error' }));
    });

    it('shows the error copy with a retry button', () => {
      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(TraderSearchViewSelectorsIDs.ERROR),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(strings('social_leaderboard.feed.error.title')),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(strings('social_leaderboard.feed.error.description')),
      ).toBeOnTheScreen();
    });

    it('searches again when the user taps retry', () => {
      renderWithProvider(<TraderSearchView />);

      fireEvent.press(screen.getByTestId(TraderSearchViewSelectorsIDs.RETRY));

      expect(mockRetry).toHaveBeenCalledTimes(1);
    });

    it('hides the retry button while offline, since a retry cannot succeed', () => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({ status: 'error', isOffline: true }),
      );

      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(TraderSearchViewSelectorsIDs.ERROR),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(TraderSearchViewSelectorsIDs.RETRY),
      ).not.toBeOnTheScreen();
    });
  });

  describe('screen reader announcements', () => {
    let mockAnnounce: jest.SpyInstance;

    beforeEach(() => {
      mockAnnounce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => undefined);
    });

    afterEach(() => {
      mockAnnounce.mockRestore();
    });

    it('announces how many traders were found once results settle', () => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item(), item({ profileId: 'trader-2', username: 'alpha' })],
        }),
      );

      renderWithProvider(<TraderSearchView />);

      expect(mockAnnounce).toHaveBeenCalledWith(
        strings('social_leaderboard.trader_search.results_announcement_other', {
          count: 2,
        }),
      );
    });

    it('announces a single trader with the singular wording', () => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({ status: 'results', items: [item()] }),
      );

      renderWithProvider(<TraderSearchView />);

      expect(mockAnnounce).toHaveBeenCalledWith(
        strings('social_leaderboard.trader_search.results_announcement_one', {
          count: 1,
        }),
      );
    });

    it('does not announce the previous results while the next query is debouncing', () => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item()],
          isRefreshing: true,
        }),
      );

      renderWithProvider(<TraderSearchView />);

      expect(mockAnnounce).not.toHaveBeenCalled();
    });

    it('announces the new results once they replace the previous ones', () => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item()],
          isRefreshing: true,
        }),
      );
      const { rerender } = renderWithProvider(<TraderSearchView />);

      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item(), item({ profileId: 'trader-2', username: 'alpha' })],
          isRefreshing: false,
        }),
      );
      rerender(<TraderSearchView />);

      expect(mockAnnounce).toHaveBeenCalledTimes(1);
      expect(mockAnnounce).toHaveBeenCalledWith(
        strings('social_leaderboard.trader_search.results_announcement_other', {
          count: 2,
        }),
      );
    });

    it('announces the empty state', () => {
      mockUseTraderSearch.mockReturnValue(searchResult({ status: 'empty' }));

      renderWithProvider(<TraderSearchView />);

      expect(mockAnnounce).toHaveBeenCalledWith(
        strings('social_leaderboard.trader_search.empty_title'),
      );
    });

    it('announces the error state', () => {
      mockUseTraderSearch.mockReturnValue(searchResult({ status: 'error' }));

      renderWithProvider(<TraderSearchView />);

      expect(mockAnnounce).toHaveBeenCalledWith(
        strings('social_leaderboard.feed.error.title'),
      );
    });

    it('does not announce while the search is loading', () => {
      mockUseTraderSearch.mockReturnValue(searchResult({ status: 'loading' }));

      renderWithProvider(<TraderSearchView />);

      expect(mockAnnounce).not.toHaveBeenCalled();
    });

    it('does not announce again when more results of the same search load', () => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({ status: 'results', items: [item()] }),
      );
      const { rerender } = renderWithProvider(<TraderSearchView />);

      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item(), item({ profileId: 'trader-2', username: 'alpha' })],
        }),
      );
      rerender(<TraderSearchView />);

      expect(mockAnnounce).toHaveBeenCalledTimes(1);
    });
  });

  describe('results', () => {
    beforeEach(() => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [
            item(),
            item({
              profileId: 'trader-2',
              username: 'alpha',
              displayName: 'Alpha',
            }),
          ],
        }),
      );
    });

    it('lists each trader with the display name and the handle', () => {
      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(TraderSearchViewSelectorsIDs.LIST),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(getConnectionRowTestId('trader-1')),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(getConnectionRowTestId('trader-2')),
      ).toBeOnTheScreen();
      expect(screen.getByText('Crypto Cat')).toBeOnTheScreen();
      expect(screen.getByText('@crypto_cat')).toBeOnTheScreen();
    });

    it('opens the trader profile from a row tap', () => {
      renderWithProvider(<TraderSearchView />);

      fireEvent.press(screen.getByTestId(getConnectionRowTestId('trader-1')));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.V1_PROFILE,
        {
          traderId: 'trader-1',
          traderName: 'crypto_cat',
          traderAddress: undefined,
          source: 'trader_search',
          traderRank: undefined,
        },
        {},
      );
    });

    it('does not open a profile when the tapped trader is the viewer', () => {
      mockProfileId = 'trader-1';

      renderWithProvider(<TraderSearchView />);

      fireEvent.press(screen.getByTestId(getConnectionRowTestId('trader-1')));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SOCIAL.V1_PROFILE,
        undefined,
        {},
      );
    });

    it('hides the follow button on the viewer own row', () => {
      mockProfileId = 'trader-1';
      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item(), item({ profileId: 'trader-2', username: 'alpha' })],
        }),
      );

      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(getConnectionRowTestId('trader-1')),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(getConnectionFollowButtonTestId('trader-1')),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(getConnectionFollowButtonTestId('trader-2')),
      ).toBeOnTheScreen();
    });

    it('hides the action for an unresolved search result', () => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item({ isFollowReady: false })],
        }),
      );

      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(getConnectionRowTestId('trader-1')),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(getConnectionFollowButtonTestId('trader-1')),
      ).not.toBeOnTheScreen();
    });

    it('follows through the follow setup flow', () => {
      renderWithProvider(<TraderSearchView />);

      fireEvent.press(
        screen.getByTestId(getConnectionFollowButtonTestId('trader-1')),
      );

      expect(mockFollowWithSetup).toHaveBeenCalledWith(
        false,
        expect.any(Function),
        'crypto_cat',
      );
      expect(mockToggleFollow).toHaveBeenCalledWith('trader-1', {
        source: 'trader_search',
        traderAddress: '',
        traderUsername: 'crypto_cat',
        traderAvatarUri: null,
      });
    });

    it('requests the next page when the list reaches the end', () => {
      renderWithProvider(<TraderSearchView />);

      fireEvent(
        screen.getByTestId(TraderSearchViewSelectorsIDs.LIST),
        'endReached',
      );

      expect(mockLoadMore).toHaveBeenCalled();
    });

    it('shows a spinner while the next page loads', () => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item()],
          isFetchingNextPage: true,
        }),
      );

      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(TraderSearchViewSelectorsIDs.LOADING_MORE),
      ).toBeOnTheScreen();
    });
  });

  describe('previous results while the next query loads', () => {
    beforeEach(() => {
      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item()],
          isRefreshing: true,
        }),
      );
    });

    it('keeps the previous results on screen instead of the skeleton', () => {
      renderWithProvider(<TraderSearchView />);

      expect(
        screen.getByTestId(getConnectionRowTestId('trader-1')),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(TraderSearchViewSelectorsIDs.LOADING),
      ).not.toBeOnTheScreen();
    });

    it('keeps the previous results tappable', () => {
      renderWithProvider(<TraderSearchView />);

      fireEvent.press(screen.getByTestId(getConnectionRowTestId('trader-1')));

      expect(mockNavigate).toHaveBeenCalled();
    });

    it('does not request another page of the previous query', () => {
      renderWithProvider(<TraderSearchView />);

      fireEvent(
        screen.getByTestId(TraderSearchViewSelectorsIDs.LIST),
        'endReached',
      );

      expect(mockLoadMore).not.toHaveBeenCalled();
    });

    it('scrolls to the top when the new results replace the previous ones', () => {
      const scrollToOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset');
      const { rerender } = renderWithProvider(<TraderSearchView />);
      expect(scrollToOffset).not.toHaveBeenCalled();

      mockUseTraderSearch.mockReturnValue(
        searchResult({
          status: 'results',
          items: [item({ profileId: 'trader-9', username: 'newer' })],
          isRefreshing: false,
        }),
      );
      rerender(<TraderSearchView />);

      expect(scrollToOffset).toHaveBeenCalledWith({
        offset: 0,
        animated: false,
      });
      scrollToOffset.mockRestore();
    });

    it('does not scroll when results arrive without a previous list', () => {
      const scrollToOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset');
      mockUseTraderSearch.mockReturnValue(searchResult({ status: 'loading' }));
      const { rerender } = renderWithProvider(<TraderSearchView />);

      mockUseTraderSearch.mockReturnValue(
        searchResult({ status: 'results', items: [item()] }),
      );
      rerender(<TraderSearchView />);

      expect(scrollToOffset).not.toHaveBeenCalled();
      scrollToOffset.mockRestore();
    });
  });
});
