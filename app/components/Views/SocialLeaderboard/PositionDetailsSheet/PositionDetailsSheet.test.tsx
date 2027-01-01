import React from 'react';
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { formatAddressToAssetId } from '@metamask/bridge-controller';
import type { Position } from '@metamask/perps-controller';
import { KLIPY_STATIC_GIF_EXAMPLE } from '../../../UI/SocialFeed/utils/klipyGifComment';
import { formatTradeDayLabel } from '../../../UI/SocialFeed/utils/formatters';
import type { UseOpenPerpsOrderOptions } from '../../../UI/SocialFeed/hooks/useOpenPerpsOrder';
import type { PositionSheetData } from './hooks/usePositionSheetData';
import PositionDetailsSheet from './PositionDetailsSheet';
import { PositionDetailsSheetSelectorsIDs } from './PositionDetailsSheet.testIds';
import { fireImpact, ImpactMoment } from '../../../../util/haptics';
import {
  AvatarTokenSize,
  BottomSheet,
  Icon,
  IconColor,
  IconName,
} from '@metamask/design-system-react-native';
import Routes from '../../../../constants/navigation/Routes';
import { navigateToSocialV1Profile } from '../navigation/navigateToSocialV1Profile';
import type { PositionDetailsSheetParams } from './PositionDetailsSheet.types';
import type { BuildSocialOgImageRequest } from '../navigation/socialTraderDeeplink';
import {
  DAY_MS,
  NOW_MS,
  buildAuthor,
  buildComment,
  buildPerpPosition,
  buildPosition,
  buildTrade,
} from './positionDetailsSheet.fixtures';

jest.mock('@metamask/bridge-controller', () => {
  const actual = jest.requireActual('@metamask/bridge-controller');
  return {
    ...actual,
    formatAddressToAssetId: jest.fn(
      (...args: Parameters<typeof actual.formatAddressToAssetId>) =>
        actual.formatAddressToAssetId(...args),
    ),
  };
});

const mockIsCopyTradeAllowed = jest.fn(() => true);

// The sheet test renders without a Redux provider. Copy-trade visibility for a
// real geolocation is covered by SocialV1View.view.test.tsx.
jest.mock('../../../UI/SocialFeed/hooks/useIsCopyTradeAllowed', () => ({
  useIsCopyTradeAllowed: () => mockIsCopyTradeAllowed(),
}));

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockOpenPerpsOrder = jest.fn();
const mockToggleFollow = jest.fn();
const mockEnsureSocialProfileOnboarding = jest.fn(() => true);
const mockEnsureSocialTermsAccepted = jest.fn<
  boolean,
  [unknown, (() => void)?]
>(() => true);
let mockParams: PositionDetailsSheetParams;
let mockSheetData: PositionSheetData;
let mockProfile: { profileId: string; linkedAccountAddress?: string } | null;
let mockIsFollowing = false;
let mockHeldBalance: object | undefined;
let mockIsMemeToken: { isMeme: boolean; isLoading: boolean };

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));

const mockTrackInteraction = jest.fn();
const mockTrackSocialPost = jest.fn();
const mockUseSocialScreenAnalytics = jest.fn(
  (..._args: unknown[]) => mockTrackInteraction,
);

jest.mock('../analytics', () => ({
  ...jest.requireActual('../analytics'),
  useSocialScreenAnalytics: (...args: unknown[]) =>
    mockUseSocialScreenAnalytics(...args),
  useSocialAnalytics: () => ({ trackInteraction: mockTrackSocialPost }),
}));

jest.mock('../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../util/navigation/navUtils'),
  useParams: () => mockParams,
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => 'LOW',
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));

jest.mock('./hooks/usePositionSheetData', () => ({
  usePositionSheetData: () => mockSheetData,
}));

jest.mock('./hooks/useLivePosition', () => ({
  useLivePosition: ({ snapshot }: { snapshot?: unknown }) => ({
    position: snapshot,
    isRefreshed: false,
    isLoading: false,
  }),
}));

jest.mock('../MyProfileView/hooks', () => ({
  useMyProfile: () => ({ profile: mockProfile }),
}));

jest.mock('../../../hooks/useFollowToggle', () => ({
  useFollowToggle: () => ({
    isFollowing: mockIsFollowing,
    toggleFollow: mockToggleFollow,
  }),
}));

type RunNavigation = (navigate: () => void) => void;

const mockFollowSetupOptions = jest.fn();
jest.mock('../hooks/useFollowWithNotificationSetup', () => ({
  useFollowWithNotificationSetup: (
    options: unknown,
  ): {
    followWithSetup: (isFollowing: boolean, perform: () => void) => void;
  } => {
    mockFollowSetupOptions(options);
    return {
      followWithSetup: (_isFollowing: boolean, perform: () => void): void =>
        perform(),
    };
  },
}));

// A blocked gate opens onboarding through the caller's `runNavigation`.
jest.mock('../hooks/useRequireSocialProfileOnboarding', () => ({
  useRequireSocialProfileOnboarding: ({
    runNavigation,
  }: { runNavigation?: RunNavigation } = {}): {
    ensureSocialProfileOnboarding: () => boolean;
  } => ({
    ensureSocialProfileOnboarding: (): boolean => {
      const canContinue = mockEnsureSocialProfileOnboarding();
      if (!canContinue) {
        runNavigation?.(() => mockNavigate('SocialProfileOnboardingView'));
      }
      return canContinue;
    },
  }),
}));

jest.mock('../../../../util/haptics');

jest.mock('../navigation/navigateToSocialV1Profile', () => ({
  navigateToSocialV1Profile: jest.fn(),
}));

const mockShareSocialTraderPosition = jest.fn();
jest.mock('../navigation/socialTraderDeeplink', () => ({
  shareSocialTraderPosition: (...args: unknown[]) =>
    mockShareSocialTraderPosition(...args),
}));

jest.mock('../terms/useSocialTermsGate', () => ({
  useSocialTermsGate: ({
    runNavigation,
  }: { runNavigation?: RunNavigation } = {}): {
    ensureSocialTermsAccepted: (
      gate: unknown,
      onAccepted?: () => void,
    ) => boolean;
  } => ({
    ensureSocialTermsAccepted: (
      gate: unknown,
      onAccepted?: () => void,
    ): boolean => {
      const canContinue = mockEnsureSocialTermsAccepted(gate, onAccepted);
      if (!canContinue) {
        runNavigation?.(() => mockNavigate('SocialProfileOnboardingView'));
      }
      return canContinue;
    },
  }),
}));

const mockOpenPerpsModal = jest.fn();
jest.mock('../../../UI/SocialFeed/hooks/useOpenPerpsOrder', () => ({
  useOpenPerpsOrder: ({ runNavigation }: UseOpenPerpsOrderOptions) => ({
    openPerpsOrder: (params: unknown) => {
      mockOpenPerpsOrder(params);
      runNavigation?.(() => mockNavigate('PerpsModals'));
    },
    openPerpsModal: (route: string, params: unknown) => {
      mockOpenPerpsModal(route, params);
      runNavigation?.(() => mockNavigate('PerpsModals'));
    },
    geoBlockSheet: null,
  }),
}));

let mockHeldPerpsPosition: Position | null;
jest.mock('../../../UI/Perps/hooks/useHasExistingPosition', () => ({
  useHasExistingPosition: () => ({
    isLoading: false,
    existingPosition: mockHeldPerpsPosition,
  }),
}));

jest.mock('../../../UI/Perps/providers/PerpsStreamManager', () => ({
  PerpsStreamProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

const mockQuickBuyRender = jest.fn();
jest.mock('../../../UI/QuickBuy', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: {
      isVisible: boolean;
      initialTradeMode?: string;
      isCopyTrade?: boolean;
      onClose: () => void;
      isTraderPositionClosed?: boolean;
    }) => {
      mockQuickBuyRender(props);
      return props.isVisible ? (
        <Text testID="quick-buy-sheet" onPress={props.onClose}>
          {props.initialTradeMode}
          {props.isCopyTrade ? <Text testID="quick-buy-copy-trade" /> : null}
        </Text>
      ) : null;
    },
    positionToQuickBuyTarget: () => ({ tokenAddress: '0xpepe' }),
  };
});

jest.mock('../../../UI/QuickBuy/hooks/useQuickBuySetup', () => ({
  useQuickBuySetup: () => ({ destToken: undefined }),
}));

jest.mock('../../../UI/QuickBuy/hooks/usePositionTokenBalance', () => ({
  // Holdings are only looked up for a spot target, as the sheet gates them.
  usePositionTokenBalance: (target: unknown) =>
    target ? mockHeldBalance : undefined,
}));

const mockUseIsMemeToken = jest.fn();
jest.mock('../../../UI/TokenDetails/hooks/useIsMemeToken', () => ({
  useIsMemeToken: (options: unknown) => mockUseIsMemeToken(options),
}));

jest.mock('./components/PositionSheetChart', () => {
  const { Pressable, View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    POSITION_SHEET_CHART_HEIGHT: 280,
    default: ({
      onScrub,
      height,
    }: {
      onScrub?: (point: [string, number] | null) => void;
      height?: number;
    }) => (
      <View testID="position-sheet-chart" accessibilityValue={{ now: height }}>
        <Pressable
          testID="position-sheet-chart-scrub"
          onPress={() => onScrub?.(['100', 60])}
        />
      </View>
    ),
  };
});

jest.mock('../../../UI/SocialFeed/components/PositionTokenAvatar', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ size }: { size?: string }) => (
      <View testID="position-token-avatar" accessibilityLabel={size} />
    ),
  };
});

jest.mock('../../../UI/SocialFeed/components/TraderAvatar', () => ({
  __esModule: true,
  default: () => null,
}));

const mockSelectPerpsEnabledFlag = jest.fn(() => true);
jest.mock('../../../UI/Perps/selectors/featureFlags', () => ({
  ...jest.requireActual('../../../UI/Perps/selectors/featureFlags'),
  selectPerpsEnabledFlag: () => mockSelectPerpsEnabledFlag(),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: () => unknown) => selector(),
  useStore: () => ({ getState: () => undefined }),
}));

const buildSheetData = (
  overrides: Partial<PositionSheetData> = {},
): PositionSheetData => ({
  isPerp: false,
  isClosed: false,
  symbol: 'PEPE',
  assetName: 'Pepe',
  leverage: undefined,
  perpDirection: null,
  perpTradeSymbol: undefined,
  prices: [],
  isPricesLoading: false,
  isPricesError: false,
  retryPrices: jest.fn(),
  timeAxisLabels: [],
  isTrendPositive: true,
  markers: [],
  isMarketCapMode: false,
  formatValue: (price) => `$${price}`,
  currentPrice: 120,
  dailyChangePercent: 3.49,
  marketCap: undefined,
  chartPeriod: '1D',
  setChartPeriod: jest.fn(),
  summaryTitle: '2 PEPE',
  summaryTagLabel: undefined,
  summarySubtitle: '2 hr ago',
  pnlPercentLabel: '+20.00%',
  pnlValueLabel: '+$40.00',
  isPnlPositive: true,
  pnlValue: 40,
  pnlPercent: 20,
  tokenImageUrl: undefined,
  ...overrides,
});

/** Walks up from the label to the tag box, which owns the fill. */
const tagFill = (label: string) => {
  let node: { parent?: unknown; props?: { style?: unknown } } | null =
    screen.getByText(label);
  while (node) {
    const backgroundColor = (
      StyleSheet.flatten(node.props?.style) as ViewStyle | undefined
    )?.backgroundColor;
    if (backgroundColor) return backgroundColor;
    node = (node.parent as typeof node) ?? null;
  }
  return undefined;
};

const tagFills = () => {
  const { result } = renderHook(() => useTailwind());
  const tw = result.current;
  return {
    muted: (tw.style('bg-background-muted') as ViewStyle).backgroundColor,
    error: (tw.style('bg-error-muted') as ViewStyle).backgroundColor,
  };
};

const perpData = (overrides: Partial<PositionSheetData> = {}) =>
  buildSheetData({
    isPerp: true,
    symbol: 'BTC',
    assetName: 'BTC',
    leverage: 40,
    perpDirection: 'short',
    perpTradeSymbol: 'BTC',
    ...overrides,
  });

describe('PositionDetailsSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(formatAddressToAssetId)
      .mockImplementation((...args) =>
        jest
          .requireActual('@metamask/bridge-controller')
          .formatAddressToAssetId(...args),
      );
    mockParams = {
      positionId: 'position-1',
      position: buildPosition(),
      author: buildAuthor(),
    };
    mockSheetData = buildSheetData();
    mockProfile = { profileId: 'viewer-1', linkedAccountAddress: '0xViewer' };
    mockIsFollowing = false;
    mockHeldBalance = undefined;
    mockHeldPerpsPosition = null;
    mockIsCopyTradeAllowed.mockReturnValue(true);
    mockSelectPerpsEnabledFlag.mockReturnValue(true);
    mockEnsureSocialProfileOnboarding.mockReturnValue(true);
    mockEnsureSocialTermsAccepted.mockReturnValue(true);
    mockIsMemeToken = { isMeme: false, isLoading: false };
    mockUseIsMemeToken.mockImplementation(() => mockIsMemeToken);
  });

  it('titles the sheet with the trader and shows the current price', () => {
    render(<PositionDetailsSheet />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.TITLE),
    ).toHaveTextContent('satoshi');
    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$120');
  });

  it('opens a meme coin on market cap', () => {
    mockIsMemeToken = { isMeme: true, isLoading: false };
    mockSheetData = buildSheetData({
      marketCap: 1_200_000,
      currentPrice: 120,
    });

    render(<PositionDetailsSheet />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$1.2M');
    expect(screen.getByText('(MC)')).toBeOnTheScreen();
  });

  it('stays on price until the meme check returns, then switches', () => {
    mockIsMemeToken = { isMeme: false, isLoading: true };
    mockSheetData = buildSheetData({
      marketCap: 1_200_000,
      currentPrice: 120,
    });

    const view = render(<PositionDetailsSheet />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$120');

    mockIsMemeToken = { isMeme: true, isLoading: false };
    view.rerender(<PositionDetailsSheet />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$1.2M');
  });

  it('keeps a meme coin on price after the viewer picks price', () => {
    mockIsMemeToken = { isMeme: true, isLoading: false };
    mockSheetData = buildSheetData({
      marketCap: 1_200_000,
      currentPrice: 120,
    });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE_PRICE),
    );

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$120');
  });

  it('has no back button by default', () => {
    render(<PositionDetailsSheet />);

    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.BACK_BUTTON),
    ).toBeNull();
  });

  it('closes the sheet from the back button when showBackButton is set', () => {
    mockParams = { ...mockParams, showBackButton: true };

    render(<PositionDetailsSheet />);
    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.BACK_BUTTON),
    );

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens on price when the token is not a meme coin', () => {
    mockParams = {
      ...mockParams,
      position: buildPosition({
        trades: [
          buildTrade({ marketCap: 1_000_000, tokenAmount: 2, usdCost: 200 }),
        ],
      }),
    };
    mockSheetData = buildSheetData({
      marketCap: 1_200_000,
      currentPrice: 120,
    });

    render(<PositionDetailsSheet />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$120');
  });

  it('looks up a spot token and skips perps', () => {
    const tokenAddress = '0x6982508145454Ce325dDbE47a25d4ec3d2311933';
    mockParams = {
      ...mockParams,
      position: buildPosition({ tokenAddress }),
    };

    const { unmount } = render(<PositionDetailsSheet />);

    expect(mockUseIsMemeToken).toHaveBeenCalledWith({
      assetId: `eip155:1/erc20:${tokenAddress.toLowerCase()}`,
      enabled: true,
    });

    unmount();
    mockParams = {
      ...mockParams,
      position: buildPerpPosition(),
    };
    mockSheetData = perpData();
    render(<PositionDetailsSheet />);

    expect(mockUseIsMemeToken).toHaveBeenLastCalledWith({
      assetId: null,
      enabled: false,
    });
  });

  it('opens on price when the spot card has no market cap on its fills', () => {
    mockSheetData = buildSheetData({
      marketCap: 1_200_000,
    });

    render(<PositionDetailsSheet />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$120');
    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE_MARKET_CAP,
      ),
    );

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$1.2M');
  });

  it('names the market cap toggle for screen readers', () => {
    mockSheetData = buildSheetData({ marketCap: 1_200_000 });

    render(<PositionDetailsSheet />);

    const marketCapToggle = screen.getByTestId(
      PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE_MARKET_CAP,
    );

    expect(marketCapToggle).toHaveTextContent('MC');
    expect(marketCapToggle.props.accessibilityLabel).toBe('Market cap');
  });

  it('changes the chart period from the range control', () => {
    const setChartPeriod = jest.fn();
    mockSheetData = buildSheetData({ setChartPeriod });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.chartPeriod('1W')),
    );

    expect(setChartPeriod).toHaveBeenCalledWith('1W');
  });

  it('scrubs the headline in the selected price or market cap format', () => {
    mockSheetData = buildSheetData({
      marketCap: 1_200_000,
      currentPrice: 120,
    });

    render(<PositionDetailsSheet />);

    fireEvent.press(screen.getByTestId('position-sheet-chart-scrub'));

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$60');

    fireEvent.press(
      screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE_MARKET_CAP,
      ),
    );

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$600K');
  });

  it('opens token details from the price header', () => {
    render(<PositionDetailsSheet />);

    const priceHeader = screen.getByTestId(
      PositionDetailsSheetSelectorsIDs.PRICE_HEADER,
    );

    expect(within(priceHeader).getByText('Pepe')).toBeOnTheScreen();
    expect(priceHeader.props.accessibilityLabel).toBe(
      'Pepe, $120, +3.49%, Today',
    );
    expect(priceHeader.props.accessibilityHint).toBe('Opens the asset page');
    expect(within(priceHeader).UNSAFE_getByType(Icon).props).toMatchObject({
      name: IconName.ArrowRight,
      color: IconColor.IconAlternative,
    });
    expect(
      within(priceHeader).getByTestId('position-token-avatar').props
        .accessibilityLabel,
    ).toBe(AvatarTokenSize.Xl);

    fireEvent.press(priceHeader);

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('Asset', {
      chainId: '0x1',
      address: '0xpepe',
      symbol: 'PEPE',
      name: 'Pepe',
      isNative: false,
    });
  });

  it('opens a native token as the chain asset', () => {
    mockParams = {
      ...mockParams,
      position: buildPosition({
        tokenAddress: '0x0000000000000000000000000000000000000000',
        tokenSymbol: 'ETH',
        tokenName: 'Ethereum',
      }),
    };
    mockSheetData = buildSheetData({
      symbol: 'ETH',
      assetName: 'Ethereum',
    });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockNavigate).toHaveBeenCalledWith('Asset', {
      chainId: '0x1',
      address: '0x0000000000000000000000000000000000000000',
      symbol: 'ETH',
      name: 'Ethereum',
      isNative: true,
    });
  });

  it('labels a market cap so it is not read as a unit price', () => {
    mockSheetData = buildSheetData({
      marketCap: 1_200_000,
      currentPrice: 120,
    });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.VALUE_TOGGLE_MARKET_CAP,
      ),
    );

    const priceHeader = screen.getByTestId(
      PositionDetailsSheetSelectorsIDs.PRICE_HEADER,
    );

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('$1.2M');
    expect(within(priceHeader).getByText('(MC)')).toBeOnTheScreen();
    expect(priceHeader.props.accessibilityLabel).toContain('$1.2M, (MC)');
  });

  it('shows a dash without a token when the price and change are unknown', () => {
    mockParams = {
      ...mockParams,
      position: undefined,
    };
    mockSheetData = buildSheetData({
      currentPrice: undefined,
      dailyChangePercent: undefined,
    });

    render(<PositionDetailsSheet />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE),
    ).toHaveTextContent('\u2014');
    expect(screen.queryByTestId('position-token-avatar')).toBeNull();
    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER).props
        .accessibilityLabel,
    ).toBe('Pepe, Today');
  });

  it('colors a falling daily change', () => {
    mockSheetData = buildSheetData({ dailyChangePercent: -2.5 });

    render(<PositionDetailsSheet />);

    expect(screen.getByText('-2.50%')).toBeOnTheScreen();
    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER).props
        .accessibilityLabel,
    ).toContain('-2.50%');
  });

  it('opens an EVM token as a contract when native lookup throws', () => {
    jest.mocked(formatAddressToAssetId).mockImplementation(() => {
      throw new Error('No native asset');
    });
    mockParams = {
      ...mockParams,
      position: buildPosition({
        tokenAddress: '0x0000000000000000000000000000000000000000',
        tokenSymbol: 'ETH',
        tokenName: 'Ethereum',
      }),
    };
    mockSheetData = buildSheetData({
      symbol: 'ETH',
      assetName: 'Ethereum',
    });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockNavigate).toHaveBeenCalledWith('Asset', {
      chainId: '0x1',
      address: '0x0000000000000000000000000000000000000000',
      symbol: 'ETH',
      name: 'Ethereum',
      isNative: false,
    });
  });

  it('opens a Solana token as a CAIP asset', () => {
    const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
    const mint = 'So11111111111111111111111111111111111111112';

    mockParams = {
      ...mockParams,
      position: buildPosition({
        chain: 'solana',
        tokenAddress: mint,
        tokenSymbol: 'SOL',
        tokenName: 'Solana',
      }),
    };
    mockSheetData = buildSheetData({
      symbol: 'SOL',
      assetName: 'Solana',
    });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockNavigate).toHaveBeenCalledWith('Asset', {
      chainId: solanaChainId,
      address: `${solanaChainId}/token:${mint}`,
      symbol: 'SOL',
      name: 'Solana',
      isNative: false,
    });
  });

  it('opens a non-EVM slip44 id as the native asset', () => {
    const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
    const assetId = `${solanaChainId}/slip44:501`;

    mockParams = {
      ...mockParams,
      position: buildPosition({
        chain: 'solana',
        tokenAddress: assetId,
        tokenSymbol: 'SOL',
        tokenName: 'Solana',
      }),
    };
    mockSheetData = buildSheetData({
      symbol: 'SOL',
      assetName: 'Solana',
    });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockNavigate).toHaveBeenCalledWith('Asset', {
      chainId: solanaChainId,
      address: assetId,
      symbol: 'SOL',
      name: 'Solana',
      isNative: true,
    });
  });

  it('keeps the sheet open when the token chain is unknown', () => {
    mockParams = {
      ...mockParams,
      position: buildPosition({ chain: 'not-a-chain' }),
    };

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('keeps the sheet open when the token address is missing', () => {
    mockParams = {
      ...mockParams,
      position: buildPosition({ tokenAddress: '' }),
    };

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens perps market details from the price header', () => {
    mockParams = {
      ...mockParams,
      position: buildPerpPosition(),
    };
    mockSheetData = buildSheetData({
      isPerp: true,
      symbol: 'BTC',
      assetName: 'BTC',
      leverage: 40,
      perpDirection: 'short',
      perpTradeSymbol: 'BTC',
    });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: expect.objectContaining({ symbol: 'BTC' }),
        source: 'trader_feed',
      },
    });
    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER).props
        .accessibilityLabel,
    ).not.toContain('40x');
    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER).props
        .accessibilityHint,
    ).toBe('Opens market details');
  });

  it('does not open Perps from the price header when Perps is disabled while the sheet closes', () => {
    mockParams = { ...mockParams, position: buildPerpPosition() };
    mockSheetData = perpData({ perpTradeSymbol: 'BTC' });
    render(<PositionDetailsSheet />);

    mockSelectPerpsEnabledFlag.mockReturnValue(false);
    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('offers no way into Perps from a perp position when Perps is disabled', () => {
    mockSelectPerpsEnabledFlag.mockReturnValue(false);
    mockParams = { ...mockParams, position: buildPerpPosition() };
    mockSheetData = perpData();

    render(<PositionDetailsSheet />);
    const header = screen.getByTestId(
      PositionDetailsSheetSelectorsIDs.PRICE_HEADER,
    );
    fireEvent.press(header);

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(header.props.accessibilityRole).toBeUndefined();
    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
    ).toBeNull();
  });

  it('omits the leverage tag when a perp has none', () => {
    mockParams = {
      ...mockParams,
      position: buildPerpPosition(),
    };
    mockSheetData = perpData({ leverage: undefined });

    render(<PositionDetailsSheet />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER).props
        .accessibilityLabel,
    ).toBe('BTC, $120, +3.49%, Today');
    expect(screen.queryByText(/\dx/)).toBeNull();
  });

  it('keeps the sheet open when a perp has no trade symbol', () => {
    mockParams = {
      ...mockParams,
      position: buildPerpPosition(),
    };
    mockSheetData = perpData({ perpTradeSymbol: undefined });

    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.PRICE_HEADER),
    );

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens the trader profile from the header identity', () => {
    render(<PositionDetailsSheet />);

    fireEvent.press(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.IDENTITY),
    );

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(navigateToSocialV1Profile).toHaveBeenCalledWith(
      expect.objectContaining({ navigate: mockNavigate }),
      expect.objectContaining({
        traderId: 'trader-1',
        traderName: 'satoshi',
        traderAddress: '0xTrader',
        source: 'trader_feed',
        viewerProfileId: 'viewer-1',
        viewerAddress: '0xViewer',
      }),
    );
  });

  describe('follow button', () => {
    it('follows the trader from the feed', () => {
      render(<PositionDetailsSheet />);

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.FOLLOW_BUTTON),
      );

      expect(mockToggleFollow).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'trader_feed',
          traderAddress: '0xTrader',
        }),
      );
    });

    it('reads Following once followed', () => {
      mockIsFollowing = true;

      render(<PositionDetailsSheet />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.FOLLOW_BUTTON),
      ).toHaveTextContent('Following');
    });

    it.each([
      ['profile id', { profileId: 'trader-1' }],
      [
        'linked address',
        { profileId: 'other', linkedAccountAddress: '0xtrader' },
      ],
    ])('is hidden on the viewer’s own post (by %s)', (_label, profile) => {
      mockProfile = profile;

      render(<PositionDetailsSheet />);

      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.FOLLOW_BUTTON),
      ).toBeNull();
    });
  });

  describe('share button', () => {
    beforeEach(() => {
      // Stays pending so the spinner does not settle outside `act`.
      mockShareSocialTraderPosition.mockReturnValue(
        new Promise<void>(() => undefined),
      );
    });

    it('is hidden without a share source', () => {
      render(<PositionDetailsSheet />);

      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.SHARE_BUTTON),
      ).toBeNull();
    });

    it('places share to the left of follow at the 40px size', () => {
      mockParams = { ...mockParams, shareSource: 'profile_position' };
      render(<PositionDetailsSheet />);

      const header = screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.HEADER,
      );
      const testIds: string[] = [];
      const visit = (node: unknown) => {
        if (!node || typeof node !== 'object') {
          return;
        }
        if (Array.isArray(node)) {
          node.forEach(visit);
          return;
        }
        const hostNode = node as {
          props?: { testID?: string };
          children?: unknown;
        };
        if (hostNode.props?.testID) {
          testIds.push(hostNode.props.testID);
        }
        visit(hostNode.children);
      };
      visit(header);

      expect(
        testIds.indexOf(PositionDetailsSheetSelectorsIDs.SHARE_BUTTON),
      ).toBeLessThan(
        testIds.indexOf(PositionDetailsSheetSelectorsIDs.FOLLOW_BUTTON),
      );
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHARE_BUTTON),
      ).toHaveStyle({ height: 40, width: 40 });
    });

    it.each(['profile_position', 'deep_link'] as const)(
      'shares the position link when opened from %s',
      (shareSource) => {
        mockParams = { ...mockParams, shareSource };
        render(<PositionDetailsSheet />);

        fireEvent.press(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHARE_BUTTON),
        );

        expect(mockShareSocialTraderPosition).toHaveBeenCalledWith(
          'position-1',
          'trader-1',
          expect.any(Function),
          expect.objectContaining({ title: expect.stringContaining('PEPE') }),
          expect.any(Function),
        );
        const onShared = mockShareSocialTraderPosition.mock
          .calls[0][2] as () => void;
        onShared();
        expect(mockTrackSocialPost).toHaveBeenCalledWith({
          interaction_type: 'post_shared',
          screen_name: 'share_position_sheet',
          share_destination: 'external',
          source: shareSource,
        });
      },
    );

    it('shows a spinner while the link is created and ignores repeat taps', async () => {
      let finishShare: () => void = () => undefined;
      mockShareSocialTraderPosition.mockReturnValue(
        new Promise<void>((resolve) => {
          finishShare = resolve;
        }),
      );
      mockParams = { ...mockParams, shareSource: 'profile_position' };
      render(<PositionDetailsSheet />);

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHARE_BUTTON),
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHARE_SPINNER),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.SHARE_BUTTON),
      ).toBeNull();

      await act(async () => {
        finishShare();
      });

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHARE_BUTTON),
      ).toBeOnTheScreen();
      expect(mockShareSocialTraderPosition).toHaveBeenCalledTimes(1);
    });

    it('builds the trade card from the sheet figures', async () => {
      mockSheetData = buildSheetData({
        prices: [
          ['1', 100],
          ['2', 120],
        ],
      });
      mockParams = { ...mockParams, shareSource: 'profile_position' };
      render(<PositionDetailsSheet />);

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHARE_BUTTON),
      );
      const buildOgImageRequest = mockShareSocialTraderPosition.mock
        .calls[0][4] as BuildSocialOgImageRequest;
      const request = await buildOgImageRequest({ promoCode: '8F3A21' });

      expect(request).toEqual(
        expect.objectContaining({
          kind: 'trade',
          traderId: 'trader-1',
          positionId: 'position-1',
          trade: expect.objectContaining({
            market: 'PEPE',
            status: 'open',
            pnlUsd: 40,
            pnlPct: 20,
            promoCode: '8F3A21',
          }),
        }),
      );
    });
  });

  describe('tabs', () => {
    const swipe = (gestureTestId: string, translationY: number) =>
      act(() => {
        fireGestureHandler(getByGestureTestId(gestureTestId), [
          { translationY: 0 },
          { translationY },
        ]);
      });

    it('hides Copy trade when geolocation disallows it', () => {
      mockIsCopyTradeAllowed.mockReturnValue(false);

      render(<PositionDetailsSheet />);

      expect(
        screen.queryByTestId(
          PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
        ),
      ).toBeNull();
    });

    it('opens collapsed so the footer stays in view', () => {
      render(<PositionDetailsSheet />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.POSTS_LIST),
      ).toBeNull();
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      ).toBeOnTheScreen();
    });

    it('toggles the active tab open and closed on tap', () => {
      render(<PositionDetailsSheet />);
      const postsTab = screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.POSTS_TAB,
      );

      fireEvent.press(postsTab);
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_LIST),
      ).toBeOnTheScreen();

      fireEvent.press(postsTab);
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.POSTS_LIST),
      ).toBeNull();
    });

    it('stays open when switching to the other tab', () => {
      render(<PositionDetailsSheet />);

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      );
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.TRANSACTIONS_TAB),
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.TRANSACTIONS_LIST),
      ).toBeOnTheScreen();
    });

    const scrollBy = (y: number) =>
      fireEvent.scroll(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SCROLL),
        { nativeEvent: { contentOffset: { x: 0, y } } },
      );

    it('opens on a scroll up and closes on a swipe down over the tab bar', async () => {
      render(<PositionDetailsSheet />);

      scrollBy(40);
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_LIST),
      ).toBeOnTheScreen();
      // GestureDetector swaps in the re-enabled gesture on a microtask.
      await act(async () => undefined);

      swipe(PositionDetailsSheetSelectorsIDs.TABS_COLLAPSE_GESTURE, 40);
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.POSTS_LIST),
      ).toBeNull();
    });

    it('ignores a scroll shorter than the threshold', () => {
      render(<PositionDetailsSheet />);

      scrollBy(10);

      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.POSTS_LIST),
      ).toBeNull();
    });

    it('scrolls the sheet from the start and pins the footer only while open', () => {
      render(<PositionDetailsSheet />);
      const scroll = screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.SCROLL,
      );
      const copyTradeId = PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON;

      expect(scroll).toHaveProp('scrollEnabled', true);
      expect(within(scroll).getByTestId(copyTradeId)).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      );

      expect(scroll).toHaveProp('scrollEnabled', true);
      expect(within(scroll).queryByTestId(copyTradeId)).toBeNull();
      expect(screen.getByTestId(copyTradeId)).toBeOnTheScreen();
    });

    it('closes when the sheet is pulled down past its top', () => {
      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      );

      fireEvent(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SCROLL),
        'scrollEndDrag',
        { nativeEvent: { contentOffset: { x: 0, y: -80 } } },
      );

      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.POSTS_LIST),
      ).toBeNull();
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    const endDrag = (offsetY: number, velocityY = 0) =>
      fireEvent(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SCROLL),
        'scrollEndDrag',
        {
          nativeEvent: {
            contentOffset: { x: 0, y: offsetY },
            velocity: { x: 0, y: velocityY },
          },
        },
      );

    it('dismisses when pulled down past its top with the tabs closed', () => {
      render(<PositionDetailsSheet />);

      endDrag(-80);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('dismisses on a fast downward fling at the top', () => {
      render(<PositionDetailsSheet />);

      endDrag(-10, -2);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('stays open on a short, slow pull at the top', () => {
      render(<PositionDetailsSheet />);

      endDrag(-10, -0.2);

      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('sizes the chart so the tabs sit just above the footer, and keeps it while open', () => {
      render(<PositionDetailsSheet />);
      const scroll = screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.SCROLL,
      );
      const content = screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.SCROLL_CONTENT,
      );
      const layout = (height: number) => ({
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height } },
      });
      const chartHeight = () =>
        screen.getByTestId('position-sheet-chart').props.accessibilityValue.now;

      fireEvent(scroll, 'layout', layout(600));
      fireEvent(content, 'layout', layout(700));

      expect(chartHeight()).toBe(180);

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      );
      fireEvent(scroll, 'layout', layout(500));
      fireEvent(content, 'layout', layout(1200));

      expect(chartHeight()).toBe(180);
    });

    describe('collapsed overflow', () => {
      let platform: jest.ReplaceProperty<typeof Platform.OS> | undefined;
      afterEach(() => platform?.restore());

      const layoutScroll = (height: number) =>
        fireEvent(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.SCROLL),
          'layout',
          { nativeEvent: { layout: { x: 0, y: 0, width: 375, height } } },
        );
      const contentStyle = () =>
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SCROLL).props
          .contentContainerStyle;

      it('overflows past the swipe threshold on Android until a tab opens', () => {
        platform = jest.replaceProperty(Platform, 'OS', 'android');
        render(<PositionDetailsSheet />);

        layoutScroll(600);
        expect(contentStyle()).toEqual({ minHeight: 625 });

        fireEvent.press(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
        );
        expect(contentStyle()).toBeUndefined();
      });

      it('leaves the content unpadded on iOS, where it bounces', () => {
        platform = jest.replaceProperty(Platform, 'OS', 'ios');
        render(<PositionDetailsSheet />);

        layoutScroll(600);

        expect(contentStyle()).toBeUndefined();
      });
    });

    it('opens to 90% of the screen height', () => {
      const {
        result: { current: frame },
      } = renderHook(() => useSafeAreaFrame());
      const {
        result: { current: insets },
      } = renderHook(() => useSafeAreaInsets());
      render(<PositionDetailsSheet />);
      const expectedHeight = Math.round(
        Math.min(frame.height * 0.9, frame.height - insets.top),
      );

      expect(screen.UNSAFE_getByType(BottomSheet).props.className).toBe(
        `h-[${expectedHeight}px]`,
      );
    });

    it('lists every comment on the position under Posts', () => {
      mockParams = {
        ...mockParams,
        position: buildPosition({
          trades: [
            buildTrade({
              comments: [
                buildComment({ uid: 'comment-2', text: 'Adding more' }),
                buildComment({ uid: 'comment-1', text: 'Shorting the top' }),
              ],
            }),
          ],
        }),
      };

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      ).toHaveTextContent(/Posts \(2\)/);
      expect(
        screen.getByTestId(
          `${PositionDetailsSheetSelectorsIDs.POST_ROW}-comment-1`,
        ),
      ).toHaveTextContent(/Shorting the top/);
      expect(
        screen.getByTestId(
          `${PositionDetailsSheetSelectorsIDs.POST_ROW}-comment-2`,
        ),
      ).toHaveTextContent(/Adding more/);
    });

    it('renders a post’s Klipy link as a GIF instead of text', () => {
      mockParams = {
        ...mockParams,
        position: buildPosition({
          trades: [
            buildTrade({
              comments: [
                buildComment({
                  uid: 'with-caption',
                  text: `Adding more\n${KLIPY_STATIC_GIF_EXAMPLE}`,
                }),
                buildComment({
                  uid: 'gif-only',
                  text: KLIPY_STATIC_GIF_EXAMPLE,
                }),
              ],
            }),
          ],
        }),
      };

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      );

      const captioned = screen.getByTestId(
        `${PositionDetailsSheetSelectorsIDs.POST_ROW}-with-caption`,
      );
      expect(captioned).toHaveTextContent(/Adding more/);
      expect(captioned).not.toHaveTextContent(/klipy/);
      expect(
        screen.getByTestId(
          `${PositionDetailsSheetSelectorsIDs.POST_GIF}-with-caption`,
        ),
      ).toHaveProp('source', { uri: KLIPY_STATIC_GIF_EXAMPLE });
      expect(
        screen.getByTestId(
          `${PositionDetailsSheetSelectorsIDs.POST_GIF}-gif-only`,
        ),
      ).toBeOnTheScreen();
    });

    it('shows the empty state when the position has no comments', () => {
      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_TAB),
      ).toHaveTextContent(/Posts \(0\)/);
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.POSTS_EMPTY),
      ).toBeOnTheScreen();
    });

    it('shows a day header for each day of fills under Transactions', () => {
      const today = buildTrade({
        transactionHash: '0xtoday',
        timestamp: NOW_MS,
      });
      const yesterday = buildTrade({
        transactionHash: '0xyesterday',
        timestamp: NOW_MS - DAY_MS,
      });
      mockParams = {
        ...mockParams,
        position: buildPosition({ trades: [yesterday, today] }),
      };

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.TRANSACTIONS_TAB),
      );

      expect(
        screen.getByText(formatTradeDayLabel(today.timestamp)),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(formatTradeDayLabel(yesterday.timestamp)),
      ).toBeOnTheScreen();
      expect(screen.getByTestId('trade-row-0xtoday')).toBeOnTheScreen();
      expect(screen.getByTestId('trade-row-0xyesterday')).toBeOnTheScreen();
    });

    it('switches to the fills under Transactions', () => {
      mockParams = {
        ...mockParams,
        position: buildPosition({
          trades: [
            buildTrade({ transactionHash: '0xopen', action: 'opened' }),
            buildTrade({
              transactionHash: '0xadd',
              action: 'added',
              timestamp: NOW_MS - DAY_MS,
            }),
          ],
        }),
      };

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.TRANSACTIONS_TAB),
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.TRANSACTIONS_TAB),
      ).toHaveTextContent(/Transactions \(2\)/);
      expect(screen.getByTestId('trade-row-0xadd')).toBeOnTheScreen();
      expect(screen.getByTestId('trade-row-0xopen')).toBeOnTheScreen();
      expect(
        screen.getByTestId('trade-row-value-avatar-0xopen'),
      ).toBeOnTheScreen();
      expect(
        within(screen.getByTestId('trade-row-0xopen')).UNSAFE_getByProps({
          name: IconName.Add,
        }),
      ).toBeTruthy();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.POSTS_EMPTY),
      ).toBeNull();
    });
  });

  describe('analytics', () => {
    it('views a spot position with the trader and the opening surface', () => {
      mockParams = { ...mockParams, analyticsSource: 'trader_profile' };

      render(<PositionDetailsSheet />);

      expect(mockUseSocialScreenAnalytics).toHaveBeenCalledWith(
        'position_details_sheet',
        {
          source: 'trader_profile',
          outcome: undefined,
          properties: {
            trade_type: 'spot',
            asset: 'PEPE',
            position_status: 'open',
            trader_address: '0xTrader',
            trader_username: 'satoshi',
          },
        },
      );
    });

    it('views a closed perp with its side and falls back to the order source', () => {
      mockParams = {
        ...mockParams,
        position: buildPerpPosition(),
        orderSource: 'social_trending',
      };
      mockSheetData = perpData({ isClosed: true });

      render(<PositionDetailsSheet />);

      expect(mockUseSocialScreenAnalytics).toHaveBeenCalledWith(
        'position_details_sheet',
        expect.objectContaining({
          source: 'social_trending',
          properties: expect.objectContaining({
            trade_type: 'perps',
            asset: 'BTC',
            direction: 'short',
            position_status: 'closed',
          }),
        }),
      );
    });
  });

  describe('footer', () => {
    it.each([
      ['profile id', { profileId: 'trader-1' }],
      [
        'linked address',
        { profileId: 'other', linkedAccountAddress: '0xtrader' },
      ],
    ])(
      'hides copy trade on the viewer’s own open position (by %s)',
      (_label, profile) => {
        mockProfile = profile;

        render(<PositionDetailsSheet />);

        expect(
          screen.queryByTestId(
            PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
          ),
        ).toBeNull();
      },
    );

    it('keeps Long and Short on the viewer’s own closed perp', () => {
      mockProfile = { profileId: 'trader-1' };
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData({ isClosed: true });

      render(<PositionDetailsSheet />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
        ),
      ).toBeNull();
    });

    it('copies an open perp with the trader’s side and leverage', () => {
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData();

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(mockOpenPerpsOrder).toHaveBeenCalledWith({
        direction: 'short',
        asset: 'BTC',
        leverage: 40,
        isCopyTrade: true,
      });
      expect(mockGoBack).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('PerpsModals');
      expect(mockTrackInteraction).toHaveBeenCalledWith('copy_trade_tapped');
    });

    it('dismisses the sheet and copies an open spot position through QuickBuy', () => {
      render(<PositionDetailsSheet />);

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(screen.getByTestId('quick-buy-sheet')).toHaveTextContent('buy');
      expect(screen.getByTestId('quick-buy-copy-trade')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.CONTAINER),
      ).toBeNull();
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('opens QuickBuy with the trade source when one is passed', () => {
      mockParams = { ...mockParams, quickBuySource: 'token_details_chart' };

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(mockQuickBuyRender).toHaveBeenLastCalledWith(
        expect.objectContaining({ source: 'token_details_chart' }),
      );
    });

    it('falls back to trader_feed as the QuickBuy source', () => {
      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(mockQuickBuyRender).toHaveBeenLastCalledWith(
        expect.objectContaining({ source: 'trader_feed' }),
      );
    });

    it('leaves the route once QuickBuy closes', () => {
      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      fireEvent.press(screen.getByTestId('quick-buy-sheet'));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('skips copy trade when social terms are not accepted', () => {
      mockEnsureSocialTermsAccepted.mockReturnValue(false);
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData();

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(mockOpenPerpsOrder).not.toHaveBeenCalled();
      expect(mockTrackInteraction).toHaveBeenCalledWith('copy_trade_blocked', {
        blocked_reason: 'terms',
      });
    });

    it('copies the trade once social terms are accepted', () => {
      mockEnsureSocialTermsAccepted.mockReturnValueOnce(false);
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData();

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );
      expect(mockOpenPerpsOrder).not.toHaveBeenCalled();
      act(() => mockEnsureSocialTermsAccepted.mock.calls[0][1]?.());

      expect(mockOpenPerpsOrder).toHaveBeenCalledTimes(1);
    });

    it('closes the sheet before opening onboarding for a blocked copy trade', () => {
      mockEnsureSocialProfileOnboarding.mockReturnValue(false);
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData();

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('SocialProfileOnboardingView');
      expect(mockGoBack.mock.invocationCallOrder[0]).toBeLessThan(
        mockNavigate.mock.invocationCallOrder[0],
      );
    });

    it('closes the sheet before opening onboarding when the terms are not accepted', () => {
      mockEnsureSocialTermsAccepted.mockReturnValue(false);
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData();

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('SocialProfileOnboardingView');
    });

    it('closes the sheet before Follow opens onboarding', () => {
      render(<PositionDetailsSheet />);
      const next = jest.fn();

      mockFollowSetupOptions.mock.lastCall?.[0].runNavigation(next);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledTimes(1);
    });

    it('skips copy trade when there is no linked social wallet', () => {
      mockEnsureSocialProfileOnboarding.mockReturnValue(false);
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData();

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(mockOpenPerpsOrder).not.toHaveBeenCalled();
      expect(mockTrackInteraction).toHaveBeenCalledWith('copy_trade_blocked', {
        blocked_reason: 'profile_onboarding',
      });
    });

    it('offers Long and Short on a closed perp', () => {
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData({ isClosed: true });

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHORT_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
        ),
      ).toBeNull();
      expect(mockOpenPerpsOrder).toHaveBeenCalledWith({
        direction: 'long',
        asset: 'BTC',
        leverage: undefined,
      });
      expect(mockTrackInteraction).toHaveBeenCalledWith('button_clicked', {
        direction: 'long',
      });
    });

    it.each([
      PositionDetailsSheetSelectorsIDs.LONG_BUTTON,
      PositionDetailsSheetSelectorsIDs.SHORT_BUTTON,
    ])(
      'opens profile onboarding instead of %s without a linked social wallet',
      (buttonTestId) => {
        mockEnsureSocialProfileOnboarding.mockReturnValue(false);
        mockParams = { ...mockParams, position: buildPerpPosition() };
        mockSheetData = perpData({ isClosed: true });

        render(<PositionDetailsSheet />);
        fireEvent.press(screen.getByTestId(buttonTestId));

        expect(mockEnsureSocialProfileOnboarding).toHaveBeenCalledTimes(1);
        expect(mockOpenPerpsOrder).not.toHaveBeenCalled();
        expect(mockTrackInteraction).not.toHaveBeenCalledWith(
          'button_clicked',
          expect.anything(),
        );
      },
    );

    it('opens Long once the social terms are accepted', () => {
      mockEnsureSocialTermsAccepted.mockReturnValueOnce(false);
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData({ isClosed: true });

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
      );
      expect(mockOpenPerpsOrder).not.toHaveBeenCalled();
      act(() => mockEnsureSocialTermsAccepted.mock.calls[0][1]?.());

      expect(mockOpenPerpsOrder).toHaveBeenCalledWith({
        direction: 'long',
        asset: 'BTC',
        leverage: undefined,
      });
    });

    it.each([
      PositionDetailsSheetSelectorsIDs.BUY_BUTTON,
      PositionDetailsSheetSelectorsIDs.SELL_BUTTON,
    ])(
      'opens profile onboarding instead of %s without a linked social wallet',
      (buttonTestId) => {
        mockEnsureSocialProfileOnboarding.mockReturnValue(false);
        mockSheetData = buildSheetData({ isClosed: true });
        mockHeldBalance = { balance: '1' };

        render(<PositionDetailsSheet />);
        fireEvent.press(screen.getByTestId(buttonTestId));

        expect(mockEnsureSocialProfileOnboarding).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('quick-buy-sheet')).toBeNull();
        expect(mockTrackInteraction).not.toHaveBeenCalledWith('button_clicked');
      },
    );

    it('plays a primary haptic when Buy is pressed', () => {
      mockSheetData = buildSheetData({ isClosed: true });

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      );

      expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
      expect(mockTrackInteraction).toHaveBeenCalledWith('button_clicked');
    });

    it('offers only Buy on a closed spot position the viewer does not hold', () => {
      mockSheetData = buildSheetData({ isClosed: true });

      render(<PositionDetailsSheet />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.SELL_BUTTON),
      ).toBeNull();
    });

    it('adds Sell when the viewer holds the token', () => {
      mockSheetData = buildSheetData({ isClosed: true });
      mockHeldBalance = { balance: '1' };

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SELL_BUTTON),
      );

      expect(screen.getByTestId('quick-buy-sheet')).toHaveTextContent('sell');
      expect(screen.queryByTestId('quick-buy-copy-trade')).toBeNull();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.CONTAINER),
      ).toBeNull();
    });

    it('offers Buy and no Copy trade on the viewer’s own open spot position', () => {
      mockProfile = { profileId: 'trader-1' };

      render(<PositionDetailsSheet />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
        ),
      ).toBeNull();
    });

    it('adds Sell on the viewer’s own open spot position when the viewer holds it', () => {
      mockProfile = { profileId: 'trader-1' };
      mockHeldBalance = { balance: '1' };

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SELL_BUTTON),
      );

      expect(screen.getByTestId('quick-buy-sheet')).toHaveTextContent('sell');
    });

    it('hides Sell on the viewer’s own open spot position when the viewer holds nothing', () => {
      mockProfile = { profileId: 'trader-1' };

      render(<PositionDetailsSheet />);

      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.SELL_BUTTON),
      ).toBeNull();
    });

    it('offers Long and Short on the viewer’s own open perp', () => {
      mockProfile = { profileId: 'trader-1' };
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData();

      render(<PositionDetailsSheet />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHORT_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
        ),
      ).toBeNull();
    });

    it('opens Long on the viewer’s own open perp without leverage', () => {
      mockProfile = { profileId: 'trader-1' };
      mockParams = { ...mockParams, position: buildPerpPosition() };
      mockSheetData = perpData();

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
      );

      expect(mockOpenPerpsOrder).toHaveBeenCalledWith({
        direction: 'long',
        asset: 'BTC',
        leverage: undefined,
      });
    });

    describe('perp the viewer already holds', () => {
      const viewerLong = { symbol: 'BTC', size: '0.25' } as Position;

      beforeEach(() => {
        mockParams = { ...mockParams, position: buildPerpPosition() };
        // The trader is short; the viewer's long decides the actions.
        mockSheetData = perpData();
        mockHeldPerpsPosition = viewerLong;
      });

      it('offers Modify and Close long instead of Copy trade', () => {
        render(<PositionDetailsSheet />);

        expect(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
        ).toBeOnTheScreen();
        expect(
          screen.getByTestId(
            PositionDetailsSheetSelectorsIDs.CLOSE_POSITION_BUTTON,
          ),
        ).toHaveTextContent('Close long');
        expect(
          screen.queryByTestId(
            PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
          ),
        ).toBeNull();
      });

      it('opens the Perps modify sheet for the viewer’s position', () => {
        render(<PositionDetailsSheet />);
        fireEvent.press(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
        );

        expect(mockOpenPerpsModal).toHaveBeenCalledWith(
          Routes.PERPS.SELECT_MODIFY_ACTION,
          {
            position: viewerLong,
            source: 'trader_feed',
            stayOnCurrentScreen: true,
          },
        );
        expect(mockGoBack).toHaveBeenCalled();
        expect(mockOpenPerpsOrder).not.toHaveBeenCalled();
        expect(mockTrackInteraction).toHaveBeenCalledWith(
          'position_modify_tapped',
          { direction: 'long' },
        );
      });

      it('opens Perps close for the viewer’s position without a copy-trade intent', () => {
        mockParams = { ...mockParams, orderSource: 'social_trending' };

        render(<PositionDetailsSheet />);
        fireEvent.press(
          screen.getByTestId(
            PositionDetailsSheetSelectorsIDs.CLOSE_POSITION_BUTTON,
          ),
        );

        expect(mockOpenPerpsModal).toHaveBeenCalledWith(
          Routes.PERPS.CLOSE_POSITION,
          {
            position: viewerLong,
            source: 'social_trending',
            buttonClicked: 'close',
            buttonLocation: 'screen',
          },
        );
        expect(mockOpenPerpsModal.mock.calls[0][1]).not.toHaveProperty(
          'isCopyTrade',
        );
        expect(mockTrackInteraction).toHaveBeenCalledWith(
          'position_close_tapped',
          { direction: 'long' },
        );
      });

      it('does not open Perps when the terms gate redirects', () => {
        mockEnsureSocialTermsAccepted.mockReturnValue(false);

        render(<PositionDetailsSheet />);
        fireEvent.press(
          screen.getByTestId(
            PositionDetailsSheetSelectorsIDs.CLOSE_POSITION_BUTTON,
          ),
        );

        expect(mockOpenPerpsModal).not.toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith(
          'SocialProfileOnboardingView',
        );
      });
    });

    it('reports the pressed trade to QuickBuy on the viewer’s own open spot position', () => {
      mockProfile = { profileId: 'trader-1' };

      render(<PositionDetailsSheet />);
      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      );

      expect(mockQuickBuyRender).toHaveBeenLastCalledWith(
        expect.objectContaining({ isTraderPositionClosed: undefined }),
      );
    });
  });

  it('shows the trade summary without navigating away on tap', () => {
    render(<PositionDetailsSheet />);
    const summary = screen.getByTestId(
      PositionDetailsSheetSelectorsIDs.TRADE_SUMMARY,
    );

    fireEvent.press(summary);

    expect(within(summary).getByText('2 PEPE')).toBeOnTheScreen();
    expect(within(summary).getByText('2 hr ago')).toBeOnTheScreen();
    expect(summary).toHaveTextContent(/\+\$40\.00/);
    expect(within(summary).queryByTestId('position-token-avatar')).toBeNull();
  });

  it('shows a direction tag and colors a loss', () => {
    mockSheetData = buildSheetData({
      summaryTagLabel: '40x Short',
      perpDirection: 'short',
      isPnlPositive: false,
      pnlValueLabel: '-$1.86',
      pnlPercentLabel: '-10.38%',
      summarySubtitle: '',
    });

    render(<PositionDetailsSheet />);
    const summary = screen.getByTestId(
      PositionDetailsSheetSelectorsIDs.TRADE_SUMMARY,
    );

    expect(within(summary).getByText('40x Short')).toBeOnTheScreen();
    expect(within(summary).getByText('-$1.86')).toBeOnTheScreen();
    expect(within(summary).queryByText('2 hr ago')).toBeNull();
    expect(tagFill('40x Short')).toBe(tagFills().error);
  });

  it('uses a neutral tag and the age alone when the position is closed', () => {
    mockSheetData = buildSheetData({
      isClosed: true,
      isPerp: true,
      perpDirection: 'short',
      summaryTagLabel: 'Closed 40x Short',
      summarySubtitle: '3d ago',
    });

    render(<PositionDetailsSheet />);

    expect(screen.getByText('Closed 40x Short')).toBeOnTheScreen();
    expect(screen.getByText('3d ago')).toBeOnTheScreen();
    expect(tagFill('Closed 40x Short')).toBe(tagFills().muted);
  });

  it('shows a long tag', () => {
    mockSheetData = buildSheetData({
      summaryTagLabel: '2x Long',
      perpDirection: 'long',
    });

    render(<PositionDetailsSheet />);

    expect(
      within(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.TRADE_SUMMARY),
      ).getByText('2x Long'),
    ).toBeOnTheScreen();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});
