import React from 'react';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import RewardsDashboard from './RewardsDashboard';
import Routes from '../../../../constants/navigation/Routes';
import { REWARDS_VIEW_SELECTORS } from './RewardsView.constants';
import { useOndoOutcomeToast } from '../hooks/useOndoOutcomeToast';
import { usePerpsTradingCampaignEndedOutcomeToast } from '../hooks/usePerpsTradingCampaignEndedOutcomeToast';
import { useGetPredictThePitchOutcomeToast } from '../hooks/useGetPredictThePitchOutcomeToast';

// Mock dependencies
const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
  useDispatch: () => mockDispatch,
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

type FocusEffect = () => void | (() => void);
type TransitionListener = (event: { data?: { closing?: boolean } }) => void;

const focusEffectRuns: FocusEffect[] = [];
const mockIsFocused = jest.fn(() => true);
const mockTransitionEndListeners = new Set<TransitionListener>();

const FOCUS_EFFECT_COUNT = 4;

function runLatestFocusEffects(): (() => void)[] {
  const cleanups: (() => void)[] = [];
  focusEffectRuns.slice(-FOCUS_EFFECT_COUNT).forEach((effect) => {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cleanups.push(cleanup);
    }
  });
  return cleanups;
}

function emitOpeningTransition() {
  mockTransitionEndListeners.forEach((listener) => {
    listener({ data: { closing: false } });
  });
}

// Mock navigation
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn(() => false);
// The navigator Rewards is mounted under: a tab in control, the root stack once
// treatment hands the tab slot to Social and reaches Rewards by a push.
let mockParentNavigatorType = 'tab';
const mockGetParent = jest.fn(() => ({
  getState: () => ({ type: mockParentNavigatorType }),
}));

jest.mock(
  '../../../Views/SocialLeaderboard/hooks/useOpenSocialPostComposer',
  () => ({
    useOpenSocialPostComposer: () => ({ openComposer: jest.fn() }),
  }),
);

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  const ReactActual = jest.requireActual('react');
  return {
    ...actual,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
      canGoBack: mockCanGoBack,
      getParent: mockGetParent,
      isFocused: () => mockIsFocused(),
      addListener: (event: string, listener: TransitionListener) => {
        if (event === 'transitionEnd') {
          mockTransitionEndListeners.add(listener);
        }
        return () => {
          mockTransitionEndListeners.delete(listener);
        };
      },
    }),
    useFocusEffect: (effect: FocusEffect) => {
      ReactActual.useEffect(() => {
        focusEffectRuns.push(effect);
        const cleanup = effect();
        return typeof cleanup === 'function' ? cleanup : undefined;
      });
    },
  };
});

jest.mock(
  '../../../../component-library/components/Navigation/TabBarFloating',
  () => ({
    useFloatingTabBarInset: jest.fn(() => 0),
  }),
);

// Mock selectors
jest.mock('../../../../reducers/rewards/selectors', () => ({
  selectActiveTab: jest.fn(),
  selectHasAcceptedVipInvite: jest.fn(),
  selectHasAcceptedVipRefereeInvite: jest.fn(),
  selectIsVipReferee: jest.fn(),
  selectHideCurrentAccountNotOptedInBannerArray: jest.fn(),
  selectHideUnlinkedAccountsBanner: jest.fn(),
}));

jest.mock('../../../../selectors/rewards', () => ({
  selectIsCurrentSubscriptionVipEnabled: jest.fn(),
  selectRewardsSubscriptionId: jest.fn(),
}));

jest.mock('../../../../selectors/featureFlagController/vipProgram', () => ({
  selectVipProgramEnabled: jest.fn(),
}));

jest.mock(
  '../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    selectSelectedAccountGroup: jest.fn(),
  }),
);

jest.mock('../../../../selectors/multichainAccounts/accounts', () => ({
  selectInternalAccountsByGroupId: jest.fn(),
}));

const mockIsHardwareAccount = jest.fn();
jest.mock('../../../../util/address', () => ({
  ...jest.requireActual('../../../../util/address'),
  isHardwareAccount: (address: string) => mockIsHardwareAccount(address),
}));

import {
  selectActiveTab,
  selectHasAcceptedVipInvite,
  selectHasAcceptedVipRefereeInvite,
  selectIsVipReferee,
  selectHideUnlinkedAccountsBanner,
  selectHideCurrentAccountNotOptedInBannerArray,
} from '../../../../reducers/rewards/selectors';
import {
  selectIsCurrentSubscriptionVipEnabled,
  selectRewardsSubscriptionId,
} from '../../../../selectors/rewards';
import { selectSettingsReferralAvailable } from '../../../../reducers/rewardsMoney/selectors';
import { selectVipProgramEnabled } from '../../../../selectors/featureFlagController/vipProgram';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';
import { FLOATING_HEADER_FADE_TEST_ID } from '../../../../component-library/components-temp/HeaderGlass/HeaderGlass';
import { SCREEN_TRANSITION_FALLBACK_MS } from '../../../hooks/useScreenTransitionComplete';
import { resetNotSupportedSheetSession } from '../utils/notSupportedSheetSession';
import { selectSelectedAccountGroup } from '../../../../selectors/multichainAccounts/accountTreeController';
import { selectInternalAccountsByGroupId } from '../../../../selectors/multichainAccounts/accounts';

const mockSelectActiveTab = selectActiveTab as jest.MockedFunction<
  typeof selectActiveTab
>;
const mockSelectHasAcceptedVipInvite =
  selectHasAcceptedVipInvite as jest.MockedFunction<
    typeof selectHasAcceptedVipInvite
  >;
const mockSelectHasAcceptedVipRefereeInvite =
  selectHasAcceptedVipRefereeInvite as jest.MockedFunction<
    typeof selectHasAcceptedVipRefereeInvite
  >;
const mockSelectIsVipReferee = selectIsVipReferee as jest.MockedFunction<
  typeof selectIsVipReferee
>;
const mockHasAcceptedVipInviteSelector = jest.fn();
const mockHasAcceptedVipRefereeInviteSelector = jest.fn();
const mockSelectRewardsSubscriptionId =
  selectRewardsSubscriptionId as jest.MockedFunction<
    typeof selectRewardsSubscriptionId
  >;
const mockSelectIsCurrentSubscriptionVipEnabled =
  selectIsCurrentSubscriptionVipEnabled as jest.MockedFunction<
    typeof selectIsCurrentSubscriptionVipEnabled
  >;
const mockSelectVipProgramEnabled =
  selectVipProgramEnabled as jest.MockedFunction<
    typeof selectVipProgramEnabled
  >;
const mockSelectHideUnlinkedAccountsBanner =
  selectHideUnlinkedAccountsBanner as jest.MockedFunction<
    typeof selectHideUnlinkedAccountsBanner
  >;
const mockSelectHideCurrentAccountNotOptedInBannerArray =
  selectHideCurrentAccountNotOptedInBannerArray as jest.MockedFunction<
    typeof selectHideCurrentAccountNotOptedInBannerArray
  >;
const mockSelectSelectedAccountGroup =
  selectSelectedAccountGroup as jest.MockedFunction<
    typeof selectSelectedAccountGroup
  >;

// Mock react-native-safe-area-context
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { analytics } from '../../../../util/analytics/analytics';
import { createMockUseAnalyticsHook } from '../../../../util/test/analyticsMock';
import { MetaMetricsEvents } from '../../../../core/Analytics/MetaMetrics.events';

// Mock useAnalytics hook
const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn();
const mockBuild = jest.fn();
const mockAddProperties = jest.fn(() => ({ build: mockBuild }));

jest.mock('../../../hooks/useAnalytics/useAnalytics');

jest.mock('../../../../images/rewards/vip.svg', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return function MockVipIcon() {
    return ReactActual.createElement(View, { testID: 'mock-vip-icon' });
  };
});

const mockControllerMessengerCall = jest.fn();
jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: (...args: unknown[]) => mockControllerMessengerCall(...args),
    },
  },
}));

// Data hooks owned by the dashboard. They perform data fetching/side effects
// that are out of scope for these tests. The version guard now lives in
// RewardsHome (MainNavigator), so it is no longer mocked here.
jest.mock('../hooks/useCandidateSubscriptionId', () => ({
  useCandidateSubscriptionId: jest.fn(),
}));
jest.mock('../hooks/useReferralDetails', () => ({
  useReferralDetails: jest.fn(),
}));

// Mock i18n
jest.mock('../../../../../locales/i18n', () => ({
  strings: jest.fn((key: string) => {
    const translations: Record<string, string> = {
      'rewards.main_title': 'Rewards',
    };
    return translations[key] || key;
  }),
}));

// Mock ErrorBoundary
jest.mock('../../../Views/ErrorBoundary', () => ({
  __esModule: true,
  default: function MockErrorBoundary({
    children,
  }: {
    children: React.ReactNode;
  }) {
    return children;
  },
}));

// Mock child components
jest.mock('../components/EarnRewards/EarnRewardsPreview', () => ({
  __esModule: true,
  default: function MockEarnRewardsPreview() {
    const ReactActual = jest.requireActual('react');
    const { View, Text } = jest.requireActual('react-native');
    return ReactActual.createElement(
      View,
      { testID: 'earn-rewards-preview' },
      ReactActual.createElement(Text, null, 'Earn Rewards Preview'),
    );
  },
}));

jest.mock('../components/Campaigns/CampaignsPreview', () => ({
  __esModule: true,
  default: function MockCampaignsPreview() {
    const ReactActual = jest.requireActual('react');
    const { View, Text } = jest.requireActual('react-native');
    return ReactActual.createElement(
      View,
      { testID: 'campaigns-preview' },
      ReactActual.createElement(Text, null, 'Campaigns Preview'),
    );
  },
}));

jest.mock('../components/Money/RewardsOptInSection', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () => <View testID="rewards-opt-in-section" />,
  };
});

jest.mock('../components/Benefits/BenefitsPreview', () => ({
  __esModule: true,
  default: function MockBenefitsPreview() {
    const ReactActual = jest.requireActual('react');
    const { View, Text } = jest.requireActual('react-native');
    return ReactActual.createElement(
      View,
      { testID: 'benefits-preview' },
      ReactActual.createElement(Text, null, 'Benefits Preview'),
    );
  },
}));

// Mock hooks
jest.mock('../hooks/useRewardOptinSummary', () => ({
  useRewardOptinSummary: jest.fn(),
}));

jest.mock('../hooks/useBulkLinkState', () => ({
  useBulkLinkState: jest.fn(),
}));

jest.mock('../hooks/useMoneyAccountSweepstakesOptIn', () => ({
  useResumePendingMasSeriesOptIn: jest.fn(),
}));

jest.mock('../hooks/useOndoOutcomeToast', () => ({
  useOndoOutcomeToast: jest.fn(),
}));

jest.mock('../hooks/usePerpsTradingCampaignEndedOutcomeToast', () => ({
  usePerpsTradingCampaignEndedOutcomeToast: jest.fn(),
}));

jest.mock('../hooks/useGetPredictThePitchOutcomeToast', () => ({
  useGetPredictThePitchOutcomeToast: jest.fn(),
}));

jest.mock('../hooks/useMoneyAccountSweepstakesOutcomeToast', () => ({
  useMoneyAccountSweepstakesOutcomeToast: jest.fn(),
}));

// Import mocked hooks
import { useRewardOptinSummary } from '../hooks/useRewardOptinSummary';
import { useBulkLinkState } from '../hooks/useBulkLinkState';
import { useMoneyAccountSweepstakesOutcomeToast } from '../hooks/useMoneyAccountSweepstakesOutcomeToast';
import { AccountGroupType } from '@metamask/account-api';

const mockUseRewardOptinSummary = useRewardOptinSummary as jest.MockedFunction<
  typeof useRewardOptinSummary
>;
const mockUseBulkLinkState = useBulkLinkState as jest.MockedFunction<
  typeof useBulkLinkState
>;
const mockUseOndoOutcomeToast = useOndoOutcomeToast as jest.MockedFunction<
  typeof useOndoOutcomeToast
>;
const mockUsePerpsTradingCampaignEndedOutcomeToast =
  usePerpsTradingCampaignEndedOutcomeToast as jest.MockedFunction<
    typeof usePerpsTradingCampaignEndedOutcomeToast
  >;
const mockUseGetPredictThePitchOutcomeToast =
  useGetPredictThePitchOutcomeToast as jest.MockedFunction<
    typeof useGetPredictThePitchOutcomeToast
  >;
const mockUseMoneyAccountSweepstakesOutcomeToast =
  useMoneyAccountSweepstakesOutcomeToast as jest.MockedFunction<
    typeof useMoneyAccountSweepstakesOutcomeToast
  >;
describe('RewardsDashboard', () => {
  const mockGetAccountsByGroupId = jest.fn();
  const mockResumeBulkLink = jest.fn();

  const mockSelectedAccountGroup = {
    id: 'keyring:wallet1/1' as const,
    metadata: {
      name: 'Account Group 1',
      pinned: false,
      hidden: false,
      lastSelected: 0,
    },
    accounts: ['account-1'] as [string],
    type: AccountGroupType.SingleAccount as const,
  };

  const defaultSelectorValues = {
    activeTab: 'campaigns' as const,
    subscriptionId: 'test-subscription-id',
    isVipEnabled: false,
    isVipProgramEnabled: true,
    hideUnlinkedAccountsBanner: false,
    hideCurrentAccountNotOptedInBannerArray: [],
    selectedAccountGroup: mockSelectedAccountGroup,
  };

  const defaultHookValues = {
    useRewardOptinSummary: {
      byWallet: [],
      bySelectedAccountGroup: null,
      currentAccountGroupPartiallySupported: true,
      currentAccountGroupOptedInStatus: null,
      isLoading: false,
      hasError: false,
      refresh: jest.fn(),
    },
    useBulkLinkState: {
      startBulkLink: jest.fn(),
      cancelBulkLink: jest.fn(),
      resetBulkLink: jest.fn(),
      resumeBulkLink: mockResumeBulkLink,
      isRunning: false,
      wasInterrupted: false,
      isCompleted: false,
      hasFailures: false,
      isFullySuccessful: false,
      totalAccounts: 0,
      linkedAccounts: 0,
      failedAccounts: 0,
      accountProgress: 0,
      processedAccounts: 0,
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    focusEffectRuns.length = 0;
    mockTransitionEndListeners.clear();
    mockIsFocused.mockReturnValue(true);
    jest.spyOn(analytics, 'trackEvent').mockImplementation(() => undefined);

    // Configure mocks before passing them to the mock hook factory
    // so the hook receives already-configured references
    mockBuild.mockReturnValue({ event: 'mock-event' });
    mockAddProperties.mockReturnValue({ build: mockBuild });
    mockCreateEventBuilder.mockReturnValue({
      addProperties: mockAddProperties,
      build: mockBuild,
    });

    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        createEventBuilder: mockCreateEventBuilder,
      }),
    );

    // Setup selector mocks
    mockSelectActiveTab.mockReturnValue(defaultSelectorValues.activeTab);
    mockSelectRewardsSubscriptionId.mockReturnValue(
      defaultSelectorValues.subscriptionId,
    );
    mockSelectIsCurrentSubscriptionVipEnabled.mockReturnValue(
      defaultSelectorValues.isVipEnabled,
    );
    mockSelectVipProgramEnabled.mockReturnValue(
      defaultSelectorValues.isVipProgramEnabled,
    );
    mockSelectHideUnlinkedAccountsBanner.mockReturnValue(
      defaultSelectorValues.hideUnlinkedAccountsBanner,
    );
    mockSelectHideCurrentAccountNotOptedInBannerArray.mockReturnValue(
      defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray,
    );
    mockSelectSelectedAccountGroup.mockReturnValue(
      defaultSelectorValues.selectedAccountGroup,
    );
    mockSelectHasAcceptedVipInvite.mockReturnValue(
      mockHasAcceptedVipInviteSelector,
    );
    mockSelectHasAcceptedVipRefereeInvite.mockReturnValue(
      mockHasAcceptedVipRefereeInviteSelector,
    );
    mockSelectIsVipReferee.mockReturnValue(false);
    mockHasAcceptedVipInviteSelector.mockReturnValue(false);
    mockHasAcceptedVipRefereeInviteSelector.mockReturnValue(false);

    // Setup hook mocks
    mockUseRewardOptinSummary.mockReturnValue(
      defaultHookValues.useRewardOptinSummary,
    );
    mockUseBulkLinkState.mockReturnValue(defaultHookValues.useBulkLinkState);

    mockGetAccountsByGroupId.mockReturnValue([{ address: '0x123' }]);
    mockIsHardwareAccount.mockReturnValue(false);

    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectActiveTab) return defaultSelectorValues.activeTab;
      if (selector === selectRewardsSubscriptionId)
        return defaultSelectorValues.subscriptionId;
      if (selector === selectIsCurrentSubscriptionVipEnabled)
        return defaultSelectorValues.isVipEnabled;
      if (selector === selectVipProgramEnabled)
        return defaultSelectorValues.isVipProgramEnabled;
      if (selector === selectHideUnlinkedAccountsBanner)
        return defaultSelectorValues.hideUnlinkedAccountsBanner;
      if (selector === selectHideCurrentAccountNotOptedInBannerArray)
        return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
      if (selector === selectSelectedAccountGroup)
        return defaultSelectorValues.selectedAccountGroup;
      if (selector === selectInternalAccountsByGroupId)
        return mockGetAccountsByGroupId;
      if (selector === mockHasAcceptedVipInviteSelector) return false;
      if (selector === selectIsVipReferee) return false;
      if (selector === mockHasAcceptedVipRefereeInviteSelector) return false;
      return undefined;
    });
  });

  describe('rendering', () => {
    it('renders main title', () => {
      // Act
      const { getByText } = render(<RewardsDashboard />);

      // Assert
      expect(getByText('Rewards')).toBeTruthy();
    });

    it('mounts campaign outcome toast hooks on render', () => {
      render(<RewardsDashboard />);

      expect(mockUseOndoOutcomeToast).toHaveBeenCalledTimes(1);
      expect(
        mockUsePerpsTradingCampaignEndedOutcomeToast,
      ).toHaveBeenCalledTimes(1);
      expect(mockUseGetPredictThePitchOutcomeToast).toHaveBeenCalledTimes(1);
      expect(mockUseMoneyAccountSweepstakesOutcomeToast).toHaveBeenCalledTimes(
        1,
      );
    });
  });

  describe('header and SafeAreaView', () => {
    it('renders SafeAreaView wrapper', () => {
      // Act
      const { getByTestId } = render(<RewardsDashboard />);

      // Assert
      expect(
        getByTestId(REWARDS_VIEW_SELECTORS.SAFE_AREA_VIEW),
      ).toBeOnTheScreen();
    });

    it('renders HeaderRoot with title Rewards', () => {
      // Act
      const { getByText } = render(<RewardsDashboard />);

      // Assert
      expect(getByText('Rewards')).toBeOnTheScreen();
    });

    it('renders no back button as a tab, even though canGoBack is true', () => {
      // Arrange - the tab navigator's default `firstRoute` back behaviour makes
      // `canGoBack()` true on any non-first tab, so it cannot gate the header.
      mockCanGoBack.mockReturnValue(true);

      // Act
      const { queryByTestId } = render(<RewardsDashboard />);

      // Assert
      expect(
        queryByTestId(REWARDS_VIEW_SELECTORS.BACK_BUTTON),
      ).not.toBeOnTheScreen();
      mockCanGoBack.mockReturnValue(false);
    });

    describe('when pushed onto the stack instead of shown as a tab', () => {
      beforeEach(() => {
        mockParentNavigatorType = 'stack';
      });
      afterEach(() => {
        mockParentNavigatorType = 'tab';
      });

      it('renders a back button that pops the screen', () => {
        const { getByTestId } = render(<RewardsDashboard />);

        fireEvent.press(getByTestId(REWARDS_VIEW_SELECTORS.BACK_BUTTON));

        expect(mockGoBack).toHaveBeenCalled();
      });

      it('keeps the header action icons alongside the back button', () => {
        const { getByTestId } = render(<RewardsDashboard />);

        expect(
          getByTestId(REWARDS_VIEW_SELECTORS.SETTINGS_BUTTON),
        ).toBeOnTheScreen();
        expect(getByTestId(REWARDS_VIEW_SELECTORS.TITLE)).toBeOnTheScreen();
      });
    });

    it('renders no back button as a tab, where there is nothing to pop', () => {
      const { queryByTestId } = render(<RewardsDashboard />);

      expect(
        queryByTestId(REWARDS_VIEW_SELECTORS.BACK_BUTTON),
      ).not.toBeOnTheScreen();
    });

    describe('with glass headers on', () => {
      beforeEach(() => {
        const defaultSelector = mockUseSelector.getMockImplementation();
        mockUseSelector.mockImplementation((selector) =>
          selector === selectGlassHeadersEnabled
            ? true
            : defaultSelector?.(selector),
        );
      });

      it('floats the tab header over the content', () => {
        const { getByTestId } = render(<RewardsDashboard />);

        expect(getByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
        expect(getByTestId(REWARDS_VIEW_SELECTORS.TITLE)).toBeOnTheScreen();
      });

      it('keeps settings pressable in its glass capsule', () => {
        const { getByTestId } = render(<RewardsDashboard />);

        fireEvent.press(getByTestId(REWARDS_VIEW_SELECTORS.SETTINGS_BUTTON));

        expect(mockNavigate).toHaveBeenCalledWith(Routes.REWARDS_FLOW, {
          screen: Routes.REWARDS_SETTINGS_VIEW,
          params: undefined,
        });
      });
    });

    it('keeps the solid header when glass headers are off', () => {
      const { queryByTestId } = render(<RewardsDashboard />);

      expect(queryByTestId(FLOATING_HEADER_FADE_TEST_ID)).not.toBeOnTheScreen();
    });

    it('renders settings button in header', () => {
      // Act
      const { getByLabelText, getByTestId } = render(<RewardsDashboard />);

      // Assert
      expect(
        getByTestId(REWARDS_VIEW_SELECTORS.SETTINGS_BUTTON),
      ).toBeOnTheScreen();
      expect(getByLabelText('rewards.settings.title')).toBeOnTheScreen();
    });
  });

  describe('navigation', () => {
    it('navigates to Rewards settings when settings button is pressed', () => {
      // Act
      const { getByTestId } = render(<RewardsDashboard />);
      const settingsButton = getByTestId(
        REWARDS_VIEW_SELECTORS.SETTINGS_BUTTON,
      );
      fireEvent.press(settingsButton);

      // Assert
      expect(mockNavigate).toHaveBeenCalledWith(Routes.REWARDS_FLOW, {
        screen: Routes.REWARDS_SETTINGS_VIEW,
        params: undefined,
      });
    });

    it('does not render the VIP button when VIP is disabled', () => {
      const { queryByTestId } = render(<RewardsDashboard />);

      expect(queryByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON)).toBeNull();
    });

    it('renders the VIP button when VIP is enabled', () => {
      mockSelectIsCurrentSubscriptionVipEnabled.mockReturnValue(true);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectIsCurrentSubscriptionVipEnabled) return true;
        if (selector === selectVipProgramEnabled) return true;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === mockHasAcceptedVipInviteSelector) return false;
        return undefined;
      });

      const { getByTestId } = render(<RewardsDashboard />);

      expect(getByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON)).toBeOnTheScreen();
    });

    it('does not render the VIP button when the VIP program flag is off, even if the subscription is VIP', () => {
      mockSelectIsCurrentSubscriptionVipEnabled.mockReturnValue(true);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectIsCurrentSubscriptionVipEnabled) return true;
        if (selector === selectVipProgramEnabled) return false;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === mockHasAcceptedVipInviteSelector) return false;
        return undefined;
      });

      const { queryByTestId } = render(<RewardsDashboard />);

      expect(queryByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON)).toBeNull();
    });

    it('navigates to VIP splash when the invite has not been accepted', () => {
      mockSelectIsCurrentSubscriptionVipEnabled.mockReturnValue(true);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectIsCurrentSubscriptionVipEnabled) return true;
        if (selector === selectVipProgramEnabled) return true;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === mockHasAcceptedVipInviteSelector) return false;
        return undefined;
      });

      const { getByTestId } = render(<RewardsDashboard />);
      fireEvent.press(getByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.REWARDS_FLOW, {
        screen: Routes.REWARDS_VIP_SPLASH_VIEW,
        params: undefined,
      });
    });

    it('navigates to VIP view without splash when the invite was accepted', () => {
      mockSelectIsCurrentSubscriptionVipEnabled.mockReturnValue(true);
      mockHasAcceptedVipInviteSelector.mockReturnValue(true);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectIsCurrentSubscriptionVipEnabled) return true;
        if (selector === selectVipProgramEnabled) return true;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === mockHasAcceptedVipInviteSelector) return true;
        return undefined;
      });

      const { getByTestId } = render(<RewardsDashboard />);
      fireEvent.press(getByTestId(REWARDS_VIEW_SELECTORS.VIP_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.REWARDS_FLOW, {
        screen: Routes.REWARDS_VIP_VIEW,
        params: undefined,
      });
    });

    it('does not render the VIP referee button when the user is not a VIP referee', () => {
      const { queryByTestId } = render(<RewardsDashboard />);

      expect(
        queryByTestId(REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON),
      ).toBeNull();
    });

    it('renders the VIP referee button when the user is a VIP referee', () => {
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectIsCurrentSubscriptionVipEnabled)
          return defaultSelectorValues.isVipEnabled;
        if (selector === selectVipProgramEnabled) return true;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === mockHasAcceptedVipInviteSelector) return false;
        if (selector === selectIsVipReferee) return true;
        if (selector === mockHasAcceptedVipRefereeInviteSelector) return false;
        return undefined;
      });

      const { getByTestId } = render(<RewardsDashboard />);

      expect(
        getByTestId(REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON),
      ).toBeOnTheScreen();
    });

    it('navigates to VIP referee splash when the invite has not been accepted', () => {
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectIsCurrentSubscriptionVipEnabled)
          return defaultSelectorValues.isVipEnabled;
        if (selector === selectVipProgramEnabled) return true;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === mockHasAcceptedVipInviteSelector) return false;
        if (selector === selectIsVipReferee) return true;
        if (selector === mockHasAcceptedVipRefereeInviteSelector) return false;
        return undefined;
      });

      const { getByTestId } = render(<RewardsDashboard />);
      fireEvent.press(getByTestId(REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.REWARDS_FLOW, {
        screen: Routes.REWARDS_VIP_REFEREE_SPLASH_VIEW,
        params: undefined,
      });
    });

    it('navigates to VIP referee view without splash when the invite was accepted', () => {
      mockHasAcceptedVipRefereeInviteSelector.mockReturnValue(true);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectIsCurrentSubscriptionVipEnabled)
          return defaultSelectorValues.isVipEnabled;
        if (selector === selectVipProgramEnabled) return true;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === mockHasAcceptedVipInviteSelector) return false;
        if (selector === selectIsVipReferee) return true;
        if (selector === mockHasAcceptedVipRefereeInviteSelector) return true;
        return undefined;
      });

      const { getByTestId } = render(<RewardsDashboard />);
      fireEvent.press(getByTestId(REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.REWARDS_FLOW, {
        screen: Routes.REWARDS_VIP_REFEREE_VIEW,
        params: undefined,
      });
    });
  });

  describe('settings button state', () => {
    it('enables settings and navigates when the user is not opted in', () => {
      // Arrange
      mockSelectRewardsSubscriptionId.mockReturnValue(null);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId) return null;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === selectSettingsReferralAvailable) return true;
        return undefined;
      });

      // Act
      const { getByTestId } = render(<RewardsDashboard />);
      const settingsButton = getByTestId(
        REWARDS_VIEW_SELECTORS.SETTINGS_BUTTON,
      );
      fireEvent.press(settingsButton);

      // Assert
      expect(settingsButton).not.toBeDisabled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.REWARDS_FLOW, {
        screen: Routes.REWARDS_SETTINGS_VIEW,
        params: undefined,
      });
    });

    it('hides settings when the user is not opted in and the money referral is unavailable', () => {
      mockSelectRewardsSubscriptionId.mockReturnValue(null);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId) return null;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        if (selector === selectSettingsReferralAvailable) return false;
        return undefined;
      });

      const { queryByTestId } = render(<RewardsDashboard />);

      expect(
        queryByTestId(REWARDS_VIEW_SELECTORS.SETTINGS_BUTTON),
      ).not.toBeOnTheScreen();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('enables settings button when user is opted in', () => {
      // Act
      const { getByTestId } = render(<RewardsDashboard />);
      const settingsButton = getByTestId(
        REWARDS_VIEW_SELECTORS.SETTINGS_BUTTON,
      );

      // Assert
      expect(settingsButton).not.toBeDisabled();
    });
  });

  describe('unsupported account sheet', () => {
    beforeEach(() => {
      resetNotSupportedSheetSession();
    });

    const KEY_PREFIX = 'rewards.dashboard_modal_info.account_not_supported';
    const notSupportedParams = (descriptionKey: string) => ({
      title: `${KEY_PREFIX}.title`,
      description: `${KEY_PREFIX}.${descriptionKey}`,
    });

    const mockUnsupportedAccountGroup = () => {
      mockUseRewardOptinSummary.mockReturnValue({
        ...defaultHookValues.useRewardOptinSummary,
        currentAccountGroupPartiallySupported: false,
        currentAccountGroupOptedInStatus: null,
      });
    };

    const infoSheetOpens = () =>
      mockNavigate.mock.calls.filter(
        ([route]) => route === Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
      ).length;

    const overrideSelector = (selector: unknown, value: unknown) => {
      const defaultImplementation = mockUseSelector.getMockImplementation();
      mockUseSelector.mockImplementation((candidate) =>
        candidate === selector ? value : defaultImplementation?.(candidate),
      );
    };

    it('opens the info sheet with the general description when the account group is not supported', () => {
      // Arrange
      mockUnsupportedAccountGroup();

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(mockGetAccountsByGroupId).toHaveBeenCalledWith(
        mockSelectedAccountGroup.id,
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
        notSupportedParams('description_general'),
      );
    });

    it('opens the info sheet with the hardware description when the account group has a hardware account', () => {
      // Arrange
      mockUnsupportedAccountGroup();
      mockIsHardwareAccount.mockReturnValue(true);

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
        notSupportedParams('description_hardware'),
      );
    });

    it('does not open the info sheet when the account group is supported', () => {
      // Arrange
      mockUseRewardOptinSummary.mockReturnValue({
        ...defaultHookValues.useRewardOptinSummary,
        currentAccountGroupPartiallySupported: true,
        currentAccountGroupOptedInStatus: 'fullyOptedIn',
      });

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(infoSheetOpens()).toBe(0);
    });

    it('does not open the info sheet when the not-opted-in banner is hidden for the account group', () => {
      // Arrange
      mockUnsupportedAccountGroup();
      overrideSelector(selectHideCurrentAccountNotOptedInBannerArray, [
        { accountGroupId: mockSelectedAccountGroup.id, hide: true },
      ]);

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(infoSheetOpens()).toBe(0);
    });

    it('does not throw or open the info sheet when there is no selected account group', () => {
      // Arrange
      mockUnsupportedAccountGroup();
      mockSelectSelectedAccountGroup.mockReturnValue(null);
      overrideSelector(selectSelectedAccountGroup, null);

      // Act & Assert
      expect(() => render(<RewardsDashboard />)).not.toThrow();
      expect(infoSheetOpens()).toBe(0);
    });

    it('does not open the info sheet when the selected account group has no id', () => {
      // Arrange
      mockUnsupportedAccountGroup();
      overrideSelector(selectSelectedAccountGroup, {
        ...mockSelectedAccountGroup,
        id: undefined,
      });

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(infoSheetOpens()).toBe(0);
    });

    it('does not reopen the sheet when the dashboard refocuses for the same account group', () => {
      // Arrange
      mockUnsupportedAccountGroup();
      const { rerender } = render(<RewardsDashboard />);

      // Act: closing the sheet refocuses the dashboard, which re-runs the effect
      rerender(<RewardsDashboard />);

      // Assert
      expect(infoSheetOpens()).toBe(1);
    });

    it('does not reopen the sheet after the account group status briefly reports unknown', () => {
      // Arrange
      mockUnsupportedAccountGroup();
      const { rerender } = render(<RewardsDashboard />);
      mockUseRewardOptinSummary.mockReturnValue({
        ...defaultHookValues.useRewardOptinSummary,
        currentAccountGroupPartiallySupported: null,
        currentAccountGroupOptedInStatus: null,
      });

      // Act: a loading or error refresh flickers the status, then it settles
      rerender(<RewardsDashboard />);
      mockUnsupportedAccountGroup();
      rerender(<RewardsDashboard />);

      // Assert
      expect(infoSheetOpens()).toBe(1);
    });

    it('does not reopen the sheet for the same account group in a new dashboard mount', () => {
      // Arrange
      mockUnsupportedAccountGroup();
      const { unmount } = render(<RewardsDashboard />);
      unmount();

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(infoSheetOpens()).toBe(1);
    });

    it('opens the sheet again when the selected account group changes to another unsupported group', () => {
      // Arrange
      mockUnsupportedAccountGroup();
      const { rerender } = render(<RewardsDashboard />);
      overrideSelector(selectSelectedAccountGroup, {
        ...mockSelectedAccountGroup,
        id: 'other-group-id',
      });

      // Act
      rerender(<RewardsDashboard />);

      // Assert
      expect(infoSheetOpens()).toBe(2);
    });
  });

  describe('metrics tracking', () => {
    it('tracks dashboard viewed event on mount', () => {
      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_DASHBOARD_VIEWED,
      );
      expect(mockAddProperties).toHaveBeenCalledWith({
        dashboard: 'rewards',
        has_subscription: true,
      });
      expect(mockBuild).toHaveBeenCalled();
      expect(analytics.trackEvent).toHaveBeenCalledWith({
        event: 'mock-event',
      });
      expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_PAGE_VIEWED,
      );
    });

    it('tracks dashboard viewed event only once', () => {
      // Act
      const { rerender } = render(<RewardsDashboard />);

      // Count initial calls
      const initialCallCount = mockCreateEventBuilder.mock.calls.length;
      expect(initialCallCount).toBeGreaterThan(0);

      // Clear mocks to only count calls from rerender
      mockCreateEventBuilder.mockClear();
      mockBuild.mockClear();
      mockTrackEvent.mockClear();

      // Rerender should not trigger the event again due to ref guard
      rerender(<RewardsDashboard />);

      // Assert
      expect(mockCreateEventBuilder).not.toHaveBeenCalled();
    });

    it('does not track a dashboard tab event when activeTab changes', () => {
      // Arrange
      const { rerender } = render(<RewardsDashboard />);
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();
      mockBuild.mockClear();

      // Act
      mockSelectActiveTab.mockReturnValue('activity');
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab) return 'activity';
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        return undefined;
      });
      rerender(<RewardsDashboard />);

      // Assert
      expect(mockCreateEventBuilder).not.toHaveBeenCalled();
    });
  });

  describe('component lifecycle', () => {
    it('renders without crashing', () => {
      // Act & Assert
      expect(() => render(<RewardsDashboard />)).not.toThrow();
    });

    it('cleans up properly when unmounted', () => {
      // Act
      const { unmount } = render(<RewardsDashboard />);

      // Assert
      expect(() => unmount()).not.toThrow();
    });
  });

  describe('bulk link auto-resume', () => {
    it('calls resumeBulkLink when wasInterrupted is true and isRunning is false', () => {
      // Arrange
      mockUseBulkLinkState.mockReturnValue({
        ...defaultHookValues.useBulkLinkState,
        wasInterrupted: true,
        isRunning: false,
      });

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(mockResumeBulkLink).toHaveBeenCalled();
    });

    it('does not call resumeBulkLink when wasInterrupted is false', () => {
      // Arrange
      mockUseBulkLinkState.mockReturnValue({
        ...defaultHookValues.useBulkLinkState,
        wasInterrupted: false,
        isRunning: false,
      });

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(mockResumeBulkLink).not.toHaveBeenCalled();
    });

    it('does not call resumeBulkLink when isRunning is true', () => {
      // Arrange
      mockUseBulkLinkState.mockReturnValue({
        ...defaultHookValues.useBulkLinkState,
        wasInterrupted: true,
        isRunning: true,
      });

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(mockResumeBulkLink).not.toHaveBeenCalled();
    });

    it('does not call resumeBulkLink when both wasInterrupted and isRunning are false', () => {
      // Arrange
      mockUseBulkLinkState.mockReturnValue({
        ...defaultHookValues.useBulkLinkState,
        wasInterrupted: false,
        isRunning: false,
      });

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(mockResumeBulkLink).not.toHaveBeenCalled();
    });

    it('resumes once on each focus and stays quiet after blur', () => {
      mockUseBulkLinkState.mockReturnValue({
        ...defaultHookValues.useBulkLinkState,
        wasInterrupted: true,
        isRunning: false,
      });

      render(<RewardsDashboard />);

      expect(mockResumeBulkLink).toHaveBeenCalledTimes(1);

      const cleanups = runLatestFocusEffects();

      expect(mockResumeBulkLink).toHaveBeenCalledTimes(2);

      cleanups.forEach((cleanup) => cleanup());

      expect(mockResumeBulkLink).toHaveBeenCalledTimes(2);
    });

    it('does not call resumeBulkLink when both wasInterrupted and isRunning are true', () => {
      // Arrange
      mockUseBulkLinkState.mockReturnValue({
        ...defaultHookValues.useBulkLinkState,
        wasInterrupted: true,
        isRunning: true,
      });

      // Act
      render(<RewardsDashboard />);

      // Assert
      expect(mockResumeBulkLink).not.toHaveBeenCalled();
    });
  });

  describe('opt-in summary refresh', () => {
    const refresh = jest.fn();

    beforeEach(() => {
      jest.useFakeTimers();
      mockUseRewardOptinSummary.mockReturnValue({
        ...defaultHookValues.useRewardOptinSummary,
        refresh,
      });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('skips the refresh on the first focus', () => {
      render(<RewardsDashboard />);

      act(() => {
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
        emitOpeningTransition();
      });

      expect(refresh).not.toHaveBeenCalled();
    });

    it('refreshes after the next focus transition ends', () => {
      render(<RewardsDashboard />);

      act(() => {
        runLatestFocusEffects();
      });
      expect(refresh).not.toHaveBeenCalled();

      act(() => {
        emitOpeningTransition();
      });

      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('refreshes after the fallback when the next focus stays visible', () => {
      render(<RewardsDashboard />);

      act(() => {
        runLatestFocusEffects();
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
      });

      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('does not refresh when the next focus blurs before it settles', () => {
      render(<RewardsDashboard />);

      let cleanups: (() => void)[] = [];
      act(() => {
        cleanups = runLatestFocusEffects();
      });

      act(() => {
        cleanups.forEach((cleanup) => cleanup());
        emitOpeningTransition();
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
      });

      expect(refresh).not.toHaveBeenCalled();
    });
  });

  describe('VIP unlock easter-egg (3 taps on title)', () => {
    const tapTitle = (
      getByTestId: (id: string) => ReturnType<typeof render>['getByTestId'],
      times: number,
    ) => {
      const node = getByTestId(
        REWARDS_VIEW_SELECTORS.TITLE,
      ) as unknown as Parameters<typeof fireEvent.press>[0];
      for (let i = 0; i < times; i++) {
        fireEvent.press(node);
      }
    };

    beforeEach(() => {
      jest.useFakeTimers();
      mockControllerMessengerCall.mockReset();
      mockControllerMessengerCall.mockResolvedValue(null);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('calls getVIPDashboard once after 3 taps within the 3s window', async () => {
      // Arrange
      const { getByTestId } = render(<RewardsDashboard />);

      // Act — 3 quick taps
      tapTitle(getByTestId as never, 3);
      await act(async () => {
        await jest.runAllTimersAsync();
      });

      // Assert
      expect(mockControllerMessengerCall).toHaveBeenCalledTimes(1);
      expect(mockControllerMessengerCall).toHaveBeenCalledWith(
        'RewardsController:getVIPDashboard',
        defaultSelectorValues.subscriptionId,
      );
    });

    it('does not call getVIPDashboard before reaching 3 taps', () => {
      // Arrange
      const { getByTestId } = render(<RewardsDashboard />);

      // Act
      tapTitle(getByTestId as never, 2);

      // Assert
      expect(mockControllerMessengerCall).not.toHaveBeenCalled();
    });

    it('does not trigger when the user is already VIP', () => {
      // Arrange
      mockSelectIsCurrentSubscriptionVipEnabled.mockReturnValue(true);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId)
          return defaultSelectorValues.subscriptionId;
        if (selector === selectIsCurrentSubscriptionVipEnabled) return true;
        if (selector === selectVipProgramEnabled) return true;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        return undefined;
      });
      const { getByTestId } = render(<RewardsDashboard />);

      // Act
      tapTitle(getByTestId as never, 3);

      // Assert
      expect(mockControllerMessengerCall).not.toHaveBeenCalled();
    });

    it('does not trigger when there is no subscription', () => {
      // Arrange
      mockSelectRewardsSubscriptionId.mockReturnValue(null);
      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectActiveTab)
          return defaultSelectorValues.activeTab;
        if (selector === selectRewardsSubscriptionId) return null;
        if (selector === selectIsCurrentSubscriptionVipEnabled)
          return defaultSelectorValues.isVipEnabled;
        if (selector === selectHideUnlinkedAccountsBanner)
          return defaultSelectorValues.hideUnlinkedAccountsBanner;
        if (selector === selectHideCurrentAccountNotOptedInBannerArray)
          return defaultSelectorValues.hideCurrentAccountNotOptedInBannerArray;
        if (selector === selectSelectedAccountGroup)
          return defaultSelectorValues.selectedAccountGroup;
        return undefined;
      });
      const { getByTestId } = render(<RewardsDashboard />);

      // Act
      tapTitle(getByTestId as never, 3);

      // Assert
      expect(mockControllerMessengerCall).not.toHaveBeenCalled();
    });

    it('resets the tap counter after 3 seconds of inactivity', async () => {
      // Arrange
      const { getByTestId } = render(<RewardsDashboard />);

      // Act — 2 taps, then wait past the window, then 2 more
      tapTitle(getByTestId as never, 2);
      jest.advanceTimersByTime(3001);
      tapTitle(getByTestId as never, 2);

      // Assert — counter reset means we never reached 3 in a single window
      expect(mockControllerMessengerCall).not.toHaveBeenCalled();
    });

    it('only triggers once per dashboard visit', async () => {
      // Arrange
      const { getByTestId } = render(<RewardsDashboard />);

      // Act — first 3 taps trigger; another 3 should be ignored
      tapTitle(getByTestId as never, 3);
      await act(async () => {
        await jest.runAllTimersAsync();
      });
      tapTitle(getByTestId as never, 3);

      // Assert
      expect(mockControllerMessengerCall).toHaveBeenCalledTimes(1);
    });

    it('releases the once-per-visit lock when the call rejects so it can be retried', async () => {
      // Arrange
      mockControllerMessengerCall.mockRejectedValueOnce(new Error('network'));
      const { getByTestId } = render(<RewardsDashboard />);

      // Act — first 3 taps fail; another 3 should be allowed
      tapTitle(getByTestId as never, 3);
      await act(async () => {
        await jest.runAllTimersAsync();
      });
      expect(mockControllerMessengerCall).toHaveBeenCalledTimes(1);
      tapTitle(getByTestId as never, 3);
      await act(async () => {
        await jest.runAllTimersAsync();
      });

      // Assert
      expect(mockControllerMessengerCall).toHaveBeenCalledTimes(2);
    });
  });
});
