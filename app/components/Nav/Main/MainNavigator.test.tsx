/* eslint-disable @typescript-eslint/no-deprecated -- Screen children are typed with react-test-renderer */
import React from 'react';
import MainNavigator from './MainNavigator';
import { collectiblesRoutes } from '../../UI/Collectibles/routeNames';
import renderWithProvider from '../../../util/test/renderWithProvider';
import initialRootState from '../../../util/test/initial-root-state';
import Routes from '../../../constants/navigation/Routes';
import { ReactTestInstance } from 'react-test-renderer';
import { mockTheme } from '../../../util/theme';
import AddBookmark from '../../Views/AddBookmark';
import NftDetails from '../../Views/NftDetails';
import NftDetailsFullImage from '../../Views/NftDetails/NFtDetailsFullImage';
import { ExploreFeed } from '../../Views/TrendingView/TrendingView';
import OfflineMode from '../../Views/OfflineMode';
import {
  slideFromRightNativeOptions,
  transparentModalStackOptions,
  fadeNativeOptions,
} from '../../../constants/navigation/clearStackNavigatorOptions';
import type { MoneyDashboardPersona } from '../../../reducers/rewardsMoney/selectors';
import AcceptInviteSheet from '../../UI/Rewards/components/Money/AcceptInviteSheet';
import RewardsMoneyReferralAcceptedSplashView from '../../UI/Rewards/Views/RewardsMoneyReferralAcceptedSplashView';
import { REWARDS_TAB_SKELETON_TEST_IDS } from '../../UI/Rewards/components/RewardsTabSkeleton/RewardsTabSkeleton';
import { QuickBuySheetHostProvider } from '../../UI/QuickBuy/QuickBuySheetHost';
import { SOCIAL_TAB_BADGE_OVERLAY_TEST_ID } from './HomeTabs/NativeSocialTabBadge';
jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn(() => '7.72.0'),
}));

jest.mock('../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => 'MID'),
}));

jest.mock('../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => 'WIFI'),
}));

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: jest.fn().mockReturnValue({
    Navigator: 'Navigator',
    Screen: 'Screen',
    Group: 'Group',
  }),
}));

jest.mock('@react-navigation/bottom-tabs', () => ({
  createBottomTabNavigator: jest.fn().mockReturnValue({
    Navigator: 'TabNavigator',
    Screen: 'TabScreen',
  }),
}));

const NATIVE_TAB_INSET_PROBE_TEST_ID = 'native-tab-inset-probe';
jest.mock('@react-navigation/bottom-tabs/unstable', () => {
  const ReactActual = jest.requireActual('react');
  const { Text, View } = jest.requireActual('react-native');
  const { useFloatingTabBarInset } = jest.requireActual(
    '../../../component-library/components/Navigation/TabBarFloating',
  );
  // Rendered inside the navigator, so it reads the inset the tab scenes get.
  const InsetProbe = () =>
    ReactActual.createElement(
      Text,
      { testID: 'native-tab-inset-probe' },
      String(useFloatingTabBarInset()),
    );
  // A host view, so the render result's `root` spans every screen.
  const Navigator = ({ children }: { children?: React.ReactNode }) =>
    ReactActual.createElement(
      View,
      null,
      children,
      ReactActual.createElement(InsetProbe),
    );
  Navigator.displayName = 'NativeTabNavigator';
  return {
    createNativeBottomTabNavigator: jest.fn().mockReturnValue({
      Navigator,
      Screen: 'NativeTabScreen',
    }),
  };
});

let mockIsNativeTabBar = false;
jest.mock('./HomeTabs/useIsNativeTabBar', () => ({
  useIsNativeTabBar: () => mockIsNativeTabBar,
}));

jest.mock('./HomeTabs/useCanOpenSocialTabDirectly', () => ({
  useCanOpenSocialTabDirectly: () => false,
}));

const mockUseSocialTabNewBadge = jest.fn(() => ({
  showSocialTabNewBadge: false,
}));
jest.mock('./HomeTabs/useSocialTabNewBadge', () => ({
  useSocialTabNewBadge: () => mockUseSocialTabNewBadge(),
}));

jest.mock(
  '../../Views/TrendingView/Views/ExploreSearchScreen/ExploreSearchScreen',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);

// RewardsHome resolves the candidate subscription id before it opens a home.
// Mock it so the regression test can assert the call without exercising the
// real async fetch.
const mockUseCandidateSubscriptionId = jest.fn();
jest.mock('../../UI/Rewards/hooks/useCandidateSubscriptionId', () => ({
  useCandidateSubscriptionId: () => mockUseCandidateSubscriptionId(),
}));

jest.mock('../../UI/Rewards/hooks/useRewardsTabPerformance', () => ({
  useRewardsTabPerformance: jest.fn(),
}));

// RewardsHome routes the tab from the Money referral persona. Mock the routing
// hook so the navigator tests drive the persona directly instead of running the
// real profile resolution and referral-me fetch.
const mockUseRewardsMoneyTabRouting = jest.fn(() => ({
  moneyEnabled: false,
  moneyReferralResolved: false,
  moneyPersona: undefined as MoneyDashboardPersona | undefined,
  navigatorKey: 'disabled',
}));
jest.mock('../../UI/Rewards/hooks/useRewardsMoneyTabRouting', () => ({
  useRewardsMoneyTabRouting: () => mockUseRewardsMoneyTabRouting(),
}));

jest.mock('../../UI/Rewards/hooks/usePrefetchRewardsIdentity', () => ({
  usePrefetchRewardsIdentity: () => undefined,
}));

jest.mock('../../UI/Rewards/hooks/useRewardsPendingDeeplink', () => ({
  useRewardsPendingDeeplink: jest.fn(),
}));

const mockSelectPerpsEnabledFlag = jest.fn();
const mockSelectPredictEnabledFlag = jest.fn();
const mockSelectCollectiblesEnabled = jest.fn();
const mockSelectMarketInsightsEnabled = jest.fn();
const mockSelectMarketInsightsPerpsEnabled = jest.fn();

jest.mock('../../UI/Perps', () => ({
  PerpsScreenStack: () => 'PerpsScreenStack',
  PerpsModalStack: () => 'PerpsModalStack',
  PerpsTutorialCarousel: () => 'PerpsTutorialCarousel',
  selectPerpsEnabledFlag: (state: unknown) => mockSelectPerpsEnabledFlag(state),
}));

jest.mock('../../UI/Predict', () => {
  const { Fragment } = jest.requireActual('react');
  return {
    PredictModalStack: () => 'PredictModalStack',
    PredictPreviewSheetProvider: ({
      children,
    }: {
      children: React.ReactNode;
    }) => jest.requireActual('react').createElement(Fragment, null, children),
    selectPredictEnabledFlag: (state: unknown) =>
      mockSelectPredictEnabledFlag(state),
  };
});

// Stub only PredictRoot so the entry point's other exports, which Wallet's
// Homepage callers read, stay real.
jest.mock('../../UI/PredictNext/navigation/root/PredictRoot', () => ({
  __esModule: true,
  default: () => 'PredictRoot',
}));

// On the legacy lane Predict availability is the legacy flag. Mock the
// selector's own module: a factory spreading the PredictNext entry point
// re-enters it mid-load through its import cycle with confirmations.
jest.mock(
  '../../UI/PredictNext/availability/selectPredictAvailability',
  () => ({
    selectPredictAvailability: (state: unknown) =>
      mockSelectPredictEnabledFlag(state),
  }),
);

jest.mock('../../UI/Collectibles/selectors/featureFlags', () => ({
  ...jest.requireActual('../../UI/Collectibles/selectors/featureFlags'),
  selectCollectiblesEnabled: (state: unknown) =>
    mockSelectCollectiblesEnabled(state),
}));

jest.mock('../../UI/Trending/contexts', () => {
  const { Fragment } = jest.requireActual('react');
  return {
    TrendingQuickBuySheetProvider: ({
      children,
    }: {
      children: React.ReactNode;
    }) => jest.requireActual('react').createElement(Fragment, null, children),
    useTrendingQuickBuySheet: () => ({
      openQuickBuy: jest.fn(),
      closeQuickBuy: jest.fn(),
      isQuickBuyOpen: false,
    }),
  };
});

jest.mock('../../UI/MarketInsights', () => ({
  MarketInsightsView: () => 'MarketInsightsView',
  selectMarketInsightsEnabled: (state: unknown) =>
    mockSelectMarketInsightsEnabled(state),
}));

jest.mock('../../../selectors/featureFlagController/marketInsights', () => ({
  selectMarketInsightsPerpsEnabled: (state: unknown) =>
    mockSelectMarketInsightsPerpsEnabled(state),
}));

jest.mock('../../UI/Money/Views/MoneyFirstTimeDepositView', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../../Views/Settings/SecuritySettings', () => () => null);

jest.mock('../../hooks/useAnalytics/useAnalytics');

jest.mock('../../UI/Money/components/MoneyTabPressTracker', () => ({
  __esModule: true,
  default: () => null,
}));

const mockSelectMoneyEnableMoneyAccountFlag = jest.fn().mockReturnValue(false);
const mockSelectIsMoneyEarningsHistoryEnabledFlag = jest
  .fn()
  .mockReturnValue(false);
jest.mock('../../UI/Money/selectors/featureFlags', () => ({
  ...jest.requireActual('../../UI/Money/selectors/featureFlags'),
  selectIsMoneyEarningsHistoryEnabledFlag: (state: unknown) =>
    mockSelectIsMoneyEarningsHistoryEnabledFlag(state),
  selectMoneyEnableMoneyAccountFlag: (state: unknown) =>
    mockSelectMoneyEnableMoneyAccountFlag(state),
}));

const mockSelectIsMoneyAccountVisible = jest.fn().mockReturnValue(false);
jest.mock('../../UI/Money/selectors/visibility', () => ({
  selectMoneyAccountAccessBlockReason: jest.fn(() => undefined),
  selectIsMoneyAccountVisible: (state: unknown) =>
    mockSelectIsMoneyAccountVisible(state),
}));

describe('MainNavigator', () => {
  const originalEnv = process.env.METAMASK_ENVIRONMENT;

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsNativeTabBar = false;
    mockUseSocialTabNewBadge.mockReturnValue({
      showSocialTabNewBadge: false,
    });
    mockSelectMoneyEnableMoneyAccountFlag.mockReturnValue(false);
    mockSelectIsMoneyEarningsHistoryEnabledFlag.mockReturnValue(true);
    mockSelectIsMoneyAccountVisible.mockReturnValue(false);
  });

  afterEach(() => {
    process.env.METAMASK_ENVIRONMENT = originalEnv;
  });

  describe('Tab Bar Visibility', () => {
    const getHomeTabsComponent = (): React.ComponentType<
      Record<string, unknown>
    > => {
      const { root: mainRoot } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });
      const homeScreen = mainRoot.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'Screen' && node.props?.name === 'Home',
      )[0];
      return homeScreen?.props?.component;
    };

    const getTabBarFn = (
      HomeTabsComponent: React.ComponentType<Record<string, unknown>>,
    ) => {
      const { root: homeRoot } = renderWithProvider(
        <HomeTabsComponent route={{ params: {} }} />,
        { state: initialRootState },
      );
      const tabNavigatorNode = homeRoot.findAll(
        (node: ReactTestInstance) => node.type?.toString?.() === 'TabNavigator',
      )[0];
      return tabNavigatorNode?.props?.tabBar as (args: {
        state: {
          routes: { name: string; state?: unknown }[];
          index: number;
        };
        descriptors: Record<string, unknown>;
        navigation: Record<string, unknown>;
      }) => React.ReactNode;
    };

    it('hides tab bar when browser is active', () => {
      // Given HomeTabs is rendered and the active route is the browser
      const HomeTabs = getHomeTabsComponent();
      const renderTabBar = getTabBarFn(HomeTabs);

      // When renderTabBar is called with a browser route as the active tab
      const result = renderTabBar({
        state: {
          routes: [{ name: Routes.BROWSER.HOME }],
          index: 0,
        },
        descriptors: {},
        navigation: {},
      });

      // Then the tab bar should be hidden
      expect(result).toBeNull();
    });

    it('shows tab bar when not in browser', () => {
      // Given HomeTabs is rendered and the active route is the wallet
      const HomeTabs = getHomeTabsComponent();
      const renderTabBar = getTabBarFn(HomeTabs);

      // When renderTabBar is called with a non-browser route as the active tab
      const result = renderTabBar({
        state: {
          routes: [{ name: Routes.WALLET.HOME }],
          index: 0,
        },
        descriptors: {},
        navigation: {},
      });

      // Then the tab bar should be visible
      expect(result).not.toBeNull();
    });

    it('hosts Quick Buy above the tab navigator', () => {
      // Given HomeTabs is rendered
      const HomeTabs = getHomeTabsComponent();

      // When the tabs mount
      const { UNSAFE_root } = renderWithProvider(
        <HomeTabs route={{ params: {} }} />,
        { state: initialRootState },
      );

      // Then the Quick Buy host wraps the tab navigator
      const host = UNSAFE_root.findByType(QuickBuySheetHostProvider);
      expect(
        host.findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'TabNavigator',
        ),
      ).toHaveLength(1);
    });

    it('sets the wallet tab stack background to the theme background', () => {
      // Given HomeTabs is rendered
      const HomeTabs = getHomeTabsComponent();

      // When the wallet tab stack is rendered
      const { root: homeRoot } = renderWithProvider(
        <HomeTabs route={{ params: {} }} />,
        { state: initialRootState },
      );
      const homeTabScreen = homeRoot.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'TabScreen' &&
          node.props?.name === Routes.WALLET.HOME,
      )[0];
      const WalletTabStack = homeTabScreen?.props?.component;

      const { root: walletRoot } = renderWithProvider(
        <WalletTabStack
          route={{ params: {} }}
          navigation={{ replaceParams: jest.fn() }}
        />,
        { state: initialRootState },
      );

      const stackNavigator = walletRoot.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'Navigator' &&
          node.props?.initialRouteName === 'WalletView',
      )[0];
      const revealPrivateCredentialScreen = walletRoot.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'Screen' &&
          node.props?.name === Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL,
      );

      // Then the wallet tab stack inherits the themed content background
      // (native-stack uses contentStyle) and the hidden header.
      expect(stackNavigator?.props?.screenOptions).toEqual(
        expect.objectContaining({
          headerShown: false,
          contentStyle: {
            backgroundColor: mockTheme.colors.background.default,
          },
        }),
      );
      expect(revealPrivateCredentialScreen).toHaveLength(0);
    });

    it.each([
      Routes.BROWSER.HOME,
      Routes.TRANSACTIONS_VIEW,
      Routes.REWARDS_VIEW,
    ])('keeps freeze-on-blur off for %s', (tabName) => {
      // Given HomeTabs is rendered
      const HomeTabs = getHomeTabsComponent();

      // When the tab screens are inspected
      const { root: homeRoot } = renderWithProvider(
        <HomeTabs route={{ params: {} }} />,
        { state: initialRootState },
      );
      const tabScreen = homeRoot.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'TabScreen' &&
          node.props?.name === tabName,
      )[0];

      // Then tabs wrapped with withUnmountOnTabBlur are never frozen, since a
      // frozen subtree suspends the wrapper's unmount and keeps the tab alive
      expect(tabScreen?.props?.options?.freezeOnBlur).toBe(false);
    });

    describe('Rewards tab bar visibility', () => {
      // Only the Rewards home screens live under the tab; every sub-page
      // is pushed as REWARDS_FLOW on the root stack, which covers the tab
      // shell entirely. So the tab bar stays up for the whole tab.
      const buildRewardsState = (activeRouteName: string | undefined) => ({
        routes: [
          {
            name: Routes.REWARDS_VIEW,
            state: activeRouteName
              ? {
                  index: 0,
                  routes: [{ name: activeRouteName }],
                }
              : undefined,
          },
        ],
        index: 0,
      });

      it.each([
        Routes.REWARDS_DASHBOARD,
        Routes.REWARDS_MONEY_DASHBOARD,
        undefined,
      ])('shows tab bar on the Rewards home screen %s', (activeRouteName) => {
        // Given HomeTabs is rendered with the Rewards tab active
        const HomeTabs = getHomeTabsComponent();
        const renderTabBar = getTabBarFn(HomeTabs);

        // When renderTabBar is called for that home screen
        const result = renderTabBar({
          state: buildRewardsState(activeRouteName),
          descriptors: {},
          navigation: {},
        });

        // Then the tab bar is rendered
        expect(result).not.toBeNull();
      });
    });
  });

  describe('Native tab bar (iOS 26)', () => {
    const renderHomeTabs = (state = initialRootState) => {
      const { root: mainRoot } = renderWithProvider(<MainNavigator />, {
        state,
      });
      const homeScreen = mainRoot.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'Screen' && node.props?.name === 'Home',
      )[0];
      const HomeTabs = homeScreen?.props?.component as React.ComponentType<
        Record<string, unknown>
      >;
      return renderWithProvider(<HomeTabs route={{ params: {} }} />, {
        state,
      });
    };

    const findNativeScreens = (root: ReactTestInstance) =>
      root.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'NativeTabScreen',
      );

    beforeEach(() => {
      mockIsNativeTabBar = true;
    });

    it('hosts Quick Buy above the native tab screens', () => {
      const { UNSAFE_root } = renderHomeTabs();

      const host = UNSAFE_root.findByType(QuickBuySheetHostProvider);

      expect(findNativeScreens(host).length).toBeGreaterThan(0);
    });

    it('renders native tab screens instead of the JS navigator', () => {
      const { root } = renderHomeTabs();

      expect(findNativeScreens(root).length).toBeGreaterThan(0);
      expect(
        root.findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'TabNavigator' ||
            node.type?.toString?.() === 'TabScreen',
        ),
      ).toHaveLength(0);
    });

    it('renders the Social badge overlay when the native Social tab is available', () => {
      mockUseSocialTabNewBadge.mockReturnValue({
        showSocialTabNewBadge: true,
      });
      const stateWithSocialTab = {
        ...initialRootState,
        engine: {
          ...initialRootState.engine,
          backgroundState: {
            ...initialRootState.engine.backgroundState,
            RemoteFeatureFlagController: {
              ...initialRootState.engine.backgroundState
                .RemoteFeatureFlagController,
              remoteFeatureFlags: {
                ...initialRootState.engine.backgroundState
                  .RemoteFeatureFlagController.remoteFeatureFlags,
                aiSocialLeaderboardEnabled: {
                  enabled: true,
                  minimumVersion: '0.0.1',
                },
                homeTMCU1276AbtestHeaderNavBar: 'searchFocused',
                socialAiTSA1122AbtestSocialBundleV1: 'treatment',
              },
            },
          },
        },
      };

      const { root } = renderHomeTabs(stateWithSocialTab);

      expect(
        root.findAll(
          (node: ReactTestInstance) =>
            node.props?.testID === SOCIAL_TAB_BADGE_OVERLAY_TEST_ID,
        ),
      ).not.toHaveLength(0);
    });

    it('omits the Social badge overlay when the native Social tab is unavailable', () => {
      mockUseSocialTabNewBadge.mockReturnValue({
        showSocialTabNewBadge: true,
      });

      const { root } = renderHomeTabs();

      expect(
        root.findAll(
          (node: ReactTestInstance) =>
            node.props?.testID === SOCIAL_TAB_BADGE_OVERLAY_TEST_ID,
        ),
      ).toHaveLength(0);
    });

    it('registers the visible tabs plus the system search slot, not Browser or Trade', () => {
      const { root } = renderHomeTabs();

      expect(
        findNativeScreens(root).map((screen) => screen.props.name),
      ).toEqual([
        Routes.WALLET.HOME,
        Routes.TRENDING_VIEW,
        Routes.TRANSACTIONS_VIEW,
        Routes.REWARDS_VIEW,
        'SearchTab',
      ]);
    });

    it('gives every tab a title, an icon and press listeners', () => {
      const { root } = renderHomeTabs();
      const homeScreen = findNativeScreens(root).find(
        (screen) => screen.props.name === Routes.WALLET.HOME,
      );

      expect(homeScreen?.props.options).toMatchObject({ title: 'Home' });
      expect(typeof homeScreen?.props.options.tabBarIcon).toBe('function');
      expect(typeof homeScreen?.props.listeners).toBe('function');
    });

    it('hides the bar on Rewards sub-pages through a stable style identity', () => {
      const { root } = renderHomeTabs();
      const rewardsScreen = findNativeScreens(root).find(
        (screen) => screen.props.name === Routes.REWARDS_VIEW,
      );
      const resolveOptions = rewardsScreen?.props.options as (args: {
        route: unknown;
      }) => { tabBarStyle?: { display: string } };

      const onDashboard = resolveOptions({
        route: {
          name: Routes.REWARDS_VIEW,
          state: {
            routes: [
              {
                name: Routes.REWARDS_VIEW,
                state: {
                  index: 0,
                  routes: [{ name: Routes.REWARDS_DASHBOARD }],
                },
              },
            ],
          },
        },
      });
      const onSubPage = resolveOptions({
        route: {
          name: Routes.REWARDS_VIEW,
          state: {
            routes: [
              {
                name: Routes.REWARDS_VIEW,
                state: {
                  index: 0,
                  routes: [{ name: 'OndoCampaignDetails' }],
                },
              },
            ],
          },
        },
      });

      expect(onDashboard.tabBarStyle).toBeUndefined();
      expect(onSubPage.tabBarStyle).toEqual({ display: 'none' });
    });

    it('reports the native bar height so scroll views clear it', () => {
      const { getByTestId } = renderHomeTabs();

      // Mocked safe-area bottom is 0, so the padding floor (16) plus the bar (62).
      expect(getByTestId(NATIVE_TAB_INSET_PROBE_TEST_ID)).toHaveTextContent(
        '78',
      );
    });
  });

  // The SampleFeature screen is gated behind `INCLUDE_SAMPLE_FEATURE=true`,
  // read once at module-load time (see MainNavigator.tsx) so that
  // `app/features/SampleFeature` is dead-code-eliminated out of builds that
  // don't set the flag. Re-requiring the module with the flag flipped would
  // pull in a second React instance and break context, so only the default
  // (flag unset) behavior is covered here; the enabled path is exercised by
  // the SampleFeature feature's own component tests.
  it('excludes the SampleFeature screen by default', () => {
    // Given the initial app state, with INCLUDE_SAMPLE_FEATURE unset
    // When rendering the MainNavigator
    const container = renderWithProvider(<MainNavigator />, {
      state: initialRootState,
    });

    // Then it should not contain the SampleFeature screen
    const sampleFeatureScreens = container.root.findAll(
      (child: ReactTestInstance) =>
        child.type?.toString?.() === 'Screen' &&
        child.props?.name === Routes.SAMPLE_FEATURE,
    );

    expect(sampleFeatureScreens).toHaveLength(0);
  });

  it('includes FeatureFlagOverride screen when METAMASK_ENVIRONMENT is not production', () => {
    // Given a non-production environment
    process.env.METAMASK_ENVIRONMENT = 'dev';

    // When rendering the MainNavigator
    const container = renderWithProvider(<MainNavigator />, {
      state: initialRootState,
    });

    // Then it should contain the FeatureFlagOverride screen
    interface ScreenChild {
      name: string;
      component: { name: string };
    }
    const screenProps: ScreenChild[] = container.root
      .findAll(
        (child: ReactTestInstance) =>
          child.type?.toString?.() === 'Screen' &&
          typeof child.props?.name === 'string',
      )
      .map((child) => ({
        name: child.props.name,
        component: child.props.component,
      }));

    const featureFlagOverrideScreen = screenProps?.find(
      (screen) => screen?.name === Routes.FEATURE_FLAG_OVERRIDE,
    );

    expect(featureFlagOverrideScreen).toBeDefined();
    expect(featureFlagOverrideScreen?.component.name).toBe(
      'FeatureFlagOverride',
    );
  });

  describe('Screen Registration', () => {
    const getScreenProps = (
      container: ReturnType<typeof renderWithProvider>,
    ) => {
      interface ScreenChild {
        name: string;
        component: { name: string };
        options?: {
          headerShown?: boolean;
          animation?: string;
          contentStyle?: unknown;
          gestureEnabled?: boolean;
        };
      }
      return container.root
        .findAll(
          (child: ReactTestInstance) =>
            child.type?.toString?.() === 'Screen' &&
            typeof child.props?.name === 'string',
        )
        .map((child) => ({
          name: child.props.name,
          component: child.props.component,
          options: child.props.options,
        })) as ScreenChild[];
    };

    const groupedScreenNames = (group?: ReactTestInstance): string[] =>
      (group?.children ?? [])
        .filter(
          (child): child is ReactTestInstance =>
            typeof child === 'object' &&
            'props' in child &&
            typeof child.props?.name === 'string',
        )
        .map((child) => child.props.name as string);

    // Look the Group up by a route it owns rather than by position, so adding
    // another Group to MainNavigator does not silently repoint these tests.
    const findGroupContaining = (
      root: ReactTestInstance,
      screenName: string,
    ): ReactTestInstance | undefined =>
      root
        .findAll(
          (node: ReactTestInstance) => node.type?.toString?.() === 'Group',
        )
        .find((group) => groupedScreenNames(group).includes(screenName));

    it('includes Home screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const homeScreen = screenProps?.find((screen) => screen?.name === 'Home');

      expect(homeScreen).toBeDefined();
    });

    it('registers the Money modal gateway when the Money account feature is disabled', () => {
      mockSelectMoneyEnableMoneyAccountFlag.mockReturnValue(false);
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const moneyModalScreen = getScreenProps(container).find(
        (screen) => screen.name === Routes.MONEY.MODALS.ROOT,
      );

      expect(moneyModalScreen).toBeDefined();
      expect(moneyModalScreen?.component.name).toBe('MoneyModalGateway');
    });

    it('includes TokensFullView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const tokensScreen = screenProps?.find(
        (screen) => screen?.name === Routes.WALLET.TOKENS_FULL_VIEW,
      );

      expect(tokensScreen).toBeDefined();
    });

    it('includes DeFiFullView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const defiScreen = screenProps?.find(
        (screen) => screen?.name === Routes.WALLET.DEFI_FULL_VIEW,
      );

      expect(defiScreen).toBeDefined();
    });

    it('includes CashTokensFullView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const cashTokensScreen = screenProps?.find(
        (screen) => screen?.name === Routes.WALLET.CASH_TOKENS_FULL_VIEW,
      );

      expect(cashTokensScreen).toBeDefined();
    });

    it('shares slide-from-right options on one Group for wallet full views', () => {
      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const group = findGroupContaining(root, Routes.WALLET.TOKENS_FULL_VIEW);

      expect(group?.props?.screenOptions).toEqual(slideFromRightNativeOptions);
      expect(groupedScreenNames(group)).toEqual([
        Routes.WALLET.TOKENS_FULL_VIEW,
        Routes.WALLET.DEFI_FULL_VIEW,
        Routes.WALLET.CASH_TOKENS_FULL_VIEW,
        Routes.WALLET.WATCHLIST_FULL_VIEW,
      ]);
    });

    it('shares slide-from-right options on one Group for the explore pushes', () => {
      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const group = findGroupContaining(root, Routes.EXPLORE_SEARCH);

      expect(group?.props?.screenOptions).toEqual(slideFromRightNativeOptions);
      expect(groupedScreenNames(group)).toEqual([
        Routes.EXPLORE_SEARCH,
        Routes.SITES_FULL_VIEW,
        Routes.WHATS_HAPPENING_DETAIL,
      ]);
    });

    it('shares slide-from-right options on one Group for the nft screens', () => {
      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const group = findGroupContaining(root, 'NftDetails');

      expect(group?.props?.screenOptions).toEqual(slideFromRightNativeOptions);
      expect(groupedScreenNames(group)).toEqual([
        'NftDetails',
        'NftDetailsFullImage',
        Routes.WALLET.NFTS_FULL_VIEW,
      ]);
    });

    it('shares slide-from-right options on one Group for the reward benefits', () => {
      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const group = findGroupContaining(root, Routes.REWARD_BENEFIT_FULL_VIEW);

      expect(group?.props?.screenOptions).toEqual(slideFromRightNativeOptions);
      expect(groupedScreenNames(group)).toEqual([
        Routes.REWARD_BENEFIT_FULL_VIEW,
        Routes.REWARD_BENEFITS_FULL_VIEW,
      ]);
    });

    it('keeps the reward benefits out of the nft group', () => {
      // The two clusters are adjacent and share options, but they are separate
      // products and must not collapse into one group.
      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const nftGroup = findGroupContaining(root, 'NftDetails');

      expect(groupedScreenNames(nftGroup)).not.toContain(
        Routes.REWARD_BENEFIT_FULL_VIEW,
      );
    });

    it('keeps BROWSER.HOME out of the explore group', () => {
      // BROWSER.HOME is also registered as a hidden tab in HomeTabs, so it is a
      // duplicate route name rather than an Explore sub-page.
      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const group = findGroupContaining(root, Routes.BROWSER.HOME);

      expect(group).toBeUndefined();
    });

    it('shares slide-from-right options on one Group for Social V1 screens', () => {
      const stateWithSocialV1 = {
        ...initialRootState,
        engine: {
          ...initialRootState.engine,
          backgroundState: {
            ...initialRootState.engine.backgroundState,
            RemoteFeatureFlagController: {
              ...initialRootState.engine.backgroundState
                .RemoteFeatureFlagController,
              remoteFeatureFlags: {
                ...initialRootState.engine.backgroundState
                  .RemoteFeatureFlagController.remoteFeatureFlags,
                aiSocialLeaderboardEnabled: {
                  enabled: true,
                  minimumVersion: '0.0.1',
                },
                aiSocialPostAppealEnabled: {
                  enabled: true,
                  minimumVersion: '0.0.1',
                },
                socialAiTSA1122AbtestSocialBundleV1: 'treatment',
              },
            },
          },
        },
      };
      const { root } = renderWithProvider(<MainNavigator />, {
        state: stateWithSocialV1,
      });

      const group = findGroupContaining(root, Routes.SOCIAL.V1);

      expect(group?.props?.screenOptions).toEqual(slideFromRightNativeOptions);
      expect(groupedScreenNames(group)).toEqual([
        Routes.SOCIAL.V1,
        Routes.SOCIAL.POST_COMPOSER,
        Routes.SOCIAL.POST_DECISION,
        Routes.SOCIAL.POST_APPEAL,
        Routes.SOCIAL.MY_PROFILE,
        Routes.SOCIAL.V1_PROFILE,
        Routes.SOCIAL.FOLLOW_CONNECTIONS,
        Routes.SOCIAL.PROFILES_TO_FOLLOW,
        Routes.SOCIAL.TRADER_SEARCH,
        Routes.SOCIAL.MANAGE_PROFILE,
        Routes.SOCIAL.MANAGE_PROFILE_TEXT_EDITOR,
        Routes.SOCIAL.MANAGE_PROFILE_TRADING_ACTIVITY,
        Routes.SOCIAL.MANAGE_PROFILE_LINKED_ACCOUNT,
        Routes.SOCIAL.EDIT_AVATAR,
        Routes.SOCIAL.PROFILE_ONBOARDING,
      ]);
      const v1Screen = (group?.children ?? []).find(
        (child): child is ReactTestInstance =>
          typeof child === 'object' &&
          'props' in child &&
          child.props?.name === Routes.SOCIAL.V1,
      );
      expect(v1Screen?.props?.options?.freezeOnBlur).toBe(false);
      expect(groupedScreenNames(group)).not.toContain(Routes.SOCIAL.V0);
      expect(groupedScreenNames(group)).not.toContain(Routes.SOCIAL.PROFILE);
    });

    it('leaves the decision and appeal screens out while the appeal flag is off', () => {
      const stateWithoutAppealFlag = {
        ...initialRootState,
        engine: {
          ...initialRootState.engine,
          backgroundState: {
            ...initialRootState.engine.backgroundState,
            RemoteFeatureFlagController: {
              ...initialRootState.engine.backgroundState
                .RemoteFeatureFlagController,
              remoteFeatureFlags: {
                ...initialRootState.engine.backgroundState
                  .RemoteFeatureFlagController.remoteFeatureFlags,
                aiSocialLeaderboardEnabled: {
                  enabled: true,
                  minimumVersion: '0.0.1',
                },
                socialAiTSA1122AbtestSocialBundleV1: 'treatment',
              },
            },
          },
        },
      };
      const { root } = renderWithProvider(<MainNavigator />, {
        state: stateWithoutAppealFlag,
      });

      const group = findGroupContaining(root, Routes.SOCIAL.V1);

      expect(groupedScreenNames(group)).toContain(Routes.SOCIAL.V1);
      expect(groupedScreenNames(group)).not.toContain(
        Routes.SOCIAL.POST_DECISION,
      );
      expect(groupedScreenNames(group)).not.toContain(
        Routes.SOCIAL.POST_APPEAL,
      );
    });

    const stateWithSocialArm = (variant: string) => ({
      ...initialRootState,
      engine: {
        ...initialRootState.engine,
        backgroundState: {
          ...initialRootState.engine.backgroundState,
          RemoteFeatureFlagController: {
            ...initialRootState.engine.backgroundState
              .RemoteFeatureFlagController,
            remoteFeatureFlags: {
              ...initialRootState.engine.backgroundState
                .RemoteFeatureFlagController.remoteFeatureFlags,
              aiSocialLeaderboardEnabled: {
                enabled: true,
                minimumVersion: '0.0.1',
              },
              socialAiTSA1122AbtestSocialBundleV1: variant,
            },
          },
        },
      },
    });

    it('shares slide-from-right options on one Group for Social leaderboard screens', () => {
      const stateWithSocialLeaderboard = {
        ...initialRootState,
        engine: {
          ...initialRootState.engine,
          backgroundState: {
            ...initialRootState.engine.backgroundState,
            RemoteFeatureFlagController: {
              ...initialRootState.engine.backgroundState
                .RemoteFeatureFlagController,
              remoteFeatureFlags: {
                ...initialRootState.engine.backgroundState
                  .RemoteFeatureFlagController.remoteFeatureFlags,
                aiSocialLeaderboardEnabled: {
                  enabled: true,
                  minimumVersion: '0.0.1',
                },
                socialAiTSA1122AbtestSocialBundleV1: 'control',
              },
            },
          },
        },
      };
      const { root } = renderWithProvider(<MainNavigator />, {
        state: stateWithSocialLeaderboard,
      });

      const group = findGroupContaining(root, Routes.SOCIAL.PROFILE);

      expect(group?.props?.screenOptions).toEqual(slideFromRightNativeOptions);
      expect(groupedScreenNames(group)).toEqual([
        Routes.SOCIAL.PROFILE,
        Routes.SOCIAL.POSITION,
        Routes.SOCIAL.ONBOARDING,
      ]);
      expect(groupedScreenNames(group)).not.toContain(Routes.SOCIAL.V0);
      expect(groupedScreenNames(group)).not.toContain(Routes.SOCIAL.V1);
      expect(groupedScreenNames(group)).not.toContain(
        Routes.SOCIAL.TRADING_SIGNALS_SETUP,
      );
    });

    it('shares slide-from-right options on one Group for Money push screens', () => {
      mockSelectMoneyEnableMoneyAccountFlag.mockReturnValue(true);

      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const group = findGroupContaining(root, Routes.MONEY.ROOT);

      expect(group?.props?.screenOptions).toEqual(slideFromRightNativeOptions);
      expect(groupedScreenNames(group)).toEqual([
        Routes.MONEY.ROOT,
        Routes.MONEY.ACTIVITY,
        Routes.MONEY.CONFIRMATIONS_ROOT,
        Routes.MONEY.POTENTIAL_EARNINGS,
        Routes.MONEY.EARNINGS,
        Routes.MONEY.MUSD_RESCUE_SEND,
        Routes.MONEY.MUSD_RESCUE_RECIPIENT,
        Routes.MONEY.TRANSACTION_DETAILS,
        Routes.MONEY.CARD_TRANSACTION_DETAILS,
        Routes.MONEY.ACCOUNT_STATUS,
      ]);
      expect(groupedScreenNames(group)).not.toContain(
        Routes.MONEY.FIRST_TIME_DEPOSIT,
      );
      expect(groupedScreenNames(group)).not.toContain(Routes.MONEY.MODALS.ROOT);
      expect(groupedScreenNames(group)).not.toContain(Routes.TRANSACTIONS_VIEW);
    });

    it('disables the back gesture on the Earnings chart screen', () => {
      mockSelectMoneyEnableMoneyAccountFlag.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });
      const earningsScreen = getScreenProps(container).find(
        ({ name }) => name === Routes.MONEY.EARNINGS,
      );

      expect(earningsScreen?.options).toEqual(
        expect.objectContaining({ gestureEnabled: false }),
      );
    });

    it('does not register the Earnings route when history is disabled', () => {
      mockSelectMoneyEnableMoneyAccountFlag.mockReturnValue(true);
      mockSelectIsMoneyEarningsHistoryEnabledFlag.mockReturnValue(false);

      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const group = findGroupContaining(root, Routes.MONEY.ROOT);

      expect(groupedScreenNames(group)).not.toContain(Routes.MONEY.EARNINGS);
    });

    it('registers one feature-level VBA onboarding route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const vbaScreen = getScreenProps(container).find(
        ({ name }) => name === Routes.RAMP.VBA_ONBOARDING,
      );

      expect(vbaScreen).toEqual(
        expect.objectContaining({
          name: Routes.RAMP.VBA_ONBOARDING,
          options: expect.objectContaining({
            headerShown: false,
          }),
        }),
      );

      const vbaDetailsScreen = getScreenProps(container).find(
        ({ name }) => name === Routes.RAMP.VBA_DETAILS,
      );

      expect(vbaDetailsScreen).toEqual(
        expect.objectContaining({
          name: Routes.RAMP.VBA_DETAILS,
          options: expect.objectContaining({
            animation: 'ios_from_right',
            headerShown: false,
          }),
        }),
      );
      expect(vbaDetailsScreen?.options).not.toHaveProperty(
        'gestureEnabled',
        false,
      );
    });

    it('shares slide-from-right options on one Group for trending and RWA full views', () => {
      const { root } = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const group = findGroupContaining(
        root,
        Routes.WALLET.TRENDING_TOKENS_FULL_VIEW,
      );

      expect(group?.props?.screenOptions).toEqual(slideFromRightNativeOptions);
      expect(groupedScreenNames(group)).toEqual([
        Routes.WALLET.TRENDING_TOKENS_FULL_VIEW,
        Routes.WALLET.RWA_TOKENS_FULL_VIEW,
      ]);
    });

    describe('Bridge routes', () => {
      const resolveBridgeRootOptions = (
        route: Record<string, unknown>,
      ): Record<string, unknown> => {
        const container = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const bridgeScreen = getScreenProps(container).find(
          (screen) => screen?.name === Routes.BRIDGE.ROOT,
        );
        const resolveOptions = bridgeScreen?.options as unknown as (args: {
          route: Record<string, unknown>;
        }) => Record<string, unknown>;

        return resolveOptions({
          route: { key: 'bridge-root', name: Routes.BRIDGE.ROOT, ...route },
        });
      };

      it('slides the Bridge stack in from the right', () => {
        const options = resolveBridgeRootOptions({});

        expect(options).toMatchObject(slideFromRightNativeOptions);
        expect(options).not.toHaveProperty('gestureEnabled');
      });

      it('enables the full screen back gesture before the Bridge stack renders', () => {
        const options = resolveBridgeRootOptions({});

        expect(options.fullScreenGestureEnabled).toBe(true);
      });

      it('enables the full screen back gesture while BridgeView is focused', () => {
        const options = resolveBridgeRootOptions({
          state: {
            index: 0,
            routes: [{ name: Routes.BRIDGE.BRIDGE_VIEW }],
          },
        });

        expect(options.fullScreenGestureEnabled).toBe(true);
      });

      it.each([
        Routes.BRIDGE.RECURRING_ORDER_DETAILS,
        Routes.BRIDGE.RECURRING_SWAP_DETAILS,
        Routes.BRIDGE.SWAPS_LIMIT_ORDER_ACTIVITY,
        Routes.BRIDGE.TOKEN_SELECTOR,
      ])(
        'leaves the back gesture to the Bridge stack while %s is pushed over BridgeView',
        (nestedRouteName) => {
          const options = resolveBridgeRootOptions({
            state: {
              index: 1,
              routes: [
                { name: Routes.BRIDGE.BRIDGE_VIEW },
                { name: nestedRouteName },
              ],
            },
          });

          expect(options).not.toHaveProperty('fullScreenGestureEnabled');
        },
      );

      it('leaves the back gesture to the platform default when a nested Bridge screen is opened directly', () => {
        const options = resolveBridgeRootOptions({
          params: { screen: Routes.BRIDGE.RECURRING_ORDER_DETAILS },
        });

        expect(options).not.toHaveProperty('fullScreenGestureEnabled');
      });
    });

    it('includes Earn routes', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const earnScreen = screenProps?.find(
        (screen) => screen?.name === Routes.EARN.ROOT,
      );

      expect(earnScreen).toBeDefined();
    });

    it('includes Card routes', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const cardScreen = screenProps?.find(
        (screen) => screen?.name === Routes.CARD.ROOT,
      );

      expect(cardScreen).toBeDefined();
    });

    it('includes Ramp BUY route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const rampBuyScreen = screenProps?.find(
        (screen) => screen?.name === Routes.RAMP.BUY,
      );

      expect(rampBuyScreen).toBeDefined();
    });

    it('includes Ramp SELL route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const rampSellScreen = screenProps?.find(
        (screen) => screen?.name === Routes.RAMP.SELL,
      );

      expect(rampSellScreen).toBeDefined();
    });

    it('includes Settings view route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const settingsScreen = screenProps?.find(
        (screen) => screen?.name === Routes.SETTINGS_VIEW,
      );

      expect(settingsScreen).toBeDefined();
    });

    it('leaves QR, add-device, and private-credential reveal to AppFlow', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenNames = getScreenProps(container).map(
        (screen) => screen.name,
      );

      expect(screenNames).not.toContain(Routes.QR_TAB_SWITCHER);
      expect(screenNames).not.toContain(Routes.ONBOARDING.ADD_DEVICE_TO_WALLET);
      expect(screenNames).not.toContain(
        Routes.SHEET.ADD_DEVICE_VERIFICATION_CODE,
      );
      expect(screenNames).not.toContain(
        Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL,
      );
    });

    it('includes Notifications view route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const notificationsScreen = screenProps?.find(
        (screen) => screen?.name === Routes.NOTIFICATIONS.VIEW,
      );

      expect(notificationsScreen).toBeDefined();
    });

    it('includes Explore Search route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const exploreScreen = screenProps?.find(
        (screen) => screen?.name === Routes.EXPLORE_SEARCH,
      );

      expect(exploreScreen).toBeDefined();
    });
  });

  describe('Conditional Screen Rendering', () => {
    const getScreenProps = (
      container: ReturnType<typeof renderWithProvider>,
    ) => {
      interface ScreenChild {
        name: string;
        component: { name: string };
      }
      return container.root
        .findAll(
          (child: ReactTestInstance) =>
            child.type?.toString?.() === 'Screen' &&
            typeof child.props?.name === 'string',
        )
        .map((child) => ({
          name: child.props.name,
          component: child.props.component,
        })) as ScreenChild[];
    };

    beforeEach(() => {
      mockSelectPerpsEnabledFlag.mockReturnValue(false);
      mockSelectPredictEnabledFlag.mockReturnValue(false);
      mockSelectCollectiblesEnabled.mockReturnValue(false);
      mockSelectMarketInsightsEnabled.mockReturnValue(false);
    });

    it('includes Perps routes when perps feature flag is enabled', () => {
      mockSelectPerpsEnabledFlag.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const perpsRootScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PERPS.ROOT,
      );

      expect(perpsRootScreen).toBeDefined();
    });

    it('excludes Perps routes when perps feature flag is disabled', () => {
      mockSelectPerpsEnabledFlag.mockReturnValue(false);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const perpsRootScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PERPS.ROOT,
      );

      expect(perpsRootScreen).toBeUndefined();
    });

    it('includes Perps tutorial route when perps is enabled', () => {
      mockSelectPerpsEnabledFlag.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const perpsTutorialScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PERPS.TUTORIAL,
      );

      expect(perpsTutorialScreen).toBeDefined();
    });

    it('includes Perps transaction routes when perps is enabled', () => {
      mockSelectPerpsEnabledFlag.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const positionScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PERPS.POSITION_TRANSACTION,
      );
      const orderScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PERPS.ORDER_TRANSACTION,
      );
      const fundingScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PERPS.FUNDING_TRANSACTION,
      );

      expect(positionScreen).toBeDefined();
      expect(orderScreen).toBeDefined();
      expect(fundingScreen).toBeDefined();
    });

    it('includes Predict routes when predict feature flag is enabled', () => {
      mockSelectPredictEnabledFlag.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const predictRootScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PREDICT.ROOT,
      );

      expect(predictRootScreen).toBeDefined();
    });

    it('excludes Predict routes when predict feature flag is disabled', () => {
      mockSelectPredictEnabledFlag.mockReturnValue(false);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const predictRootScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PREDICT.ROOT,
      );

      expect(predictRootScreen).toBeUndefined();
    });

    it('includes the Collectibles route when its feature flag is enabled', () => {
      mockSelectCollectiblesEnabled.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const collectiblesScreen = getScreenProps(container).find(
        (screen) => screen?.name === collectiblesRoutes.root,
      );
      expect(collectiblesScreen).toBeDefined();
    });

    it('excludes the Collectibles route when its feature flag is disabled', () => {
      mockSelectCollectiblesEnabled.mockReturnValue(false);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const collectiblesScreen = getScreenProps(container).find(
        (screen) => screen?.name === collectiblesRoutes.root,
      );
      expect(collectiblesScreen).toBeUndefined();
    });

    // Native gesture recognizers aren't exercised by the Jest navigation stack.
    it('blocks parent swipes during reveal and restores them on other Collectibles screens', () => {
      mockSelectCollectiblesEnabled.mockReturnValue(true);
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });
      const collectiblesScreen = container.root.find(
        (child) =>
          child.type?.toString?.() === 'Screen' &&
          child.props.name === Routes.COLLECTIBLES.ROOT,
      );
      const route = {
        key: Routes.COLLECTIBLES.ROOT,
        name: Routes.COLLECTIBLES.ROOT,
        state: {
          index: 1,
          routes: [
            { key: Routes.COLLECTIBLES.HOME, name: Routes.COLLECTIBLES.HOME },
            {
              key: Routes.COLLECTIBLES.REVEAL,
              name: Routes.COLLECTIBLES.REVEAL,
            },
          ],
        },
      };

      const revealOptions = collectiblesScreen.props.options({ route });
      const homeOptions = collectiblesScreen.props.options({
        route: { ...route, state: { ...route.state, index: 0 } },
      });

      expect(revealOptions).toEqual({
        ...slideFromRightNativeOptions,
        gestureEnabled: false,
        fullScreenGestureEnabled: false,
      });
      expect(homeOptions).toEqual(slideFromRightNativeOptions);
    });

    it('blocks parent swipes when reveal is the initial nested destination', () => {
      mockSelectCollectiblesEnabled.mockReturnValue(true);
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });
      const collectiblesScreen = container.root.find(
        (child) =>
          child.type?.toString?.() === 'Screen' &&
          child.props.name === Routes.COLLECTIBLES.ROOT,
      );

      const options = collectiblesScreen.props.options({
        route: {
          key: Routes.COLLECTIBLES.ROOT,
          name: Routes.COLLECTIBLES.ROOT,
          params: { screen: Routes.COLLECTIBLES.REVEAL },
        },
      });

      expect(options.gestureEnabled).toBe(false);
      expect(options.fullScreenGestureEnabled).toBe(false);
    });

    it('includes Market Insights view when feature flag is enabled', () => {
      mockSelectMarketInsightsEnabled.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const marketInsightsScreen = screenProps?.find(
        (screen) => screen?.name === Routes.MARKET_INSIGHTS.VIEW,
      );

      expect(marketInsightsScreen).toBeDefined();
    });

    it('excludes Market Insights view when feature flag is disabled', () => {
      mockSelectMarketInsightsEnabled.mockReturnValue(false);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const marketInsightsScreen = screenProps?.find(
        (screen) => screen?.name === Routes.MARKET_INSIGHTS.VIEW,
      );

      expect(marketInsightsScreen).toBeUndefined();
    });

    it('includes multiple conditional routes when all flags are enabled', () => {
      mockSelectPerpsEnabledFlag.mockReturnValue(true);
      mockSelectPredictEnabledFlag.mockReturnValue(true);
      mockSelectMarketInsightsEnabled.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);

      expect(
        screenProps?.find((screen) => screen?.name === Routes.PERPS.ROOT),
      ).toBeDefined();
      expect(
        screenProps?.find((screen) => screen?.name === Routes.PREDICT.ROOT),
      ).toBeDefined();
      expect(
        screenProps?.find(
          (screen) => screen?.name === Routes.MARKET_INSIGHTS.VIEW,
        ),
      ).toBeDefined();
    });

    it('includes Market Insights when perps insights flag is enabled', () => {
      mockSelectMarketInsightsEnabled.mockReturnValue(false);
      mockSelectMarketInsightsPerpsEnabled.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const marketInsightsScreen = screenProps?.find(
        (screen) => screen?.name === Routes.MARKET_INSIGHTS.VIEW,
      );

      expect(marketInsightsScreen).toBeDefined();
    });

    it('excludes Market Insights when both insights flags are disabled', () => {
      mockSelectMarketInsightsEnabled.mockReturnValue(false);
      mockSelectMarketInsightsPerpsEnabled.mockReturnValue(false);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const marketInsightsScreen = screenProps?.find(
        (screen) => screen?.name === Routes.MARKET_INSIGHTS.VIEW,
      );

      expect(marketInsightsScreen).toBeUndefined();
    });

    it('includes Perps modal routes when perps is enabled', () => {
      mockSelectPerpsEnabledFlag.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const perpsModalScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PERPS.MODALS.ROOT,
      );

      expect(perpsModalScreen).toBeDefined();
    });

    it('includes Predict modal routes when predict is enabled', () => {
      mockSelectPredictEnabledFlag.mockReturnValue(true);

      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const predictModalScreen = screenProps?.find(
        (screen) => screen?.name === Routes.PREDICT.MODALS.ROOT,
      );

      expect(predictModalScreen).toBeDefined();
    });
  });

  describe('Additional Screen Routes', () => {
    const getScreenProps = (
      container: ReturnType<typeof renderWithProvider>,
    ) => {
      interface ScreenChild {
        name: string;
        component: { name: string };
        options?: {
          headerShown?: boolean;
          animation?: string;
          contentStyle?: unknown;
        };
      }
      return container.root
        .findAll(
          (child: ReactTestInstance) =>
            child.type?.toString?.() === 'Screen' &&
            typeof child.props?.name === 'string',
        )
        .map((child) => ({
          name: child.props.name,
          component: child.props.component,
          options: child.props.options,
        })) as ScreenChild[];
    };

    it('includes DeprecatedNetworkDetails screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.DEPRECATED_NETWORK_DETAILS,
      );

      expect(screen).toBeDefined();
    });

    it('includes TrendingTokensFullView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === 'TrendingTokensFullView',
      );

      expect(screen).toBeDefined();
    });

    it('includes RWATokensFullView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'RWATokensFullView');

      expect(screen).toBeDefined();
    });

    it('includes Webview screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'Webview');

      expect(screen).toBeDefined();
    });

    it('includes Send screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'Send');

      expect(screen).toBeDefined();
    });

    it('includes AddBookmarkView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'AddBookmarkView');

      expect(screen).toBeDefined();
    });

    it('includes OfflineModeView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'OfflineModeView');

      expect(screen).toBeDefined();
    });

    it('includes NftDetails screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'NftDetails');

      expect(screen).toBeDefined();
    });

    it('includes NftDetailsFullImage screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === 'NftDetailsFullImage',
      );

      expect(screen).toBeDefined();
    });

    it('includes AddAsset screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'AddAsset');

      expect(screen).toBeDefined();
    });

    it('includes ConfirmAddAsset screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'ConfirmAddAsset');

      expect(screen).toBeDefined();
      expect(screen?.options?.animation).toBe('ios_from_right');
    });

    it('includes StakeScreens route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'StakeScreens');

      expect(screen).toBeDefined();
    });

    it('includes StakeModals route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'StakeModals');

      expect(screen).toBeDefined();
    });

    it('includes Bridge modal routes', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.BRIDGE.MODALS.ROOT,
      );

      expect(screen).toBeDefined();
    });

    it('includes Earn modal routes', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.EARN.MODALS.ROOT,
      );

      expect(screen).toBeDefined();
    });

    it('includes SetPasswordFlow screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'SetPasswordFlow');

      expect(screen).toBeDefined();
    });

    it('includes GeneralSettings screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'GeneralSettings');

      expect(screen).toBeDefined();
    });

    it('includes DeFiProtocolPositionDetails screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === 'DeFiProtocolPositionDetails',
      );

      expect(screen).toBeDefined();
      expect(screen?.options?.animation).toBe('ios_from_right');
    });

    it('includes Asset screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === 'Asset');

      expect(screen).toBeDefined();
    });

    it('includes SitesFullView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.SITES_FULL_VIEW,
      );

      expect(screen).toBeDefined();
    });

    it('includes WhatsHappeningDetailView screen', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.WHATS_HAPPENING_DETAIL,
      );

      expect(screen).toBeDefined();
    });

    it('includes Browser home screen in main navigator', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === Routes.BROWSER.HOME);

      expect(screen).toBeDefined();
    });

    it('includes Ramp processing info modal route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.RAMP.MODALS.PROCESSING_INFO,
      );

      expect(screen).toBeDefined();
    });

    it('includes Card routes', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find((s) => s?.name === Routes.CARD.ROOT);

      expect(screen).toBeDefined();
    });

    it('includes NFTs full view route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.WALLET.NFTS_FULL_VIEW,
      );

      expect(screen).toBeDefined();
    });

    it('includes Token Selection route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.RAMP.TOKEN_SELECTION,
      );

      expect(screen).toBeDefined();
    });

    it('includes Benefits full view route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.REWARD_BENEFITS_FULL_VIEW,
      );

      expect(screen).toBeDefined();
    });

    it('includes Benefit detail full view route', () => {
      const container = renderWithProvider(<MainNavigator />, {
        state: initialRootState,
      });

      const screenProps = getScreenProps(container);
      const screen = screenProps?.find(
        (s) => s?.name === Routes.REWARD_BENEFIT_FULL_VIEW,
      );

      expect(screen).toBeDefined();
    });
  });

  it('includes Social screens when Social Leaderboard remote flag is enabled', () => {
    const stateWithSocialLeaderboard = {
      ...initialRootState,
      engine: {
        ...initialRootState.engine,
        backgroundState: {
          ...initialRootState.engine.backgroundState,
          RemoteFeatureFlagController: {
            ...initialRootState.engine.backgroundState
              .RemoteFeatureFlagController,
            remoteFeatureFlags: {
              ...initialRootState.engine.backgroundState
                .RemoteFeatureFlagController.remoteFeatureFlags,
              aiSocialLeaderboardEnabled: {
                enabled: true,
                minimumVersion: '0.0.1',
              },
              socialAiTSA1122AbtestSocialBundleV1: 'treatment',
            },
          },
        },
      },
    };

    const container = renderWithProvider(<MainNavigator />, {
      state: stateWithSocialLeaderboard,
    });

    interface ScreenChild {
      name: string;
      component: { name: string; displayName?: string };
    }
    const screenProps: ScreenChild[] = container.root
      .findAll(
        (child: ReactTestInstance) =>
          child.type?.toString?.() === 'Screen' &&
          typeof child.props?.name === 'string',
      )
      .map((child) => ({
        name: child.props.name,
        component: child.props.component,
      }));

    const topTradersScreen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.V0,
    );

    expect(topTradersScreen).toBeDefined();
    expect(topTradersScreen?.component.displayName).toBe(
      'withSocialAccountGate(SocialV0View)',
    );

    const bundleV1Screen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.V1,
    );

    expect(bundleV1Screen).toBeDefined();
    expect(bundleV1Screen?.component.displayName).toBe(
      'withSocialAccountGate(SocialV1View)',
    );

    const myProfileScreen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.MY_PROFILE,
    );

    expect(myProfileScreen).toBeDefined();
    expect(myProfileScreen?.component.displayName).toBe(
      'withSocialAccountGate(MyProfileView)',
    );

    const v1ProfileScreen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.V1_PROFILE,
    );

    expect(v1ProfileScreen).toBeDefined();
    expect(v1ProfileScreen?.component.displayName).toBe(
      'withSocialAccountGate(MyProfileView)',
    );

    const followConnectionsScreen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.FOLLOW_CONNECTIONS,
    );

    expect(followConnectionsScreen).toBeDefined();
    expect(followConnectionsScreen?.component.displayName).toBe(
      'withSocialAccountGate(FollowConnectionsView)',
    );

    const profilesToFollowScreen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.PROFILES_TO_FOLLOW,
    );

    expect(profilesToFollowScreen).toBeDefined();
    expect(profilesToFollowScreen?.component.displayName).toBe(
      'withSocialAccountGate(ProfilesToFollowView)',
    );

    const traderSearchScreen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.TRADER_SEARCH,
    );

    expect(traderSearchScreen).toBeDefined();
    expect(traderSearchScreen?.component.displayName).toBe(
      'withSocialAccountGate(TraderSearchView)',
    );

    const postComposerScreen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.POST_COMPOSER,
    );

    expect(postComposerScreen).toBeDefined();
    expect(postComposerScreen?.component.displayName).toBe(
      'withSocialAccountGate(SocialPostComposerView)',
    );

    const manageProfileScreen = screenProps?.find(
      (screen) => screen?.name === Routes.SOCIAL.MANAGE_PROFILE,
    );

    expect(manageProfileScreen).toBeDefined();
    expect(manageProfileScreen?.component.displayName).toBe(
      'withSocialAccountGate(withPortfolioBalanceProviders(ManageProfileView))',
    );
  });

  it('omits Social V1 screens for the control variant', () => {
    const stateWithSocialV1Control = {
      ...initialRootState,
      engine: {
        ...initialRootState.engine,
        backgroundState: {
          ...initialRootState.engine.backgroundState,
          RemoteFeatureFlagController: {
            ...initialRootState.engine.backgroundState
              .RemoteFeatureFlagController,
            remoteFeatureFlags: {
              ...initialRootState.engine.backgroundState
                .RemoteFeatureFlagController.remoteFeatureFlags,
              aiSocialLeaderboardEnabled: {
                enabled: true,
                minimumVersion: '0.0.1',
              },
              socialAiTSA1122AbtestSocialBundleV1: 'control',
            },
          },
        },
      },
    };

    const { root } = renderWithProvider(<MainNavigator />, {
      state: stateWithSocialV1Control,
    });

    const screenNames = root
      .findAll(
        (child: ReactTestInstance) =>
          child.type?.toString?.() === 'Screen' &&
          typeof child.props?.name === 'string',
      )
      .map((child) => child.props.name);

    expect(screenNames).not.toContain(Routes.SOCIAL.V1);
    expect(screenNames).not.toContain(Routes.SOCIAL.POST_COMPOSER);
    expect(screenNames).not.toContain(Routes.SOCIAL.MY_PROFILE);
    expect(screenNames).not.toContain(Routes.SOCIAL.V1_PROFILE);
    expect(screenNames).not.toContain(Routes.SOCIAL.FOLLOW_CONNECTIONS);
    expect(screenNames).not.toContain(Routes.SOCIAL.PROFILES_TO_FOLLOW);
    expect(screenNames).not.toContain(Routes.SOCIAL.TRADER_SEARCH);
    expect(screenNames).not.toContain(Routes.SOCIAL.MANAGE_PROFILE);
    expect(screenNames).not.toContain(Routes.SOCIAL.MANAGE_PROFILE_TEXT_EDITOR);
    expect(screenNames).not.toContain(
      Routes.SOCIAL.MANAGE_PROFILE_TRADING_ACTIVITY,
    );
    expect(screenNames).not.toContain(
      Routes.SOCIAL.MANAGE_PROFILE_LINKED_ACCOUNT,
    );
    expect(screenNames).not.toContain(Routes.SOCIAL.EDIT_AVATAR);
    expect(screenNames).not.toContain(Routes.SOCIAL.PROFILE_ONBOARDING);
    expect(screenNames).toContain(Routes.SOCIAL.V0);
  });

  describe('Rewards route placement across the Header & NavBar arms', () => {
    const stateForArm = (
      headerNavBarVariant?: string,
      socialV1Variant?: string,
    ) => ({
      ...initialRootState,
      engine: {
        ...initialRootState.engine,
        backgroundState: {
          ...initialRootState.engine.backgroundState,
          RemoteFeatureFlagController: {
            ...initialRootState.engine.backgroundState
              .RemoteFeatureFlagController,
            remoteFeatureFlags: {
              ...initialRootState.engine.backgroundState
                .RemoteFeatureFlagController.remoteFeatureFlags,
              aiSocialLeaderboardEnabled: {
                enabled: true,
                minimumVersion: '0.0.1',
              },
              ...(headerNavBarVariant
                ? { homeTMCU1276AbtestHeaderNavBar: headerNavBarVariant }
                : {}),
              ...(socialV1Variant
                ? { socialAiTSA1122AbtestSocialBundleV1: socialV1Variant }
                : {}),
            },
          },
        },
      },
    });

    const rootStackScreenNames = (container: {
      root: ReactTestInstance;
    }): string[] =>
      container.root
        .findAll(
          (child: ReactTestInstance) =>
            child.type?.toString?.() === 'Screen' &&
            typeof child.props?.name === 'string',
        )
        .map((child) => child.props.name);

    const renderHomeTabs = (
      container: { root: ReactTestInstance },
      state: ReturnType<typeof stateForArm>,
    ): ReactTestInstance => {
      const HomeTabs = container.root.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'Screen' && node.props?.name === 'Home',
      )[0]?.props?.component;
      return renderWithProvider(<HomeTabs route={{ params: {} }} />, { state })
        .root;
    };

    const homeTabNames = (
      container: { root: ReactTestInstance },
      state: ReturnType<typeof stateForArm>,
    ): string[] =>
      renderHomeTabs(container, state)
        .findAll(
          (node: ReactTestInstance) => node.type?.toString?.() === 'TabScreen',
        )
        .map((node) => node.props.name);

    const renderedTabBar = (
      root: ReactTestInstance,
    ): React.ReactElement<{ trailingAction?: string }> =>
      root
        .findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'TabNavigator',
        )[0]
        ?.props?.tabBar({
          state: { routes: [{ name: Routes.WALLET.HOME }], index: 0 },
          descriptors: {},
          navigation: {},
        });

    it.each(['searchFocused', 'tradeFocused'])(
      'pushes Rewards onto the root stack in %s, where it is no longer a tab',
      (arm) => {
        const state = stateForArm(arm);
        const container = renderWithProvider(<MainNavigator />, { state });

        expect(rootStackScreenNames(container)).toContain(Routes.REWARDS_VIEW);

        const tabs = homeTabNames(container, state);
        expect(tabs).toContain(Routes.SOCIAL.TAB);
        expect(tabs).not.toContain(Routes.REWARDS_VIEW);
        expect(tabs).not.toContain(Routes.MODAL.TRADE_WALLET_ACTIONS);
      },
    );

    it('keeps the root-stack fallback in control, where the nearer tab wins', () => {
      const state = stateForArm('control');
      const container = renderWithProvider(<MainNavigator />, { state });

      // Registered in both arms so the route always resolves. Control also has
      // the tab, and the tab navigator is nearer the caller, so it takes it.
      expect(rootStackScreenNames(container)).toContain(Routes.REWARDS_VIEW);

      const tabs = homeTabNames(container, state);
      expect(tabs).toContain(Routes.REWARDS_VIEW);
      expect(tabs).toContain(Routes.MODAL.TRADE_WALLET_ACTIONS);
      expect(tabs).not.toContain(Routes.SOCIAL.TAB);
    });

    it('lets the Social V1 treatment own the refreshed navigation from the header control arm', () => {
      mockSelectIsMoneyAccountVisible.mockReturnValue(true);
      const baseState = stateForArm('control', 'treatment');
      const state = {
        ...baseState,
        engine: {
          ...baseState.engine,
          backgroundState: {
            ...baseState.engine.backgroundState,
            RemoteFeatureFlagController: {
              ...baseState.engine.backgroundState.RemoteFeatureFlagController,
              remoteFeatureFlags: {
                ...baseState.engine.backgroundState.RemoteFeatureFlagController
                  .remoteFeatureFlags,
                aiSocialLeaderboardEnabled: {
                  enabled: false,
                  minimumVersion: '0.0.1',
                },
              },
            },
          },
        },
      };
      const container = renderWithProvider(<MainNavigator />, { state });

      const tabs = homeTabNames(container, state).filter(
        (tab) => tab !== Routes.BROWSER.HOME,
      );

      expect(tabs).toEqual([
        Routes.WALLET.HOME,
        Routes.TRENDING_VIEW,
        Routes.MONEY.ROOT,
        Routes.SOCIAL.TAB,
      ]);
      expect(rootStackScreenNames(container)).toContain(
        Routes.SOCIAL.ONBOARDING,
      );
      expect(
        renderedTabBar(renderHomeTabs(container, state)).props.trailingAction,
      ).toBe('trade');
    });

    it('keeps legacy Social users on the existing tab layout', () => {
      mockSelectIsMoneyAccountVisible.mockReturnValue(true);
      const state = stateForArm('tradeFocused', 'control');
      const container = renderWithProvider(<MainNavigator />, { state });

      expect(homeTabNames(container, state)).toEqual([
        Routes.WALLET.HOME,
        Routes.TRENDING_VIEW,
        Routes.BROWSER.HOME,
        Routes.MONEY.ROOT,
        Routes.SOCIAL.TAB,
      ]);
      expect(rootStackScreenNames(container)).not.toContain(Routes.SOCIAL.V1);
    });

    it.each([
      ['searchFocused', 'search'],
      ['tradeFocused', 'trade'],
    ])(
      'hands the %s arm trailing action to the floating bar',
      (arm, trailingAction) => {
        const state = stateForArm(arm);
        const container = renderWithProvider(<MainNavigator />, { state });

        expect(
          renderedTabBar(renderHomeTabs(container, state)).props.trailingAction,
        ).toBe(trailingAction);
      },
    );

    const stateForInterim = (headerNavBarVariant: string) => {
      const state = stateForArm(headerNavBarVariant);
      const { RemoteFeatureFlagController } = state.engine.backgroundState;
      return {
        ...state,
        engine: {
          ...state.engine,
          backgroundState: {
            ...state.engine.backgroundState,
            RemoteFeatureFlagController: {
              ...RemoteFeatureFlagController,
              remoteFeatureFlags: {
                ...RemoteFeatureFlagController.remoteFeatureFlags,
                homeInterimHeaderNavBar: {
                  enabled: true,
                  minimumVersion: '0.0.1',
                },
              },
            },
          },
        },
      };
    };

    it.each(['control', 'searchFocused'])(
      'keeps Rewards as a tab with no Social tab when the interim flag is on over %s',
      (arm) => {
        const state = stateForInterim(arm);
        const container = renderWithProvider(<MainNavigator />, { state });

        const tabs = homeTabNames(container, state);
        expect(tabs).toContain(Routes.REWARDS_VIEW);
        expect(tabs).not.toContain(Routes.SOCIAL.TAB);
        expect(tabs).not.toContain(Routes.MODAL.TRADE_WALLET_ACTIONS);
      },
    );

    it('hands the trade button to the floating bar when the interim flag is on', () => {
      const state = stateForInterim('control');
      const container = renderWithProvider(<MainNavigator />, { state });

      expect(
        renderedTabBar(renderHomeTabs(container, state)).props.trailingAction,
      ).toBe('trade');
    });

    const socialTabComponentName = (
      container: { root: ReactTestInstance },
      state: ReturnType<typeof stateForArm>,
    ): string | undefined =>
      renderHomeTabs(container, state).findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === 'TabScreen' &&
          node.props?.name === Routes.SOCIAL.TAB,
      )[0]?.props?.component?.displayName;

    it.each(['searchFocused', 'tradeFocused'])(
      'mounts Social V1 as the Social tab in %s when TSA-1122 is treatment',
      (arm) => {
        const state = stateForArm(arm, 'treatment');
        const container = renderWithProvider(<MainNavigator />, { state });

        const componentName = socialTabComponentName(container, state);

        expect(componentName).toBe('withSocialAccountGate(SocialV1View)');
      },
    );

    it.each(['searchFocused', 'tradeFocused'])(
      'mounts Social V0 as the Social tab in %s when TSA-1122 is control',
      (arm) => {
        const state = stateForArm(arm, 'control');
        const container = renderWithProvider(<MainNavigator />, { state });

        const componentName = socialTabComponentName(container, state);

        expect(componentName).toBe('withSocialAccountGate(SocialV0View)');
      },
    );
  });
  describe('Inner navigator component rendering', () => {
    const getScreenComponent = (
      root: ReactTestInstance,
      screenName: string,
      screenType = 'Screen',
    ): React.ComponentType<Record<string, unknown>> => {
      const nodes = root.findAll(
        (node: ReactTestInstance) =>
          node.type?.toString?.() === screenType &&
          node.props?.name === screenName,
      );
      const component = nodes[0]?.props?.component;
      if (!component) {
        throw new Error(
          `Screen "${screenName}" (type: ${screenType}) not found`,
        );
      }
      return component;
    };

    const renderInner = (
      Component: React.ComponentType<Record<string, unknown>>,
      props: Record<string, unknown> = {},
    ) =>
      renderWithProvider(
        <Component
          route={{ params: {} }}
          navigation={{ replaceParams: jest.fn() }}
          {...props}
        />,
        { state: initialRootState },
      );

    describe('MainNavigator top-level screens', () => {
      it('renders HomeTabs with tab navigation structure', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const HomeTabs = getScreenComponent(root, 'Home');
        const result = renderInner(HomeTabs);
        expect(result.toJSON()).toBeTruthy();
      });

      it('renders SettingsFlow navigator', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const Component = getScreenComponent(root, Routes.SETTINGS_VIEW);
        expect(renderInner(Component).toJSON()).toBeTruthy();
      });

      it('renders Webview navigator', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const Component = getScreenComponent(root, 'Webview');
        expect(renderInner(Component).toJSON()).toBeTruthy();
      });

      it('points the AddBookmarkView route straight at the screen', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        expect(getScreenComponent(root, 'AddBookmarkView')).toBe(AddBookmark);
      });

      it('points the OfflineModeView route straight at the screen', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        expect(getScreenComponent(root, 'OfflineModeView')).toBe(OfflineMode);
      });

      it('keeps the offline navbar options on the OfflineModeView route', () => {
        // The deleted wrapper applied these per-screen; losing them in the move
        // would draw a native header over the offline screen.
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });

        const screen = root.findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'Screen' &&
            node.props?.name === 'OfflineModeView',
        )[0];

        expect(screen?.props?.options).toBe(OfflineMode.navigationOptions);
      });

      it('renders NotificationsModeView navigator', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const Component = getScreenComponent(root, Routes.NOTIFICATIONS.VIEW);
        expect(renderInner(Component).toJSON()).toBeTruthy();
      });

      it('points the NftDetails route straight at the screen', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        expect(getScreenComponent(root, 'NftDetails')).toBe(NftDetails);
      });

      it('points the NftDetailsFullImage route straight at the screen', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        expect(getScreenComponent(root, 'NftDetailsFullImage')).toBe(
          NftDetailsFullImage,
        );
      });

      it('renders SetPasswordFlow navigator', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const Component = getScreenComponent(root, 'SetPasswordFlow');
        expect(renderInner(Component).toJSON()).toBeTruthy();
      });

      it('renders AssetStackFlow under the Asset route', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const Component = getScreenComponent(root, 'Asset');
        expect(renderInner(Component).toJSON()).toBeTruthy();
      });

      it('registers the RewardsNavigator under the root REWARDS_FLOW route', () => {
        // REWARDS_FLOW is a root-level stack screen distinct from the Rewards
        // tab (REWARDS_VIEW). RewardsNavigator is pushed onto the JS root stack
        // so its native-stack sub-pages animate independently of the tabs.
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });

        const rewardsFlowScreen = root.findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'Screen' &&
            node.props?.name === Routes.REWARDS_FLOW,
        )[0];

        expect(rewardsFlowScreen).toBeTruthy();
        expect(rewardsFlowScreen?.props?.component?.name).toBe(
          'RewardsNavigator',
        );
      });

      it('inherits the hidden header for the root REWARDS_FLOW route', () => {
        // The flow renders its own headers. MainNavigator already defaults
        // headerShown to false, so this screen does not need to repeat it.
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });

        const mainNavigator = root.findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'Navigator' &&
            node.props?.initialRouteName === 'Home',
        )[0];
        const rewardsFlowScreen = root.findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'Screen' &&
            node.props?.name === Routes.REWARDS_FLOW,
        )[0];

        expect(mainNavigator?.props?.screenOptions).toEqual(
          expect.objectContaining({ headerShown: false }),
        );
        expect(rewardsFlowScreen?.props?.options).toBeUndefined();
      });
    });

    describe('HomeTabs child tab screens', () => {
      let homeTabsRoot: ReactTestInstance;

      beforeEach(() => {
        // jest.clearAllMocks() keeps queued return values, so restore the
        // Money-off default each test rather than inheriting the last override.
        mockUseRewardsMoneyTabRouting.mockReturnValue({
          moneyEnabled: false,
          moneyReferralResolved: false,
          moneyPersona: undefined,
          navigatorKey: 'disabled',
        });
        const { root: mainRoot } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const HomeTabs = getScreenComponent(mainRoot, 'Home');
        const { root } = renderInner(HomeTabs);
        homeTabsRoot = root;
      });

      it('renders WalletTabModalFlow', () => {
        const Component = getScreenComponent(
          homeTabsRoot,
          Routes.WALLET.HOME,
          'TabScreen',
        );
        expect(renderInner(Component).toJSON()).toBeTruthy();
      });

      it('points the TrendingView tab straight at the Explore feed', () => {
        expect(
          getScreenComponent(homeTabsRoot, Routes.TRENDING_VIEW, 'TabScreen'),
        ).toBe(ExploreFeed);
      });

      it('renders BrowserFlow', () => {
        const Component = getScreenComponent(
          homeTabsRoot,
          Routes.BROWSER.HOME,
          'TabScreen',
        );
        const params = { newTabUrl: 'https://browser.example', timestamp: 1 };
        const replaceParams = jest.fn();
        const navigation = { replaceParams };
        const rendered = renderInner(Component, {
          route: { params },
          navigation,
        });
        const getAssetParams = () =>
          rendered.root.findAll(
            (node: ReactTestInstance) =>
              node.type?.toString?.() === 'Screen' &&
              node.props?.name === Routes.BROWSER.ASSET_VIEW,
          )[0].props.initialParams;

        expect(getAssetParams()).toBe(params);
        rendered.rerender(
          <Component
            route={{ params: replaceParams.mock.calls[0][0] }}
            navigation={navigation}
          />,
        );
        expect(getAssetParams()).toBe(params);
      });

      it('renders TransactionsHome', () => {
        const Component = getScreenComponent(
          homeTabsRoot,
          Routes.TRANSACTIONS_VIEW,
          'TabScreen',
        );
        expect(renderInner(Component).toJSON()).toBeTruthy();
      });

      it('renders RewardsHome', () => {
        const Component = getScreenComponent(
          homeTabsRoot,
          Routes.REWARDS_VIEW,
          'TabScreen',
        );
        expect(renderInner(Component).toJSON()).toBeTruthy();
      });

      it('gates the Rewards tab behind RewardsUpdateRequired when the client version is blocked', () => {
        // The version guard now lives in RewardsHome (above the
        // onboarding/dashboard branch), so version-blocked clients see the
        // update-required screen regardless of subscription status.
        const RewardsHome = getScreenComponent(
          homeTabsRoot,
          Routes.REWARDS_VIEW,
          'TabScreen',
        );
        const { getByTestId } = renderWithProvider(
          <RewardsHome route={{ params: {} }} />,
          {
            state: {
              ...initialRootState,
              rewards: {
                ...initialRootState.rewards,
                // Higher than the mocked device version (7.72.0) → blocked.
                versionGuardMinimumMobileVersion: '999.0.0',
              },
            },
          },
        );

        expect(getByTestId('rewards-update-required-container')).toBeTruthy();
      });

      it('fetches the candidate subscription id at the Rewards tab entry point', () => {
        // Regression: users who have not joined only mount RewardsHome, so the
        // candidate-subscription fetch must run here. Otherwise
        // candidateSubscriptionId stays 'pending' and the tab skeleton never
        // clears.
        mockUseCandidateSubscriptionId.mockClear();
        const RewardsHome = getScreenComponent(
          homeTabsRoot,
          Routes.REWARDS_VIEW,
          'TabScreen',
        );
        renderWithProvider(<RewardsHome route={{ params: {} }} />, {
          state: initialRootState,
        });

        expect(mockUseCandidateSubscriptionId).toHaveBeenCalled();
      });

      const renderRewardsHome = (
        subscriptionId: string | null,
        money: {
          moneyEnabled?: boolean;
          moneyReferralResolved?: boolean;
          moneyPersona?: MoneyDashboardPersona;
        } = {},
      ) => {
        mockUseRewardsMoneyTabRouting.mockReturnValue({
          moneyEnabled: money.moneyEnabled ?? false,
          moneyReferralResolved: money.moneyReferralResolved ?? false,
          moneyPersona: money.moneyPersona,
          navigatorKey: 'test',
        });
        const RewardsHome = getScreenComponent(
          homeTabsRoot,
          Routes.REWARDS_VIEW,
          'TabScreen',
        );
        const { root } = renderWithProvider(
          <RewardsHome route={{ params: {} }} />,
          {
            state: {
              ...initialRootState,
              rewards: {
                ...initialRootState.rewards,
                // A concrete (non-pending/error/retry) candidate id makes
                // selectRewardsSubscriptionId resolve to a subscription.
                candidateSubscriptionId: subscriptionId,
              },
            },
          },
        );
        return root;
      };

      const findRewardsHomeScreenNames = (
        subscriptionId: string | null,
        money?: {
          moneyEnabled?: boolean;
          moneyReferralResolved?: boolean;
          moneyPersona?: MoneyDashboardPersona;
        },
      ): string[] =>
        renderRewardsHome(subscriptionId, money)
          .findAll(
            (node: ReactTestInstance) =>
              node.type?.toString?.() === 'Screen' &&
              typeof node.props?.name === 'string',
          )
          .map((node) => node.props.name as string);

      const findRewardsHomeInitialRouteName = (
        subscriptionId: string | null,
        money?: {
          moneyEnabled?: boolean;
          moneyReferralResolved?: boolean;
          moneyPersona?: MoneyDashboardPersona;
        },
      ): string | undefined =>
        renderRewardsHome(subscriptionId, money).findAll(
          (node: ReactTestInstance) => node.type?.toString?.() === 'Navigator',
        )[0]?.props?.initialRouteName as string | undefined;

      it('registers the two Rewards homes in the tab stack', () => {
        const screenNames = findRewardsHomeScreenNames('test-subscription-id');

        expect(screenNames).toEqual([
          Routes.REWARDS_DASHBOARD,
          Routes.REWARDS_MONEY_DASHBOARD,
        ]);
      });

      it('registers the same homes when the user has no subscription', () => {
        const screenNames = findRewardsHomeScreenNames(null);

        expect(screenNames).toEqual([
          Routes.REWARDS_DASHBOARD,
          Routes.REWARDS_MONEY_DASHBOARD,
        ]);
      });

      it('opens the points dashboard when Money is off and the user has not joined', () => {
        expect(findRewardsHomeInitialRouteName(null)).toBe(
          Routes.REWARDS_DASHBOARD,
        );
      });

      it('does not register rewards modal screens in the Rewards tab stack', () => {
        // Modal sheets live on the root MainNavigator so they are reachable from
        // both the Rewards tab and REWARDS_FLOW without switching tabs.
        const screenNames = findRewardsHomeScreenNames('test-subscription-id');

        expect(screenNames).not.toContain(
          Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
        );
        expect(screenNames).not.toContain(
          Routes.MODAL.REWARDS_MONEY_CLAIMS_PAUSED_MODAL,
        );
        expect(screenNames).not.toContain(
          Routes.MODAL.REWARDS_CLAIM_BOTTOM_SHEET_MODAL,
        );
        expect(screenNames).not.toContain(
          Routes.MODAL.REWARDS_OPTIN_ACCOUNT_GROUP_MODAL,
        );
        expect(screenNames).not.toContain(
          Routes.MODAL.REWARDS_END_OF_SEASON_CLAIM_BOTTOM_SHEET,
        );
        expect(screenNames).not.toContain(Routes.MODAL.REWARDS_SELECT_SHEET);
        expect(screenNames).not.toContain(
          Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        );
      });

      describe('Rewards Money routing', () => {
        it('registers the Money dashboard alongside the points dashboard', () => {
          const screenNames = findRewardsHomeScreenNames(null, {
            moneyEnabled: true,
            moneyReferralResolved: true,
            moneyPersona: 'plain',
          });

          expect(screenNames).toEqual([
            Routes.REWARDS_DASHBOARD,
            Routes.REWARDS_MONEY_DASHBOARD,
          ]);
        });

        it.each<MoneyDashboardPersona>(['referrer', 'referee'])(
          'opens the Money dashboard for %s',
          (moneyPersona) => {
            expect(
              findRewardsHomeInitialRouteName(null, {
                moneyEnabled: true,
                moneyReferralResolved: true,
                moneyPersona,
              }),
            ).toBe(Routes.REWARDS_MONEY_DASHBOARD);
          },
        );

        it('opens the points dashboard for a plain user with a subscription', () => {
          expect(
            findRewardsHomeInitialRouteName('test-subscription-id', {
              moneyEnabled: true,
              moneyReferralResolved: true,
              moneyPersona: 'plain',
            }),
          ).toBe(Routes.REWARDS_DASHBOARD);
        });

        it('opens the points dashboard for a plain user without a subscription', () => {
          expect(
            findRewardsHomeInitialRouteName(null, {
              moneyEnabled: true,
              moneyReferralResolved: true,
              moneyPersona: 'plain',
            }),
          ).toBe(Routes.REWARDS_DASHBOARD);
        });

        it('opens the points dashboard when the referral fetch resolved with no persona', () => {
          expect(
            findRewardsHomeInitialRouteName(null, {
              moneyEnabled: true,
              moneyReferralResolved: true,
              moneyPersona: undefined,
            }),
          ).toBe(Routes.REWARDS_DASHBOARD);
        });

        it('keeps the points path when Money is disabled', () => {
          expect(
            findRewardsHomeInitialRouteName('test-subscription-id', {
              moneyEnabled: false,
              moneyReferralResolved: false,
              moneyPersona: 'referrer',
            }),
          ).toBe(Routes.REWARDS_DASHBOARD);
        });

        it('mounts no home screen while the Money persona is unresolved', () => {
          // Neither home may become active before the persona settles, or the
          // tab flashes the wrong home and swaps under the user.
          const screenNames = findRewardsHomeScreenNames(null, {
            moneyEnabled: true,
            moneyReferralResolved: false,
          });

          expect(screenNames).toEqual([]);
        });

        it('shows the Rewards tab skeleton while the Money persona is unresolved', () => {
          const root = renderRewardsHome(null, {
            moneyEnabled: true,
            moneyReferralResolved: false,
          });

          expect(
            root.findAll(
              (node: ReactTestInstance) =>
                node.props?.testID === REWARDS_TAB_SKELETON_TEST_IDS.CONTAINER,
            ),
          ).not.toHaveLength(0);
        });

        it('remounts the nested stack when a plain user becomes a referee', () => {
          const RewardsHome = getScreenComponent(
            homeTabsRoot,
            Routes.REWARDS_VIEW,
            'TabScreen',
          );
          mockUseRewardsMoneyTabRouting.mockReturnValue({
            moneyEnabled: true,
            moneyReferralResolved: true,
            moneyPersona: 'plain',
            navigatorKey: 'profile-a:rewards',
          });
          const rendered = renderWithProvider(
            <RewardsHome route={{ params: {} }} />,
            {
              state: {
                ...initialRootState,
                rewards: {
                  ...initialRootState.rewards,
                  candidateSubscriptionId: null,
                },
              },
            },
          );
          const pointsNavigator = rendered.UNSAFE_root.findAll(
            (node: ReactTestInstance) =>
              node.type?.toString?.() === 'Navigator',
          )[0];

          mockUseRewardsMoneyTabRouting.mockReturnValue({
            moneyEnabled: true,
            moneyReferralResolved: true,
            moneyPersona: 'referee',
            navigatorKey: 'profile-a:rewards-money',
          });
          rendered.rerender(<RewardsHome route={{ params: {} }} />);
          const moneyNavigator = rendered.UNSAFE_root.findAll(
            (node: ReactTestInstance) =>
              node.type?.toString?.() === 'Navigator',
          )[0];

          expect(moneyNavigator).not.toBe(pointsNavigator);
          expect(moneyNavigator.props.initialRouteName).toBe(
            Routes.REWARDS_MONEY_DASHBOARD,
          );
        });
      });
    });

    describe('Root rewards modal screens', () => {
      const findRootScreenNames = (): string[] => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });

        return root
          .findAll(
            (node: ReactTestInstance) =>
              node.type?.toString?.() === 'Screen' &&
              typeof node.props?.name === 'string',
          )
          .map((node) => node.props.name as string);
      };

      it('registers rewards modal screens on the root navigator', () => {
        const screenNames = findRootScreenNames();

        expect(screenNames).toEqual(
          expect.arrayContaining([
            Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
            Routes.MODAL.REWARDS_MONEY_CLAIMS_PAUSED_MODAL,
            Routes.MODAL.REWARDS_CLAIM_BOTTOM_SHEET_MODAL,
            Routes.MODAL.REWARDS_OPTIN_ACCOUNT_GROUP_MODAL,
            Routes.MODAL.REWARDS_END_OF_SEASON_CLAIM_BOTTOM_SHEET,
            Routes.MODAL.REWARDS_SELECT_SHEET,
            Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
          ]),
        );
      });

      it('shares overlay options on one Group for the rewards sheets', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const screenNamesIn = (group?: ReactTestInstance): string[] =>
          (group?.children ?? [])
            .filter(
              (child): child is ReactTestInstance =>
                typeof child === 'object' &&
                'props' in child &&
                typeof child.props?.name === 'string',
            )
            .map((child) => child.props.name as string);
        // Look the Group up by a route it owns rather than by position, so
        // adding another Group to MainNavigator does not repoint this test.
        const group = root
          .findAll(
            (node: ReactTestInstance) => node.type?.toString?.() === 'Group',
          )
          .find((candidate) =>
            screenNamesIn(candidate).includes(
              Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
            ),
          );

        expect(group?.props?.screenOptions).toEqual(
          transparentModalStackOptions,
        );
        expect(screenNamesIn(group)).toEqual([
          Routes.MODAL.REWARDS_INFO_SHEET_MODAL,
          Routes.MODAL.REWARDS_MONEY_CLAIMS_PAUSED_MODAL,
          Routes.MODAL.REWARDS_CLAIM_BOTTOM_SHEET_MODAL,
          Routes.MODAL.REWARDS_OPTIN_ACCOUNT_GROUP_MODAL,
          Routes.MODAL.REWARDS_END_OF_SEASON_CLAIM_BOTTOM_SHEET,
          Routes.MODAL.REWARDS_SELECT_SHEET,
          Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
          Routes.MODAL.REWARDS_TAX_QUESTION_SHEET,
          Routes.MODAL.REWARDS_TAX_OPEN_FORM_SHEET,
          Routes.MODAL.REWARDS_TAX_CONTACT_SHEET,
        ]);
      });

      it('presents the Money invite sheet with the shared rewards modal options', () => {
        // The invite sheet opens from the Rewards tab, REWARDS_FLOW and
        // non-tab callers, so it must be a root modal presented exactly like
        // the other rewards sheets: transparent, with no stack animation so
        // only the BottomSheet slides.
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const group = root.findAll(
          (node: ReactTestInstance) => node.type?.toString?.() === 'Group',
        )[0];
        const inviteScreen = (group?.children ?? []).find(
          (child): child is ReactTestInstance =>
            typeof child === 'object' &&
            'props' in child &&
            child.props?.name === Routes.MODAL.REWARDS_MONEY_INVITE_SHEET,
        );

        expect(inviteScreen).toBeDefined();
        expect(inviteScreen?.props?.component).toBe(AcceptInviteSheet);
        expect(group?.props?.screenOptions).toEqual(
          transparentModalStackOptions,
        );
      });

      it('registers the Money referral-accepted splash with a fade transition', () => {
        const { root } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const splashScreen = root
          .findAll(
            (node: ReactTestInstance) =>
              typeof node?.props?.name === 'string' &&
              node.props.name ===
                Routes.REWARDS_MONEY_REFERRAL_ACCEPTED_SPLASH_VIEW,
          )
          .at(0);

        expect(splashScreen?.props?.component).toBe(
          RewardsMoneyReferralAcceptedSplashView,
        );
        expect(splashScreen?.props?.options).toEqual({
          headerShown: false,
          ...fadeNativeOptions,
        });
      });
    });

    describe('Nested navigator components', () => {
      it('renders WalletView inside WalletTabStackFlow', () => {
        const { root: mainRoot } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const HomeTabs = getScreenComponent(mainRoot, 'Home');
        const { root: homeRoot } = renderInner(HomeTabs);
        const WalletTabStackFlow = getScreenComponent(
          homeRoot,
          Routes.WALLET.HOME,
          'TabScreen',
        );
        const { root: walletStackRoot } = renderInner(WalletTabStackFlow);

        // WalletTabStackFlow now directly contains WalletView (Wallet component)
        // instead of a nested modal navigator. Verify the screen exists without
        // rendering Wallet itself (which has many unmocked dependencies).
        const WalletView = getScreenComponent(walletStackRoot, 'WalletView');
        expect(WalletView).toBeTruthy();
      });

      it('keeps RevealPrivateCredential off WalletTabStackFlow and SettingsFlow', () => {
        const { root: mainRoot } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const HomeTabs = getScreenComponent(mainRoot, 'Home');
        const { root: homeRoot } = renderInner(HomeTabs);
        const WalletTabStackFlow = getScreenComponent(
          homeRoot,
          Routes.WALLET.HOME,
          'TabScreen',
        );
        const { root: walletStackRoot } = renderInner(WalletTabStackFlow);
        const SettingsFlow = getScreenComponent(mainRoot, Routes.SETTINGS_VIEW);
        const { root: settingsRoot } = renderInner(SettingsFlow);

        const screenNames = (root: ReactTestInstance) =>
          root
            .findAll(
              (node: ReactTestInstance) =>
                node.type?.toString?.() === 'Screen' &&
                typeof node.props?.name === 'string',
            )
            .map((node) => node.props.name as string);

        expect(screenNames(walletStackRoot)).not.toContain(
          Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL,
        );
        expect(screenNames(settingsRoot)).not.toContain(
          Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL,
        );
      });

      it('registers the asset detail screens directly under the Asset route', () => {
        const { root: mainRoot } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        // AssetStackFlow sits on the Asset route itself. There is no
        // intermediate AssetStackFlow route to hop through.
        const AssetStackFlow = getScreenComponent(mainRoot, 'Asset');
        const { root: assetStackRoot } = renderInner(AssetStackFlow);

        expect(getScreenComponent(assetStackRoot, 'Asset')).toBeTruthy();
        expect(
          getScreenComponent(assetStackRoot, Routes.SECURITY_TRUST),
        ).toBeTruthy();
        expect(
          getScreenComponent(assetStackRoot, Routes.CONTRACT_SECURITY),
        ).toBeTruthy();
      });

      it('renders SnapsSettingsStack inside SettingsFlow', () => {
        const { root: mainRoot } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const SettingsFlow = getScreenComponent(mainRoot, Routes.SETTINGS_VIEW);
        const { root: settingsRoot } = renderInner(SettingsFlow);

        const SnapsSettingsStack = getScreenComponent(
          settingsRoot,
          Routes.SNAPS.SNAPS_SETTINGS_LIST,
        );
        expect(renderInner(SnapsSettingsStack).toJSON()).toBeTruthy();
      });
    });

    describe('Money account conditional rendering', () => {
      const getHomeTabsScreenNames = (): string[] => {
        const { root: mainRoot } = renderWithProvider(<MainNavigator />, {
          state: initialRootState,
        });
        const homeScreen = mainRoot.findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'Screen' && node.props?.name === 'Home',
        )[0];
        const HomeTabs = homeScreen?.props?.component as React.ComponentType<
          Record<string, unknown>
        >;
        const { root: homeRoot } = renderWithProvider(
          <HomeTabs route={{ params: {} }} />,
          { state: initialRootState },
        );
        const tabNavigatorNode = homeRoot.findAll(
          (node: ReactTestInstance) =>
            node.type?.toString?.() === 'TabNavigator',
        )[0];
        return (tabNavigatorNode?.children ?? [])
          .filter(
            (child): child is ReactTestInstance =>
              typeof child === 'object' &&
              'props' in child &&
              typeof child.props?.name === 'string',
          )
          .map((child) => child.props.name as string);
      };

      it('includes Money route when account is visible', () => {
        mockSelectIsMoneyAccountVisible.mockReturnValue(true);

        const tabScreenNames = getHomeTabsScreenNames();

        expect(tabScreenNames).toContain(Routes.MONEY.ROOT);
      });

      it('excludes Money route when account is not visible', () => {
        mockSelectIsMoneyAccountVisible.mockReturnValue(false);

        const tabScreenNames = getHomeTabsScreenNames();

        expect(tabScreenNames).not.toContain(Routes.MONEY.ROOT);
      });

      it('gives the Money slot to Activity in regions without Money', () => {
        mockSelectIsMoneyAccountVisible.mockReturnValue(false);

        const tabScreenNames = getHomeTabsScreenNames();

        expect(tabScreenNames).toContain(Routes.TRANSACTIONS_VIEW);
      });

      it('keeps Activity out of the tab set when Money is available', () => {
        mockSelectIsMoneyAccountVisible.mockReturnValue(true);

        const tabScreenNames = getHomeTabsScreenNames();

        expect(tabScreenNames).not.toContain(Routes.TRANSACTIONS_VIEW);
      });
    });
  });
});
