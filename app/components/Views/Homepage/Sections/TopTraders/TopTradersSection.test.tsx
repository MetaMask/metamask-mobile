import React from 'react';
import { screen, fireEvent, act } from '@testing-library/react-native';
import { DEFAULT_SOCIAL_AI_PREFERENCES } from '@metamask/notification-services-controller/notification-services';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import TopTradersSection from './TopTradersSection';
import Routes from '../../../../../constants/navigation/Routes';

const mockRefetch = jest.fn().mockResolvedValue(undefined);
const mockNavigate = jest.fn();
const mockPlayErrorNotification = jest.fn(() => Promise.resolve());
let mockHasFetched = true;

jest.mock('../../../../../util/haptics', () => ({
  playErrorNotification: () => mockPlayErrorNotification(),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockBottomSheet = ReactActual.forwardRef(
    (
      props: {
        children?: React.ReactNode;
        testID?: string;
        onClose?: () => void;
      },
      ref: React.Ref<{
        onCloseBottomSheet: (callback?: () => void) => void;
        onOpenBottomSheet: (callback?: () => void) => void;
      }>,
    ) => {
      ReactActual.useImperativeHandle(ref, () => ({
        onCloseBottomSheet: (cb?: () => void) => {
          props.onClose?.();
          cb?.();
        },
        onOpenBottomSheet: (cb?: () => void) => {
          cb?.();
        },
      }));
      return ReactActual.createElement(
        View,
        { testID: props.testID ?? 'bottom-sheet' },
        props.children,
      );
    },
  );
  return { ...actual, BottomSheet: MockBottomSheet };
});

const mockTraders = [
  {
    id: 'trader-1',
    address: '0x0000000000000000000000000000000000000001',
    rank: 1,
    overallRank: 1,
    username: 'alice',
    percentageChange: 96.2,
    pnlValue: 963000,
    winRatePercent: 92,
    pnlPerChain: { base: 963000 },
    followerCount: 1200,
    isFollowing: false,
  },
];

const mockUseTopTraders = jest.fn((_options?: unknown) => ({
  traders: mockTraders,
  isLoading: false,
  isFetching: false,
  error: null as string | null,
  refresh: mockRefetch,
  toggleFollow: jest.fn(),
}));

jest.mock('./hooks', () => ({
  useTopTraders: (args: unknown) => ({
    hasFetched: mockHasFetched,
    ...mockUseTopTraders(args),
  }),
  usePrefetchTraderProfiles: jest.fn(),
}));

const mockUsePrefetchTraderProfiles = jest.requireMock('./hooks')
  .usePrefetchTraderProfiles as jest.Mock;

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: mockNavigate }),
  };
});

jest.mock(
  '../../../../../selectors/featureFlagController/socialLeaderboard',
  () => ({
    selectSocialLeaderboardEnabled: jest.fn(() => true),
    selectSocialLeaderboardPerpsEnabled: jest.fn(() => true),
  }),
);

const mockHasSocialV1Access = jest.fn(() => false);
jest.mock('../../../../../selectors/featureFlagController/socialV1', () => ({
  ...jest.requireActual(
    '../../../../../selectors/featureFlagController/socialV1',
  ),
  selectHasSocialV1Access: () => mockHasSocialV1Access(),
}));

const mockEnsureSocialTermsAccepted = jest.fn(
  (_onAccepted?: () => void) => true,
);
jest.mock('../../../SocialLeaderboard/terms/useSocialTermsGate', () => ({
  useSocialTermsGate: () => ({
    ensureSocialTermsAccepted: mockEnsureSocialTermsAccepted,
  }),
}));

const mockEnsureSocialProfileOnboarding = jest.fn(() => true);
jest.mock(
  '../../../SocialLeaderboard/hooks/useRequireSocialProfileOnboarding',
  () => ({
    useRequireSocialProfileOnboarding: () => ({
      ensureSocialProfileOnboarding: mockEnsureSocialProfileOnboarding,
    }),
  }),
);

let mockIsMasterNotificationsEnabled = true;
jest.mock('../../../../../selectors/notifications', () => ({
  ...jest.requireActual('../../../../../selectors/notifications'),
  selectIsMetamaskNotificationsEnabled: () => mockIsMasterNotificationsEnabled,
}));

// TSA-1042 landing A/B test. Defaults to control (leaderboard landing); the
// treatment cases override the resolved variant per test.
const mockUseABTest = jest.fn(
  (_flagKey: string, variants: Record<string, unknown>) => ({
    variant: variants.control,
    variantName: 'control',
    isActive: false,
  }),
);
jest.mock('../../../../../hooks/useABTest', () => ({
  useABTest: (...args: [string, Record<string, unknown>]) =>
    mockUseABTest(...args),
}));

const mockNavigateToSocialLeaderboard = jest.fn();
jest.mock(
  '../../../SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation',
  () => ({
    navigateToSocialLeaderboard: (...args: unknown[]) =>
      mockNavigateToSocialLeaderboard(...args),
  }),
);

let mockNotificationPreferences = {
  ...DEFAULT_SOCIAL_AI_PREFERENCES,
  mutedTraderProfileIds: [
    ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
  ],
};
const mockHasNotificationPreferences = jest.fn(() => true);

jest.mock('../../../SocialLeaderboard/NotificationPreferences/hooks', () => ({
  ...jest.requireActual(
    '../../../SocialLeaderboard/NotificationPreferences/hooks',
  ),
  useNotificationPreferences: () => ({
    preferences: mockNotificationPreferences,
    hasNotificationPreferences: mockHasNotificationPreferences(),
    isLoading: false,
    error: null,
    setPushNotificationsEnabled: jest.fn(),
    setInAppNotificationsEnabled: jest.fn(),
    setTxAmountLimit: jest.fn(),
    toggleTraderNotification: jest.fn(),
    isTraderNotificationEnabled: jest.fn(() => true),
  }),
}));

jest.mock(
  '../../../../../component-library/components/BottomSheets/BottomSheet/BottomSheet',
  () => {
    const ReactActual = jest.requireActual('react');
    const { View } = jest.requireActual('react-native');
    return ReactActual.forwardRef(
      (
        props: { children?: React.ReactNode; testID?: string },
        ref: React.Ref<{
          onCloseBottomSheet: (callback?: () => void) => void;
          onOpenBottomSheet: (callback?: () => void) => void;
        }>,
      ) => {
        ReactActual.useImperativeHandle(ref, () => ({
          onCloseBottomSheet: jest.fn(),
          onOpenBottomSheet: jest.fn(),
        }));
        return ReactActual.createElement(
          View,
          { testID: props.testID ?? 'bottom-sheet' },
          props.children,
        );
      },
    );
  },
);

const mockSelectSocialLeaderboardEnabled = jest.requireMock(
  '../../../../../selectors/featureFlagController/socialLeaderboard',
).selectSocialLeaderboardEnabled;
const mockSelectSocialLeaderboardPerpsEnabled = jest.requireMock(
  '../../../../../selectors/featureFlagController/socialLeaderboard',
).selectSocialLeaderboardPerpsEnabled;

const channelsDisabledPreferences = {
  ...DEFAULT_SOCIAL_AI_PREFERENCES,
  pushNotificationsEnabled: false,
  inAppNotificationsEnabled: false,
  mutedTraderProfileIds: [
    ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
  ],
};

describe('TopTradersSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHasSocialV1Access.mockReturnValue(false);
    mockEnsureSocialTermsAccepted.mockReturnValue(true);
    mockEnsureSocialProfileOnboarding.mockReturnValue(true);
    mockUseABTest.mockImplementation((_flagKey, variants) => ({
      variant: variants.control,
      variantName: 'control',
      isActive: false,
    }));
    mockSelectSocialLeaderboardEnabled.mockImplementation(() => true);
    mockSelectSocialLeaderboardPerpsEnabled.mockImplementation(() => true);
    mockIsMasterNotificationsEnabled = true;
    mockHasFetched = true;
    mockNotificationPreferences = {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      mutedTraderProfileIds: [
        ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
      ],
    };
    mockHasNotificationPreferences.mockReturnValue(true);
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: jest.fn(),
    });
  });

  it('queries spot-only chains sorted by P&L over 7 days, matching the leaderboard landing state', () => {
    renderWithProvider(<TopTradersSection />);

    expect(mockUseTopTraders).toHaveBeenCalledWith(
      expect.objectContaining({
        chains: ['base', 'solana', 'ethereum', 'bsc', 'robinhood'],
        sort: 'pnl',
        timeframe: '7d',
        limit: 50,
      }),
    );
  });

  it('queries the chains passed via the chains prop instead of the spot default', () => {
    renderWithProvider(<TopTradersSection chains={['hyperliquid']} />);

    expect(mockUseTopTraders).toHaveBeenLastCalledWith(
      expect.objectContaining({
        chains: ['hyperliquid'],
        sort: 'pnl',
        timeframe: '7d',
        limit: 50,
      }),
    );
  });

  it('queries the same spot-only chains when social leaderboard perps are enabled', () => {
    mockSelectSocialLeaderboardPerpsEnabled.mockImplementation(() => true);

    renderWithProvider(<TopTradersSection />);

    expect(mockUseTopTraders).toHaveBeenCalledWith(
      expect.objectContaining({
        chains: ['base', 'solana', 'ethereum', 'bsc', 'robinhood'],
      }),
    );
  });

  it('returns null when the API returns no traders', () => {
    mockUseTopTraders.mockReturnValue({
      traders: [],
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: jest.fn(),
    });
    renderWithProvider(<TopTradersSection />);
    expect(screen.queryByTestId('homepage-top-traders-carousel')).toBeNull();
  });

  it('renders skeletons while loading even when traders is empty', () => {
    mockUseTopTraders.mockReturnValue({
      traders: [],
      isLoading: true,
      isFetching: true,
      error: null,
      refresh: mockRefetch,
      toggleFollow: jest.fn(),
    });
    renderWithProvider(<TopTradersSection />);
    expect(
      screen.getByTestId('homepage-top-traders-carousel'),
    ).toBeOnTheScreen();
  });

  it('returns null when the feature flag is disabled', () => {
    mockSelectSocialLeaderboardEnabled.mockImplementation(() => false);
    renderWithProvider(<TopTradersSection />);
    expect(screen.queryByTestId('homepage-top-traders-carousel')).toBeNull();
    expect(mockUseTopTraders).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('renders the carousel when the feature flag is enabled', () => {
    renderWithProvider(<TopTradersSection />);
    expect(
      screen.getByTestId('homepage-top-traders-carousel'),
    ).toBeOnTheScreen();
  });

  it('opens the Social Leaderboard (routing through the onboarding gate) when the section header is pressed', () => {
    renderWithProvider(<TopTradersSection />);

    fireEvent.press(screen.getByText('Top traders'));

    expect(mockNavigateToSocialLeaderboard).toHaveBeenCalledWith(
      expect.any(Function),
      {
        source: 'explore_crypto',
        landingTab: 'leaderboard',
        landingFeedAudience: undefined,
      },
    );
  });

  it('lands the section header on the Feed tab with the All audience for the treatment variant', () => {
    mockUseABTest.mockImplementation((_flagKey, variants) => ({
      variant: variants.treatment,
      variantName: 'treatment',
      isActive: true,
    }));
    renderWithProvider(<TopTradersSection />);

    fireEvent.press(screen.getByText('Top traders'));

    expect(mockNavigateToSocialLeaderboard).toHaveBeenCalledWith(
      expect.any(Function),
      {
        source: 'explore_crypto',
        landingTab: 'feed',
        landingFeedAudience: 'all',
      },
    );
  });

  it('lands the view-more card on the Feed tab with the All audience for the treatment variant', () => {
    mockUseABTest.mockImplementation((_flagKey, variants) => ({
      variant: variants.treatment,
      variantName: 'treatment',
      isActive: true,
    }));
    renderWithProvider(<TopTradersSection />);

    fireEvent.press(screen.getByTestId('top-traders-view-more-card'));

    expect(mockNavigateToSocialLeaderboard).toHaveBeenCalledWith(
      expect.any(Function),
      {
        source: 'explore_crypto',
        landingTab: 'feed',
        landingFeedAudience: 'all',
      },
    );
  });

  it('opens Social Bundle V1 without TSA-1042 landing params with Social V1 access', () => {
    mockHasSocialV1Access.mockReturnValue(true);
    renderWithProvider(<TopTradersSection />);

    fireEvent.press(screen.getByText('Top traders'));

    expect(mockNavigateToSocialLeaderboard).toHaveBeenCalledWith(
      expect.any(Function),
      {
        source: 'explore_crypto',
      },
    );
  });

  it('navigates to the trader profile with correct params when a card is tapped', () => {
    renderWithProvider(<TopTradersSection />);

    fireEvent.press(screen.getByTestId('top-trader-card-trader-1'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE, {
      traderId: 'trader-1',
      traderName: 'alice',
      traderAddress: '0x0000000000000000000000000000000000000001',
      source: 'explore_crypto',
      traderRank: 1,
    });
  });

  it('calls toggleFollow with the correct analytics context when the follow button is pressed', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });
    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockToggleFollow).toHaveBeenCalledWith(
      'trader-1',
      expect.objectContaining({
        source: 'explore_crypto',
        traderAddress: '0x0000000000000000000000000000000000000001',
        traderAvatarUri: undefined,
      }),
    );
  });

  describe('Social V1 follow gate', () => {
    const renderWithToggleFollow = () => {
      const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
      mockUseTopTraders.mockReturnValue({
        traders: mockTraders,
        isLoading: false,
        isFetching: false,
        error: null,
        refresh: mockRefetch,
        toggleFollow: mockToggleFollow,
      });
      renderWithProvider(<TopTradersSection />);
      return mockToggleFollow;
    };

    beforeEach(() => {
      mockHasSocialV1Access.mockReturnValue(true);
    });

    it('opens profile onboarding instead of following without a linked social wallet', async () => {
      mockEnsureSocialProfileOnboarding.mockReturnValue(false);
      const mockToggleFollow = renderWithToggleFollow();

      await act(async () => {
        fireEvent.press(screen.getByText('Follow'));
      });

      expect(mockEnsureSocialProfileOnboarding).toHaveBeenCalledTimes(1);
      expect(mockToggleFollow).not.toHaveBeenCalled();
    });

    it('asks for the Social terms before following', async () => {
      mockEnsureSocialTermsAccepted.mockReturnValue(false);
      const mockToggleFollow = renderWithToggleFollow();

      await act(async () => {
        fireEvent.press(screen.getByText('Follow'));
      });

      expect(mockEnsureSocialTermsAccepted).toHaveBeenCalledTimes(1);
      expect(mockEnsureSocialProfileOnboarding).not.toHaveBeenCalled();
      expect(mockToggleFollow).not.toHaveBeenCalled();
    });

    it('follows once the Social profile is set up', async () => {
      const mockToggleFollow = renderWithToggleFollow();

      await act(async () => {
        fireEvent.press(screen.getByText('Follow'));
      });

      expect(mockToggleFollow).toHaveBeenCalledWith(
        'trader-1',
        expect.objectContaining({ source: 'explore_crypto' }),
      );
    });
  });

  it('follows without the Social gates outside Social V1', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockEnsureSocialProfileOnboarding.mockReturnValue(false);
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });
    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockEnsureSocialProfileOnboarding).not.toHaveBeenCalled();
    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
  });

  it('uses the provided source for view all, profile and follow', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });
    renderWithProvider(<TopTradersSection source="explore_perps" />);

    fireEvent.press(screen.getByText('Top traders'));
    fireEvent.press(screen.getByTestId('top-trader-card-trader-1'));
    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockNavigateToSocialLeaderboard).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ source: 'explore_perps' }),
    );
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.PROFILE,
      expect.objectContaining({ source: 'explore_perps' }),
    );
    expect(mockToggleFollow).toHaveBeenCalledWith(
      'trader-1',
      expect.objectContaining({ source: 'explore_perps' }),
    );
  });

  it('uses the explore_crypto source for view all, profile and follow', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });
    renderWithProvider(<TopTradersSection source="explore_crypto" />);

    fireEvent.press(screen.getByText('Top traders'));
    fireEvent.press(screen.getByTestId('top-trader-card-trader-1'));
    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockNavigateToSocialLeaderboard).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ source: 'explore_crypto' }),
    );
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.PROFILE,
      expect.objectContaining({ source: 'explore_crypto' }),
    );
    expect(mockToggleFollow).toHaveBeenCalledWith(
      'trader-1',
      expect.objectContaining({ source: 'explore_crypto' }),
    );
  });

  it('navigates to the trading signals setup sheet when following with both channels off', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockNotificationPreferences = {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      pushNotificationsEnabled: false,
      inAppNotificationsEnabled: false,
      mutedTraderProfileIds: [
        ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
      ],
    };
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });

    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.TRADING_SIGNALS_SETUP,
      expect.objectContaining({ onSetupComplete: undefined }),
    );
  });

  it('navigates to the feature notifications gate when following with the master toggle off', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockIsMasterNotificationsEnabled = false;
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });

    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
    expect(mockPlayErrorNotification).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.FEATURE_NOTIFICATIONS_GATE,
      params: { feature: 'socialAI', autoDismiss: true },
    });
  });

  it('follows when both channels are off', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockNotificationPreferences = {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      pushNotificationsEnabled: false,
      inAppNotificationsEnabled: false,
      mutedTraderProfileIds: [
        ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
      ],
    };
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });

    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
  });

  it('fires an error haptic when the follow is intercepted', async () => {
    mockNotificationPreferences = {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      pushNotificationsEnabled: false,
      inAppNotificationsEnabled: false,
      mutedTraderProfileIds: [
        ...DEFAULT_SOCIAL_AI_PREFERENCES.mutedTraderProfileIds,
      ],
    };

    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockPlayErrorNotification).toHaveBeenCalledTimes(1);
  });

  it('follows immediately without a haptic when a channel is already enabled', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });

    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
    expect(mockPlayErrorNotification).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.SOCIAL.TRADING_SIGNALS_SETUP,
      expect.anything(),
    );
  });

  it('does not follow again when the setup sheet completes', async () => {
    const mockToggleFollow = jest.fn().mockResolvedValue(undefined);
    mockNotificationPreferences = channelsDisabledPreferences;
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: null,
      refresh: mockRefetch,
      toggleFollow: mockToggleFollow,
    });

    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Follow'));
    });

    const setupCall = mockNavigate.mock.calls.find(
      ([route]) => route === Routes.SOCIAL.TRADING_SIGNALS_SETUP,
    );
    const { onSetupComplete } = setupCall?.[1] ?? {};

    await act(async () => {
      onSetupComplete?.();
    });

    expect(mockToggleFollow).toHaveBeenCalledTimes(1);
    expect(onSetupComplete).toBeUndefined();
  });

  it('renders the error state instead of the carousel when the fetch fails', () => {
    mockUseTopTraders.mockReturnValue({
      traders: [],
      isLoading: false,
      isFetching: false,
      error: 'Network error',
      refresh: mockRefetch,
      toggleFollow: jest.fn(),
    });
    renderWithProvider(<TopTradersSection />);

    expect(screen.queryByTestId('homepage-top-traders-carousel')).toBeNull();
    expect(
      screen.getByTestId('homepage-top-traders-section-root'),
    ).toBeOnTheScreen();
  });

  it('calls refresh when the retry button in the error state is pressed', async () => {
    mockUseTopTraders.mockReturnValue({
      traders: [],
      isLoading: false,
      isFetching: false,
      error: 'Network error',
      refresh: mockRefetch,
      toggleFollow: jest.fn(),
    });
    renderWithProvider(<TopTradersSection />);

    await act(async () => {
      fireEvent.press(screen.getByText('Retry'));
    });

    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('renders skeletons instead of error state while a retry is in flight', () => {
    mockUseTopTraders.mockReturnValue({
      traders: [],
      isLoading: false,
      isFetching: true,
      error: 'Network error',
      refresh: mockRefetch,
      toggleFollow: jest.fn(),
    });
    renderWithProvider(<TopTradersSection />);

    expect(
      screen.getByTestId('homepage-top-traders-carousel'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Retry')).toBeNull();
  });

  it('keeps cached traders visible when a background refetch fails', () => {
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: false,
      error: 'Network error',
      refresh: mockRefetch,
      toggleFollow: jest.fn(),
    });
    renderWithProvider(<TopTradersSection />);

    expect(screen.getByTestId('top-trader-card-trader-1')).toBeOnTheScreen();
    expect(screen.queryByText('Retry')).toBeNull();
  });

  it('keeps cached traders and ViewMoreCard visible during a background refetch', () => {
    mockUseTopTraders.mockReturnValue({
      traders: mockTraders,
      isLoading: false,
      isFetching: true,
      error: null,
      refresh: mockRefetch,
      toggleFollow: jest.fn(),
    });
    renderWithProvider(<TopTradersSection />);

    expect(screen.getByTestId('top-trader-card-trader-1')).toBeOnTheScreen();
    expect(screen.getByTestId('top-traders-view-more-card')).toBeOnTheScreen();
  });

  it('disables profile prefetch when prefetchProfiles is false', () => {
    renderWithProvider(
      <TopTradersSection source="explore_perps" prefetchProfiles={false} />,
    );

    expect(mockUsePrefetchTraderProfiles).toHaveBeenLastCalledWith(
      expect.any(Array),
      expect.objectContaining({ enabled: false }),
    );
  });

  it('wires visible trader ids into the prefetch hook from FlatList viewability', () => {
    renderWithProvider(<TopTradersSection />);

    const carousel = screen.getByTestId('homepage-top-traders-carousel');
    const onViewableItemsChanged = carousel.props.onViewableItemsChanged;

    act(() => {
      onViewableItemsChanged({
        viewableItems: [
          {
            item: { kind: 'trader', trader: mockTraders[0] },
            key: 'trader-1',
            index: 0,
          },
        ],
        changed: [],
      });
    });

    expect(mockUsePrefetchTraderProfiles).toHaveBeenLastCalledWith(
      ['trader-1'],
      expect.objectContaining({
        enabled: true,
        isSectionVisible: true,
      }),
    );
  });
});
