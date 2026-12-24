import '../../../../../tests/component-view/mocks';
import type { TraderProfileResponse } from '@metamask/social-controllers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import { updateBgState } from '../../../../core/redux/slices/engine';
import { renderMyProfileView } from '../../../../../tests/component-view/renderers/socialLeaderboard';
import { CV_SOCIAL_PROFILE } from '../../../../../tests/component-view/presets/socialLeaderboard';
import { describeForPlatforms } from '../../../../../tests/component-view/platform';
import {
  setupLeaderboardApiMock,
  clearLeaderboardApiMock,
} from '../../../../../tests/component-view/api-mocking/socialLeaderboard';
import { MyProfileViewSelectorsIDs } from './MyProfileView.testIds';
import { resetResolvedSessionProfileIds } from './hooks/useMyProfile';

const engineWithState = Engine as unknown as { state: typeof Engine.state };

const foreignTraderProfile = {
  profile: {
    profileId: 'trader-1',
    address: '0x0000000000000000000000000000000000000001',
    allAddresses: [],
    name: 'alpha.eth',
    imageUrl: null,
  },
  stats: {
    pnl30d: 0,
    winRate30d: 0,
    medianHoldMinutes: 0,
    tradeCount30d: 0,
    volumeUsd30d: 0,
  },
  perChainBreakdown: {
    perChainPnl: {},
    perChainRoi: {},
    perChainVolume: {},
  },
  socialHandles: {},
  followerCount: 0,
  followingCount: 0,
  copytradedAllTime: {
    count: 0,
    volumeUSD: 0,
    distinctActors: 0,
  },
} as TraderProfileResponse;

describeForPlatforms('MyProfileView verification', () => {
  beforeEach(() => {
    resetResolvedSessionProfileIds();
    setupLeaderboardApiMock({
      following: [],
      traderProfile: null,
      traderFeedItems: [],
      openPositions: [],
    });
  });

  afterEach(() => {
    clearLeaderboardApiMock();
    jest.restoreAllMocks();
    resetResolvedSessionProfileIds();
  });

  it('shows a skeleton placeholder instead of the raw profileId while a profile link loads', async () => {
    let resolveProfile: (profile: TraderProfileResponse) => void = () =>
      undefined;
    const pendingProfile = new Promise<TraderProfileResponse>((resolve) => {
      resolveProfile = resolve;
    });
    setupLeaderboardApiMock({
      following: [],
      traderFeedItems: [],
      openPositions: [],
      fetchTraderProfile: async () => pendingProfile,
    });
    const { unmount } = renderMyProfileView({
      params: { traderId: 'trader-1', source: 'deep_link' },
    });

    try {
      await waitFor(() => {
        expect(
          screen.getByTestId(MyProfileViewSelectorsIDs.LOADING_SKELETON),
        ).toBeOnTheScreen();
      });
      expect(
        screen.getByRole('progressbar', { name: 'Loading trader profile' }),
      ).toBeOnTheScreen();
      expect(screen.queryByText('trader-1')).not.toBeOnTheScreen();
      expect(screen.queryByLabelText(/trader-1/u)).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(MyProfileViewSelectorsIDs.HEADER_COMPACT_SKELETON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.HEADER_COMPACT_IDENTITY),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.DISPLAY_NAME),
      ).not.toBeOnTheScreen();

      await act(async () => {
        resolveProfile(foreignTraderProfile);
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(MyProfileViewSelectorsIDs.DISPLAY_NAME),
        ).toHaveTextContent('alpha.eth');
      });
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.LOADING_SKELETON),
      ).not.toBeOnTheScreen();
      expect(screen.queryByText('trader-1')).not.toBeOnTheScreen();
    } finally {
      unmount();
    }
  });

  it('hides the raw profileId without a skeleton when a profile link fails, then shows the name after retry', async () => {
    setupLeaderboardApiMock({
      following: [],
      traderFeedItems: [],
      openPositions: [],
      traderProfile: foreignTraderProfile,
      traderProfileFailuresBeforeSuccess: 1,
    });
    const { unmount } = renderMyProfileView({
      params: { traderId: 'trader-1', source: 'deep_link' },
    });

    try {
      const retryButton = await screen.findByTestId(
        MyProfileViewSelectorsIDs.POSITIONS_RETRY_BUTTON,
      );
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.LOADING_SKELETON),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.HEADER_COMPACT_SKELETON),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.HEADER_COMPACT_IDENTITY),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.DISPLAY_NAME),
      ).not.toBeOnTheScreen();
      expect(screen.queryByText(/trader-1/u)).not.toBeOnTheScreen();
      expect(screen.queryByLabelText(/trader-1/u)).not.toBeOnTheScreen();

      fireEvent.press(retryButton);

      await waitFor(() => {
        expect(
          screen.getByTestId(MyProfileViewSelectorsIDs.DISPLAY_NAME),
        ).toHaveTextContent('alpha.eth');
      });
      expect(screen.queryByText(/trader-1/u)).not.toBeOnTheScreen();
    } finally {
      unmount();
    }
  });

  it('shows the route trader name without a skeleton while a named profile link loads', async () => {
    setupLeaderboardApiMock({
      following: [],
      traderFeedItems: [],
      openPositions: [],
      fetchTraderProfile: async () =>
        new Promise<TraderProfileResponse>(() => undefined),
    });
    const { unmount } = renderMyProfileView({
      params: {
        traderId: 'trader-1',
        traderName: 'named.eth',
        source: 'deep_link',
      },
    });

    try {
      await waitFor(() => {
        expect(
          screen.getByTestId(MyProfileViewSelectorsIDs.DISPLAY_NAME),
        ).toHaveTextContent('named.eth');
      });
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.LOADING_SKELETON),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.HEADER_COMPACT_SKELETON),
      ).not.toBeOnTheScreen();
    } finally {
      unmount();
    }
  });

  it('shows the verified badge when pull-to-refresh updates the controller profile', async () => {
    const originalEngineState = Engine.state;
    const initialProfile = CV_SOCIAL_PROFILE;
    let resolveInitialFetch: (profile: typeof initialProfile) => void = () =>
      undefined;
    jest
      .spyOn(Engine.context.AuthenticationController, 'getSessionProfile')
      .mockResolvedValue({
        identifierId: 'cv-identifier',
        profileId: initialProfile.profileId,
        canonicalProfileId: initialProfile.profileId,
        metaMetricsId: 'cv-metrics',
      });
    const fetchProfile = jest
      .spyOn(Engine.context.ProfileController, 'fetchAndUpdateProfile')
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveInitialFetch = resolve;
          }),
      )
      .mockClear();
    const { store, unmount } = renderMyProfileView();

    try {
      await waitFor(() => {
        expect(fetchProfile).toHaveBeenCalledWith(initialProfile.profileId);
      });
      await act(async () => {
        resolveInitialFetch(initialProfile);
      });
      expect(
        screen.getByTestId(MyProfileViewSelectorsIDs.DISPLAY_NAME),
      ).toHaveTextContent(initialProfile.displayName);
      expect(
        screen.getByTestId(MyProfileViewSelectorsIDs.HANDLE),
      ).toHaveTextContent(`@${initialProfile.username}`);
      expect(
        screen.queryByTestId(MyProfileViewSelectorsIDs.VERIFIED_BADGE),
      ).not.toBeOnTheScreen();

      fetchProfile.mockClear();
      fetchProfile.mockImplementationOnce(async () => {
        const verifiedProfile = { ...initialProfile, verified: true };
        engineWithState.state = {
          ...Engine.state,
          ProfileController: { profile: verifiedProfile },
        };
        store.dispatch(updateBgState({ key: 'ProfileController' }));
        return verifiedProfile;
      });

      const { refreshControl, onAccessibilityAction } = screen.getByTestId(
        MyProfileViewSelectorsIDs.SCROLL,
      ).props;
      await act(async () => {
        // Verification becomes visible before the minimum spinner duration.
        if (refreshControl && refreshControl.props.enabled !== false) {
          refreshControl.props.onRefresh();
        } else {
          onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
        }
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(MyProfileViewSelectorsIDs.VERIFIED_BADGE),
        ).toBeOnTheScreen();
      });
      expect(fetchProfile).toHaveBeenCalledWith(initialProfile.profileId);
      expect(fetchProfile).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
      engineWithState.state = originalEngineState;
    }
  });
});
