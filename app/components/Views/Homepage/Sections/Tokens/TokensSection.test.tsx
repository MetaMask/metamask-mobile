import React from 'react';
import { useMoneyTokenListCta } from '../../../../UI/Money/hooks/useMoneyTokenListCta';
import { MONEY_VAULT_POLL_INTERVAL_MS } from '../../../../UI/Money/constants/polling';
import { SCREEN_NAMES } from '../../../../UI/Money/constants/moneyEvents';
import { screen, fireEvent, waitFor, act } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import TokensSection from './TokensSection';
import Routes from '../../../../../constants/navigation/Routes';
import { homepageSectionTitleTestId } from '../../Homepage.testIds';

const mockNavigate = jest.fn();
const mockGoToBuy = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

// The section's unlock-readiness wiring is covered by useHomepageReady.test.ts.
jest.mock('../../hooks/useHomepageReady', () => ({
  useHomepageReady: jest.fn(),
}));

// Mock useRampNavigation to avoid deep import chain
jest.mock('../../../../UI/Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: () => ({
    goToBuy: mockGoToBuy,
  }),
}));

const mockUseIsZeroBalanceAccount = jest.fn();
const mockUsePopularTokens = jest.fn();
const mockUseAssetsHaveLoaded = jest.fn();

jest.mock('./hooks', () => ({
  useIsZeroBalanceAccount: () => mockUseIsZeroBalanceAccount(),
  usePopularTokens: () => mockUsePopularTokens(),
}));

jest.mock('../../../../UI/Assets/hooks/useAssetsHaveLoaded', () => ({
  useAssetsHaveLoaded: () => mockUseAssetsHaveLoaded(),
}));

const mockSortedTokenKeys = jest.fn();
const mockAssetsByChain = jest.fn();
const mockAccountGroupBalance = jest.fn();

let mockPopularNetworks: string[] = [];
jest.mock(
  '../../../../hooks/useNetworkEnablement/useNetworkEnablement',
  () => ({
    useNetworkEnablement: () => ({
      popularNetworks: mockPopularNetworks,
    }),
  }),
);

jest.mock('../../../../../selectors/assets/assets-list', () => ({
  makeSelectSortedAssetsBySelectedAccountGroupForChainIdsByBalance:
    (chainIds: string[]) => (state: unknown) =>
      mockSortedTokenKeys(state, chainIds),
  selectAssetsBySelectedAccountGroup: (state: unknown) =>
    mockAssetsByChain(state),
}));

jest.mock('../../../../../selectors/assets/balances', () => ({
  selectAccountGroupBalanceForEmptyState: (state: unknown) =>
    mockAccountGroupBalance(state),
}));

jest.mock('../../../../../selectors/preferencesController', () => ({
  selectPrivacyMode: () => false,
}));

jest.mock('../../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: () => 'usd',
}));

jest.mock('../../../../../selectors/multichainAccounts/accounts', () => ({
  selectSelectedInternalAccountByScope: jest
    .fn()
    .mockReturnValue(() => undefined),
}));

const mockNetworkConfigurations = {};
jest.mock('../../../../../selectors/networkController', () => ({
  ...jest.requireActual('../../../../../selectors/networkController'),
  selectEvmNetworkConfigurationsByChainId: jest.fn(() => ({})),
  selectNetworkConfigurations: jest.fn(() => mockNetworkConfigurations),
}));

jest.mock('../../../../UI/Money/selectors/featureFlags', () => ({
  selectMoneyHubEnabledFlag: jest.fn(() => false),
}));

const mockRefresh = jest.fn().mockResolvedValue(undefined);
jest.mock('../../../../UI/Tokens/hooks/useRefreshTokens', () => ({
  useRefreshTokens: () => ({ refresh: mockRefresh }),
}));

const mockTokenListItemCta = {
  label: 'Get 4% APY',
  color: 'success-default',
  shouldShow: jest.fn(),
  onPress: jest.fn(),
};
jest.mock('../../../../UI/Money/hooks/useMoneyTokenListCta', () => ({
  useMoneyTokenListCta: jest.fn(() => ({
    tokenListItemCta: mockTokenListItemCta,
  })),
}));

// Mock ErrorState to avoid design system import chain and enable testID queries
jest.mock('../../components/ErrorState', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Text, TouchableOpacity } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ title, onRetry }: { title: string; onRetry: () => void }) =>
      ReactActual.createElement(
        View,
        { testID: 'error-state' },
        ReactActual.createElement(Text, null, title),
        ReactActual.createElement(
          TouchableOpacity,
          { testID: 'error-state-retry-button', onPress: onRetry },
          ReactActual.createElement(Text, null, 'Retry'),
        ),
      ),
  };
});

// Mock PopularTokensSkeleton to avoid react-native-skeleton-placeholder import
jest.mock('./components/PopularTokensSkeleton', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () => <View testID="skeleton-placeholder" />,
  };
});

// Mock TokenListItem to avoid complex import chains
const MockTokenListItem = ({
  assetKey,
  showRemoveMenu,
  tokenListItemCta,
  tokenPositionInList,
  tokensInList,
}: {
  assetKey: { address: string; chainId?: string };
  showRemoveMenu?: (token: unknown) => void;
  tokenListItemCta?: { label: string };
  tokenPositionInList?: number;
  tokensInList?: number;
}) => {
  const ReactActual = jest.requireActual('react');
  const { Text, TouchableOpacity } = jest.requireActual('react-native');
  return ReactActual.createElement(
    TouchableOpacity,
    {
      testID: `token-item-${assetKey.address}`,
      onPress: () => jest.fn(),
      onLongPress: () =>
        showRemoveMenu?.({
          address: assetKey.address,
          chainId: assetKey.chainId,
          name: `Token ${assetKey.address}`,
          symbol: 'TKN',
          decimals: 18,
          image: '',
          balance: '0',
          logo: undefined,
          isETH: false,
        }),
    },
    ReactActual.createElement(Text, null, `Token ${assetKey.address}`),
    tokenListItemCta
      ? ReactActual.createElement(
          Text,
          { testID: `token-cta-${assetKey.address}` },
          tokenListItemCta.label,
        )
      : null,
    ReactActual.createElement(
      Text,
      { testID: `token-context-${assetKey.address}` },
      `${tokenPositionInList}/${tokensInList}`,
    ),
  );
};

jest.mock(
  '../../../../UI/Tokens/TokenList/TokenListItem/TokenListItem',
  () => ({
    TokenListItem: (props: {
      assetKey: { address: string; chainId?: string };
      showRemoveMenu?: (token: unknown) => void;
      tokenListItemCta?: { label: string };
      tokenPositionInList?: number;
      tokensInList?: number;
    }) => MockTokenListItem(props),
  }),
);

// Mock PopularTokenRow to avoid deep import chains (AvatarToken uses selectors)
jest.mock('./components/PopularTokenRow', () => {
  const ReactActual = jest.requireActual('react');
  const { View, Text, TouchableOpacity } = jest.requireActual('react-native');

  return {
    __esModule: true,
    default: ({
      token,
    }: {
      token: {
        assetId: string;
        name: string;
        price?: number;
        priceChange1d?: number;
      };
    }) =>
      ReactActual.createElement(
        View,
        { testID: `popular-token-row-${token.assetId}` },
        ReactActual.createElement(Text, null, token.name),
        token.price !== undefined &&
          ReactActual.createElement(
            Text,
            { testID: `price-${token.assetId}` },
            `$${token.price.toFixed(2)}`,
          ),
        token.priceChange1d !== undefined &&
          ReactActual.createElement(
            Text,
            { testID: `change-${token.assetId}` },
            `${token.priceChange1d >= 0 ? '+' : ''}${token.priceChange1d.toFixed(2)}%`,
          ),
        ReactActual.createElement(
          TouchableOpacity,
          {
            testID: `buy-button-${token.assetId}`,
            onPress: () =>
              jest
                .requireMock('../../../../UI/Ramp/hooks/useRampNavigation')
                .useRampNavigation()
                .goToBuy(
                  { assetId: token.assetId },
                  { buyFlowOrigin: 'homeTokenList' },
                ),
          },
          ReactActual.createElement(Text, null, 'Buy'),
        ),
      ),
  };
});

// Mock RemoveTokenBottomSheet (default export)
jest.mock('../../../../UI/Tokens/TokenList/RemoveTokenBottomSheet', () => {
  const { View, Text, TouchableOpacity } = jest.requireActual('react-native');
  const MockRemoveTokenBottomSheet = ({
    isVisible,
    onRemove,
    onClose,
  }: {
    isVisible: boolean;
    onRemove: () => void;
    onClose: () => void;
  }) =>
    isVisible ? (
      <View testID="remove-token-bottom-sheet">
        <TouchableOpacity testID="remove-token-confirm" onPress={onRemove}>
          <Text>Remove</Text>
        </TouchableOpacity>
        <TouchableOpacity testID="remove-token-cancel" onPress={onClose}>
          <Text>Cancel</Text>
        </TouchableOpacity>
      </View>
    ) : null;
  return {
    __esModule: true,
    default: MockRemoveTokenBottomSheet,
  };
});

// Mock ScamWarningModal
jest.mock(
  '../../../../UI/Tokens/TokenList/ScamWarningModal/ScamWarningModal',
  () => ({
    ScamWarningModal: () => null,
  }),
);

// Mock useAnalytics
jest.mock('../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: jest.fn(),
    createEventBuilder: jest.fn(),
  }),
}));

const mockUseHomeViewedEvent = jest.fn(() => ({ onLayout: jest.fn() }));
jest.mock('../../hooks/useHomeViewedEvent', () => ({
  __esModule: true,
  default: (...args: unknown[]) =>
    Reflect.apply(mockUseHomeViewedEvent, undefined, args),
  HomeSectionNames: {
    TOKENS: 'tokens',
    PERPS: 'perps',
    DEFI: 'defi',
    PREDICT: 'predict',
    NFTS: 'nfts',
  },
}));

// Mock token removal utilities
jest.mock('../../../../UI/Tokens/util', () => ({
  removeEvmToken: jest.fn().mockResolvedValue(undefined),
  removeNonEvmToken: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../../../core/Multichain/utils', () => ({
  isNonEvmChainId: jest.fn().mockReturnValue(false),
}));

jest.mock('../../../../UI/TokenDetails/components/useAssetVisibility', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    assetId: undefined,
    isCustomAsset: false,
    isInAssetsBalance: false,
    isHidden: false,
    handleHideToken: jest.fn(),
    handleAddCustomAsset: jest.fn(),
  })),
}));

const mockPopularTokens = [
  {
    assetId: 'eip155:1/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
    name: 'MetaMask USD',
    symbol: 'mUSD',
    iconUrl: 'https://example.com/musd.png',
    price: 1.0,
    priceChange1d: 0.01,
  },
  {
    assetId: 'eip155:1/slip44:60',
    name: 'Ethereum',
    symbol: 'ETH',
    iconUrl: 'https://example.com/eth.png',
    price: 3000.0,
    priceChange1d: 2.5,
  },
];

describe('TokensSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRefresh.mockResolvedValue(undefined);
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockUseAssetsHaveLoaded.mockReturnValue(true);
    mockSortedTokenKeys.mockReturnValue([]);
    mockAssetsByChain.mockReturnValue({});
    mockPopularNetworks = ['eip155:1', '0xa'];
    // Default null: balance selectors not yet initialized (cold start).
    // Prevents the heuristic from firing in tests that don't set up balance data.
    mockAccountGroupBalance.mockReturnValue(null);
    mockUsePopularTokens.mockReturnValue({
      tokens: mockPopularTokens,
      isInitialLoading: false,
      isRefreshing: false,
      error: null,
      refetch: jest.fn(),
    });
    // Money hub disabled by default so TokensSection shows all tokens (including mUSD) unless a test opts in.
    jest
      .requireMock('../../../../UI/Money/selectors/featureFlags')
      .selectMoneyHubEnabledFlag.mockReturnValue(false);
  });

  it('renders section title for account with balance', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByText('Tokens')).toBeOnTheScreen();
  });

  it('only notifies Homepage after primary content becomes ready', () => {
    const onContentReadyChange = jest.fn();
    mockUseAssetsHaveLoaded.mockReturnValue(false);
    mockAssetsByChain.mockReturnValue({});

    const { rerender } = renderWithProvider(
      <TokensSection
        sectionIndex={0}
        totalSectionsLoaded={1}
        onContentReadyChange={onContentReadyChange}
      />,
    );

    expect(onContentReadyChange).not.toHaveBeenCalled();

    mockUseAssetsHaveLoaded.mockReturnValue(true);
    mockUseIsZeroBalanceAccount.mockReturnValue(true);

    rerender(
      <TokensSection
        sectionIndex={0}
        totalSectionsLoaded={1}
        onContentReadyChange={onContentReadyChange}
      />,
    );

    expect(onContentReadyChange).toHaveBeenCalledWith(true);
  });

  it('notifies Homepage when unsettled assets already include a real balance', () => {
    const onContentReadyChange = jest.fn();
    mockUseAssetsHaveLoaded.mockReturnValue(false);
    mockPopularNetworks = ['eip155:1'];
    mockAssetsByChain.mockReturnValue({
      '0x1': [
        {
          assetId: 'eip155:1/slip44:60',
          chainId: '0x1',
          isNative: true,
          balance: '1',
          fiat: { balance: 3000 },
        },
      ],
    });
    mockSortedTokenKeys.mockReturnValue([
      {
        address: 'eip155:1/slip44:60',
        chainId: '0x1',
        isStaked: false,
      },
    ]);

    renderWithProvider(
      <TokensSection
        sectionIndex={0}
        totalSectionsLoaded={1}
        onContentReadyChange={onContentReadyChange}
      />,
    );

    expect(onContentReadyChange).toHaveBeenCalledWith(true);
  });

  it('keeps the skeleton when only a custom-network balance is present', () => {
    const onContentReadyChange = jest.fn();
    mockUseAssetsHaveLoaded.mockReturnValue(false);
    mockPopularNetworks = ['eip155:1'];
    mockAssetsByChain.mockReturnValue({
      '0x1': [
        {
          assetId: 'eip155:1/slip44:60',
          chainId: '0x1',
          isNative: true,
          balance: '0',
          fiat: { balance: 0 },
        },
      ],
      '0x539': [
        {
          assetId: 'eip155:1337/slip44:60',
          chainId: '0x539',
          isNative: true,
          balance: '5',
          fiat: { balance: 20 },
        },
      ],
    });

    renderWithProvider(
      <TokensSection
        sectionIndex={0}
        totalSectionsLoaded={1}
        onContentReadyChange={onContentReadyChange}
      />,
    );

    expect(onContentReadyChange).not.toHaveBeenCalled();
  });

  it('renders "Tokens" title for zero balance account', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(true);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByText('Tokens')).toBeOnTheScreen();
  });

  it('renders popular tokens for zero balance account', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(true);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByText('MetaMask USD')).toBeOnTheScreen();
    expect(screen.getByText('Ethereum')).toBeOnTheScreen();
  });

  it('renders Buy button for popular tokens in zero balance state', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(true);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getAllByText('Buy')).toHaveLength(2);
  });

  it('calls goToBuy with assetId when Buy button is pressed', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(true);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    const buyButtons = screen.getAllByText('Buy');
    fireEvent.press(buyButtons[0]);

    expect(mockGoToBuy).toHaveBeenCalledWith(
      {
        assetId: 'eip155:1/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
      },
      { buyFlowOrigin: 'homeTokenList' },
    );
  });

  it('uses popular network list for token list (selectSortedAssetsBySelectedAccountGroupForChainIdsByBalance)', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    const popularChainIds = ['eip155:1', '0xa'];
    mockPopularNetworks = popularChainIds;
    mockSortedTokenKeys.mockReturnValue([]);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(mockSortedTokenKeys).toHaveBeenCalledWith(
      expect.anything(),
      popularChainIds,
    );
  });

  it('renders token list items for account with tokens', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
      { chainId: '0x1', address: '0xtoken2', isStaked: false },
    ]);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByTestId('token-item-0xtoken1')).toBeOnTheScreen();
    expect(screen.getByTestId('token-item-0xtoken2')).toBeOnTheScreen();
  });

  it('forwards Money CTA to account token rows', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
      { chainId: '0x1', address: '0xtoken2', isStaked: false },
    ]);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByTestId('token-cta-0xtoken1')).toHaveTextContent(
      'Get 4% APY',
    );
    expect(screen.getByTestId('token-context-0xtoken1')).toHaveTextContent(
      '1/2',
    );
    expect(screen.getByTestId('token-context-0xtoken2')).toHaveTextContent(
      '2/2',
    );
  });

  it('initializes Money CTA analytics for Wallet home', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
    ]);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(useMoneyTokenListCta).toHaveBeenCalledWith(
      SCREEN_NAMES.WALLET_HOME,
      MONEY_VAULT_POLL_INTERVAL_MS,
    );
  });

  it('limits displayed tokens to MAX_TOKENS_DISPLAYED (5)', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
      { chainId: '0x1', address: '0xtoken2', isStaked: false },
      { chainId: '0x1', address: '0xtoken3', isStaked: false },
      { chainId: '0x1', address: '0xtoken4', isStaked: false },
      { chainId: '0x1', address: '0xtoken5', isStaked: false },
      { chainId: '0x1', address: '0xtoken6', isStaked: false },
      { chainId: '0x1', address: '0xtoken7', isStaked: false },
    ]);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.getByTestId('token-item-0xtoken1')).toBeOnTheScreen();
    expect(screen.getByTestId('token-item-0xtoken5')).toBeOnTheScreen();
    expect(screen.queryByTestId('token-item-0xtoken6')).toBeNull();
    expect(screen.queryByTestId('token-item-0xtoken7')).toBeNull();
  });

  it('filters out mUSD from displayed tokens when the Money hub is enabled', () => {
    const MUSD_ADDRESS = '0xaca92e438df0b2401ff60da7e4337b687a2435da';
    jest
      .requireMock('../../../../UI/Money/selectors/featureFlags')
      .selectMoneyHubEnabledFlag.mockReturnValue(true);
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: MUSD_ADDRESS, isStaked: false },
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
    ]);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.queryByTestId(`token-item-${MUSD_ADDRESS}`)).toBeNull();
    expect(screen.getByTestId('token-item-0xtoken1')).toBeOnTheScreen();
  });

  it('navigates to tokens full view on title press', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    fireEvent.press(screen.getByTestId(homepageSectionTitleTestId('tokens')));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.WALLET.TOKENS_FULL_VIEW);
  });

  it('renders ErrorState when popular tokens fail to load for zero balance account', async () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(true);
    mockUsePopularTokens.mockReturnValue({
      tokens: [
        {
          assetId: 'eip155:1/slip44:60',
          name: 'Ethereum',
          symbol: 'ETH',
          iconUrl: 'https://example.com/eth.png',
          price: undefined,
          priceChange1d: undefined,
        },
      ],
      isInitialLoading: false,
      isRefreshing: false,
      error: new Error('Network error'),
      refetch: jest.fn(),
    });

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('error-state')).toBeOnTheScreen();
    });
    expect(screen.getByText('Unable to load tokens')).toBeOnTheScreen();
  });

  it('renders popular token rows when zero balance and no error', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(true);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.queryByTestId('error-state')).toBeNull();
    expect(screen.getByText('MetaMask USD')).toBeOnTheScreen();
  });

  it('renders ErrorState when refresh hook throws for non-zero balance account', async () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
    ]);
    mockRefresh.mockRejectedValue(new Error('Network error'));

    const ref = React.createRef<{ refresh: () => Promise<void> }>();
    renderWithProvider(
      <TokensSection ref={ref} sectionIndex={0} totalSectionsLoaded={1} />,
    );

    await act(async () => {
      await ref.current?.refresh();
    });

    await waitFor(() => {
      expect(screen.getByTestId('error-state')).toBeOnTheScreen();
    });
    expect(screen.getByText('Unable to load tokens')).toBeOnTheScreen();
  });

  it('clears error and shows token items on retry after ownership path error', async () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
    ]);
    mockRefresh.mockRejectedValueOnce(new Error('Network error'));

    const ref = React.createRef<{ refresh: () => Promise<void> }>();
    renderWithProvider(
      <TokensSection ref={ref} sectionIndex={0} totalSectionsLoaded={1} />,
    );

    await act(async () => {
      await ref.current?.refresh();
    });

    await waitFor(() => {
      expect(screen.getByTestId('error-state')).toBeOnTheScreen();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('error-state-retry-button'));
    });

    await waitFor(() => {
      expect(screen.queryByTestId('error-state')).toBeNull();
      expect(screen.getByTestId('token-item-0xtoken1')).toBeOnTheScreen();
    });
  });

  it('does not render ErrorState when balance has not loaded and token list is empty (cold start)', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([]);
    mockAccountGroupBalance.mockReturnValue(null);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.queryByTestId('error-state')).toBeNull();
  });

  it('keeps the token list when the account has balance but no homepage tokens', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([]);
    mockAccountGroupBalance.mockReturnValue({
      totalBalanceInUserCurrency: 100,
      userCurrency: 'usd',
    });

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(screen.queryByTestId('error-state')).toBeNull();
    expect(
      screen.getByTestId(homepageSectionTitleTestId('tokens')),
    ).toBeOnTheScreen();
  });

  it('does not show RemoveTokenBottomSheet by default', () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
    ]);

    renderWithProvider(
      <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
    );

    expect(
      screen.queryByTestId('remove-token-bottom-sheet'),
    ).not.toBeOnTheScreen();
  });

  describe('token removal', () => {
    const { removeEvmToken, removeNonEvmToken } = jest.requireMock(
      '../../../../UI/Tokens/util',
    );
    const { isNonEvmChainId } = jest.requireMock(
      '../../../../../core/Multichain/utils',
    );

    beforeEach(() => {
      mockUseIsZeroBalanceAccount.mockReturnValue(false);
      mockSortedTokenKeys.mockReturnValue([
        { chainId: '0x1', address: '0xtoken1', isStaked: false },
      ]);
      removeEvmToken.mockClear();
      removeNonEvmToken.mockClear();
      isNonEvmChainId.mockReturnValue(false);
    });

    it('shows RemoveTokenBottomSheet on long press and calls removeEvmToken on confirm', async () => {
      renderWithProvider(
        <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent(screen.getByTestId('token-item-0xtoken1'), 'onLongPress');

      expect(screen.getByTestId('remove-token-bottom-sheet')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(screen.getByTestId('remove-token-confirm'));
      });

      expect(removeEvmToken).toHaveBeenCalledTimes(1);
      expect(removeNonEvmToken).not.toHaveBeenCalled();
    });

    it('calls removeNonEvmToken for non-EVM tokens', async () => {
      isNonEvmChainId.mockReturnValue(true);
      mockSortedTokenKeys.mockReturnValue([
        {
          chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
          address: '0xsoltoken',
          isStaked: false,
        },
      ]);

      renderWithProvider(
        <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent(screen.getByTestId('token-item-0xsoltoken'), 'onLongPress');

      await act(async () => {
        fireEvent.press(screen.getByTestId('remove-token-confirm'));
      });

      expect(removeNonEvmToken).toHaveBeenCalledTimes(1);
      expect(removeEvmToken).not.toHaveBeenCalled();
    });

    it('hides RemoveTokenBottomSheet on cancel', () => {
      renderWithProvider(
        <TokensSection sectionIndex={0} totalSectionsLoaded={1} />,
      );

      fireEvent(screen.getByTestId('token-item-0xtoken1'), 'onLongPress');

      expect(screen.getByTestId('remove-token-bottom-sheet')).toBeOnTheScreen();

      fireEvent.press(screen.getByTestId('remove-token-cancel'));

      expect(
        screen.queryByTestId('remove-token-bottom-sheet'),
      ).not.toBeOnTheScreen();
    });
  });

  it('invokes the refresh hook for non-zero balance pull-to-refresh', async () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(false);
    mockSortedTokenKeys.mockReturnValue([
      { chainId: '0x1', address: '0xtoken1', isStaked: false },
    ]);

    const ref = React.createRef<{ refresh: () => Promise<void> }>();
    renderWithProvider(
      <TokensSection ref={ref} sectionIndex={0} totalSectionsLoaded={1} />,
    );

    await act(async () => {
      await ref.current?.refresh();
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('invokes the refresh hook for zero-balance pull-to-refresh', async () => {
    mockUseIsZeroBalanceAccount.mockReturnValue(true);

    const ref = React.createRef<{ refresh: () => Promise<void> }>();
    renderWithProvider(
      <TokensSection ref={ref} sectionIndex={0} totalSectionsLoaded={1} />,
    );

    await act(async () => {
      await ref.current?.refresh();
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
