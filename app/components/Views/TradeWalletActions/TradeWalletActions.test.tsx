import { act, fireEvent } from '@testing-library/react-native';
import { getHardwareTier } from '../../../util/deviceCapability';
import type { HardwareTier } from '../../../util/deviceCapability/types';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../hooks/useNetworkTier';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import type { useSafeAreaInsets } from 'react-native-safe-area-context';
import Routes from '../../../constants/navigation/Routes';
import { selectCanSignTransactions } from '../../../selectors/accountsController';
import {
  DeepPartial,
  renderScreen,
} from '../../../util/test/renderWithProvider';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { PerpsMode } from '@metamask/perps-controller';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { WalletActionsBottomSheetSelectorsIDs } from '../WalletActions/WalletActionsBottomSheet.testIds';
import { RootState } from '../../../reducers';
import {
  expectedUuid2,
  MOCK_ACCOUNTS_CONTROLLER_STATE,
} from '../../../util/test/accountsControllerTestUtils';
import { backgroundState } from '../../../util/test/initial-root-state';
import { mockNetworkState } from '../../../util/test/network';
import {
  selectEarnTradeMenuRowRedesignEnabled,
  selectStablecoinLendingEnabledFlag,
} from '../../UI/Earn/selectors/featureFlags';
import { selectPerpsEnabledFlag } from '../../UI/Perps';
import { selectPerpsProModeEnabledFlag } from '../../UI/Perps/selectors/featureFlags';
import {
  selectIsFirstTimePerpsUser,
  selectPerpsMode,
} from '../../UI/Perps/selectors/perpsController';
import {
  PredictEventValues,
  selectPredictAvailability,
} from '../../UI/PredictNext';
import { selectIsEvmNetworkSelected } from '../../../selectors/multichainNetworkController';
import { selectNativeTabBarEnabled } from '../../../selectors/featureFlagController/nativeTabBar';
import TradeWalletActions, {
  TRADE_FOCUSED_BORDER_OPACITY,
} from './TradeWalletActions';
import {
  shouldRunPerpsStreams,
  startPerpsSurfaceSession,
} from '../../UI/Perps/services/PerpsSurfaceActivation';
import { springboardEnter } from './TradeWalletActions.animations';
import { selectCollectiblesEnabled } from '#app/features/Collectibles/featureFlag';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { collectiblesRoutes } from '#app/features/Collectibles/navigation';
import {
  TRADE_TRAY_GLASS_FILL_OPACITY,
  TRADE_TRAY_GLASS_RADIUS,
} from '../../../component-library/components/Navigation/TabBarFloating/TabBarFloating.constants';

jest.mock('../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => null),
}));
jest.mock('../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => null),
}));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('1.0.0'),
}));

jest.mock('react-native-gesture-handler', () => {
  const RN = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  return {
    ...jest.requireActual('react-native-gesture-handler'),
    GestureHandlerRootView: RN.View,
    GestureHandlerRootViewContext: React.createContext(true),
  };
});

const mockWithTiming = jest.fn<number, [value: number, config?: unknown]>(
  (value) => value,
);
const mockWithSpring = jest.fn<number, [value: number, config?: unknown]>(
  (value) => value,
);
const mockAnimatedView = jest.fn();
jest.mock('react-native-reanimated', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Reanimated = jest.requireActual('react-native-reanimated/mock');

  // Runs a function-shaped entering animation on mount and a function-shaped
  // or builder-shaped exiting animation on unmount, as Reanimated would.
  const AnimatedView = ({
    entering,
    exiting,
    children,
    ...rest
  }: {
    entering?: () => unknown;
    exiting?:
      | (() => { callback?: (finished: boolean) => void })
      | { __invokeExit?: () => void };
    children?: React.ReactNode;
  }) => {
    mockAnimatedView({ entering, exiting, ...rest });
    React.useLayoutEffect(() => {
      entering?.();
      return () => {
        if (typeof exiting === 'function') {
          exiting().callback?.(true);
        } else {
          exiting?.__invokeExit?.();
        }
      };
    }, [entering, exiting]);

    return React.createElement(View, rest, children);
  };

  return {
    ...Reanimated,
    default: {
      ...Reanimated.default,
      View: AnimatedView,
    },
    FadeOutDown: {
      duration: () => ({
        withCallback: (callback: (finished: boolean) => void) => ({
          __invokeExit: () => {
            callback(true);
          },
        }),
      }),
    },
    FadeInDown: {
      duration: () => ({
        withInitialValues: () => ({}),
      }),
    },
    runOnJS: (fn: () => void) => fn,
    interpolate: (
      value: number,
      input: [number, number],
      output: [number, number],
    ) =>
      output[0] +
      ((value - input[0]) / (input[1] - input[0])) * (output[1] - output[0]),
    withSpring: (value: number, config?: unknown) =>
      mockWithSpring(value, config),
    withTiming: (
      value: number,
      config?: unknown,
      callback?: (finished: boolean) => void,
    ) => {
      const result = mockWithTiming(value, config);
      callback?.(true);
      return result;
    },
  };
});

jest.mock('#app/features/Collectibles/featureFlag', () => ({
  selectCollectiblesEnabled: jest.fn(),
}));

jest.mock('../../UI/Perps', () => ({
  selectPerpsEnabledFlag: jest.fn(),
}));

jest.mock('../../UI/Perps/selectors/perpsController', () => {
  const { PerpsMode: MockedPerpsMode } = jest.requireActual(
    '@metamask/perps-controller',
  );
  return {
    selectIsFirstTimePerpsUser: jest.fn(),
    selectPerpsMode: jest.fn(() => MockedPerpsMode.Lite),
    selectPerpsWatchlistMarkets: jest.fn(() => []),
  };
});

jest.mock('../../UI/Perps/selectors/featureFlags', () => ({
  selectPerpsProModeEnabledFlag: jest.fn(),
  selectPerpsWatchlistEnabledFlag: jest.fn(() => true),
}));

const mockHasCompletedPerpsModeSelection = jest.fn(() =>
  Promise.resolve(false),
);
jest.mock('../../UI/Perps/utils/perpsModeSelectionStorage', () => ({
  hasCompletedPerpsModeSelection: () => mockHasCompletedPerpsModeSelection(),
}));

// The PredictNext entry point's PredictRoot loads the whole Predict stack,
// which this suite's navigation mocks cannot satisfy.
jest.mock('../../UI/PredictNext/navigation/root/PredictRoot', () => ({
  __esModule: true,
  default: () => null,
}));

// Mock the selector's own module: a factory spreading the PredictNext entry
// point re-enters it mid-load through its import cycle with confirmations.
jest.mock(
  '../../UI/PredictNext/availability/selectPredictAvailability',
  () => ({ selectPredictAvailability: jest.fn() }),
);

jest.mock('../../UI/Earn/selectors/eligibility', () => ({
  selectIsEarnSectionEligible: jest.fn(),
}));

jest.mock('../../UI/Earn/selectors/featureFlags', () => ({
  selectEarnTradeMenuRowRedesignEnabled: jest.fn().mockReturnValue(false),
  selectPooledStakingEnabledFlag: jest.fn().mockReturnValue(false),
  selectStablecoinLendingEnabledFlag: jest.fn().mockReturnValue(false),
}));

jest.mock('../../../selectors/earnController/earn', () => ({
  earnSelectors: {
    selectEarnTokens: jest.fn().mockReturnValue({
      earnTokens: [],
    }),
  },
}));

jest.mock('../../UI/Stake/hooks/useStakingEligibility', () => ({
  __esModule: true,
  default: jest.fn().mockReturnValue({
    isEligible: true,
    isLoadingEligibility: false,
    error: null,
    refreshPooledStakingEligibility: jest.fn(),
  }),
}));

jest.mock('@metamask/bridge-controller', () => {
  const actual = jest.requireActual('@metamask/bridge-controller');
  return {
    ...actual,
    getNativeAssetForChainId: jest.fn((chainId) => {
      if (chainId === 'solana:mainnet') {
        return actual.getNativeAssetForChainId(
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        );
      }
      return actual.getNativeAssetForChainId(chainId);
    }),
  };
});

let mockIsTradeFocusedArm = false;
jest.mock('../../../hooks/useABTest', () => ({
  useABTest: () => {
    const { HEADER_NAV_BAR_VARIANTS } = jest.requireActual(
      '../Homepage/abTestConfig',
    );
    const variantName = mockIsTradeFocusedArm ? 'tradeFocused' : 'control';
    return {
      variant: HEADER_NAV_BAR_VARIANTS[variantName],
      variantName,
      isActive: mockIsTradeFocusedArm,
    };
  },
}));

let mockIsGlassEnabled = false;
const mockGlassView = jest.fn();
jest.mock('../../../component-library/hooks/useLiquidGlass', () => ({
  useLiquidGlass: () => ({
    isGlassEnabled: mockIsGlassEnabled,
    glassColorScheme: 'dark',
  }),
}));
jest.mock('expo-glass-effect', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    GlassView: (props: Record<string, unknown>) => {
      mockGlassView(props);
      return ReactActual.createElement(View, props);
    },
  };
});

let mockIsBlurAvailable = true;
jest.mock('../../../component-library/hooks/useBlurMaterial', () => ({
  BLUR_INTENSITY: 60,
  useBlurMaterial: () => ({
    isBlurAvailable: mockIsBlurAvailable,
    colorScheme: 'dark',
    tint: 'systemChromeMaterialDark',
  }),
}));

const mockOverlayWithHole = jest.fn();
jest.mock('./components/OverlayWithHole', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      mockOverlayWithHole(props);
      return ReactActual.createElement(View, props);
    },
  };
});

const mockBlurView = jest.fn();
jest.mock('expo-blur', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    BlurView: (props: Record<string, unknown>) => {
      mockBlurView(props);
      return ReactActual.createElement(View, props);
    },
  };
});

jest.mock('../../../selectors/networkController', () => ({
  ...jest.requireActual('../../../selectors/networkController'),
  selectChainId: jest.fn().mockReturnValue('0x1'),
  selectEvmChainId: jest.fn().mockReturnValue('0x1'),
  chainIdSelector: jest.fn().mockReturnValue('0x1'),
  selectProviderConfig: jest.fn().mockReturnValue({
    chainId: '0x1',
    type: 'mainnet',
    rpcUrl: 'https://mainnet.infura.io/v3/123',
    ticker: 'ETH',
    nickname: 'Ethereum Mainnet',
  }),
  selectEvmTicker: jest.fn().mockReturnValue('ETH'),
  selectNativeCurrencyByChainId: jest.fn(),
  selectSelectedNetworkClientId: jest.fn().mockReturnValue('mainnet'),
  selectNetworkClientId: jest.fn().mockReturnValue('mainnet'),
  selectEvmNetworkConfigurationsByChainId: jest.fn().mockReturnValue({}),
  selectRpcUrl: jest.fn().mockReturnValue('https://mainnet.infura.io/v3/123'),
}));

jest.mock('../../../core/Multichain/utils', () => ({
  isNonEvmChainId: jest.fn().mockReturnValue(false),
}));

jest.mock('../../../selectors/multichainNetworkController', () => ({
  ...jest.requireActual('../../../selectors/multichainNetworkController'),
  selectIsEvmNetworkSelected: jest.fn().mockReturnValue(true),
}));

jest.mock('../../../selectors/accountsController', () => {
  const {
    EthAccountType: MockEthAccountType,
    // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
  } = require('@metamask/keyring-api');
  return {
    ...jest.requireActual('../../../selectors/accountsController'),
    selectSelectedInternalAccount: jest.fn().mockReturnValue({
      id: 'mock-account-id',
      type: MockEthAccountType.Eoa,
      metadata: {},
    }),
    selectSelectedInternalAccountAddress: jest.fn().mockReturnValue('0x123'),
    selectCanSignTransactions: jest.fn().mockReturnValue(true),
  };
});

jest.mock('../../../selectors/tokensController', () => ({
  selectAllTokens: jest.fn().mockReturnValue([]),
  selectTokens: jest.fn().mockReturnValue([]),
}));

jest.mock('../../../selectors/tokenBalancesController', () => ({
  ...jest.requireActual('../../../selectors/tokenBalancesController'),
  selectTokenBalancesControllerState: jest.fn().mockReturnValue({}),
}));

jest.mock('../../../reducers/swaps', () => ({
  ...jest.requireActual('../../../reducers/swaps'),
  swapsTokensWithBalanceSelector: jest.fn().mockReturnValue([]),
  swapsControllerAndUserTokens: jest.fn().mockReturnValue([]),
}));

jest.mock('../../../core/redux/slices/bridge', () => ({
  ...jest.requireActual('../../../core/redux/slices/bridge'),
  selectEnabledSourceChains: jest.fn().mockReturnValue([]),
}));

jest.mock('../../UI/Earn/hooks/useEarnHighestRate', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn();
const mockLegacyEvent = { event: 'EARN_BUTTON_CLICKED' };
const mockLegacyEventBuilder = {
  addProperties: jest.fn(),
  build: jest.fn().mockReturnValue(mockLegacyEvent),
};

jest.mock('../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

const mockGoToSwaps = jest.fn();
jest.mock('../../UI/Bridge/hooks/useSwapBridgeNavigation', () => ({
  useSwapBridgeNavigation: () => ({
    goToSwaps: mockGoToSwaps,
  }),
  SwapBridgeNavigationLocation: {
    TabBar: 'TabBar',
    TokenDetails: 'TokenDetails',
    Swaps: 'Swaps',
  },
}));

// AppConstants is a default export, so the override must keep the module's
// default; spreading the module itself hides every real constant.
jest.mock('../../../core/AppConstants', () => {
  const actual = jest.requireActual('../../../core/AppConstants').default;

  return {
    __esModule: true,
    default: {
      ...actual,
      SWAPS: {
        ACTIVE: true,
      },
      BUNDLE_IDS: {
        ANDROID: 'io.metamask',
        IOS: '1438144202',
      },
      MM_UNIVERSAL_LINK_HOST: 'metamask.app.link',
      WALLET_CONNECT: {
        PROJECT_ID: 'test-project-id',
      },
      BRIDGE: {
        ACTIVE: true,
        URL: 'https://bridge.metamask.io',
      },
    },
  };
});

jest.mock('../../../selectors/featureFlagController/nativeTabBar', () => ({
  selectNativeTabBarEnabled: jest.fn(),
}));

const mockInitialState: DeepPartial<RootState> = {
  swaps: { '0x1': { isLive: true }, hasOnboarded: false, isLive: true },
  fiatOrders: {
    networks: [
      {
        active: true,
        chainId: '1',
        chainName: 'Ethereum Mainnet',
        nativeTokenSupported: true,
      },
    ],
  },
  engine: {
    backgroundState: {
      ...backgroundState,
      NetworkController: {
        ...mockNetworkState({
          chainId: CHAIN_IDS.MAINNET,
          id: 'mainnet',
          nickname: 'Ethereum Mainnet',
          ticker: 'ETH',
        }),
      },
      AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
      RemoteFeatureFlagController: {
        ...backgroundState.RemoteFeatureFlagController,
        remoteFeatureFlags: {
          ...backgroundState.RemoteFeatureFlagController.remoteFeatureFlags,
          bridgeConfig: {
            refreshRate: 3,
            maxRefreshCount: 1,
            support: true,
            chains: {
              '1': {
                isActiveSrc: true,
                isActiveDest: true,
              },
              '10': {
                isActiveSrc: true,
                isActiveDest: true,
              },
              '59144': {
                isActiveSrc: true,
                isActiveDest: true,
              },
              '120': {
                isActiveSrc: true,
                isActiveDest: true,
              },
              '137': {
                isActiveSrc: true,
                isActiveDest: true,
              },
              '11111': {
                isActiveSrc: true,
                isActiveDest: true,
              },
              '1151111081099710': {
                isActiveSrc: true,
                isActiveDest: true,
              },
            },
          },
        },
      },
    },
  },
};

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockParentGoBack = jest.fn();
let mockParentCanGoBack = true;

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
      getParent: () => ({
        goBack: mockParentGoBack,
        canGoBack: () => mockParentCanGoBack,
      }),
    }),
  };
});

const pressActionButton = async (
  getByTestId: ReturnType<typeof renderScreen>['getByTestId'],
  testId: string,
) => {
  await act(async () => {
    fireEvent.press(getByTestId(testId));
    // Flush async post-dismiss callbacks (e.g. mode-selection storage check).
    await Promise.resolve();
  });
};

const mockOnDismiss = jest.fn();
const mockUseParams = jest.fn();

jest.mock('../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../util/navigation/navUtils'),
  useParams: () => mockUseParams(),
}));

describe('TradeWalletActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParentCanGoBack = true;
    mockHasCompletedPerpsModeSelection.mockResolvedValue(false);
    jest.mocked(selectEarnTradeMenuRowRedesignEnabled).mockReturnValue(false);
    jest.mocked(selectStablecoinLendingEnabledFlag).mockReturnValue(false);
    (
      selectPerpsProModeEnabledFlag as jest.MockedFunction<
        typeof selectPerpsProModeEnabledFlag
      >
    ).mockReturnValue(false);
    (
      selectPerpsMode as jest.MockedFunction<typeof selectPerpsMode>
    ).mockReturnValue(PerpsMode.Lite);
    jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        callback(0);
        return 0;
      });
    jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({
      remove: jest.fn(),
    });
    (selectCanSignTransactions as unknown as jest.Mock).mockReturnValue(true);
    mockCreateEventBuilder.mockReturnValue(mockLegacyEventBuilder);
    mockLegacyEventBuilder.addProperties.mockReturnValue(
      mockLegacyEventBuilder,
    );

    mockUseParams.mockReturnValue({
      onDismiss: mockOnDismiss,
      buttonLayout: {
        height: 100,
        width: 100,
        x: 654,
        y: 321,
      },
    });

    jest.mocked(selectNativeTabBarEnabled).mockReturnValue(true);
  });

  afterEach(() => {
    mockNavigate.mockClear();
    mockGoBack.mockClear();
    mockParentGoBack.mockClear();
    mockGoToSwaps.mockClear();
    jest.restoreAllMocks();
  });

  it('should renderScreen correctly', () => {
    const { getByTestId, queryByText, queryByTestId } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockInitialState,
      },
    );

    expect(
      queryByTestId(WalletActionsBottomSheetSelectorsIDs.BATCH_SELL_BUTTON),
    ).toBeNull();
    expect(queryByText('New')).toBeNull();
    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON),
    ).toBeDefined();
    // Feature flag is disabled by default
    expect(
      queryByTestId(WalletActionsBottomSheetSelectorsIDs.EARN_BUTTON),
    ).toBeNull();
    // Feature flag is disabled by default
    expect(
      queryByTestId(WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON),
    ).toBeNull();
    // Feature flag is disabled by default
    expect(
      queryByTestId(WalletActionsBottomSheetSelectorsIDs.PREDICT_BUTTON),
    ).toBeNull();
  });

  it('shows the collectibles row when the flag is on', () => {
    jest.mocked(selectCollectiblesEnabled).mockReturnValue(true);

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      { name: 'TradeWalletActions' },
      { state: mockInitialState },
    );

    expect(getByTestId(collectiblesTestIds.tradeMenuItem)).toBeOnTheScreen();
  });

  it('hides the collectibles row when the flag is off', () => {
    jest.mocked(selectCollectiblesEnabled).mockReturnValue(false);

    const { queryByTestId } = renderScreen(
      TradeWalletActions,
      { name: 'TradeWalletActions' },
      { state: mockInitialState },
    );

    expect(queryByTestId(collectiblesTestIds.tradeMenuItem)).toBeNull();
  });

  it('renders the notched bottom edge by default', () => {
    const { getByTestId } = renderScreen(
      TradeWalletActions,
      { name: 'TradeWalletActions' },
      { state: mockInitialState },
    );

    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_BOTTOM_STROKE),
    ).toBeOnTheScreen();
  });

  it('drops the bottom notch when the opener asks for a plain sheet', () => {
    mockUseParams.mockReturnValue({
      onDismiss: mockOnDismiss,
      buttonLayout: { height: 100, width: 100, x: 654, y: 321 },
      hasBottomNotch: false,
    });

    const { getByTestId, queryByTestId } = renderScreen(
      TradeWalletActions,
      { name: 'TradeWalletActions' },
      { state: mockInitialState },
    );

    expect(
      queryByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_BOTTOM_STROKE),
    ).not.toBeOnTheScreen();
    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON),
    ).toBeOnTheScreen();
  });

  it('cuts the overlay hole at the measured button without a status-bar offset on Android', () => {
    const originalOS = Platform.OS;
    Platform.OS = 'android';
    jest
      .spyOn(
        jest.requireMock<{
          useSafeAreaInsets: typeof useSafeAreaInsets;
        }>('react-native-safe-area-context'),
        'useSafeAreaInsets',
      )
      .mockReturnValue({
        top: 48,
        right: 0,
        bottom: 48,
        left: 0,
      });
    mockOverlayWithHole.mockClear();

    try {
      renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );
    } finally {
      Platform.OS = originalOS;
    }

    expect(mockOverlayWithHole).toHaveBeenLastCalledWith(
      expect.objectContaining({ circleY: 371, height: 844 }),
    );
  });

  describe('blur in the trade-focused arm', () => {
    const plainSheetParams = {
      onDismiss: mockOnDismiss,
      buttonLayout: { height: 100, width: 100, x: 654, y: 321 },
      hasBottomNotch: false,
    };

    beforeEach(() => {
      mockBlurView.mockClear();
      mockOverlayWithHole.mockClear();
      mockWithTiming.mockClear();
      mockIsBlurAvailable = true;
    });

    afterEach(() => {
      mockIsTradeFocusedArm = false;
    });

    it('dims the backdrop lightly in the trade-focused arm', () => {
      mockIsTradeFocusedArm = true;

      renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(mockOverlayWithHole).toHaveBeenCalled();
      expect(mockWithTiming).toHaveBeenCalledWith(0.2, expect.anything());
    });

    it('dims the backdrop fully outside the trade-focused arm', () => {
      renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(mockOverlayWithHole).toHaveBeenCalled();
      expect(mockWithTiming).not.toHaveBeenCalledWith(0.2, expect.anything());
      expect(mockWithTiming).toHaveBeenCalledWith(1, expect.anything());
    });

    it('draws the plain sheet on the system blur in the trade-focused arm', () => {
      mockIsTradeFocusedArm = true;
      mockUseParams.mockReturnValue(plainSheetParams);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(
        getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER),
      ).toBeOnTheScreen();
      expect(mockBlurView).toHaveBeenCalledWith(
        expect.objectContaining({
          tint: 'systemChromeMaterialDark',
          intensity: 60,
        }),
      );
      // No dimmed backdrop in this arm, so the sheet needs its own edge.
      const [blurProps] = mockBlurView.mock.calls[0];
      const blurStyle = StyleSheet.flatten(blurProps.style);
      expect(blurStyle).toMatchObject({
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: TRADE_TRAY_GLASS_RADIUS,
        borderCurve: 'continuous',
      });
      expect(blurStyle.borderColor).toMatch(
        new RegExp(`^rgba\\(.*, ${TRADE_FOCUSED_BORDER_OPACITY}\\)$`),
      );
    });

    it('keeps the plain sheet opaque outside the trade-focused arm', () => {
      mockUseParams.mockReturnValue(plainSheetParams);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(
        getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER),
      ).toBeOnTheScreen();
      expect(mockBlurView).not.toHaveBeenCalled();
    });

    it('keeps the plain sheet opaque where no blur can be drawn', () => {
      mockIsTradeFocusedArm = true;
      mockIsBlurAvailable = false;
      mockUseParams.mockReturnValue(plainSheetParams);

      renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(mockBlurView).not.toHaveBeenCalled();
    });

    it('never blurs the notched sheet, whose seam needs a solid fill', () => {
      mockIsTradeFocusedArm = true;

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(
        getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_BOTTOM_STROKE),
      ).toBeOnTheScreen();
      expect(mockBlurView).not.toHaveBeenCalled();
    });
  });

  describe('Liquid Glass sheet', () => {
    const nativeTrayParams = {
      onDismiss: mockOnDismiss,
      hasBottomNotch: false,
      anchorsToTabBar: true,
    };

    beforeEach(() => {
      mockIsGlassEnabled = true;
    });

    afterEach(() => {
      mockIsGlassEnabled = false;
      mockIsTradeFocusedArm = false;
    });

    it('draws the plain sheet as glass in the app theme, with the tuned fill and hairline on continuous corners', () => {
      mockUseParams.mockReturnValue(nativeTrayParams);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(
        getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER),
      ).toBeOnTheScreen();
      expect(mockGlassView).toHaveBeenCalledWith(
        expect.objectContaining({
          glassEffectStyle: 'regular',
          colorScheme: 'dark',
        }),
      );
      const [glassProps] = mockGlassView.mock.calls[0];
      expect(StyleSheet.flatten(glassProps.style)).toMatchObject({
        borderRadius: TRADE_TRAY_GLASS_RADIUS,
        borderCurve: 'continuous',
      });
      // The hairline must clip, or React Native draws its border with circular arcs.
      expect(
        getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_GLASS_BORDER),
      ).toHaveStyle({
        borderWidth: StyleSheet.hairlineWidth,
        borderCurve: 'continuous',
        overflow: 'hidden',
      });
      const fill = jest
        .mocked(
          getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER),
        )
        .children.find((child) => {
          if (typeof child === 'string') {
            return false;
          }
          const style = StyleSheet.flatten(child.props.style);
          return (
            style?.opacity === TRADE_TRAY_GLASS_FILL_OPACITY &&
            style?.borderCurve === 'continuous'
          );
        });
      expect(fill).toBeDefined();
    });

    it('takes precedence over the blur sheet in the trade-focused arm', () => {
      mockIsTradeFocusedArm = true;
      mockUseParams.mockReturnValue(nativeTrayParams);

      renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(mockGlassView).toHaveBeenCalled();
      expect(mockBlurView).not.toHaveBeenCalled();
    });

    it('never draws the notched sheet as glass', () => {
      mockUseParams.mockReturnValue({
        onDismiss: mockOnDismiss,
        buttonLayout: { height: 100, width: 100, x: 654, y: 321 },
      });

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      expect(mockGlassView).not.toHaveBeenCalled();
      expect(
        getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_BOTTOM_STROKE),
      ).toBeOnTheScreen();
      // The notch's SVG bottom edge is cut to the sheet's original corners.
      expect(
        getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER),
      ).not.toHaveStyle({ borderRadius: TRADE_TRAY_GLASS_RADIUS });
    });

    const fallbackPlatforms: (typeof Platform.OS)[] = ['ios', 'android'];

    it.each(fallbackPlatforms)(
      'falls back to the opaque sheet on the tray corners on %s when glass is unavailable',
      (os) => {
        const originalOS = Platform.OS;
        Platform.OS = os;
        mockIsGlassEnabled = false;
        mockUseParams.mockReturnValue(nativeTrayParams);

        try {
          const { getByTestId } = renderScreen(
            TradeWalletActions,
            { name: 'TradeWalletActions' },
            { state: mockInitialState },
          );

          expect(mockGlassView).not.toHaveBeenCalled();
          expect(
            getByTestId(WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER),
          ).toHaveStyle({
            borderRadius: TRADE_TRAY_GLASS_RADIUS,
            overflow: 'hidden',
          });
        } finally {
          Platform.OS = originalOS;
        }
      },
    );
  });

  describe('glass morph menu', () => {
    const morphParams = {
      onDismiss: mockOnDismiss,
      buttonLayout: { height: 100, width: 100, x: 654, y: 321 },
      hasBottomNotch: false,
    };
    const TRAY_HEIGHT = 240;

    const renderMorphTray = () => {
      const screen = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      // The surface only knows where to grow to once the rows have measured.
      const [contentProps] = mockAnimatedView.mock.calls.find(
        ([props]) => props.onLayout,
      ) as [{ onLayout: (event: unknown) => void }];
      act(() => {
        contentProps.onLayout({
          nativeEvent: { layout: { height: TRAY_HEIGHT } },
        });
      });

      return screen;
    };

    beforeEach(() => {
      mockIsTradeFocusedArm = true;
      mockIsGlassEnabled = true;
      mockUseParams.mockReturnValue(morphParams);
      mockAnimatedView.mockClear();
      mockGlassView.mockClear();
      mockWithSpring.mockClear();
      mockWithTiming.mockClear();
    });

    afterEach(() => {
      mockIsTradeFocusedArm = false;
      mockIsGlassEnabled = false;
    });

    it('grows the glass surface out of the button instead of scaling it', () => {
      renderMorphTray();

      expect(mockAnimatedView).not.toHaveBeenCalledWith(
        expect.objectContaining({ entering: springboardEnter }),
      );
      expect(mockWithSpring).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ stiffness: 322, damping: 26 }),
      );

      // The surface starts as the button's own circle and is clipped to it, so
      // the rows are revealed by the growing frame rather than scaled into it.
      // The last render is the one after the rows reported their height.
      const morphCalls = mockAnimatedView.mock.calls.filter(([props]) => {
        const style = StyleSheet.flatten(props.style);
        return style?.overflow === 'hidden';
      });
      expect(StyleSheet.flatten(morphCalls.at(-1)?.[0].style)).toMatchObject({
        left: morphParams.buttonLayout.x,
        width: morphParams.buttonLayout.width,
        height: morphParams.buttonLayout.height,
        borderRadius: morphParams.buttonLayout.height / 2,
        // The clip and hairline follow the glass's continuous corners.
        borderCurve: 'continuous',
      });
    });

    it('draws the rows on the glass surface rather than inside it', () => {
      renderMorphTray();

      expect(mockGlassView).toHaveBeenCalledWith(
        expect.objectContaining({
          glassEffectStyle: 'regular',
          testID: WalletActionsBottomSheetSelectorsIDs.MENU_CONTAINER,
        }),
      );
      const [glassProps] = mockGlassView.mock.calls[0];
      expect(StyleSheet.flatten(glassProps.style)).toMatchObject(
        StyleSheet.flatten(StyleSheet.absoluteFill),
      );
    });

    it('collapses back into the button and then dismisses', async () => {
      const { getByTestId } = renderMorphTray();
      mockWithTiming.mockClear();

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON,
      );

      expect(mockOnDismiss).toHaveBeenCalled();
      expect(mockWithTiming).toHaveBeenCalledWith(
        0,
        expect.objectContaining({ duration: 180 }),
      );
      expect(mockParentGoBack).toHaveBeenCalled();
      expect(mockGoToSwaps).toHaveBeenCalled();
    });
  });

  describe('SpringBoard menu', () => {
    const renderTray = () =>
      renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

    beforeEach(() => {
      mockIsTradeFocusedArm = true;
      mockAnimatedView.mockClear();
      mockWithSpring.mockClear();
      mockWithTiming.mockClear();
    });

    afterEach(() => {
      mockIsTradeFocusedArm = false;
    });

    it('pops the menu out from the measured tab-bar button', () => {
      renderTray();

      expect(mockAnimatedView).toHaveBeenCalledWith(
        expect.objectContaining({
          entering: springboardEnter,
          style: { transformOrigin: [704, '100%', 0] },
        }),
      );
      expect(mockWithSpring).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ stiffness: 322, damping: 26 }),
      );
      expect(mockWithTiming).not.toHaveBeenCalledWith(
        1,
        expect.objectContaining({ duration: 150 }),
      );
    });

    it('pops the menu out from the trailing edge when the native bar cannot be measured', () => {
      mockUseParams.mockReturnValue({
        onDismiss: mockOnDismiss,
        hasBottomNotch: false,
        anchorsToTabBar: true,
      });

      renderTray();

      expect(mockAnimatedView).toHaveBeenCalledWith(
        expect.objectContaining({
          entering: springboardEnter,
          style: { transformOrigin: 'right bottom' },
        }),
      );
    });

    it('shrinks the menu back and dismisses once the pop-out finishes', async () => {
      const { getByTestId } = renderTray();

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON,
      );

      expect(mockOnDismiss).toHaveBeenCalled();
      expect(mockWithTiming).toHaveBeenCalledWith(
        0,
        expect.objectContaining({ duration: 110 }),
      );
      expect(mockWithTiming).toHaveBeenCalledWith(
        0.9,
        expect.objectContaining({ duration: 120 }),
      );
      expect(mockParentGoBack).toHaveBeenCalled();
      expect(mockGoToSwaps).toHaveBeenCalled();
    });

    it('keeps the sliding tray when the native bar is switched off', () => {
      jest.mocked(selectNativeTabBarEnabled).mockReturnValue(false);

      renderTray();

      expect(mockWithSpring).not.toHaveBeenCalled();
      expect(mockAnimatedView).not.toHaveBeenCalledWith(
        expect.objectContaining({ entering: springboardEnter }),
      );
      expect(mockWithTiming).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ duration: 150 }),
      );
    });

    it('keeps the sliding tray outside the trade-focused arm', () => {
      mockIsTradeFocusedArm = false;

      renderTray();

      expect(mockWithSpring).not.toHaveBeenCalled();
      expect(mockAnimatedView).not.toHaveBeenCalledWith(
        expect.objectContaining({ entering: springboardEnter }),
      );
      expect(mockWithTiming).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ duration: 150 }),
      );
    });
  });

  it('renders without the overlay cut-out when the opener has not measured yet', () => {
    // Both openers measure asynchronously; a tap can beat the measurement.
    mockUseParams.mockReturnValue({ onDismiss: mockOnDismiss });

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      { name: 'TradeWalletActions' },
      { state: mockInitialState },
    );

    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON),
    ).toBeOnTheScreen();
  });

  it('renders the legacy Earn button when user is eligible and feature is enabled', () => {
    jest.mocked(selectEarnTradeMenuRowRedesignEnabled).mockReturnValue(false);
    jest.mocked(selectStablecoinLendingEnabledFlag).mockReturnValue(true);

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockInitialState,
      },
    );

    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.EARN_BUTTON),
    ).toBeOnTheScreen();
  });

  it('should render the Perpetuals button if the Perps feature flag is enabled', () => {
    (
      selectPerpsEnabledFlag as jest.MockedFunction<
        typeof selectPerpsEnabledFlag
      >
    ).mockReturnValue(true);

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockInitialState,
      },
    );

    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON),
    ).toBeDefined();
  });

  it.each<{
    isPerpsEnabled: boolean;
    canSign: boolean;
    tier: NetworkTier | null;
    hardware?: HardwareTier;
    prewarms: boolean;
  }>([
    { isPerpsEnabled: true, canSign: true, tier: null, prewarms: true },
    { isPerpsEnabled: true, canSign: true, tier: 'WIFI', prewarms: true },
    {
      isPerpsEnabled: true,
      canSign: true,
      tier: 'SLOW_CELLULAR',
      prewarms: false,
    },
    {
      isPerpsEnabled: true,
      canSign: true,
      tier: 'WIFI',
      hardware: 'LOW',
      prewarms: false,
    },
    { isPerpsEnabled: false, canSign: true, tier: null, prewarms: false },
    { isPerpsEnabled: true, canSign: false, tier: null, prewarms: false },
  ])(
    'runs the Perps streams while open only when Perps can be picked: %p',
    ({ isPerpsEnabled, canSign, tier, hardware = null, prewarms }) => {
      jest.mocked(getHardwareTier).mockReturnValue(hardware);
      jest.mocked(useNetworkTier).mockReturnValue(tier);
      jest.mocked(selectPerpsEnabledFlag).mockReturnValue(isPerpsEnabled);
      jest.mocked(selectCanSignTransactions).mockReturnValue(canSign);
      startPerpsSurfaceSession();
      expect(shouldRunPerpsStreams()).toBe(false);

      const { unmount } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );
      expect(shouldRunPerpsStreams()).toBe(prewarms);

      jest.useFakeTimers();
      unmount();
      jest.advanceTimersByTime(5_000);
      jest.useRealTimers();
      expect(shouldRunPerpsStreams()).toBe(false);
    },
  );

  it('does not render Lite or Pro tags on the Perps row', () => {
    (
      selectPerpsEnabledFlag as jest.MockedFunction<
        typeof selectPerpsEnabledFlag
      >
    ).mockReturnValue(true);
    (
      selectPerpsProModeEnabledFlag as jest.MockedFunction<
        typeof selectPerpsProModeEnabledFlag
      >
    ).mockReturnValue(true);

    const { getByTestId, queryByText } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockInitialState,
      },
    );

    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON),
    ).toBeDefined();
    expect(queryByText('Lite')).toBeNull();
    expect(queryByText('Pro')).toBeNull();
  });

  it('should render the Predict button if the Predict feature flag is enabled', () => {
    (
      selectPredictAvailability as jest.MockedFunction<
        typeof selectPredictAvailability
      >
    ).mockReturnValue(true);

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockInitialState,
      },
    );

    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.PREDICT_BUTTON),
    ).toBeDefined();
  });

  it('should set up perps navigation to markets for returning users', () => {
    (
      selectPerpsEnabledFlag as jest.MockedFunction<
        typeof selectPerpsEnabledFlag
      >
    ).mockReturnValue(true);
    (
      selectIsFirstTimePerpsUser as jest.MockedFunction<
        typeof selectIsFirstTimePerpsUser
      >
    ).mockReturnValue(false);

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockInitialState,
      },
    );

    const perpsButton = getByTestId(
      WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON,
    );

    // Verify button exists and is enabled for returning users
    expect(perpsButton).toBeDefined();
    expect(perpsButton).toBeEnabled();
  });

  it('should set up perps navigation to tutorial for first-time users', () => {
    (
      selectPerpsEnabledFlag as jest.MockedFunction<
        typeof selectPerpsEnabledFlag
      >
    ).mockReturnValue(true);
    (
      selectIsFirstTimePerpsUser as jest.MockedFunction<
        typeof selectIsFirstTimePerpsUser
      >
    ).mockReturnValue(true);

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockInitialState,
      },
    );

    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON),
    ).toBeDefined();
  });

  it('registers a hardware back handler that dismisses the sheet', () => {
    jest.mocked(selectStablecoinLendingEnabledFlag).mockReturnValue(true);
    (
      selectPerpsEnabledFlag as jest.MockedFunction<
        typeof selectPerpsEnabledFlag
      >
    ).mockReturnValue(true);
    (
      selectPredictAvailability as jest.MockedFunction<
        typeof selectPredictAvailability
      >
    ).mockReturnValue(true);
    (selectCanSignTransactions as unknown as jest.Mock).mockReturnValue(false);

    const mockStateWithoutSigningAndStablecoinLendingEnabled: DeepPartial<RootState> =
      {
        ...mockInitialState,
        engine: {
          ...mockInitialState.engine,
          backgroundState: {
            ...mockInitialState.engine?.backgroundState,
            AccountsController: {
              ...MOCK_ACCOUNTS_CONTROLLER_STATE,
              internalAccounts: {
                ...MOCK_ACCOUNTS_CONTROLLER_STATE.internalAccounts,
                accounts: {
                  ...MOCK_ACCOUNTS_CONTROLLER_STATE.internalAccounts.accounts,
                  [expectedUuid2]: {
                    ...MOCK_ACCOUNTS_CONTROLLER_STATE.internalAccounts.accounts[
                      expectedUuid2
                    ],
                    methods: [],
                  },
                },
              },
            },
          },
        },
      };

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockStateWithoutSigningAndStablecoinLendingEnabled,
      },
    );

    const swapButton = getByTestId(
      WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON,
    );
    const earnButton = getByTestId(
      WalletActionsBottomSheetSelectorsIDs.EARN_BUTTON,
    );
    const perpsButton = getByTestId(
      WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON,
    );
    const predictButton = getByTestId(
      WalletActionsBottomSheetSelectorsIDs.PREDICT_BUTTON,
    );

    // Test that disabled buttons don't execute their actions when pressed
    fireEvent.press(swapButton);
    fireEvent.press(earnButton);
    fireEvent.press(perpsButton);
    fireEvent.press(predictButton);

    // Since buttons are disabled, none of the mock functions should be called
    expect(mockOnDismiss).not.toHaveBeenCalled();
  });

  it('should show Predict button on non-EVM networks', () => {
    (
      selectPredictAvailability as jest.MockedFunction<
        typeof selectPredictAvailability
      >
    ).mockReturnValue(true);
    (
      selectIsEvmNetworkSelected as jest.MockedFunction<
        typeof selectIsEvmNetworkSelected
      >
    ).mockReturnValue(false);

    const mockNonEvmState: DeepPartial<RootState> = {
      ...mockInitialState,
    };

    const { getByTestId } = renderScreen(
      TradeWalletActions,
      {
        name: 'TradeWalletActions',
      },
      {
        state: mockNonEvmState,
      },
    );

    expect(
      getByTestId(WalletActionsBottomSheetSelectorsIDs.PREDICT_BUTTON),
    ).toBeOnTheScreen();
  });

  describe('action navigation', () => {
    // Press-to-destination stays here. TradeWalletActions navigates only after
    // a Reanimated exit callback and requestAnimationFrame. Component-view
    // tests do not flush that callback, so the Perps route probe never mounts.
    // WalletActions.view.test.tsx covers the same Pro header targets with real
    // Redux state.
    it('calls goToSwaps after dismissing RootModalFlow when Swap is pressed', async () => {
      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON,
      );

      expect(mockOnDismiss).toHaveBeenCalled();
      expect(mockParentGoBack).toHaveBeenCalled();
      expect(mockGoToSwaps).toHaveBeenCalled();
    });

    it('navigates to Perps home after dismissing RootModalFlow for returning users', async () => {
      (
        selectPerpsEnabledFlag as jest.MockedFunction<
          typeof selectPerpsEnabledFlag
        >
      ).mockReturnValue(true);
      (
        selectIsFirstTimePerpsUser as jest.MockedFunction<
          typeof selectIsFirstTimePerpsUser
        >
      ).mockReturnValue(false);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON,
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.PERPS_HOME,
        params: {},
      });
    });

    it('navigates to the market list instead of Perps home when Pro mode is already active', async () => {
      (
        selectPerpsEnabledFlag as jest.MockedFunction<
          typeof selectPerpsEnabledFlag
        >
      ).mockReturnValue(true);
      (
        selectIsFirstTimePerpsUser as jest.MockedFunction<
          typeof selectIsFirstTimePerpsUser
        >
      ).mockReturnValue(false);
      (
        selectPerpsProModeEnabledFlag as jest.MockedFunction<
          typeof selectPerpsProModeEnabledFlag
        >
      ).mockReturnValue(true);
      (
        selectPerpsMode as jest.MockedFunction<typeof selectPerpsMode>
      ).mockReturnValue(PerpsMode.Pro);
      mockHasCompletedPerpsModeSelection.mockResolvedValue(true);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON,
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_LIST,
        params: {
          showWatchlistOnly: false,
          defaultMarketTypeFilter: 'all',
        },
      });
    });

    it('navigates to Perps tutorial after dismissing RootModalFlow for first-time users', async () => {
      (
        selectPerpsEnabledFlag as jest.MockedFunction<
          typeof selectPerpsEnabledFlag
        >
      ).mockReturnValue(true);
      (
        selectIsFirstTimePerpsUser as jest.MockedFunction<
          typeof selectIsFirstTimePerpsUser
        >
      ).mockReturnValue(true);
      (
        selectPerpsProModeEnabledFlag as jest.MockedFunction<
          typeof selectPerpsProModeEnabledFlag
        >
      ).mockReturnValue(false);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON,
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.TUTORIAL);
    });

    it('opens the mode selection sheet when Pro mode is enabled and mode has not been chosen', async () => {
      (
        selectPerpsEnabledFlag as jest.MockedFunction<
          typeof selectPerpsEnabledFlag
        >
      ).mockReturnValue(true);
      (
        selectIsFirstTimePerpsUser as jest.MockedFunction<
          typeof selectIsFirstTimePerpsUser
        >
      ).mockReturnValue(false);
      (
        selectPerpsProModeEnabledFlag as jest.MockedFunction<
          typeof selectPerpsProModeEnabledFlag
        >
      ).mockReturnValue(true);
      mockHasCompletedPerpsModeSelection.mockResolvedValue(false);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON,
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
        screen: Routes.PERPS.MODALS.MODE_SELECTION,
        params: {
          entry: 'trade',
          source: 'trade_menu_action',
        },
      });
    });

    it('skips the mode selection sheet when the user has already chosen a mode', async () => {
      (
        selectPerpsEnabledFlag as jest.MockedFunction<
          typeof selectPerpsEnabledFlag
        >
      ).mockReturnValue(true);
      (
        selectIsFirstTimePerpsUser as jest.MockedFunction<
          typeof selectIsFirstTimePerpsUser
        >
      ).mockReturnValue(false);
      (
        selectPerpsProModeEnabledFlag as jest.MockedFunction<
          typeof selectPerpsProModeEnabledFlag
        >
      ).mockReturnValue(true);
      mockHasCompletedPerpsModeSelection.mockResolvedValue(true);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.PERPS_BUTTON,
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.PERPS_HOME,
        params: {},
      });
      expect(mockNavigate).not.toHaveBeenCalledWith(Routes.PERPS.MODALS.ROOT, {
        screen: Routes.PERPS.MODALS.MODE_SELECTION,
        params: {
          entry: 'trade',
          source: 'trade_menu_action',
        },
      });
    });

    it('navigates to Predict markets after dismissing RootModalFlow', async () => {
      (
        selectPredictAvailability as jest.MockedFunction<
          typeof selectPredictAvailability
        >
      ).mockReturnValue(true);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.PREDICT_BUTTON,
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PREDICT.ROOT, {
        screen: Routes.PREDICT.MARKET_LIST,
        params: {
          entryPoint: PredictEventValues.ENTRY_POINT.MAIN_TRADE_BUTTON,
        },
      });
    });

    it('opens Collectibles after dismissing RootModalFlow', async () => {
      jest.mocked(selectCollectiblesEnabled).mockReturnValue(true);

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(getByTestId, collectiblesTestIds.tradeMenuItem);

      expect(mockParentGoBack).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(collectiblesRoutes.root);
    });

    it('calls navigation goBack when parent navigator cannot go back', async () => {
      mockParentCanGoBack = false;

      const { getByTestId } = renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      await pressActionButton(
        getByTestId,
        WalletActionsBottomSheetSelectorsIDs.SWAP_BUTTON,
      );

      expect(mockGoBack).toHaveBeenCalled();
      expect(mockParentGoBack).not.toHaveBeenCalled();
      expect(mockGoToSwaps).toHaveBeenCalled();
    });
  });

  describe('dismiss interactions', () => {
    it('registers a hardware back handler that dismisses the sheet', () => {
      renderScreen(
        TradeWalletActions,
        { name: 'TradeWalletActions' },
        { state: mockInitialState },
      );

      const backHandlerCallback = jest.mocked(BackHandler.addEventListener).mock
        .calls[0][1];

      expect(BackHandler.addEventListener).toHaveBeenCalledWith(
        'hardwareBackPress',
        expect.any(Function),
      );
      expect(
        backHandlerCallback({ type: 'hardwareBackPress', timeStamp: 0 }),
      ).toBe(true);
      expect(mockOnDismiss).toHaveBeenCalled();
    });
  });
});
