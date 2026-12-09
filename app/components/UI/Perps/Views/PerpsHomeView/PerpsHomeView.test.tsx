import React from 'react';
import {
  act,
  render,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import PerpsHomeView from './PerpsHomeView';
import PerpsCompetitionBanner from '../../components/PerpsCompetitionBanner';
import PerpsMarketBalanceActions from '../../components/PerpsMarketBalanceActions';
import { FLOATING_HEADER_FADE_TEST_ID } from '../../../../../component-library/components-temp/HeaderGlass';
import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  PerpsMode,
} from '@metamask/perps-controller';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import {
  FIXED_BOTTOM_CONTAINER_BASE_HEIGHT,
  FIXED_BOTTOM_CONTAINER_PADDING,
} from '../../constants/perpsUIConfig';
import {
  selectPerpsFeedbackEnabledFlag,
  selectPerpsProductsEnabledFlag,
  selectPerpsTopMoversEnabledFlag,
  selectPerpsRecentlyAddedEnabledFlag,
  selectPerpsWatchlistEnabledFlag,
  selectPerpsProModeEnabledFlag,
  selectPerpsServiceInterruptionBannerEnabledFlag,
} from '../../selectors/featureFlags';
import { selectIsFirstTimePerpsUser } from '../../selectors/perpsController';
import { usePerpsCategories } from '../../hooks/usePerpsCategories';
import { useHasNewMarkets } from '../../hooks/useHasNewMarkets';
import { selectWhatsHappeningEnabled } from '../../../../../selectors/featureFlagController/whatsHappening';
import { mockTheme } from '../../../../../util/theme';
import { createActiveABTestAssignment } from '../../../../../util/analytics/activeABTestAssignments';
import {
  PerpsHomeViewSelectorsIDs,
  PerpsModeToggleSelectorsIDs,
} from '../../Perps.testIds';
import {
  createPerpsCrossMarginSummaryMock,
  defaultPerpsPositionMock,
} from '../../__mocks__/perpsHooksMocks';
import {
  HOME_SCREEN_CONFIG,
  SUPPORT_CONFIG,
} from '../../constants/perpsConfig';
import Routes from '../../../../../constants/navigation/Routes';

// Mock react-native-reanimated
jest.mock('react-native-reanimated', () => {
  const Reanimated = jest.requireActual('react-native-reanimated/mock');
  const mockUseAnimatedScrollHandler = jest.fn(
    (handlers: { onScroll: (event: unknown) => void }) => handlers.onScroll,
  );
  Reanimated.default.ScrollView = jest.requireActual('react-native').ScrollView;
  Reanimated.useAnimatedScrollHandler = mockUseAnimatedScrollHandler;
  return Reanimated;
});

jest.mock('react-native-worklets', () => ({
  scheduleOnRN: jest.fn(
    (callback: (...args: number[]) => void, ...args: number[]) =>
      callback(...args),
  ),
}));

// Mock navigation
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockReset = jest.fn();
let mockRouteParams: Record<string, unknown> = {
  source: 'main_action_button',
};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    canGoBack: mockCanGoBack,
    reset: mockReset,
  }),
  useRoute: () => ({
    params: mockRouteParams,
  }),
  useFocusEffect: (callback: () => void) => {
    // Call the callback immediately in tests
    callback();
  },
}));

const mockPerpsModeToggle = jest.fn();
let mockPerpsModeValue = PerpsMode.Lite;

// Stub the reusable Lite/Pro toggle so this view test focuses on header wiring
// (its analytics/design-system internals are covered by its own unit tests).
jest.mock('../../components/PerpsModeToggle', () => {
  const ReactActual = jest.requireActual('react');
  const { TouchableOpacity } = jest.requireActual('react-native');
  const { PerpsModeToggleSelectorsIDs: SelectorsIDs } = jest.requireActual(
    '../../Perps.testIds',
  );
  return {
    __esModule: true,
    default: ({
      onChange,
      variant,
      enableHaptics,
    }: {
      onChange?: (mode: string) => void;
      variant?: string;
      enableHaptics?: boolean;
    }) => {
      mockPerpsModeToggle({ variant, enableHaptics });
      return ReactActual.createElement(TouchableOpacity, {
        testID: SelectorsIDs.CONTAINER,
        // Simulate the user switching to Pro from the stubbed toggle.
        onPress: () => onChange?.('pro'),
      });
    },
    PerpsMode: { Lite: 'lite', Pro: 'pro' },
  };
});

const mockIsGlassSurfaceEnabled = jest.fn(() => false);
jest.mock('../../../../hooks/useIsGlassSurfaceEnabled', () => ({
  useIsGlassSurfaceEnabled: () => mockIsGlassSurfaceEnabled(),
}));

// Mock Redux - default feedback disabled
const mockUseSelector = jest.fn<unknown, [unknown]>(() => false);
// Individual tests replace mockUseSelector wholesale with boolean-returning
// implementations, so selectors that must yield a collection are answered here
// rather than in each override.
const mockRewardsCampaigns: unknown[] = [];
jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => {
    const { selectCampaigns } = jest.requireActual(
      '../../../../../reducers/rewards/selectors',
    );
    return selector === selectCampaigns
      ? mockRewardsCampaigns
      : mockUseSelector(selector);
  },
  useDispatch: () => jest.fn(),
}));

// Mock components to prevent complex module initialization chains
jest.mock(
  '../../components/PerpsMarketTypeSection',
  () => 'PerpsMarketTypeSection',
);
jest.mock(
  '../../components/PerpsWatchlistMarkets/PerpsWatchlistMarkets',
  () => 'PerpsWatchlistMarkets',
);
jest.mock(
  '../../components/PerpsRecentActivityList/PerpsRecentActivityList',
  () => 'PerpsRecentActivityList',
);
jest.mock(
  '../../components/PerpsTopMoversSection',
  () => 'PerpsTopMoversSection',
);
jest.mock(
  '../../components/PerpsSocialFeedSection',
  () => 'PerpsSocialFeedSection',
);

// Mock hooks (consolidated to avoid conflicts)
const mockNavigateBack = jest.fn();
const mockNavigateToWallet = jest.fn();
const mockNavigateToMarketList = jest.fn();
const mockNavigateToMarketDetails = jest.fn();
const mockHandleAddFunds = jest.fn();
const mockHandleWithdraw = jest.fn();
const mockCloseEligibilityModal = jest.fn();
const mockSetPerpsMode = jest.fn();
const mockUsePerpsHomeSectionTracking = jest.fn();
jest.mock('../../hooks', () => ({
  useBottomSafeAreaInset: jest.fn(() => 0),
  usePerpsHomeData: jest.fn(),
  usePerpsMeasurement: jest.fn(),
  usePerpsNavigation: jest.fn(() => ({
    navigateTo: jest.fn(),
    navigateToMarketDetails: mockNavigateToMarketDetails,
    navigateToMarketList: mockNavigateToMarketList,
    navigateToWallet: mockNavigateToWallet,
    navigateBack: mockNavigateBack,
    goBack: jest.fn(),
  })),
  usePerpsHomeActions: jest.fn(() => ({
    handleAddFunds: mockHandleAddFunds,
    handleWithdraw: mockHandleWithdraw,
    isEligibilityModalVisible: false,
    closeEligibilityModal: mockCloseEligibilityModal,
    isEligible: true,
    isProcessing: false,
    error: null,
  })),
  usePerpsHomeSectionTracking: () => mockUsePerpsHomeSectionTracking(),
  usePerpsMode: jest.fn(() => ({
    mode: mockPerpsModeValue,
    setMode: mockSetPerpsMode,
  })),
}));

const mockHasCompletedPerpsModeSelection = jest.fn(() =>
  Promise.resolve(false),
);
jest.mock('../../utils/perpsModeSelectionStorage', () => ({
  hasCompletedPerpsModeSelection: () => mockHasCompletedPerpsModeSelection(),
}));

// Mock direct import of usePerpsCategories (used for sections_displayed gating)
jest.mock('../../hooks/usePerpsCategories', () => ({
  usePerpsCategories: jest.fn(() => []),
}));

// Mock direct import of useHasNewMarkets (used for sections_displayed gating,
// mirroring PerpsProducts' own visibility check).
jest.mock('../../hooks/useHasNewMarkets', () => ({
  useHasNewMarkets: jest.fn(() => false),
}));

jest.mock('../../hooks/usePerpsTopMovers', () => ({
  usePerpsTopMovers: jest.fn(() => ({
    data: [],
    isLoading: false,
  })),
  isPerpsTopMoversSectionVisible: jest.requireActual(
    '../../hooks/usePerpsTopMovers',
  ).isPerpsTopMoversSectionVisible,
}));

const mockUsePerpsTopMovers = jest.requireMock('../../hooks/usePerpsTopMovers')
  .usePerpsTopMovers as jest.Mock;

jest.mock('../../hooks/usePerpsSocialEnabled', () => ({
  usePerpsSocialEnabled: jest.fn(() => false),
}));

const mockUsePerpsSocialEnabled = jest.requireMock(
  '../../hooks/usePerpsSocialEnabled',
).usePerpsSocialEnabled as jest.Mock;

// Mock direct import of usePerpsHomeActions (component imports it directly now)
jest.mock('../../hooks/usePerpsHomeActions', () => ({
  usePerpsHomeActions: jest.fn(() => ({
    handleAddFunds: mockHandleAddFunds,
    handleWithdraw: mockHandleWithdraw,
    isEligibilityModalVisible: false,
    closeEligibilityModal: mockCloseEligibilityModal,
    isEligible: true,
    isProcessing: false,
    error: null,
  })),
}));

jest.mock('../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: jest.fn(() => ({
    track: jest.fn(),
  })),
}));

const mockUsePerpsOutreachCampaign = jest.fn(
  (): {
    campaign: {
      id: string;
      title: string;
      body: string;
      imageUrl: string;
    } | null;
    dismiss: () => void;
  } => ({
    campaign: null,
    dismiss: jest.fn(),
  }),
);
jest.mock('../../hooks/usePerpsOutreachCampaign', () => ({
  usePerpsOutreachCampaign: () => mockUsePerpsOutreachCampaign(),
}));

jest.mock('../../hooks/usePerpsNetworkManagement', () => ({
  usePerpsNetworkManagement: jest.fn(() => ({
    ensureArbitrumNetworkExists: jest.fn().mockResolvedValue(undefined),
    enableArbitrumNetwork: jest.fn(),
    getArbitrumChainId: jest.fn(),
    currentNetwork: 'mainnet',
  })),
}));

jest.mock('../../hooks/stream', () => ({
  usePerpsLiveAccount: jest.fn(() => ({
    account: {
      totalBalance: '0',
      spendableBalance: '0',
      withdrawableBalance: '0',
      unrealizedPnl: '0',
      returnOnEquity: '0',
    },
    isInitialLoading: false,
  })),
  usePerpsLivePositions: jest.fn(() => ({
    positions: [],
  })),
}));

jest.mock('../../hooks/usePerpsProvider', () => ({
  usePerpsProvider: jest.fn(() => ({
    isMultiProviderEnabled: false,
  })),
}));

const mockUsePerpsCrossMarginSummary = jest.fn(() =>
  createPerpsCrossMarginSummaryMock(),
);
jest.mock('../../hooks/usePerpsCrossMarginSummary', () => ({
  usePerpsCrossMarginSummary: () => mockUsePerpsCrossMarginSummary(),
}));

jest.mock('../../components/PerpsBalanceBottomSheet', () => {
  const { View } = jest.requireActual('react-native');
  return ({ isVisible }: { isVisible: boolean }) =>
    isVisible ? <View testID="mock-perps-balance-bottom-sheet" /> : null;
});

// Use real BigNumber library - mocking it causes issues with module initialization

const mockOpenSupportWithConsent = jest.fn();
jest.mock('../../../../hooks/useSupportConsent', () => ({
  useSupportConsent: () => ({
    openSupportWithConsent: mockOpenSupportWithConsent,
  }),
}));

jest.mock('../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: jest.fn(),
    createEventBuilder: jest.fn(() => ({
      addProperties: jest.fn((props: Record<string, unknown>) => ({
        build: jest.fn(() => props),
      })),
      build: jest.fn(() => ({})),
    })),
  }),
}));

// Mock design system
jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (className: string) => ({ testID: className }),
  }),
  Theme: { Light: 'light', Dark: 'dark' },
  ThemeProvider: ({ children }: { children: React.ReactNode }) => children,
}));

// Mock design system - needed because real module requires tailwind setup
jest.mock('@metamask/design-system-react-native', () => {
  const { TouchableOpacity } = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  return {
    ...jest.requireActual('@metamask/design-system-react-native'),
    ButtonIcon: ({
      testID,
      onPress,
    }: {
      testID?: string;
      onPress?: () => void;
    }) => ReactActual.createElement(TouchableOpacity, { testID, onPress }),
    Box: 'Box',
  };
});

// Mock stylesheet
jest.mock('./PerpsHomeView.styles', () => ({}));

// Mock styles hook
jest.mock('../../../../../component-library/hooks', () => ({
  useStyles: () => ({
    styles: {
      container: {},
      header: {},
      headerTitle: {},
      searchButton: {},
      searchContainer: {},
      scrollView: {},
      scrollViewContent: {},
      section: {},
      sectionHeader: {},
      sectionContent: {},
      actionButtonsContainer: {},
      actionButton: {},
      actionButtonContent: {},
      actionButtonTextContainer: {},
      bottomSpacer: {},
      tabBarContainer: {},
    },
    theme: mockTheme,
  }),
}));

// Mock i18n
jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

// Use actual constants - don't mock perpsConfig

jest.mock('../../../../../util/trace', () => ({
  TraceName: {
    PerpsMarketListView: 'PerpsMarketListView',
  },
}));

jest.mock('@metamask/perps-controller', () => ({
  ...jest.requireActual('@metamask/perps-controller'),
  DECIMAL_PRECISION_CONFIG: {
    MaxPriceDecimals: 6,
    MaxSignificantFigures: 5,
    FallbackSizeDecimals: 6,
  },
  PERPS_CONSTANTS: {
    FeatureFlagKey: 'perpsEnabled',
    FeatureName: 'perps',
    PerpsBalanceTokenDescription: 'perps-balance',
    PerpsBalanceTokenSymbol: 'USD',
  },
}));

jest.mock('../../components/PerpsHomeSection', () => {
  const { View, TouchableOpacity, Text } = jest.requireActual('react-native');

  interface MockPerpsHomeSectionProps {
    title?: string;
    children?: React.ReactNode;
    isEmpty?: boolean;
    isLoading?: boolean;
    showWhenEmpty?: boolean;
    onActionPress?: () => void;
    renderSkeleton?: () => React.ReactNode;
  }

  return function MockPerpsHomeSection({
    title,
    children,
    isEmpty,
    isLoading,
    showWhenEmpty,
    onActionPress,
    renderSkeleton,
  }: MockPerpsHomeSectionProps) {
    if (isLoading && renderSkeleton) {
      return <View>{renderSkeleton()}</View>;
    }
    if (isEmpty && !showWhenEmpty) return null;
    return (
      <View>
        {onActionPress ? (
          <TouchableOpacity
            onPress={onActionPress}
            testID="section-header-button"
          >
            {title && <Text>{title}</Text>}
          </TouchableOpacity>
        ) : (
          title && <Text>{title}</Text>
        )}
        {children}
      </View>
    );
  };
});
jest.mock(
  '../../components/PerpsMarketBalanceActions',
  () => 'PerpsMarketBalanceActions',
);
jest.mock('../../components/PerpsProducts', () => 'PerpsProducts');
jest.mock('../../components/PerpsExploreSection', () => 'PerpsExploreSection');
jest.mock('../../hooks/usePerpsHomeExploreAbTest', () => ({
  usePerpsHomeExploreAbTest: jest.fn(() => ({
    showExploreTable: false,
    variantName: 'control',
    isActive: false,
  })),
}));
jest.mock('../PerpsCloseAllPositionsView/PerpsCloseAllPositionsView', () => {
  const { View } = jest.requireActual('react-native');
  return function PerpsCloseAllPositionsView() {
    return <View testID="perps-close-all-positions-view" />;
  };
});
jest.mock('../PerpsCancelAllOrdersView/PerpsCancelAllOrdersView', () => {
  const { View } = jest.requireActual('react-native');
  return function PerpsCancelAllOrdersView() {
    return <View testID="perps-cancel-all-orders-view" />;
  };
});
jest.mock(
  '../../../../../component-library/components/Form/TextFieldSearch',
  () => {
    const { TextInput } = jest.requireActual('react-native');

    interface MockTextFieldSearchProps {
      testID?: string;
      value?: string;
      onChangeText?: (text: string) => void;
      placeholder?: string;
    }

    return function MockTextFieldSearch({
      testID,
      value,
      onChangeText,
      placeholder,
    }: MockTextFieldSearchProps) {
      return (
        <TextInput
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
        />
      );
    };
  },
);
jest.mock('../../components/PerpsCard', () => 'PerpsCard');
jest.mock('../../components/PerpsRowSkeleton', () => 'PerpsRowSkeleton');

const mockGetHardwareTier = jest.fn<'LOW' | 'MID' | 'HIGH' | null, []>(
  () => null,
);
jest.mock('../../../../../util/deviceCapability', () => ({
  ...jest.requireActual('../../../../../util/deviceCapability'),
  getHardwareTier: () => mockGetHardwareTier(),
}));

const mockUseNetworkTier = jest.fn<'NONE' | 'LOW' | 'MID' | 'HIGH' | null, []>(
  () => null,
);
jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockUseNetworkTier(),
}));
jest.mock('../../components/PerpsMoreSection', () => {
  const { View, TouchableOpacity, Text } = jest.requireActual('react-native');

  return {
    __esModule: true,
    default: function MockPerpsMoreSection({
      items,
      testID,
    }: {
      items: { label: string; onPress: () => void; testID?: string }[];
      testID?: string;
    }) {
      return (
        <View testID={testID ?? 'perps-more-section'}>
          <Text>More</Text>
          {items.map(
            (
              item: { label: string; onPress: () => void; testID?: string },
              index: number,
            ) => (
              <TouchableOpacity
                key={index}
                testID={item.testID}
                onPress={item.onPress}
              >
                <Text>{item.label}</Text>
              </TouchableOpacity>
            ),
          )}
        </View>
      );
    },
  };
});
jest.mock(
  '../../components/PerpsWatchlistMarkets/PerpsWatchlistMarkets',
  () => 'PerpsWatchlistMarkets',
);
jest.mock(
  '../../components/PerpsRecentActivityList/PerpsRecentActivityList',
  () => 'PerpsRecentActivityList',
);
jest.mock('../../../../UI/WhatsHappening', () => {
  const { View } = jest.requireActual('react-native');
  return function MockWhatsHappeningSection() {
    return <View testID="whats-happening-section" />;
  };
});
jest.mock('../../../../UI/WhatsHappening/hooks', () => {
  const actual = jest.requireActual('../../../../UI/WhatsHappening/hooks');
  return {
    ...actual,
    useWhatsHappening: jest.fn(() => ({
      items: [],
      isLoading: true,
      error: null,
      refresh: jest.fn(),
    })),
  };
});
jest.mock(
  '../../../../../selectors/featureFlagController/whatsHappening',
  () => ({
    selectWhatsHappeningEnabled: jest.fn(),
  }),
);
jest.mock('../../../../../component-library/components/Icons/Icon', () => ({
  __esModule: true,
  default: 'Icon',
  IconName: {
    ArrowLeft: 'ArrowLeft',
    Search: 'Search',
    Close: 'Close',
    Arrow2Right: 'Arrow2Right',
    Home: 'Home',
    Explore: 'Explore',
    SwapVertical: 'SwapVertical',
    Activity: 'Activity',
    Setting: 'Setting',
    MetamaskFoxOutline: 'MetamaskFoxOutline',
  },
  IconSize: {
    Lg: 'Lg',
    Md: 'Md',
  },
  IconColor: {
    Default: 'Default',
  },
}));
jest.mock(
  '../../../../../component-library/components/Buttons/ButtonIcon',
  () => ({
    __esModule: true,
    default: 'ButtonIcon',
    ButtonIconSizes: {
      Md: 'Md',
    },
  }),
);
jest.mock(
  '../../../../../component-library/components/Navigation/TabBarItem',
  () => 'TabBarItem',
);

const mockUsePerpsHomeExploreAbTest = jest.requireMock(
  '../../hooks/usePerpsHomeExploreAbTest',
).usePerpsHomeExploreAbTest as jest.Mock;

const mockUsePerpsHomeData = jest.requireMock('../../hooks')
  .usePerpsHomeData as jest.Mock;
const mockUseAnimatedScrollHandler = jest.requireMock('react-native-reanimated')
  .useAnimatedScrollHandler as jest.Mock;
const mockScrollTracking = () => ({
  handleSectionLayout: jest.fn(() => jest.fn()),
  handleScroll: jest.fn(),
  resetTracking: jest.fn(),
});

const mockUsePerpsLiveAccount = jest.requireMock('../../hooks/stream')
  .usePerpsLiveAccount as jest.Mock;

const mockUsePerpsProvider = jest.requireMock('../../hooks/usePerpsProvider')
  .usePerpsProvider as jest.Mock;

const mockUseBottomSafeAreaInset = jest.requireMock('../../hooks')
  .useBottomSafeAreaInset as jest.Mock;

// Stand-in for a real Android gesture navigation bar (24dp), so a regression that
// drops the inset from a layout calculation changes the asserted value.
const NAVIGATION_BAR_INSET = 24;

const fundedAccount = {
  account: {
    totalBalance: '100',
    spendableBalance: '100',
    withdrawableBalance: '100',
    unrealizedPnl: '0',
    returnOnEquity: '0',
  },
  isInitialLoading: false,
};

// Children such as PerpsCompetitionBanner resolve storage in an async effect
// after the first render; flush it so assertions run on a settled tree.
const settleAsyncChildren = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

const flattenStyle = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);

describe('PerpsHomeView', () => {
  const mockDefaultData = {
    positions: [],
    orders: [],
    watchlistMarkets: [],
    perpsMarkets: [],
    stocksMarkets: [],
    commoditiesMarkets: [],
    forexMarkets: [],
    recentlyAddedMarkets: [],
    hasMarkets: false,
    recentActivity: [],
    sortBy: 'name',
    categoryMarketCounts: {},
    isLoading: {
      positions: false,
      markets: false,
    },
    refresh: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Pin the default inset so a mockReturnValue set by one test cannot leak
    // into later ones (clearAllMocks resets call state, not return values).
    mockUseBottomSafeAreaInset.mockReturnValue(0);
    mockGetHardwareTier.mockReturnValue(null);
    mockUseNetworkTier.mockReturnValue(null);
    mockUsePerpsOutreachCampaign.mockReturnValue({
      campaign: null,
      dismiss: jest.fn(),
    });
    mockHasCompletedPerpsModeSelection.mockResolvedValue(false);
    mockNavigateBack.mockClear();
    mockNavigateToWallet.mockClear();
    mockNavigateToMarketList.mockClear();
    mockRouteParams = { source: 'main_action_button' };
    mockPerpsModeValue = PerpsMode.Lite;
    mockUsePerpsHomeData.mockReturnValue(mockDefaultData);
    mockUsePerpsHomeExploreAbTest.mockReturnValue({
      showExploreTable: false,
      variantName: 'control',
      isActive: false,
    });
    (usePerpsCategories as jest.Mock).mockReturnValue([]);
    (useHasNewMarkets as jest.Mock).mockReturnValue(false);
    mockUsePerpsHomeSectionTracking.mockReturnValue(mockScrollTracking());
    mockUsePerpsTopMovers.mockReturnValue({
      data: [],
      isLoading: false,
    });
    mockUsePerpsSocialEnabled.mockReturnValue(false);
    mockUsePerpsLiveAccount.mockReturnValue({
      account: {
        totalBalance: '0',
        spendableBalance: '0',
        withdrawableBalance: '0',
        unrealizedPnl: '0',
        returnOnEquity: '0',
      },
      isInitialLoading: false,
    });
    mockUsePerpsProvider.mockReturnValue({
      isMultiProviderEnabled: false,
      activeProvider: 'hyperliquid',
    });
  });

  it('renders without crashing', () => {
    // Arrange & Act
    const { getByTestId } = render(<PerpsHomeView />);

    // Assert - Component renders with essential elements
    expect(
      getByTestId(PerpsHomeViewSelectorsIDs.BACK_HOME_BUTTON),
    ).toBeTruthy();
    expect(getByTestId(PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE)).toBeTruthy();
  });

  it('shows header with navigation controls', () => {
    // Arrange & Act
    const { getByTestId } = render(<PerpsHomeView />);

    // Assert
    expect(
      getByTestId(PerpsHomeViewSelectorsIDs.BACK_HOME_BUTTON),
    ).toBeTruthy();
    expect(getByTestId(PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE)).toBeTruthy();
  });

  it('shows search toggle button', () => {
    // Arrange & Act
    const { getByTestId } = render(<PerpsHomeView />);

    // Assert
    expect(getByTestId(PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE)).toBeTruthy();
  });

  it('gives the header the status-bar inset when no outreach banner is shown', () => {
    // Arrange & Act
    const { getByTestId } = render(<PerpsHomeView />);

    // Assert
    expect(flattenStyle(getByTestId('perps-home'))).toHaveProperty('marginTop');
  });

  it('hands the status-bar inset to the outreach banner above the header', () => {
    // Arrange
    mockUsePerpsOutreachCampaign.mockReturnValue({
      campaign: {
        id: 'mobile-outreach-2026-09',
        title: "You're a top perp trader",
        body: 'Shape what we build next.',
        imageUrl: 'https://metamask.io/images/mobile-perps-outreach.png',
      },
      dismiss: jest.fn(),
    });

    // Act
    const { getByTestId } = render(<PerpsHomeView />);

    // Assert
    expect(flattenStyle(getByTestId('perps-home'))).not.toHaveProperty(
      'marginTop',
    );
  });

  it('does not render the outage banner when the flag is off', () => {
    // Arrange & Act
    const { queryByTestId } = render(<PerpsHomeView />);

    // Assert
    expect(
      queryByTestId(PerpsHomeViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER),
    ).toBeNull();
  });

  it('pins the outage banner above the header and hands it the status-bar inset', () => {
    // Arrange
    mockUseSelector.mockImplementation(
      (selector: unknown) =>
        selector === selectPerpsServiceInterruptionBannerEnabledFlag,
    );

    // Act
    const { getByTestId } = render(<PerpsHomeView />);

    // Assert - the banner owns the inset, so the header no longer applies it
    // and the banner does not scroll with the content.
    expect(
      getByTestId(PerpsHomeViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER),
    ).toBeTruthy();
    expect(
      within(
        getByTestId(PerpsHomeViewSelectorsIDs.SCROLL_CONTENT),
      ).queryByTestId(PerpsHomeViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER),
    ).toBeNull();
    expect(flattenStyle(getByTestId('perps-home'))).not.toHaveProperty(
      'marginTop',
    );
  });

  it('enables mode-toggle haptics for the Lite mode header', () => {
    // Arrange
    mockUseSelector.mockImplementation(
      (selector: unknown) => selector === selectPerpsProModeEnabledFlag,
    );

    // Act
    const { getByTestId } = render(<PerpsHomeView />);

    // Assert - back/search remain and the active-mode pill sits in endAccessory
    expect(
      getByTestId(PerpsHomeViewSelectorsIDs.BACK_HOME_BUTTON),
    ).toBeTruthy();
    expect(getByTestId(PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE)).toBeTruthy();
    expect(
      getByTestId(PerpsModeToggleSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(mockPerpsModeToggle).toHaveBeenCalledWith({
      variant: 'active',
      enableHaptics: true,
    });
  });

  it('enables mode-toggle haptics for the Pro mode header', () => {
    // Arrange
    mockPerpsModeValue = PerpsMode.Pro;
    mockUseSelector.mockImplementation(
      (selector: unknown) => selector === selectPerpsProModeEnabledFlag,
    );

    // Act
    render(<PerpsHomeView />);

    // Assert
    expect(mockPerpsModeToggle).toHaveBeenCalledWith({
      variant: 'active',
      enableHaptics: true,
    });
  });

  it('does not render the Lite/Pro toggle when the Pro mode flag is disabled', () => {
    // Arrange
    mockUseSelector.mockReturnValue(false);

    // Act
    const { getByTestId, queryByTestId } = render(<PerpsHomeView />);

    // Assert
    expect(getByTestId(PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE)).toBeTruthy();
    expect(queryByTestId(PerpsModeToggleSelectorsIDs.CONTAINER)).toBeNull();
  });

  describe('settings gear with the multi-provider flag', () => {
    it('shows the Settings gear alongside the Lite/Pro toggle when multi-provider is enabled', () => {
      // Arrange
      mockUsePerpsProvider.mockReturnValue({
        isMultiProviderEnabled: true,
        activeProvider: 'hyperliquid',
      });
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsProModeEnabledFlag,
      );

      // Act
      const { getByTestId } = render(<PerpsHomeView />);

      // Assert
      expect(
        getByTestId(PerpsHomeViewSelectorsIDs.SETTINGS_BUTTON),
      ).toBeOnTheScreen();
      expect(
        getByTestId(PerpsModeToggleSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('shows the Lite/Pro toggle and no gear when multi-provider is disabled', () => {
      // Arrange
      mockUsePerpsProvider.mockReturnValue({
        isMultiProviderEnabled: false,
        activeProvider: 'hyperliquid',
      });
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsProModeEnabledFlag,
      );

      // Act
      const { getByTestId, queryByTestId } = render(<PerpsHomeView />);

      // Assert
      expect(
        getByTestId(PerpsModeToggleSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(PerpsHomeViewSelectorsIDs.SETTINGS_BUTTON),
      ).toBeNull();
    });

    it('opens perps settings when the gear is pressed', () => {
      // Arrange
      mockNavigate.mockClear();
      mockUsePerpsProvider.mockReturnValue({
        isMultiProviderEnabled: true,
        activeProvider: 'hyperliquid',
      });
      const { getByTestId } = render(<PerpsHomeView />);

      // Act
      fireEvent.press(getByTestId(PerpsHomeViewSelectorsIDs.SETTINGS_BUTTON));

      // Assert
      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.SETTINGS,
      });
    });

    it('hides the More section when multi-provider is enabled', () => {
      // Arrange
      mockUsePerpsProvider.mockReturnValue({
        isMultiProviderEnabled: true,
        activeProvider: 'hyperliquid',
      });

      // Act
      const { queryByTestId } = render(<PerpsHomeView />);

      // Assert
      expect(queryByTestId('perps-more-section')).toBeNull();
    });

    it('keeps the More section and no gear when multi-provider is disabled', () => {
      // Arrange
      mockUsePerpsProvider.mockReturnValue({
        isMultiProviderEnabled: false,
        activeProvider: 'hyperliquid',
      });

      // Act
      const { getByTestId, queryByTestId } = render(<PerpsHomeView />);

      // Assert
      expect(getByTestId('perps-more-section')).toBeOnTheScreen();
      expect(
        queryByTestId(PerpsHomeViewSelectorsIDs.SETTINGS_BUTTON),
      ).toBeNull();
    });
  });

  it('opens the mode selection sheet when the header toggle is pressed', async () => {
    // Arrange
    mockUseSelector.mockImplementation(
      (selector: unknown) => selector === selectPerpsProModeEnabledFlag,
    );
    const { getByTestId } = render(<PerpsHomeView />);

    // Act
    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.CONTAINER));

    // Assert — chooser opens once while selection is incomplete
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
        screen: Routes.PERPS.MODALS.MODE_SELECTION,
        params: {
          entry: 'home',
          source: 'perps_home',
        },
      });
    });
    expect(mockSetPerpsMode).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('does not open the mode selection sheet when the user has already completed it', async () => {
    mockHasCompletedPerpsModeSelection.mockResolvedValue(true);
    mockUseSelector.mockImplementation(
      (selector: unknown) => selector === selectPerpsProModeEnabledFlag,
    );
    const { getByTestId } = render(<PerpsHomeView />);

    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.CONTAINER));

    await waitFor(() => {
      expect(mockSetPerpsMode).toHaveBeenCalledWith('pro');
    });
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.PERPS.MODALS.ROOT,
      expect.objectContaining({
        screen: Routes.PERPS.MODALS.MODE_SELECTION,
      }),
    );
    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [
        expect.objectContaining({
          name: Routes.PERPS.MARKET_DETAILS,
          params: expect.objectContaining({
            market: expect.objectContaining({ symbol: 'BTC' }),
          }),
        }),
      ],
    });
  });

  it('opens the mode selection sheet for first-time users from the header toggle', async () => {
    // Arrange
    mockUseSelector.mockImplementation(
      (selector: unknown) =>
        selector === selectPerpsProModeEnabledFlag ||
        selector === selectIsFirstTimePerpsUser,
    );
    const { getByTestId } = render(<PerpsHomeView />);

    // Act
    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.CONTAINER));

    // Assert — first-time tutorial continues from the chooser after select
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
        screen: Routes.PERPS.MODALS.MODE_SELECTION,
        params: {
          entry: 'home',
          source: 'perps_home',
        },
      });
    });
    expect(mockSetPerpsMode).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.PERPS.TUTORIAL,
      expect.anything(),
    );
  });

  it('navigates to market list view with search enabled when search button is pressed', () => {
    // Arrange
    const { getByTestId, queryByTestId } = render(<PerpsHomeView />);

    // Assert - Search bar should not be visible initially
    expect(queryByTestId('perps-home-search-bar')).toBeNull();

    // Act - Press search toggle
    fireEvent.press(getByTestId(PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE));

    expect(mockNavigateToMarketList).toHaveBeenCalledWith({
      defaultMarketTypeFilter: 'all',
      source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
      fromHome: true,
      button_clicked: 'magnifying_glass',
      button_location: 'perps_home',
    });
    // Search bar should still not be visible in HomeView (navigation happens, component doesn't toggle search)
    expect(queryByTestId('perps-home-search-bar')).toBeNull();
  });

  it('forwards scroll events to the latest section tracking callback', async () => {
    const initialTracking = mockScrollTracking();
    const latestTracking = mockScrollTracking();
    mockUsePerpsHomeSectionTracking.mockReturnValue(initialTracking);

    const { rerender } = render(<PerpsHomeView />);
    const scrollHandlers = mockUseAnimatedScrollHandler.mock.calls.map(
      ([handlers]) =>
        handlers as {
          onScroll: (event: {
            contentOffset: { x: number; y: number };
            layoutMeasurement: { width: number; height: number };
          }) => void;
        },
    );
    const event = {
      contentOffset: { x: 0, y: 240 },
      layoutMeasurement: { width: 390, height: 844 },
    };

    mockUsePerpsHomeSectionTracking.mockReturnValue(latestTracking);
    rerender(<PerpsHomeView />);

    await act(async () => {
      scrollHandlers.forEach(({ onScroll }) => onScroll(event));
      await Promise.resolve();
    });

    expect(initialTracking.handleScroll).not.toHaveBeenCalled();
    expect(latestTracking.handleScroll).toHaveBeenCalledWith({
      nativeEvent: {
        contentOffset: { x: 0, y: 240 },
        layoutMeasurement: { width: 0, height: 844 },
      },
    });
  });

  it('carries route transactionActiveAbTests when search opens market list', () => {
    const transactionActiveAbTests = [
      createActiveABTestAssignment(
        'homeTMCU725AbtestHomepagePerpsPillsEmptyState',
        'treatment',
      ),
    ];
    mockRouteParams = {
      source: 'home_section',
      transactionActiveAbTests,
    };

    const { getByTestId } = render(<PerpsHomeView />);

    fireEvent.press(getByTestId(PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE));

    expect(mockNavigateToMarketList).toHaveBeenCalledWith({
      defaultMarketTypeFilter: 'all',
      source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
      fromHome: true,
      button_clicked: 'magnifying_glass',
      button_location: 'perps_home',
      transactionActiveAbTests,
    });
  });

  it('shows positions section when positions exist', () => {
    // Arrange
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      positions: [
        {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '50000',
          positionValue: '25000',
          unrealizedPnl: '100',
          marginUsed: '1000',
          leverage: { type: 'cross' as const, value: 25 },
          liquidationPrice: '48000',
          maxLeverage: 50,
          returnOnEquity: '10',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
          roi: '10',
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          takeProfitCount: 0,
          stopLossCount: 0,
          marketPrice: '50200',
          timestamp: Date.now(),
        },
      ],
    });

    // Act
    const { getByText, getByTestId } = render(<PerpsHomeView />);

    // Assert
    expect(getByText('perps.home.positions')).toBeTruthy();
    // Header is pressable (shows action sheet on press)
    expect(getByTestId('section-header-button')).toBeTruthy();
  });

  it('shows orders section when orders exist', () => {
    // Arrange
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      orders: [
        {
          orderId: '123',
          symbol: 'ETH',
          side: 'buy' as const,
          size: '1.0',
          limitPrice: '3000',
          orderType: 'limit' as const,
          timestamp: Date.now(),
        },
      ],
    });

    // Act
    const { getByText, getByTestId } = render(<PerpsHomeView />);

    // Assert
    expect(getByText('perps.home.orders')).toBeTruthy();
    // Header is pressable (shows action sheet on press)
    expect(getByTestId('section-header-button')).toBeTruthy();
  });

  it('hides positions section when no positions', () => {
    // Arrange
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      positions: [],
    });

    // Act
    const { queryByText } = render(<PerpsHomeView />);

    // Assert
    expect(queryByText('perps.home.positions')).toBeNull();
  });

  it('hides orders section when no orders', () => {
    // Arrange
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      orders: [],
    });

    // Act
    const { queryByText } = render(<PerpsHomeView />);

    // Assert
    expect(queryByText('perps.home.orders')).toBeNull();
  });

  it('navigates to wallet home when back button is pressed', () => {
    // Arrange
    const { getByTestId } = render(<PerpsHomeView />);

    // Act
    fireEvent.press(getByTestId(PerpsHomeViewSelectorsIDs.BACK_HOME_BUTTON));

    // Assert - Always navigates to wallet home to avoid loops (e.g., from tutorial)
    expect(mockNavigateToWallet).toHaveBeenCalled();
  });

  it('navigates to close all modal when close all is pressed', () => {
    // Arrange
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      positions: [
        {
          symbol: 'BTC',
          size: '0.5',
          entryPrice: '50000',
          positionValue: '25000',
          unrealizedPnl: '100',
          marginUsed: '1000',
          leverage: { type: 'cross' as const, value: 25 },
          liquidationPrice: '48000',
          maxLeverage: 50,
          returnOnEquity: '10',
          cumulativeFunding: {
            allTime: '0',
            sinceOpen: '0',
            sinceChange: '0',
          },
          roi: '10',
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          takeProfitCount: 0,
          stopLossCount: 0,
          marketPrice: '50200',
          timestamp: Date.now(),
        },
      ],
    });

    const { getByTestId } = render(<PerpsHomeView />);

    // Act
    // Press the section header button to open action sheet
    fireEvent.press(getByTestId('section-header-button'));

    // Assert
    // Verify the button exists and press works without error
    // The bottom sheet is now shown directly in the component
    expect(getByTestId('section-header-button')).toBeTruthy();
  });

  it('handles cancel all button press for orders section', () => {
    // Arrange
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      orders: [
        {
          orderId: '123',
          symbol: 'ETH',
          side: 'buy' as const,
          size: '1.0',
          limitPrice: '3000',
          orderType: 'limit' as const,
          timestamp: Date.now(),
        },
      ],
    });

    const { getByTestId } = render(<PerpsHomeView />);

    // Act
    // Press the section header button to open action sheet
    const sectionHeaderButton = getByTestId('section-header-button');
    expect(sectionHeaderButton).toBeTruthy();

    // The bottom sheet is now shown directly in the component
  });

  // Note: PerpsHomeView does not render a bottom tab bar
  // The component uses PerpsMoreSection for footer actions
  it('renders more section', () => {
    const { getByTestId, getByText } = render(<PerpsHomeView />);

    expect(getByText('More')).toBeTruthy();
    expect(getByTestId(PerpsHomeViewSelectorsIDs.SUPPORT_BUTTON)).toBeTruthy();
    expect(
      getByTestId(PerpsHomeViewSelectorsIDs.LEARN_MORE_BUTTON),
    ).toBeTruthy();
  });

  it('renders main sections', () => {
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      isLoading: { ...mockDefaultData.isLoading, activity: true },
    });

    const { UNSAFE_getByType } = render(<PerpsHomeView />);

    expect(UNSAFE_getByType('PerpsMarketBalanceActions' as never)).toBeTruthy();
    expect(UNSAFE_getByType('PerpsRecentActivityList' as never)).toBeTruthy();
  });

  it('renders the Activity preview aggregated without an Aggregated toggle', () => {
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      recentActivity: [{ id: '1' }],
    });

    const { UNSAFE_getByType } = render(<PerpsHomeView />);

    const activityList = UNSAFE_getByType('PerpsRecentActivityList' as never);
    expect(activityList.props).not.toHaveProperty('onAggregateFillsChange');
    expect(activityList.props).not.toHaveProperty('aggregateFills');
    expect(mockUsePerpsHomeData).toHaveBeenCalledWith({});
  });

  it('shows watchlist section when watchlist markets exist', () => {
    // Arrange
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      watchlistMarkets: [
        {
          symbol: 'BTC',
          name: 'Bitcoin',
          price: '$50000',
          change24h: '+$1250',
          change24hPercent: '+2.5%',
          volume: '$1.2B',
          volumeNumber: 1200000000,
          maxLeverage: '50',
        },
      ],
    });

    // Act
    const { UNSAFE_getByType } = render(<PerpsHomeView />);

    // Assert
    expect(UNSAFE_getByType('PerpsWatchlistMarkets' as never)).toBeTruthy();
  });

  it('does not render watchlist when markets and suggestions are empty', () => {
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      watchlistMarkets: [],
      suggestedWatchlistMarkets: [],
    });

    const { UNSAFE_queryByType } = render(<PerpsHomeView />);

    expect(UNSAFE_queryByType('PerpsWatchlistMarkets' as never)).toBeNull();
  });

  it('does not render watchlist when only suggested markets exist and redesign flag is off', () => {
    mockUseSelector.mockReturnValue(false);
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      watchlistMarkets: [],
      suggestedWatchlistMarkets: [
        {
          symbol: 'BTC',
          name: 'Bitcoin',
          price: '$50000',
          change24h: '+$1250',
          change24hPercent: '+2.5%',
          volume: '$1.2B',
          volumeNumber: 1200000000,
          maxLeverage: '50',
        },
      ],
    });

    const { UNSAFE_queryByType } = render(<PerpsHomeView />);

    expect(UNSAFE_queryByType('PerpsWatchlistMarkets' as never)).toBeNull();
  });

  it('renders watchlist when only suggested markets exist and redesign flag is on', () => {
    mockUseSelector.mockImplementation(
      (selector: unknown) => selector === selectPerpsWatchlistEnabledFlag,
    );
    mockUsePerpsHomeData.mockReturnValue({
      ...mockDefaultData,
      watchlistMarkets: [],
      suggestedWatchlistMarkets: [
        {
          symbol: 'BTC',
          name: 'Bitcoin',
          price: '$50000',
          change24h: '+$1250',
          change24hPercent: '+2.5%',
          volume: '$1.2B',
          volumeNumber: 1200000000,
          maxLeverage: '50',
        },
      ],
    });

    const { UNSAFE_getByType } = render(<PerpsHomeView />);

    expect(UNSAFE_getByType('PerpsWatchlistMarkets' as never)).toBeTruthy();
  });

  it('passes enabled: false to usePerpsTopMovers when top movers flag is off', () => {
    mockUseSelector.mockReturnValue(false);

    render(<PerpsHomeView />);

    expect(mockUsePerpsTopMovers).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  describe('Feedback Feature', () => {
    it('does not show feedback button when feature flag is disabled', () => {
      // Arrange - Feature flag disabled (default)
      mockUseSelector.mockReturnValue(false);

      // Act
      const { queryByTestId } = render(<PerpsHomeView />);

      // Assert
      expect(queryByTestId('perps-home-feedback-button')).toBeNull();
    });

    it('shows feedback button when feature flag is enabled', () => {
      // Arrange - Enable feedback feature flag
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectPerpsFeedbackEnabledFlag) {
          return true;
        }
        return false;
      });

      // Act
      const { getByTestId } = render(<PerpsHomeView />);

      // Assert
      expect(getByTestId('perps-home-feedback-button')).toBeTruthy();
    });

    it('opens survey URL in in-app browser when feedback button is pressed', () => {
      // Arrange - Enable feedback feature flag
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectPerpsFeedbackEnabledFlag) {
          return true;
        }
        return false;
      });

      const { getByTestId } = render(<PerpsHomeView />);

      // Act
      fireEvent.press(getByTestId('perps-home-feedback-button'));

      // Assert - Should navigate to in-app browser (same pattern as Contact Support)
      expect(mockNavigate).toHaveBeenCalledWith('Webview', {
        screen: 'SimpleWebview',
        params: {
          url: 'https://survey.alchemer.com/s3/8649911/MetaMask-Perps-Trading-Feedback',
          title: 'perps.feedback.title',
        },
      });
    });
  });

  describe('Contact Support', () => {
    beforeEach(() => {
      mockOpenSupportWithConsent.mockClear();
    });

    it('shows the support consent sheet with the support URL when the support button is pressed', () => {
      const { getByTestId } = render(<PerpsHomeView />);

      fireEvent.press(getByTestId(PerpsHomeViewSelectorsIDs.SUPPORT_BUTTON));

      expect(mockOpenSupportWithConsent).toHaveBeenCalledWith(
        expect.any(Function),
        SUPPORT_CONFIG.Url,
        expect.any(Function),
      );
    });

    // Covers only the call-site opener glue: invoking the opener passed to
    // openSupportWithConsent navigates to the webview. The consent modal
    // behavior itself is covered by the core support-consent tests.
    it('navigates to the SimpleWebview when the provided opener is invoked', () => {
      const { getByTestId } = render(<PerpsHomeView />);

      fireEvent.press(getByTestId(PerpsHomeViewSelectorsIDs.SUPPORT_BUTTON));
      const [open] = mockOpenSupportWithConsent.mock.calls[0];
      open(SUPPORT_CONFIG.Url);

      expect(mockNavigate).toHaveBeenCalledWith('Webview', {
        screen: 'SimpleWebview',
        params: {
          url: SUPPORT_CONFIG.Url,
          title: 'perps.support.title',
        },
      });
    });
  });

  describe('fixed footer', () => {
    let originalShowHeaderActionButtons: boolean;

    beforeEach(() => {
      originalShowHeaderActionButtons =
        HOME_SCREEN_CONFIG.ShowHeaderActionButtons;
      Object.assign(HOME_SCREEN_CONFIG, { ShowHeaderActionButtons: false });
    });

    afterEach(() => {
      Object.assign(HOME_SCREEN_CONFIG, {
        ShowHeaderActionButtons: originalShowHeaderActionButtons,
      });
    });

    it('hides fixed footer when balance is a loading sentinel', () => {
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          totalBalance: '--',
          spendableBalance: '--',
          withdrawableBalance: '--',
          unrealizedPnl: '0',
          returnOnEquity: '0',
        },
        isInitialLoading: false,
      });

      const { queryByTestId } = render(<PerpsHomeView />);

      expect(
        queryByTestId(PerpsHomeViewSelectorsIDs.WITHDRAW_BUTTON),
      ).toBeNull();
      expect(
        queryByTestId(PerpsHomeViewSelectorsIDs.ADD_FUNDS_BUTTON),
      ).toBeNull();
    });

    it('shows fixed footer when balance is funded', () => {
      mockUsePerpsLiveAccount.mockReturnValue({
        account: {
          totalBalance: '100',
          spendableBalance: '100',
          withdrawableBalance: '100',
          unrealizedPnl: '0',
          returnOnEquity: '0',
        },
        isInitialLoading: false,
      });

      const { getByTestId } = render(<PerpsHomeView />);

      expect(
        getByTestId(PerpsHomeViewSelectorsIDs.WITHDRAW_BUTTON),
      ).toBeTruthy();
      expect(
        getByTestId(PerpsHomeViewSelectorsIDs.ADD_FUNDS_BUTTON),
      ).toBeTruthy();
    });

    it('adds the system navigation bar inset to the fixed footer padding', async () => {
      mockUseBottomSafeAreaInset.mockReturnValue(NAVIGATION_BAR_INSET);
      mockUsePerpsLiveAccount.mockReturnValue(fundedAccount);

      const { getByTestId } = render(<PerpsHomeView />);
      await settleAsyncChildren();

      expect(
        flattenStyle(getByTestId(PerpsHomeViewSelectorsIDs.FIXED_FOOTER)),
      ).toEqual(
        expect.objectContaining({
          paddingBottom: FIXED_BOTTOM_CONTAINER_PADDING + NAVIGATION_BAR_INSET,
        }),
      );
    });

    it('reserves scroll space for the navigation bar inset below the fixed footer', async () => {
      mockUseBottomSafeAreaInset.mockReturnValue(NAVIGATION_BAR_INSET);
      mockUsePerpsLiveAccount.mockReturnValue(fundedAccount);

      const { getByTestId } = render(<PerpsHomeView />);
      await settleAsyncChildren();

      expect(
        flattenStyle(getByTestId(PerpsHomeViewSelectorsIDs.BOTTOM_SPACER)),
      ).toEqual(
        expect.objectContaining({
          height:
            FIXED_BOTTOM_CONTAINER_BASE_HEIGHT +
            NAVIGATION_BAR_INSET +
            FIXED_BOTTOM_CONTAINER_PADDING,
        }),
      );
    });
  });

  describe('scroll content bottom padding', () => {
    it('adds the system navigation bar inset when no fixed footer is rendered', async () => {
      mockUseBottomSafeAreaInset.mockReturnValue(NAVIGATION_BAR_INSET);
      mockUsePerpsLiveAccount.mockReturnValue(fundedAccount);

      const { getByTestId } = render(<PerpsHomeView />);
      await settleAsyncChildren();

      const contentContainerStyle = StyleSheet.flatten(
        getByTestId(PerpsHomeViewSelectorsIDs.SCROLL_CONTENT).props
          .contentContainerStyle as StyleProp<ViewStyle>,
      );

      expect(contentContainerStyle).toEqual(
        expect.objectContaining({
          paddingBottom: FIXED_BOTTOM_CONTAINER_PADDING + NAVIGATION_BAR_INSET,
        }),
      );
    });
  });

  describe('header', () => {
    it('renders the header by default', () => {
      const { getByTestId } = render(<PerpsHomeView />);
      expect(
        getByTestId(PerpsHomeViewSelectorsIDs.BACK_HOME_BUTTON),
      ).toBeTruthy();
      expect(getByTestId(PerpsHomeViewSelectorsIDs.SEARCH_TOGGLE)).toBeTruthy();
    });
  });

  describe('WhatsHappening section', () => {
    it('renders WhatsHappeningSection when aiSocialWhatsHappeningEnabled flag is true', () => {
      mockUseSelector.mockImplementation((selector: unknown) => {
        if (selector === selectWhatsHappeningEnabled) return true;
        return false;
      });
      const { getByTestId } = render(<PerpsHomeView />);
      expect(getByTestId('whats-happening-section')).toBeOnTheScreen();
    });

    it('does not render WhatsHappeningSection when aiSocialWhatsHappeningEnabled flag is false', () => {
      mockUseSelector.mockReturnValue(false);
      const { queryByTestId } = render(<PerpsHomeView />);
      expect(queryByTestId('whats-happening-section')).not.toBeOnTheScreen();
    });
  });

  describe('Analytics: base perps_home screen view event', () => {
    const mockUsePerpsEventTracking = jest.requireMock(
      '../../hooks/usePerpsEventTracking',
    ).usePerpsEventTracking as jest.Mock;

    interface TrackingOptions {
      properties?: Record<string, unknown>;
      navigationAnalyticsContext?: {
        id: string;
        attribution: string;
      };
    }

    const getBaseEventProperties = (
      calls: unknown[][],
    ): Record<string, unknown> | undefined => {
      const match = calls.find((c) => {
        const opts = c[0] as TrackingOptions;
        return opts?.properties?.screen_type === 'perps_home';
      });
      return (match?.[0] as TrackingOptions)?.properties;
    };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('delegates source attribution to Perps event tracking', () => {
      mockRouteParams = {
        analyticsContext: {
          id: 'balance-breakdown-navigation',
          attribution: 'homescreen_balance_breakdown',
        },
      };

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.source).toBe('main_action_button');
      expect(mockUsePerpsEventTracking).toHaveBeenCalledWith(
        expect.objectContaining({
          navigationAnalyticsContext: mockRouteParams.analyticsContext,
        }),
      );
    });

    it('includes sections_displayed containing balance and explore sections when markets exist', () => {
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        perpsMarkets: [{ symbol: 'BTC' }],
        stocksMarkets: [{ symbol: 'AAPL' }],
        recentActivity: [{ id: '1' }],
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toEqual(
        expect.arrayContaining([
          'balance',
          'explore_crypto',
          'explore_stocks',
          'recent_activity',
        ]),
      );
    });

    it('records the explore section instead of the stacked sections in treatment', () => {
      (usePerpsCategories as jest.Mock).mockReturnValue([
        { id: 'crypto', label: 'Crypto' },
      ]);
      mockUsePerpsHomeExploreAbTest.mockReturnValue({
        showExploreTable: true,
        variantName: 'treatment',
        isActive: true,
      });
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        hasMarkets: true,
        perpsMarkets: [{ symbol: 'BTC' }],
        stocksMarkets: [{ symbol: 'AAPL' }],
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toEqual(
        expect.arrayContaining(['balance', 'explore']),
      );
      expect(properties?.sections_displayed).not.toContain('watchlist');
      expect(properties?.sections_displayed).not.toContain('products');
      expect(properties?.sections_displayed).not.toContain('explore_crypto');
      expect(properties?.sections_displayed).not.toContain('explore_stocks');
      expect(properties?.sections_displayed).not.toContain(
        'explore_commodities',
      );
      expect(properties?.sections_displayed).not.toContain('explore_forex');
    });

    it('records whats_happening between explore and top_movers in treatment', () => {
      (usePerpsCategories as jest.Mock).mockReturnValue([
        { id: 'crypto', label: 'Crypto' },
      ]);
      mockUsePerpsHomeExploreAbTest.mockReturnValue({
        showExploreTable: true,
        variantName: 'treatment',
        isActive: true,
      });
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        hasMarkets: true,
        perpsMarkets: [{ symbol: 'BTC' }],
      });
      mockUseSelector.mockImplementation(
        (selector: unknown) =>
          selector === selectWhatsHappeningEnabled ||
          selector === selectPerpsTopMoversEnabledFlag,
      );
      mockUsePerpsTopMovers.mockReturnValue({
        data: [{ symbol: 'BTC' }],
        isLoading: false,
      });

      render(<PerpsHomeView />);

      const sections = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      )?.sections_displayed as string[];
      expect(
        sections.filter((name) =>
          ['explore', 'whats_happening', 'top_movers'].includes(name),
        ),
      ).toEqual(['explore', 'whats_happening', 'top_movers']);
    });

    it('records whats_happening directly after explore_crypto in the stacked view', () => {
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        perpsMarkets: [{ symbol: 'BTC' }],
        stocksMarkets: [{ symbol: 'AAPL' }],
      });
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectWhatsHappeningEnabled,
      );

      render(<PerpsHomeView />);

      const sections = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      )?.sections_displayed as string[];
      expect(sections.indexOf('whats_happening')).toBe(
        sections.indexOf('explore_crypto') + 1,
      );
    });

    it('includes watchlist_count and watchlist_markets from raw selector', () => {
      const mockWatchlist = ['BTC', 'ETH', 'SOL'];
      mockUseSelector.mockImplementation(() => mockWatchlist);

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.watchlist_count).toBe(3);
      expect(properties?.watchlist_markets).toEqual(mockWatchlist);
    });

    it('excludes positions section from sections_displayed when positions array is empty', () => {
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        positions: [],
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).not.toContain('positions');
    });

    it('includes positions section in sections_displayed when positions exist', () => {
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        positions: [{ symbol: 'BTC' }],
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('positions');
    });

    it('includes orders while orders are loading even when the array is empty', () => {
      mockUseSelector.mockReturnValue(false);
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        orders: [],
        isLoading: { ...mockDefaultData.isLoading, orders: true },
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('orders');
    });

    it('includes orders in sections_displayed when orders failed and the array is empty', () => {
      mockUseSelector.mockReturnValue(false);
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        orders: [],
        ordersError: new Error('Trading key unavailable'),
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('orders');
    });

    it('includes recent_activity while activity is loading even when the array is empty', () => {
      mockUseSelector.mockReturnValue(false);
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        recentActivity: [],
        isLoading: { ...mockDefaultData.isLoading, activity: true },
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('recent_activity');
    });

    it('excludes products and top_movers when their feature flags are disabled', () => {
      mockUseSelector.mockReturnValue(false);
      (usePerpsCategories as jest.Mock).mockReturnValue([
        { id: 'crypto', label: 'Crypto' },
      ]);
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        perpsMarkets: [{ symbol: 'BTC' }],
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).not.toContain('products');
      expect(properties?.sections_displayed).not.toContain('top_movers');
    });

    it('includes products when enabled and categories are available', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsProductsEnabledFlag,
      );
      (usePerpsCategories as jest.Mock).mockReturnValue([
        { id: 'crypto', label: 'Crypto' },
      ]);

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('products');
    });

    it('excludes products when enabled but no categories are available', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsProductsEnabledFlag,
      );
      (usePerpsCategories as jest.Mock).mockReturnValue([]);

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).not.toContain('products');
    });

    it('includes products when enabled and there is at least one recently listed market, even with no categories', () => {
      // Regression test: PerpsProducts renders a "New" pill on its own via
      // useHasNewMarkets even when usePerpsCategories is empty, so the home
      // screen's own gating must account for that too or the section never
      // mounts and the pill is unreachable.
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsProductsEnabledFlag,
      );
      (usePerpsCategories as jest.Mock).mockReturnValue([]);
      (useHasNewMarkets as jest.Mock).mockReturnValue(true);

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('products');
    });

    it('excludes products when enabled but there are no categories and no recently listed markets', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsProductsEnabledFlag,
      );
      (usePerpsCategories as jest.Mock).mockReturnValue([]);
      (useHasNewMarkets as jest.Mock).mockReturnValue(false);

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).not.toContain('products');
    });

    it('includes top_movers when enabled and top movers feed has data', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsTopMoversEnabledFlag,
      );
      mockUsePerpsTopMovers.mockReturnValue({
        data: [{ symbol: 'BTC' }],
        isLoading: false,
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('top_movers');
    });

    it('includes top_movers when enabled and top movers feed is loading', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsTopMoversEnabledFlag,
      );
      mockUsePerpsTopMovers.mockReturnValue({
        data: [],
        isLoading: true,
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('top_movers');
    });

    it('excludes top_movers when enabled but top movers feed is empty and loaded', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsTopMoversEnabledFlag,
      );
      mockUsePerpsTopMovers.mockReturnValue({
        data: [],
        isLoading: false,
      });
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        hasMarkets: true,
        perpsMarkets: [{ symbol: 'BTC' }],
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).not.toContain('top_movers');
    });

    it('excludes top_movers when enabled but top movers feed is empty', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsTopMoversEnabledFlag,
      );
      mockUsePerpsTopMovers.mockReturnValue({
        data: [],
        isLoading: false,
      });
      mockUsePerpsHomeData.mockReturnValue({ ...mockDefaultData });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).not.toContain('top_movers');
    });

    it('includes social_feed after top_movers when Perps social is on', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsTopMoversEnabledFlag,
      );
      mockUsePerpsTopMovers.mockReturnValue({
        data: [{ symbol: 'BTC' }],
        isLoading: false,
      });
      mockUsePerpsSocialEnabled.mockReturnValue(true);

      render(<PerpsHomeView />);

      const sections = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      )?.sections_displayed as string[];
      expect(sections.indexOf('social_feed')).toBe(
        sections.indexOf('top_movers') + 1,
      );
    });

    it('excludes social_feed when Perps social is off', () => {
      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).not.toContain('social_feed');
    });

    it('excludes recently_added when the feature flag is off even though data is present', () => {
      mockUseSelector.mockReturnValue(false);
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        recentlyAddedMarkets: [{ symbol: 'BTC' }],
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).not.toContain('recently_added');
    });

    it('includes recently_added when the feature flag is on and data is present', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsRecentlyAddedEnabledFlag,
      );
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        recentlyAddedMarkets: [
          {
            symbol: 'BTC',
            name: 'Bitcoin',
            price: '$50000',
            change24h: '+$1250',
            change24hPercent: '+2.5%',
            volume: '$1.2B',
            listedAt: Date.now() - 3 * 60 * 60 * 1000,
          },
        ],
      });

      render(<PerpsHomeView />);

      const properties = getBaseEventProperties(
        mockUsePerpsEventTracking.mock.calls,
      );
      expect(properties?.sections_displayed).toContain('recently_added');
    });
  });

  describe('Analytics: margin ratio alert', () => {
    const mockUsePerpsEventTracking = jest.requireMock(
      '../../hooks/usePerpsEventTracking',
    ).usePerpsEventTracking as jest.Mock;
    const mockUsePerpsLivePositions = jest.requireMock('../../hooks/stream')
      .usePerpsLivePositions as jest.Mock;
    const mockTrack = jest.fn();
    const crossPosition = {
      ...defaultPerpsPositionMock,
      positionValue: '500',
      leverage: { type: 'cross' as const, value: 10 },
    };
    const getAlertEvents = () =>
      mockTrack.mock.calls.filter(
        ([, properties]) =>
          properties?.[PERPS_EVENT_PROPERTY.INTERACTION_TYPE] ===
          PERPS_EVENT_VALUE.INTERACTION_TYPE.MARGIN_RATIO_ALERT_SHOWN,
      );

    beforeEach(() => {
      mockUsePerpsEventTracking.mockReturnValue({ track: mockTrack });
      mockUsePerpsCrossMarginSummary.mockReturnValue(
        createPerpsCrossMarginSummaryMock({
          isCrossMarginEnabled: true,
          hasCrossExposure: true,
          accountRatio: 0.6,
          tone: 'warning',
        }),
      );
    });

    afterEach(() => {
      mockUsePerpsEventTracking.mockReturnValue({ track: jest.fn() });
      mockUsePerpsCrossMarginSummary.mockReturnValue(
        createPerpsCrossMarginSummaryMock(),
      );
      mockUsePerpsLivePositions.mockReturnValue({ positions: [] });
    });

    it('waits for positions to load before tracking the alert notionals', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [],
        isInitialLoading: true,
      });

      const { rerender } = render(<PerpsHomeView />);

      expect(getAlertEvents()).toStrictEqual([]);

      mockUsePerpsLivePositions.mockReturnValue({
        positions: [crossPosition],
        isInitialLoading: false,
      });
      rerender(<PerpsHomeView />);

      expect(getAlertEvents()).toStrictEqual([
        [
          MetaMetricsEvents.PERPS_UI_INTERACTION,
          expect.objectContaining({
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.MARGIN_RATIO_ALERT_SHOWN,
            [PERPS_EVENT_PROPERTY.TIER]: 'warning',
            [PERPS_EVENT_PROPERTY.CROSS_NOTIONAL_USD]: 500,
            [PERPS_EVENT_PROPERTY.ISOLATED_NOTIONAL_USD]: 0,
          }),
        ],
      ]);
    });
  });

  describe('Recently Added header navigation', () => {
    it('navigates to the market list filtered to new markets when the header is pressed', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsRecentlyAddedEnabledFlag,
      );
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        recentlyAddedMarkets: [
          {
            symbol: 'BTC',
            name: 'Bitcoin',
            price: '$50000',
            change24h: '+$1250',
            change24hPercent: '+2.5%',
            volume: '$1.2B',
            listedAt: Date.now() - 3 * 60 * 60 * 1000,
          },
        ],
      });

      const { getByTestId } = render(<PerpsHomeView />);

      fireEvent.press(
        getByTestId(PerpsHomeViewSelectorsIDs.RECENTLY_ADDED_HEADER),
      );

      expect(mockNavigateToMarketList).toHaveBeenCalledWith({
        defaultMarketTypeFilter: 'new',
        source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
      });
    });

    it('navigates to market details with source_section=recently_added when a tile is pressed', () => {
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsRecentlyAddedEnabledFlag,
      );
      const recentlyAddedMarket = {
        symbol: 'BTC',
        name: 'Bitcoin',
        price: '$50000',
        change24h: '+$1250',
        change24hPercent: '+2.5%',
        volume: '$1.2B',
        listedAt: Date.now() - 3 * 60 * 60 * 1000,
      };
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        recentlyAddedMarkets: [recentlyAddedMarket],
      });

      const { getByTestId } = render(<PerpsHomeView />);

      fireEvent.press(getByTestId('perps-recently-added-tile-BTC'));

      expect(mockNavigateToMarketDetails).toHaveBeenCalledWith(
        recentlyAddedMarket,
        PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
        undefined,
        'recently_added',
      );
    });
  });

  describe('brand refresh', () => {
    const enableBrandRefresh = () =>
      mockUseSelector.mockImplementation(
        (selector: unknown) => selector === selectPerpsBrandRefreshEnabled,
      );

    afterEach(() => {
      mockIsGlassSurfaceEnabled.mockReturnValue(false);
    });

    it('draws the balance actions and banner on glass when the OS supports it', async () => {
      enableBrandRefresh();
      mockIsGlassSurfaceEnabled.mockReturnValue(true);

      const { UNSAFE_getByType } = render(<PerpsHomeView />);
      await settleAsyncChildren();

      expect(UNSAFE_getByType(PerpsMarketBalanceActions).props.isGlass).toBe(
        true,
      );
      expect(UNSAFE_getByType(PerpsCompetitionBanner).props.isGlass).toBe(true);
    });

    it('keeps the original balance actions and banner without glass', async () => {
      enableBrandRefresh();

      const { UNSAFE_getByType } = render(<PerpsHomeView />);
      await settleAsyncChildren();

      expect(UNSAFE_getByType(PerpsMarketBalanceActions).props.isGlass).toBe(
        false,
      );
      expect(UNSAFE_getByType(PerpsCompetitionBanner).props.isGlass).toBe(
        false,
      );
    });

    it('floats the header on the scroll edge fade only with the flag on', async () => {
      enableBrandRefresh();
      const { queryByTestId, unmount } = render(<PerpsHomeView />);
      await settleAsyncChildren();
      expect(queryByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
      unmount();

      mockUseSelector.mockReturnValue(false);
      const view = render(<PerpsHomeView />);
      await settleAsyncChildren();
      expect(
        view.queryByTestId(FLOATING_HEADER_FADE_TEST_ID),
      ).not.toBeOnTheScreen();
    });
  });

  // UX matrix (app/util/deviceCapability/README.md): home reads hardware and
  // network tiers separately and never treats an unknown (`null`) tier as low-end
  // or offline.
  describe('positions loading skeleton by device capability', () => {
    const renderLoadingPositions = () => {
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        isLoading: { ...mockDefaultData.isLoading, positions: true },
      });
      return render(<PerpsHomeView />);
    };

    it.each([
      ['LOW', 1],
      ['MID', 2],
      ['HIGH', 2],
      [null, 2],
    ] as const)(
      'renders the position skeleton with the right row count for hardware tier %s',
      (hardwareTier, expectedRows) => {
        mockGetHardwareTier.mockReturnValue(hardwareTier);

        const { UNSAFE_getByType } = renderLoadingPositions();

        expect(UNSAFE_getByType('PerpsRowSkeleton' as never).props.count).toBe(
          expectedRows,
        );
      },
    );

    it('keeps the full skeleton when the network tier is unknown', () => {
      mockUseNetworkTier.mockReturnValue(null);

      const { UNSAFE_getByType } = renderLoadingPositions();

      expect(UNSAFE_getByType('PerpsRowSkeleton' as never)).toBeTruthy();
    });

    it('hides the positions loading skeleton when the network tier is NONE', () => {
      mockUseNetworkTier.mockReturnValue('NONE');

      const { UNSAFE_queryByType } = renderLoadingPositions();

      expect(UNSAFE_queryByType('PerpsRowSkeleton' as never)).toBeNull();
    });

    it('still shows positions already on the stream when the network tier is NONE', () => {
      mockUseNetworkTier.mockReturnValue('NONE');
      mockUsePerpsHomeData.mockReturnValue({
        ...mockDefaultData,
        positions: [{ symbol: 'ETH', providerId: 'hyperliquid' }],
        isLoading: { ...mockDefaultData.isLoading, positions: true },
      });

      const { UNSAFE_getByType, UNSAFE_queryByType } = render(
        <PerpsHomeView />,
      );

      expect(UNSAFE_getByType('PerpsCard' as never)).toBeTruthy();
      expect(UNSAFE_queryByType('PerpsRowSkeleton' as never)).toBeNull();
    });
  });
});
