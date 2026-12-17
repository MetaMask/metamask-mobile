import type { NativeBottomTabNavigationProp } from '@react-navigation/bottom-tabs/unstable';
import {
  CommonActions,
  TabRouter,
  type ParamListBase,
} from '@react-navigation/native';
import { act } from '@testing-library/react-native';

import Routes from '../../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { playImpact, ImpactMoment } from '../../../../util/haptics';
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import initialRootState from '../../../../util/test/initial-root-state';
import { TabBarIconKey } from '../../../../component-library/components/Navigation/TabBar/TabBar.types';
import TrendingFeedSessionManager from '../../../UI/Trending/services/TrendingFeedSessionManager';
import { navigateToSocialTab } from '../../../Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation';
import {
  TRADE_TAB_ROUTE,
  useHomeTabDefinitions,
} from './useHomeTabDefinitions';

jest.mock('../../../../util/haptics');

const mockTrackEvent = jest.fn();
const mockBuild = jest.fn();
const mockAddProperties = jest.fn();
const mockCreateEventBuilder = jest.fn();
jest.mock('../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

const mockNavigateToMoneyHome = jest.fn();
jest.mock('../../../UI/Money/hooks/useMoneyHomeNavigation', () => ({
  useMoneyHomeNavigation: () => ({
    navigateToMoneyHome: mockNavigateToMoneyHome,
  }),
}));

jest.mock(
  '../../../Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation',
  () => ({
    navigateToSocialTab: jest.fn(),
  }),
);

const mockSessionManager = {
  enableAppStateListener: jest.fn(),
  disableAppStateListener: jest.fn(),
  startSession: jest.fn(),
  endSession: jest.fn(),
};
jest.mock('../../../UI/Trending/services/TrendingFeedSessionManager', () => ({
  __esModule: true,
  default: { getInstance: jest.fn() },
}));

const mockNavigation = {
  navigate: jest.fn(),
  isFocused: jest.fn(() => false),
  getState: jest.fn(() => ({
    index: 0,
    routes: [{ name: Routes.WALLET.HOME }],
  })),
} as unknown as NativeBottomTabNavigationProp<ParamListBase>;

const renderDefinitions = (
  overrides: Partial<Parameters<typeof useHomeTabDefinitions>[0]> = {},
) =>
  renderHookWithProvider(
    () =>
      useHomeTabDefinitions({
        isMoneyAccountVisible: false,
        showSocialTab: false,
        isSocialV1Enabled: false,
        showSocialTabNewBadge: false,
        trackMoneyTabPress: jest.fn(),
        ...overrides,
      }),
    { state: initialRootState },
  );

const flushMicrotasks = async () =>
  new Promise<void>((resolve) => queueMicrotask(resolve));

describe('useHomeTabDefinitions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBuild.mockReturnValue({ name: 'built' });
    mockAddProperties.mockReturnValue({ build: mockBuild });
    mockCreateEventBuilder.mockReturnValue({
      addProperties: mockAddProperties,
      build: mockBuild,
    });
    jest
      .mocked(TrendingFeedSessionManager.getInstance)
      .mockReturnValue(
        mockSessionManager as unknown as TrendingFeedSessionManager,
      );
  });

  it('lists Home, Explore, hidden Browser, Trade and Rewards by default', () => {
    const { result } = renderDefinitions();

    expect(result.current.tabs.map((tab) => tab.name)).toEqual([
      Routes.WALLET.HOME,
      Routes.TRENDING_VIEW,
      Routes.BROWSER.HOME,
      TRADE_TAB_ROUTE,
      Routes.REWARDS_VIEW,
    ]);
    expect(result.current.tabs[2]).toMatchObject({
      isHidden: true,
      freezeOnBlur: false,
    });
    expect(result.current.tabs[2].nativeIcon).toBeUndefined();
  });

  it('orders Home, Explore, Trade, Social and Money when Social V1 is enabled', () => {
    const { result } = renderDefinitions({
      isMoneyAccountVisible: true,
      showSocialTab: true,
      isSocialV1Enabled: true,
    });

    expect(result.current.tabs.map((tab) => tab.name)).toEqual([
      Routes.WALLET.HOME,
      Routes.TRENDING_VIEW,
      Routes.BROWSER.HOME,
      TRADE_TAB_ROUTE,
      Routes.SOCIAL.TAB,
      Routes.MONEY.ROOT,
    ]);
  });

  it('marks the Social tab as new', () => {
    const { result } = renderDefinitions({
      showSocialTab: true,
      isSocialV1Enabled: true,
      showSocialTabNewBadge: true,
    });

    const social = result.current.tabs[4];

    expect(social.showNewBadge).toBe(true);
  });

  it('keeps the legacy Social tab after Trade', () => {
    const { result } = renderDefinitions({
      showSocialTab: true,
      isSocialV1Enabled: false,
    });

    expect(result.current.tabs.map((tab) => tab.name)).toEqual([
      Routes.WALLET.HOME,
      Routes.TRENDING_VIEW,
      Routes.BROWSER.HOME,
      TRADE_TAB_ROUTE,
      Routes.SOCIAL.TAB,
    ]);
  });

  it('keeps Explore selected while the hidden Browser tab is active', () => {
    const { result } = renderDefinitions();
    const explore = result.current.tabs[1];

    expect(explore.isSelected?.(Routes.BROWSER.HOME)).toBe(true);
    expect(explore.isSelected?.(Routes.WALLET_VIEW)).toBe(false);
  });

  it('tracks Wallet Opened when Home is pressed', () => {
    const { result } = renderDefinitions();

    result.current.tabs[0].onPress?.();

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.WALLET_OPENED,
    );
    expect(mockAddProperties).toHaveBeenCalledWith(
      expect.objectContaining({ number_of_accounts: expect.any(Number) }),
    );
    expect(mockTrackEvent).toHaveBeenCalledWith({ name: 'built' });
  });

  it('starts and ends the trending session around the Explore tab', () => {
    const { result } = renderDefinitions();
    const explore = result.current.tabs[1];

    explore.onPress?.();
    explore.onLeave?.();

    expect(mockSessionManager.enableAppStateListener).toHaveBeenCalledTimes(1);
    expect(mockSessionManager.startSession).toHaveBeenCalledWith('tab_press');
    expect(mockSessionManager.endSession).toHaveBeenCalledTimes(1);
    expect(mockSessionManager.disableAppStateListener).toHaveBeenCalledTimes(1);
  });

  it('routes the Money press through the registered tracker', () => {
    const trackMoneyTabPress = jest.fn();
    const { result } = renderDefinitions({
      isMoneyAccountVisible: true,
      trackMoneyTabPress,
    });

    // TMCU-1969 prototype: Money sits at the end, after Trade and Rewards.
    result.current.tabs[5].onPress?.();

    expect(trackMoneyTabPress).toHaveBeenCalledTimes(1);
  });

  it('fires the Navigation Drawer event with the tab’s bottom nav name', () => {
    const { result } = renderDefinitions();

    result.current.trackBottomNavPress(TabBarIconKey.Trending);

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.NAVIGATION_DRAWER,
    );
    expect(mockAddProperties).toHaveBeenCalledWith({
      action: 'bottom_nav_clicked',
      name: 'explore',
    });
  });

  describe('native tab listeners', () => {
    it('plays the haptic, tracks, runs the press effect and selects Home', async () => {
      const { result } = renderDefinitions();
      const home = result.current.tabs[0];

      await act(async () => {
        result.current
          .getNativeTabListeners(home)({ navigation: mockNavigation })
          .tabPress?.();
        await flushMicrotasks();
      });

      expect(playImpact).toHaveBeenCalledWith(ImpactMoment.TabChange);
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.NAVIGATION_DRAWER,
      );
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.WALLET_OPENED,
      );
      expect(mockNavigation.navigate).toHaveBeenCalledWith(Routes.WALLET.HOME);
    });

    it.each([true, false])(
      'selects Wallet after native replay with cleanup: %s',
      async (withCleanup) => {
        const { result } = renderDefinitions();
        const home = result.current.tabs[0];
        const retainedParams = { openNetworkSelector: true };
        const router = TabRouter({ initialRouteName: Routes.TRENDING_VIEW });
        const options = {
          routeNames: [Routes.TRENDING_VIEW, home.name],
          routeParamList: {},
          routeGetIdList: {},
        };
        let state = router.getInitialState(options);
        const navigate = jest.fn((name: string, params?: object) => {
          const nextState = router.getStateForAction(
            state,
            CommonActions.navigate(name, params, {}),
            options,
          );
          if (nextState?.stale === false) {
            state = nextState;
          }
        });
        const navigation = {
          navigate,
        } as unknown as NativeBottomTabNavigationProp<ParamListBase>;

        await act(async () => {
          if (withCleanup) {
            result.current
              .getNativeTabListeners(home)({ navigation })
              .tabPress?.();
          }
          navigate(home.name, retainedParams);
          await flushMicrotasks();
        });

        expect(navigate.mock.calls).toEqual(
          withCleanup
            ? [[home.name, retainedParams], [home.name]]
            : [[home.name, retainedParams]],
        );
        const selectedRoute = state.routes[state.index];
        expect(selectedRoute.name).toBe(Routes.WALLET.HOME);
        expect(selectedRoute.params).toEqual(
          withCleanup ? undefined : retainedParams,
        );
      },
    );

    it('selects the Trade tab natively without opening a popover menu', () => {
      const { result } = renderDefinitions();
      const trade = result.current.tabs[3];

      result.current
        .getNativeTabListeners(trade)({ navigation: mockNavigation })
        .tabPress?.();

      // TMCU-1969 prototype: tapping Trade only plays the haptic and tracks
      // the press; UIKit performs the tab switch itself and the scene
      // renders its surfaces directly.
      expect(playImpact).toHaveBeenCalledWith(ImpactMoment.TabChange);
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.NAVIGATION_DRAWER,
      );
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });

    it('sends Money through its onboarding-aware navigation', () => {
      const { result } = renderDefinitions({ isMoneyAccountVisible: true });
      const money = result.current.tabs[5];

      result.current
        .getNativeTabListeners(money)({ navigation: mockNavigation })
        .tabPress?.();

      expect(mockNavigateToMoneyHome).toHaveBeenCalledTimes(1);
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });

    it('lets UIKit select the Social V1 tab', () => {
      const { result } = renderDefinitions({
        showSocialTab: true,
        isSocialV1Enabled: true,
      });
      const social = result.current.tabs.find(
        (tab) => tab.name === Routes.SOCIAL.TAB,
      );

      expect(social?.tabBarSelectionEnabled).toBeUndefined();
      expect(social?.initialParams).toEqual({ source: 'nav_tab' });
    });

    it.each([
      ['another tab is selected', Routes.WALLET.HOME, 1],
      ['Social is still the selected tab', Routes.SOCIAL.TAB, 0],
    ])(
      'restores the Social V1 tap source on blur when %s',
      (_, selectedRoute, expectedCalls) => {
        const { result } = renderDefinitions({
          showSocialTab: true,
          isSocialV1Enabled: true,
        });
        const social = result.current.tabs[4];
        const navigation = {
          navigate: jest.fn(),
          setParams: jest.fn(),
          getState: () => ({ index: 0, routes: [{ name: selectedRoute }] }),
        } as unknown as NativeBottomTabNavigationProp<ParamListBase>;

        result.current.getNativeTabListeners(social)({ navigation }).blur?.();

        expect(navigation.setParams).toHaveBeenCalledTimes(expectedCalls);
        if (expectedCalls) {
          expect(navigation.setParams).toHaveBeenCalledWith({
            source: 'nav_tab',
          });
        }
      },
    );

    it('leaves native selection on for the control Social tab', () => {
      const { result } = renderDefinitions({ showSocialTab: true });
      const social = result.current.tabs.find(
        (tab) => tab.name === Routes.SOCIAL.TAB,
      );

      expect(social?.tabBarSelectionEnabled).toBeUndefined();
      expect(social?.initialParams).toBeUndefined();
    });

    it('selects the Social tab through navigateToSocialTab', () => {
      const { result } = renderDefinitions({ showSocialTab: true });
      const social = result.current.tabs.find(
        (tab) => tab.name === Routes.SOCIAL.TAB,
      );
      if (!social) {
        throw new Error('Social tab is not defined');
      }

      result.current
        .getNativeTabListeners(social)({
          navigation: mockNavigation,
        })
        .tabPress?.();

      expect(navigateToSocialTab).toHaveBeenCalledWith(
        mockNavigation.navigate,
        { source: 'nav_tab' },
      );
    });

    it('maps onLeave to the blur listener', () => {
      const { result } = renderDefinitions();
      const explore = result.current.tabs[1];
      const rewards = result.current.tabs[4];

      const exploreListeners = result.current.getNativeTabListeners(explore)({
        navigation: mockNavigation,
      });
      const rewardsListeners = result.current.getNativeTabListeners(rewards)({
        navigation: mockNavigation,
      });
      exploreListeners.blur?.();

      expect(mockSessionManager.endSession).toHaveBeenCalledTimes(1);
      expect(rewardsListeners.blur).toBeUndefined();
    });
  });
});
