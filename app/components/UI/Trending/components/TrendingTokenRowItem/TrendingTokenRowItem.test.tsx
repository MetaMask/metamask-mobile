import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StyleSheet } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { StackActions } from '@react-navigation/native';
import { ButtonIcon, IconName } from '@metamask/design-system-react-native';
import renderWithProviderBase from '../../../../../util/test/renderWithProvider';
import TrendingTokenRowItem, {
  getAssetNavigationParams,
} from './TrendingTokenRowItem';
import {
  getTrendingTokenRowAddButtonTestId,
  getTrendingTokenRowItemTestId,
} from './TrendingTokenRowItem.testIds';
import type { TrendingAsset } from '@metamask/assets-controllers';
import { TimeOption, PriceChangeOption } from '../TrendingTokensBottomSheet';
import type { TrendingFilterContext } from '../TrendingTokensList/TrendingTokensList';
import { TokenDetailsSource } from '../../../TokenDetails/constants/constants';

// Mock the trendingNetworksList module to avoid getNetworkImageSource errors
jest.mock('../../utils/trendingNetworksList', () => ({
  TRENDING_NETWORKS_LIST: [],
}));

const renderWithProvider: typeof renderWithProviderBase = (
  component,
  ...rest
) =>
  renderWithProviderBase(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { mutations: { retry: false } } })
      }
    >
      {component}
    </QueryClientProvider>,
    ...rest,
  );

const mockTrackTokenClick = jest.fn();

jest.mock('../../services/TrendingFeedSessionManager', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      trackTokenClick: mockTrackTokenClick,
    }),
  },
}));

const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
const mockAddPopularNetwork = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    dispatch: mockDispatch,
  }),
  createNavigatorFactory: () => ({}),
}));

jest.mock('../../../../../component-library/hooks', () => ({
  useStyles: jest.fn(() => {
    const actualStyleSheet = jest.requireActual(
      './TrendingTokenRowItem.styles',
    ).default;
    const { mockTheme: baseMockTheme } = jest.requireActual(
      '../../../../../util/theme',
    );
    const theme = { colors: baseMockTheme.colors };
    return { styles: actualStyleSheet({ theme }) };
  }),
}));

jest.mock('../TrendingTokenLogo', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: function MockTrendingTokenLogo({
      symbol,
      size,
    }: {
      symbol: string;
      size: number;
      recyclingKey: string;
    }) {
      return (
        <View testID={`trending-token-logo-${symbol}`} data-size={size}>
          {symbol}
        </View>
      );
    },
  };
});

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const { View: RNView } = jest.requireActual('react-native');
  return {
    ...actual,
    BadgeWrapper: function MockBadgeWrapper({
      children,
      badge,
      position,
    }: {
      children: React.ReactNode;
      badge: React.ReactNode;
      position: string;
    }) {
      return (
        <RNView testID="badge-wrapper" data-position={position}>
          {children}
          {badge}
        </RNView>
      );
    },
    BadgeNetwork: function MockBadgeNetwork({
      src,
    }: {
      src?: string | { uri?: string };
    }) {
      const imageSource = typeof src === 'string' ? src : src?.uri;
      return <RNView testID="network-badge" data-image-source={imageSource} />;
    },
  };
});

jest.mock('../../../../../util/networks', () => ({
  getDefaultNetworkByChainId: jest.fn(),
  getTestNetImageByChainId: jest.fn(),
  isTestNet: jest.fn(() => false),
}));

jest.mock('../../../../../util/networks/customNetworks', () => {
  // Create mutable objects that can be modified in tests
  const mockCustomNetworkImgMapping: Record<string, string> = {};
  const mockUnpopularNetworkList: unknown[] = [];

  // Create a mutable array for PopularList that can be modified in tests
  const mockPopularList = [
    {
      chainId: '0x1' as const,
      nickname: 'Ethereum Mainnet',
      ticker: 'ETH',
      rpcUrl: 'https://mainnet.infura.io/v3/test',
      rpcPrefs: {
        blockExplorerUrl: 'https://etherscan.io',
        imageUrl: 'https://ethereum.png',
        imageSource: undefined,
      },
    },
    {
      chainId: '0x2105' as const, // Base Mainnet chainId
      nickname: 'Base',
      ticker: 'ETH',
      rpcUrl: 'https://mainnet.base.org',
      rpcPrefs: {
        blockExplorerUrl: 'https://basescan.org',
        imageUrl: 'https://base.png',
        imageSource: undefined,
      },
    },
  ];

  const { NETWORK_CHAIN_ID } = jest.requireActual(
    '../../../../../util/networks/customNetworks',
  );

  return {
    CustomNetworkImgMapping: mockCustomNetworkImgMapping,
    PopularList: mockPopularList,
    UnpopularNetworkList: mockUnpopularNetworkList,
    getNonEvmNetworkImageSourceByChainId: jest.fn(),
    NETWORK_CHAIN_ID,
  };
});

// Mock the constants file that uses PopularList at module load time
jest.mock('../../../../../constants/popular-networks', () => ({
  POPULAR_NETWORK_CHAIN_IDS: new Set(['0x1']),
  POPULAR_NETWORK_CHAIN_IDS_CAIP: new Set(['eip155:1']),
}));

jest.mock('../../../../hooks/useAddPopularNetwork', () => ({
  useAddPopularNetwork: () => ({
    addPopularNetwork: mockAddPopularNetwork,
  }),
}));

jest.mock('@metamask/utils', () => {
  const actual = jest.requireActual('@metamask/utils');
  return {
    ...actual,
    parseCaipChainId: jest.fn((chainId: string) => {
      const parts = chainId.split(':');
      return {
        namespace: parts[0],
        reference: parts[1],
      };
    }),
    isCaipChainId: jest.fn(
      (chainId: string) =>
        chainId.includes(':') && chainId.split(':').length >= 2,
    ),
  };
});

const { getDefaultNetworkByChainId, isTestNet } = jest.requireMock(
  '../../../../../util/networks',
);
const { parseCaipChainId, isCaipChainId } = jest.requireMock('@metamask/utils');
const mockIsCaipChainId = isCaipChainId as jest.MockedFunction<
  typeof isCaipChainId
>;

const mockGetDefaultNetworkByChainId =
  getDefaultNetworkByChainId as jest.MockedFunction<
    typeof getDefaultNetworkByChainId
  >;
const mockIsTestNet = isTestNet as jest.MockedFunction<typeof isTestNet>;
const mockParseCaipChainId = parseCaipChainId as jest.MockedFunction<
  typeof parseCaipChainId
>;

const createMockToken = (
  overrides: Partial<TrendingAsset> = {},
): TrendingAsset => ({
  assetId: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  name: 'USD Coin',
  symbol: 'USDC',
  decimals: 6,
  price: '1.00135763432467',
  aggregatedUsdVolume: 974248822.2,
  marketCap: 75641301011.76,
  priceChangePct: {
    h24: '+3.44',
    h6: '+1.23',
    h1: '+0.56',
    m5: '+0.12',
  },
  ...overrides,
});

describe('TrendingTokenRowItem', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockState: any = {
    engine: {
      backgroundState: {
        NetworkController: {
          networkConfigurations: {},
          networkConfigurationsByChainId: {},
        },
        MultichainNetworkController: {
          selectedMultichainNetworkChainId: undefined,
          multichainNetworkConfigurationsByChainId: {},
        },
      },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsTestNet.mockReturnValue(false);
    mockGetDefaultNetworkByChainId.mockReturnValue({
      imageSource: 'https://example.com/ethereum.png',
      type: 'mainnet',
    } as { imageSource: string; type: string });
    mockParseCaipChainId.mockImplementation((chainId: string) => {
      const parts = chainId.split(':');
      return {
        namespace: parts[0],
        reference: parts[1],
      };
    });

    // Ensure PopularList is properly reset between tests
    const { PopularList } = jest.requireMock(
      '../../../../../util/networks/customNetworks',
    );
    PopularList.length = 0;
    PopularList.push(
      {
        chainId: '0x1' as const,
        nickname: 'Ethereum Mainnet',
        ticker: 'ETH',
        rpcUrl: 'https://mainnet.infura.io/v3/test',
        rpcPrefs: {
          blockExplorerUrl: 'https://etherscan.io',
          imageUrl: 'https://ethereum.png',
          imageSource: undefined,
        },
      },
      {
        chainId: '0x2105' as const,
        nickname: 'Base',
        ticker: 'ETH',
        rpcUrl: 'https://mainnet.base.org',
        rpcPrefs: {
          blockExplorerUrl: 'https://basescan.org',
          imageUrl: 'https://base.png',
          imageSource: undefined,
        },
      },
    );
  });

  it('renders token name', () => {
    const token = createMockToken({ name: 'Ethereum' });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText('Ethereum')).toBeTruthy();
  });

  it('renders token symbol when name is undefined', () => {
    const token = createMockToken({ name: undefined, symbol: 'ETH' });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText('ETH')).toBeTruthy();
  });

  it('renders token symbol when name is null', () => {
    const token = createMockToken({
      name: null as unknown as string,
      symbol: 'BTC',
    });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText('BTC')).toBeTruthy();
  });

  it('renders market stats with formatted values', () => {
    const token = createMockToken({
      marketCap: 75641301011.76,
      aggregatedUsdVolume: 974248822.2,
    });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText(/\$76B cap • \$974\.2M vol/)).toBeTruthy();
  });

  it('renders the symbol and market cap subtitle for search rows', () => {
    const token = createMockToken();

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} subtitle="search" />,
      { state: mockState },
      false,
    );

    expect(getByText('USDC · $76B cap')).toBeTruthy();
  });

  it('renders a dash market cap and omits volume when search rows have no market cap', () => {
    const token = createMockToken({
      marketCap: undefined,
      aggregatedUsdVolume: 974248822.2,
    });

    const { getByText, queryByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} subtitle="search" />,
      { state: mockState },
      false,
    );

    expect(getByText('USDC · - cap')).toBeTruthy();
    expect(queryByText(/vol/)).toBeNull();
  });

  it('renders the search subtitle in the selected currency', () => {
    const token = createMockToken();
    const stateWithEur = {
      ...mockState,
      engine: {
        ...mockState.engine,
        backgroundState: {
          ...mockState.engine.backgroundState,
          AssetsController: {
            selectedCurrency: 'eur',
          },
        },
      },
    };

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} subtitle="search" />,
      { state: stateWithEur },
      false,
    );

    expect(getByText('USDC · €76B cap')).toBeTruthy();
  });

  it('renders formatted price', () => {
    const token = createMockToken({ price: '1.50' });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText('$1.50')).toBeTruthy();
  });

  it('renders percentage change with positive indicator', () => {
    const token = createMockToken();

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText('+3.44%')).toBeTruthy();
  });

  it('renders percentage change with negative indicator', () => {
    const token = createMockToken({
      priceChangePct: {
        h24: '-2.50',
        h6: '-1.00',
        h1: '-0.50',
        m5: '-0.10',
      },
    });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText('-2.50%')).toBeTruthy();
  });

  it('renders zero percentage change without indicator', () => {
    const token = createMockToken({
      priceChangePct: {
        h24: '0.00',
        h6: '0.00',
        h1: '0.00',
        m5: '0.00',
      },
    });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText('0.00%')).toBeTruthy();
  });

  it('renders dash when price is zero', () => {
    const token = createMockToken({
      price: '0',
      priceChangePct: {
        h24: '0.00',
        h6: '0.00',
        h1: '0.00',
        m5: '0.00',
      },
    });

    const { getAllByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    const dashes = getAllByText('—');
    expect(dashes.length).toBeGreaterThan(0);
  });

  it('does not render percentage change when priceChangePct is undefined', () => {
    const token = createMockToken({
      priceChangePct: undefined,
    });

    const { queryByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(queryByText(/\+\d+\.\d+%/)).toBeNull();
    expect(queryByText(/-\d+\.\d+%/)).toBeNull();
  });

  it('does not render percentage change when field is missing', () => {
    const token = createMockToken({
      priceChangePct: {
        h6: '+1.23',
        h1: '+0.56',
        m5: '+0.12',
      } as TrendingAsset['priceChangePct'],
    });

    const { queryByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(queryByText(/\+\d+\.\d+%/)).toBeNull();
  });

  it('renders token logo with correct props', () => {
    const token = createMockToken({
      assetId: 'eip155:1/erc20:0x123',
      symbol: 'ETH',
    });

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    const logo = getByTestId('trending-token-logo-ETH');
    expect(logo).toBeTruthy();
    expect(logo.props['data-size']).toBe(40);
  });

  it('renders network badge with default network image source', () => {
    const token = createMockToken();

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    const badge = getByTestId('network-badge');
    expect(badge).toBeTruthy();
    expect(badge.props['data-image-source']).toBe(
      'https://example.com/ethereum.png',
    );
  });

  it('renders network badge with testnet image source when chain is testnet', () => {
    const { getTestNetImageByChainId } = jest.requireMock(
      '../../../../../util/networks',
    );
    const mockGetTestNetImageByChainId =
      getTestNetImageByChainId as jest.MockedFunction<
        typeof getTestNetImageByChainId
      >;
    mockGetTestNetImageByChainId.mockReturnValue('https://testnet.png');
    mockIsTestNet.mockReturnValue(true);

    const token = createMockToken();

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    const badge = getByTestId('network-badge');
    expect(badge.props['data-image-source']).toBe('https://testnet.png');
  });

  it('renders network badge with popular network image source', () => {
    const { PopularList } = jest.requireMock(
      '../../../../../util/networks/customNetworks',
    );
    // Update the existing network's imageSource
    const existingNetwork = PopularList.find(
      (network: { chainId: string }) => network.chainId === '0x1',
    );
    if (existingNetwork) {
      existingNetwork.rpcPrefs.imageSource = 'https://popular-network.png';
    }
    mockGetDefaultNetworkByChainId.mockReturnValue(undefined);

    const token = createMockToken();

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    const badge = getByTestId('network-badge');
    expect(badge.props['data-image-source']).toBe(
      'https://popular-network.png',
    );
  });

  it('renders network badge with unpopular network image source', () => {
    const { UnpopularNetworkList } = jest.requireMock(
      '../../../../../util/networks/customNetworks',
    );
    UnpopularNetworkList.push({
      chainId: '0x1' as const,
      rpcPrefs: {
        imageSource: 'https://unpopular-network.png',
      },
    });
    mockGetDefaultNetworkByChainId.mockReturnValue(undefined);

    const token = createMockToken();

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    const badge = getByTestId('network-badge');
    expect(badge.props['data-image-source']).toBe(
      'https://unpopular-network.png',
    );

    UnpopularNetworkList.pop();
  });

  it('renders network badge with non-EVM network image source', () => {
    const { getNonEvmNetworkImageSourceByChainId } = jest.requireMock(
      '../../../../../util/networks/customNetworks',
    );
    const mockGetNonEvmNetworkImageSourceByChainId =
      getNonEvmNetworkImageSourceByChainId as jest.MockedFunction<
        typeof getNonEvmNetworkImageSourceByChainId
      >;
    mockGetNonEvmNetworkImageSourceByChainId.mockReturnValue(
      'https://non-evm.png',
    );
    mockGetDefaultNetworkByChainId.mockReturnValue(undefined);
    mockIsCaipChainId.mockReturnValue(true);

    const token = createMockToken({
      assetId: 'bip122:000000000019d6689c085ae165831e93/slip44:0',
    });

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    const badge = getByTestId('network-badge');
    expect(badge.props['data-image-source']).toBe('https://non-evm.png');
  });

  it('renders network badge with undefined image source when no match found', () => {
    mockGetDefaultNetworkByChainId.mockReturnValue(undefined);
    mockIsCaipChainId.mockReturnValue(false);

    const token = createMockToken({
      assetId: 'unknown:999/erc20:0x123',
    });

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    const badge = getByTestId('network-badge');
    expect(badge.props['data-image-source']).toBeUndefined();
  });

  it('uses correct testID format with assetId', () => {
    const token = createMockToken({
      assetId: 'eip155:1/erc20:0xabc123',
    });

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(
      getByTestId('trending-token-row-item-eip155:1/erc20:0xabc123'),
    ).toBeTruthy();
  });

  it('renders with zero market cap and volume', () => {
    const token = createMockToken({
      marketCap: 0,
      aggregatedUsdVolume: 0,
    });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText(/- cap • - vol/)).toBeTruthy();
  });

  it('renders with very large market cap and volume', () => {
    const token = createMockToken({
      marketCap: 1500000000000,
      aggregatedUsdVolume: 5000000000,
    });

    const { getByText } = renderWithProvider(
      <TrendingTokenRowItem token={token} />,
      { state: mockState },
      false,
    );

    expect(getByText(/\$1500B cap • \$5B vol/)).toBeTruthy();
  });

  describe('time options', () => {
    it('uses h6 price change when SixHours option is selected', () => {
      const token = createMockToken();

      const { getByText } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          selectedTimeOption={TimeOption.SixHours}
        />,
        { state: mockState },
        false,
      );

      expect(getByText('+1.23%')).toBeTruthy();
    });

    it('uses h1 price change when OneHour option is selected', () => {
      const token = createMockToken();

      const { getByText } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          selectedTimeOption={TimeOption.OneHour}
        />,
        { state: mockState },
        false,
      );

      expect(getByText('+0.56%')).toBeTruthy();
    });

    it('uses m5 price change when FiveMinutes option is selected', () => {
      const token = createMockToken();

      const { getByText } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          selectedTimeOption={TimeOption.FiveMinutes}
        />,
        { state: mockState },
        false,
      );

      expect(getByText('+0.12%')).toBeTruthy();
    });

    it('defaults to h24 when no time option is provided', () => {
      const token = createMockToken();

      const { getByText } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      expect(getByText('+3.44%')).toBeTruthy();
    });
  });

  describe('navigation', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      mockIsCaipChainId.mockReturnValue(true);
    });

    it('navigates to Asset page with token data when network is already added', async () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      });

      // Mock networkConfigurations to include the network (already added)
      // The selector returns by CAIP chain ID, so we need to structure the state correctly
      const networkAddedState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine.backgroundState,
            NetworkController: {
              networkConfigurations: {},
              networkConfigurationsByChainId: {
                '0x1': {
                  chainId: '0x1',
                  caipChainId: 'eip155:1',
                  name: 'Ethereum Mainnet',
                },
              },
            },
            MultichainNetworkController: {
              ...mockState.engine.backgroundState.MultichainNetworkController,
              multichainNetworkConfigurationsByChainId: {},
            },
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      );
      fireEvent.press(tokenRow);

      await waitFor(() =>
        expect(mockDispatch).toHaveBeenCalledWith(
          StackActions.push(
            'Asset',
            getAssetNavigationParams(token, TokenDetailsSource.Trending),
          ),
        ),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('navigates with tokenDetailsSource TrendingSwaps for Swaps trending analytics', async () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      });

      const networkAddedState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine.backgroundState,
            NetworkController: {
              networkConfigurations: {},
              networkConfigurationsByChainId: {
                '0x1': {
                  chainId: '0x1',
                  caipChainId: 'eip155:1',
                  name: 'Ethereum Mainnet',
                },
              },
            },
            MultichainNetworkController: {
              ...mockState.engine.backgroundState.MultichainNetworkController,
              multichainNetworkConfigurationsByChainId: {},
            },
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          tokenDetailsSource={TokenDetailsSource.TrendingSwaps}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      );
      fireEvent.press(tokenRow);

      await waitFor(() =>
        expect(mockDispatch).toHaveBeenCalledWith(
          StackActions.push(
            'Asset',
            getAssetNavigationParams(token, TokenDetailsSource.TrendingSwaps),
          ),
        ),
      );
    });

    it('navigates to Asset page with isETH true for native ETH on Ethereum mainnet', async () => {
      const token = createMockToken({
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      });

      const networkAddedState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine.backgroundState,
            NetworkController: {
              networkConfigurations: {},
              networkConfigurationsByChainId: {
                '0x1': {
                  chainId: '0x1',
                  caipChainId: 'eip155:1',
                  name: 'Ethereum Mainnet',
                },
              },
            },
            MultichainNetworkController: {
              ...mockState.engine.backgroundState.MultichainNetworkController,
              multichainNetworkConfigurationsByChainId: {},
            },
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/slip44:60',
      );
      fireEvent.press(tokenRow);

      await waitFor(() =>
        expect(mockDispatch).toHaveBeenCalledWith(
          StackActions.push(
            'Asset',
            expect.objectContaining({
              isNative: true,
              isETH: true,
              isStaked: false,
            }),
          ),
        ),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('navigates to Asset page with isNative true and isETH false for native token on non-Ethereum chain', async () => {
      const token = createMockToken({
        assetId: 'eip155:137/slip44:966',
        symbol: 'MATIC',
        name: 'Polygon',
        decimals: 18,
      });

      const networkAddedState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine.backgroundState,
            NetworkController: {
              networkConfigurations: {},
              networkConfigurationsByChainId: {
                '0x89': {
                  chainId: '0x89',
                  caipChainId: 'eip155:137',
                  name: 'Polygon Mainnet',
                },
              },
            },
            MultichainNetworkController: {
              ...mockState.engine.backgroundState.MultichainNetworkController,
              multichainNetworkConfigurationsByChainId: {},
            },
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:137/slip44:966',
      );
      fireEvent.press(tokenRow);

      await waitFor(() =>
        expect(mockDispatch).toHaveBeenCalledWith(
          StackActions.push(
            'Asset',
            getAssetNavigationParams(token, TokenDetailsSource.Trending),
          ),
        ),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('adds network directly when network is not added and navigates to asset', async () => {
      const token = createMockToken({
        assetId: 'eip155:8453/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      });

      mockAddPopularNetwork.mockResolvedValue(undefined);

      // Mock networkConfigurations to include Linea and Ethereum, but NOT Base
      const networkNotAddedState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine.backgroundState,
            NetworkController: {
              networkConfigurations: {},
              networkConfigurationsByChainId: {
                '0x1': {
                  chainId: '0x1',
                  caipChainId: 'eip155:1',
                  name: 'Ethereum Mainnet',
                },
                '0xE708': {
                  chainId: '0xE708',
                  caipChainId: 'eip155:59144',
                  name: 'Linea Mainnet',
                },
                // Base (0x2105) is NOT in this object, so it's not added
              },
            },
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: networkNotAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:8453/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      );
      fireEvent.press(tokenRow);

      // Wait for addPopularNetwork to be called
      await waitFor(() => {
        expect(mockAddPopularNetwork).toHaveBeenCalledWith(
          expect.objectContaining({
            chainId: '0x2105',
            nickname: 'Base',
          }),
        );
      });

      // Wait for the async navigation call
      await waitFor(() => {
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(mockDispatch).toHaveBeenCalledWith(
          StackActions.push(
            'Asset',
            getAssetNavigationParams(token, TokenDetailsSource.Trending),
          ),
        );
      });
    });

    it('does not navigate when network addition fails', async () => {
      const token = createMockToken({
        assetId: 'eip155:8453/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      });

      const consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {
          // Suppress error output in test
        });

      mockAddPopularNetwork.mockRejectedValue(
        new Error('Failed to add network'),
      );

      const networkNotAddedState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine.backgroundState,
            NetworkController: {
              networkConfigurations: {},
              networkConfigurationsByChainId: {
                '0x1': {
                  chainId: '0x1',
                  caipChainId: 'eip155:1',
                  name: 'Ethereum Mainnet',
                },
              },
            },
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: networkNotAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:8453/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      );
      await fireEvent.press(tokenRow);

      // Wait for async operation to complete
      await waitFor(() => {
        expect(mockAddPopularNetwork).toHaveBeenCalled();
      });

      // Navigation should NOT be called when network addition fails
      expect(mockDispatch).not.toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });

    it('does not navigate when assetParams is undefined', () => {
      mockIsCaipChainId.mockReturnValue(false);

      const token = createMockToken({
        assetId: 'invalid-chain-id/erc20:0x123',
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-invalid-chain-id/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('navigates with assetId as address for non-EVM chains', async () => {
      const token = createMockToken({
        assetId: 'bip122:000000000019d6689c085ae165831e93/slip44:0',
        symbol: 'BTC',
        name: 'Bitcoin',
        decimals: 8,
      });

      mockParseCaipChainId.mockReturnValue({
        namespace: 'bip122',
        reference: '000000000019d6689c085ae165831e93',
      });

      const networkAddedState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine.backgroundState,
            NetworkController: {
              networkConfigurations: {},
              networkConfigurationsByChainId: {
                'bip122:000000000019d6689c085ae165831e93': {
                  chainId: 'bip122:000000000019d6689c085ae165831e93',
                  caipChainId: 'bip122:000000000019d6689c085ae165831e93',
                  name: 'Bitcoin',
                },
              },
            },
            MultichainNetworkController: {
              ...mockState.engine.backgroundState.MultichainNetworkController,
              multichainNetworkConfigurationsByChainId: {},
            },
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-bip122:000000000019d6689c085ae165831e93/slip44:0',
      );
      fireEvent.press(tokenRow);

      await waitFor(() =>
        expect(mockDispatch).toHaveBeenCalledWith(
          StackActions.push(
            'Asset',
            getAssetNavigationParams(token, TokenDetailsSource.Trending),
          ),
        ),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('navigates directly when network is not popular but is added', async () => {
      const token = createMockToken({
        assetId: 'eip155:999/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
        decimals: 18,
      });

      const networkAddedState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine.backgroundState,
            NetworkController: {
              networkConfigurations: {},
              networkConfigurationsByChainId: {
                '0x1': {
                  chainId: '0x1',
                  caipChainId: 'eip155:1',
                  name: 'Ethereum Mainnet',
                },
                '0x3e7': {
                  chainId: '0x3e7',
                  caipChainId: 'eip155:999',
                  name: 'Test Network',
                },
              },
            },
            MultichainNetworkController: {
              ...mockState.engine.backgroundState.MultichainNetworkController,
              multichainNetworkConfigurationsByChainId: {},
            },
          },
        },
      };

      const { getByTestId, queryByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:999/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      await waitFor(() =>
        expect(mockDispatch).toHaveBeenCalledWith(
          StackActions.push(
            'Asset',
            getAssetNavigationParams(token, TokenDetailsSource.Trending),
          ),
        ),
      );
      expect(queryByTestId('network-modal')).toBeNull();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('token click analytics tracking', () => {
    const mockFilterContext: TrendingFilterContext = {
      timeFilter: TimeOption.TwentyFourHours,
      sortOption: PriceChangeOption.PriceChange,
      networkFilter: 'all',
      isSearchResult: false,
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const networkAddedState: any = {
      engine: {
        backgroundState: {
          NetworkController: {
            networkConfigurations: {},
            networkConfigurationsByChainId: {
              '0x1': {
                chainId: '0x1',
                caipChainId: 'eip155:1',
                name: 'Ethereum Mainnet',
              },
            },
          },
          MultichainNetworkController: {
            selectedMultichainNetworkChainId: undefined,
            multichainNetworkConfigurationsByChainId: {},
          },
        },
      },
    };

    beforeEach(() => {
      jest.clearAllMocks();
      mockIsCaipChainId.mockReturnValue(true);
    });

    it('tracks token click with correct properties when position and filterContext are provided', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        symbol: 'USDC',
        name: 'USD Coin',
        price: '1.00135763432467',
        priceChangePct: {
          h24: '+3.44',
          h6: '+1.23',
          h1: '+0.56',
          m5: '+0.12',
        },
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          position={2}
          filterContext={mockFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).toHaveBeenCalledWith({
        token_symbol: 'USDC',
        token_address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        token_name: 'USD Coin',
        chain_id: '0x1',
        position: 2,
        price_usd: 1.00135763432467,
        price_change_pct: 3.44,
        time_filter: TimeOption.TwentyFourHours,
        sort_option: PriceChangeOption.PriceChange,
        network_filter: 'all',
        is_search_result: false,
      });
    });

    it('tracks token click with search result flag when isSearchResult is true', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
        price: '50.00',
      });

      const searchFilterContext: TrendingFilterContext = {
        ...mockFilterContext,
        isSearchResult: true,
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          position={0}
          filterContext={searchFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).toHaveBeenCalledWith(
        expect.objectContaining({
          is_search_result: true,
        }),
      );
    });

    it('tracks token click with correct network filter when specific network is selected', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
      });

      const networkFilterContext: TrendingFilterContext = {
        ...mockFilterContext,
        networkFilter: 'eip155:1',
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          position={5}
          filterContext={networkFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).toHaveBeenCalledWith(
        expect.objectContaining({
          position: 5,
          network_filter: 'eip155:1',
        }),
      );
    });

    it('tracks token click with different time filters', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
        priceChangePct: {
          h24: '+3.44',
          h6: '+1.23',
          h1: '+0.56',
          m5: '+0.12',
        },
      });

      const sixHourFilterContext: TrendingFilterContext = {
        ...mockFilterContext,
        timeFilter: TimeOption.SixHours,
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          selectedTimeOption={TimeOption.SixHours}
          position={0}
          filterContext={sixHourFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).toHaveBeenCalledWith(
        expect.objectContaining({
          time_filter: TimeOption.SixHours,
          price_change_pct: 1.23,
        }),
      );
    });

    it('does not track token click when position is undefined', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          filterContext={mockFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).not.toHaveBeenCalled();
    });

    it('does not track token click when filterContext is undefined', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} position={0} />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).not.toHaveBeenCalled();
    });

    it('does not track token click when both position and filterContext are undefined', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).not.toHaveBeenCalled();
    });

    it('tracks token click with zero position (first item in list)', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          position={0}
          filterContext={mockFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).toHaveBeenCalledWith(
        expect.objectContaining({
          position: 0,
        }),
      );
    });

    it('uses default sort option when sortOption is undefined in filterContext', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
      });

      const noSortFilterContext: TrendingFilterContext = {
        timeFilter: TimeOption.TwentyFourHours,
        sortOption: undefined,
        networkFilter: 'all',
        isSearchResult: false,
      };

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          position={0}
          filterContext={noSortFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).toHaveBeenCalledWith(
        expect.objectContaining({
          sort_option: PriceChangeOption.PriceChange,
        }),
      );
    });

    it('handles zero price correctly', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
        price: '0',
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          position={0}
          filterContext={mockFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).toHaveBeenCalledWith(
        expect.objectContaining({
          price_usd: 0,
        }),
      );
    });

    it('handles null price change percentage correctly', () => {
      const token = createMockToken({
        assetId: 'eip155:1/erc20:0x123',
        symbol: 'TEST',
        name: 'Test Token',
        priceChangePct: undefined,
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          position={0}
          filterContext={mockFilterContext}
        />,
        { state: networkAddedState },
        false,
      );

      const tokenRow = getByTestId(
        'trending-token-row-item-eip155:1/erc20:0x123',
      );
      fireEvent.press(tokenRow);

      expect(mockTrackTokenClick).toHaveBeenCalledWith(
        expect.objectContaining({
          price_change_pct: 0,
        }),
      );
    });
  });

  describe('custom onPress handler', () => {
    it('calls custom onPress with the token when provided', () => {
      const token = createMockToken();
      const mockOnPress = jest.fn();

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} onPress={mockOnPress} />,
        { state: mockState },
        false,
      );

      fireEvent.press(getByTestId(`trending-token-row-item-${token.assetId}`));

      expect(mockOnPress).toHaveBeenCalledTimes(1);
      expect(mockOnPress).toHaveBeenCalledWith(token);
    });

    it('does not navigate when custom onPress is provided', async () => {
      const token = createMockToken();
      const mockOnPress = jest.fn();

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} onPress={mockOnPress} />,
        { state: mockState },
        false,
      );

      fireEvent.press(getByTestId(`trending-token-row-item-${token.assetId}`));

      await waitFor(() => {
        expect(mockDispatch).not.toHaveBeenCalled();
      });
    });

    it('does not call custom onPress when it is undefined (default behaviour)', () => {
      const token = createMockToken();
      const mockOnPress = jest.fn();

      // Render without onPress — should not call the mock
      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      fireEvent.press(getByTestId(`trending-token-row-item-${token.assetId}`));

      expect(mockOnPress).not.toHaveBeenCalled();
    });
  });

  describe('security badge', () => {
    it('renders verified icon badge for verified tokens', () => {
      const token = createMockToken({
        securityData: {
          resultType: 'Verified',
          features: [],
        } as unknown as TrendingAsset['securityData'],
      });

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      expect(getByTestId('security-badge-icon')).toBeOnTheScreen();
    });

    it('renders warning badge with label for warning tokens', () => {
      const token = createMockToken({
        securityData: {
          resultType: 'Warning',
          features: [],
        } as unknown as TrendingAsset['securityData'],
      });

      const { getByText } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      expect(getByText('Risky')).toBeOnTheScreen();
    });

    it('renders malicious badge with label for malicious tokens', () => {
      const token = createMockToken({
        securityData: {
          resultType: 'Malicious',
          features: [],
        } as unknown as TrendingAsset['securityData'],
      });

      const { getByText } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      expect(getByText('Malicious')).toBeOnTheScreen();
    });

    it('does not render badge for benign tokens', () => {
      const token = createMockToken({
        securityData: {
          resultType: 'Benign',
          features: [],
        } as unknown as TrendingAsset['securityData'],
      });

      const { queryByTestId, queryByText } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      expect(queryByTestId('security-badge-icon')).toBeNull();
      expect(queryByText('Risky')).toBeNull();
      expect(queryByText('Malicious')).toBeNull();
    });

    it('does not render badge when securityData is undefined', () => {
      const token = createMockToken({
        securityData: undefined,
      });

      const { queryByTestId, queryByText } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      expect(queryByTestId('security-badge-icon')).toBeNull();
      expect(queryByText('Risky')).toBeNull();
      expect(queryByText('Malicious')).toBeNull();
    });
  });

  describe('Quick Trade button (endAction: quick-trade)', () => {
    it('does not render the quick trade button when no endAction is provided', () => {
      const token = createMockToken();

      const { queryByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      expect(queryByTestId('quick-trade-button')).not.toBeOnTheScreen();
    });

    it('renders the quick trade button when provided', () => {
      const token = createMockToken();
      const onPress = jest.fn();

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          endAction={{ type: 'quick-trade', onPress }}
        />,
        { state: mockState },
        false,
      );

      expect(getByTestId('quick-trade-button')).toBeOnTheScreen();
    });

    it('calls onPress with the token when the button is pressed', () => {
      const token = createMockToken();
      const onPress = jest.fn();

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          endAction={{ type: 'quick-trade', onPress }}
        />,
        { state: mockState },
        false,
      );

      fireEvent.press(getByTestId('quick-trade-button'));

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onPress).toHaveBeenCalledWith(token);
    });

    it('does not trigger row navigation when the quick trade button is pressed', async () => {
      const token = createMockToken();
      const onPress = jest.fn();

      const { getByTestId } = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          endAction={{ type: 'quick-trade', onPress }}
        />,
        { state: mockState },
        false,
      );

      fireEvent.press(getByTestId('quick-trade-button'));

      await waitFor(() => {
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
      });
    });
  });

  describe('Add to watchlist button (endAction: watchlist)', () => {
    const renderWatchlistRow = () => {
      const onPress = jest.fn();
      const token = createMockToken();
      const renderResult = renderWithProvider(
        <TrendingTokenRowItem
          token={token}
          endAction={{ type: 'watchlist', onPress }}
        />,
        { state: mockState },
        false,
      );
      return {
        onPress,
        token,
        addButtonId: getTrendingTokenRowAddButtonTestId(
          token.assetId as string,
        ),
        ...renderResult,
      };
    };

    it('does not render the add button when no endAction is provided', () => {
      const token = createMockToken();

      const { queryByTestId } = renderWithProvider(
        <TrendingTokenRowItem token={token} />,
        { state: mockState },
        false,
      );

      expect(
        queryByTestId(
          getTrendingTokenRowAddButtonTestId(token.assetId as string),
        ),
      ).not.toBeOnTheScreen();
    });

    it('renders the add button when provided', () => {
      const { getByTestId, addButtonId } = renderWatchlistRow();

      expect(getByTestId(addButtonId)).toBeOnTheScreen();
    });

    it('calls onPress with the token when the button is pressed', () => {
      const { getByTestId, onPress, token, addButtonId } = renderWatchlistRow();

      fireEvent.press(getByTestId(addButtonId));

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onPress).toHaveBeenCalledWith(token);
    });

    it('renders an outline star button matching the perps suggested add affordance (PR 36358)', () => {
      const { UNSAFE_getByType } = renderWatchlistRow();

      const button = UNSAFE_getByType(ButtonIcon);

      expect(button.props.iconName).toStrictEqual(IconName.Star);
      // No variant → outline style, mirroring PerpsMarketRowItem.
      expect(button.props.variant).toBeUndefined();
      // The star is vertically centered against the row's text columns.
      expect(button.props.className).toBe('self-center');
    });

    it('does not trigger row navigation when the add button is pressed', async () => {
      const { getByTestId, addButtonId } = renderWatchlistRow();

      fireEvent.press(getByTestId(addButtonId));

      await waitFor(() => {
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
      });
    });

    it('renders only the watchlist action when both variants could apply', () => {
      const { getByTestId, queryByTestId, addButtonId } = renderWatchlistRow();

      expect(getByTestId(addButtonId)).toBeOnTheScreen();
      expect(queryByTestId('quick-trade-button')).not.toBeOnTheScreen();
    });
  });

  describe('memoization', () => {
    it('is wrapped in React.memo to avoid re-renders in hot lists', () => {
      // React.memo components expose the `react.memo` symbol on `$$typeof`.
      // This guards against accidentally dropping the memo wrapper, which
      // would re-render every row on each parent (price feed) update.
      expect(
        (TrendingTokenRowItem as unknown as { $$typeof?: symbol }).$$typeof,
      ).toBe(Symbol.for('react.memo'));
    });
  });

  it('applies className and the deprecated twClassName to the row', () => {
    const token = createMockToken({ name: 'Ethereum' });

    const { getByTestId } = renderWithProvider(
      <TrendingTokenRowItem
        token={token}
        twClassName="mt-2"
        className="mb-3"
      />,
      { state: mockState },
      false,
    );

    expect(
      StyleSheet.flatten(
        getByTestId(getTrendingTokenRowItemTestId(token.assetId)).props.style,
      ),
    ).toEqual(expect.objectContaining({ marginTop: 8, marginBottom: 12 }));
  });
});
