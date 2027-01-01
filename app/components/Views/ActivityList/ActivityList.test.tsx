import React from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { TransactionType } from '@metamask/transaction-controller';
import ActivityList, { type ActivityListHandle } from './ActivityList';
import {
  ActivityListSelectorsIDs,
  activityListLimitOrderRowTestId,
} from './ActivityList.testIds';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { ActivityTypeFilter } from '../ActivityScreen/types';
import { useTransactionsQuery } from './useTransactionsQuery';
import { useLocalActivityItems } from './hooks/useLocalActivityItems';
import { usePerpsActivityItems } from './perps/usePerpsActivityItems';
import { usePredictActivityItems } from '../../UI/PredictNext';
import { useFilledLimitOrders } from './hooks/useFilledLimitOrders';
import { useRampActivityItems } from './hooks/useRampActivityItems';
import { useUnifiedTxActions } from './useUnifiedTxActions';
import { trackBlockExplorerLinkClicked } from '../../../util/analytics/externalLinkTracking';
import Routes from '../../../constants/navigation/Routes';
import {
  FIAT_ORDER_PROVIDERS,
  FIAT_ORDER_STATES,
} from '../../../constants/on-ramp';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
}));

jest.mock(
  '../../../component-library/components/Navigation/TabBarFloating',
  () => ({
    useFloatingTabBarInset: jest.fn(() => 0),
  }),
);

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../UI/Money/hooks/useMoneyHomeNavigation', () => ({
  useMoneyHomeNavigation: jest.fn(() => ({
    navigateToMoneyHome: jest.fn(),
  })),
}));

jest.mock('../../../selectors/accountsController', () => ({
  selectSelectedInternalAccount: jest.fn((state) => state.selectedAccount),
}));

jest.mock('../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn((state) => state.currentCurrency),
  selectConversionRateByChainId: jest.fn(),
  selectCurrencyRates: jest.fn(),
}));

jest.mock('../../../selectors/multichain/multichain', () => ({
  selectNonEvmTransactionsForSelectedAccountGroup: jest.fn(
    (state) => state.nonEvmState,
  ),
}));

jest.mock(
  '../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    selectSelectedAccountGroupInternalAccounts: jest.fn(
      (state) => state.selectedGroupAccounts,
    ),
  }),
);

jest.mock('../../../selectors/networkController', () => ({
  selectEvmNetworkConfigurationsByChainId: jest.fn((state) => state.evmConfigs),
  selectProviderType: jest.fn((state) => state.providerType),
  selectAllConfiguredEvmChainIds: jest.fn((state) => state.enabledEvm),
  selectTickerByChainId: jest.fn(),
}));

jest.mock('../../../selectors/multichainNetworkController', () => ({
  selectAllConfiguredNonEvmChainIds: jest.fn((state) => state.enabledNonEvm),
}));

jest.mock('../../../selectors/transactionController', () => ({
  selectRelatedChainIdsByTransactionId: jest.fn((state) => state.related),
  selectSwapsTransactions: jest.fn(),
  selectLocalTransactions: jest.fn((state) => state.localTransactions ?? []),
}));

jest.mock('../../../selectors/tokenRatesController', () => ({
  selectContractExchangeRatesByChainId: jest.fn(),
}));

jest.mock('../../../selectors/settings', () => ({
  selectPrimaryCurrency: jest.fn(),
}));

jest.mock('../../../selectors/tokensController', () => ({
  selectTokensByChainIdAndWalletAddress: jest.fn(),
}));

jest.mock('../../../store', () => ({
  store: { getState: jest.fn(() => ({})) },
}));

jest.mock('../../../selectors/bridgeStatusController', () => ({
  selectBridgeHistoryForAccount: jest.fn((state) => state.bridgeHistory),
}));

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({ style: () => ({}) }),
}));

jest.mock('react-native-reanimated', () => {
  const Reanimated = jest.requireActual('react-native-reanimated/mock');
  Reanimated.default.createAnimatedComponent = (
    Component: React.ComponentType,
  ) => Component;
  return {
    ...Reanimated,
    useReducedMotion: () => false,
  };
});

const mockScrollToOffset = jest.fn();

// Counts FlashList mounts so a filter change can be asserted to re-render the
// list rather than remount it (a `key` on the list tears down every cell).
const mockFlashListMount = jest.fn();

jest.mock('@shopify/flash-list', () => {
  const ReactActual = jest.requireActual('react');
  const { Text, TouchableOpacity, View } = jest.requireActual('react-native');
  return {
    FlashList: ReactActual.forwardRef(
      (
        {
          data,
          keyExtractor,
          ListEmptyComponent,
          ListFooterComponent,
          ListHeaderComponent,
          onScroll,
          onViewableItemsChanged,
          refreshControl,
          renderItem,
          testID,
        }: {
          data: unknown[];
          keyExtractor: (item: unknown, index: number) => string;
          ListEmptyComponent?: React.ReactElement | (() => React.ReactElement);
          ListFooterComponent?: React.ReactElement | null;
          ListHeaderComponent?: React.ReactElement;
          onScroll?: (event: object) => void;
          onViewableItemsChanged?: (args: object) => void;
          refreshControl?: React.ReactElement;
          renderItem: (args: {
            item: unknown;
            index: number;
          }) => React.ReactNode;
          testID?: string;
        },
        ref: React.Ref<{ scrollToOffset: jest.Mock }>,
      ) => {
        ReactActual.useEffect(() => {
          mockFlashListMount();
        }, []);
        ReactActual.useImperativeHandle(ref, () => ({
          scrollToOffset: mockScrollToOffset,
        }));
        const empty =
          typeof ListEmptyComponent === 'function' ? (
            <ListEmptyComponent />
          ) : (
            ListEmptyComponent
          );
        return (
          <View testID={testID}>
            {ListHeaderComponent}
            {data.length
              ? data.map((item, index) => (
                  <View
                    key={keyExtractor(item, index)}
                    testID={`mock-key-${keyExtractor(item, index)}`}
                  >
                    {renderItem({ item, index })}
                  </View>
                ))
              : empty}
            {ListFooterComponent}
            <TouchableOpacity
              testID="mock-refresh"
              onPress={() =>
                (
                  refreshControl as
                    | React.ReactElement<{ onRefresh: () => void }>
                    | undefined
                )?.props.onRefresh()
              }
            />
            <TouchableOpacity
              testID="mock-scroll"
              onPress={() =>
                onScroll?.({ nativeEvent: { contentOffset: { y: 12 } } })
              }
            />
            <TouchableOpacity
              testID="mock-viewable"
              onPress={() =>
                onViewableItemsChanged?.({ viewableItems: [{ index: 0 }] })
              }
            >
              <Text>viewable</Text>
            </TouchableOpacity>
          </View>
        );
      },
    ),
  };
});

jest.mock('../../../util/theme', () => ({
  useTheme: () => ({
    colors: {
      background: { default: 'white' },
      icon: { default: 'black' },
      primary: { default: 'blue' },
    },
  }),
}));

jest.mock('../../hooks/useStyles', () => ({
  useStyles: () => ({
    styles: {
      container: {},
      emptyList: {},
    },
  }),
}));

jest.mock('../ActivityScreen/components/ActivityEmptyState', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ typeFilter }: { typeFilter?: string }) =>
      ReactActual.createElement(
        Text,
        { testID: 'activity-empty-state' },
        `empty:${typeFilter}`,
      ),
  };
});

jest.mock('../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    createEventBuilder: jest.fn(),
    trackEvent: jest.fn(),
  }),
}));

jest.mock('../../../util/analytics/externalLinkTracking', () => ({
  trackBlockExplorerLinkClicked: jest.fn(),
}));

jest.mock('../../UI/AssetOverview/PriceChart/PriceChart.context', () => {
  const PriceChartContext = {
    Consumer: ({
      children,
    }: {
      children: (value: object) => React.ReactNode;
    }) => children({ isChartBeingTouched: false }),
  };
  return {
    __esModule: true,
    default: PriceChartContext,
    PriceChartProvider: ({ children }: { children?: React.ReactNode }) => (
      <>{children}</>
    ),
  };
});

jest.mock('./useTransactionsQuery', () => ({
  useTransactionsQuery: jest.fn(),
}));

jest.mock('./hooks/useLocalActivityItems', () => ({
  useLocalActivityItems: jest.fn(),
}));

jest.mock('./hooks/useRampActivityItems', () => ({
  useRampActivityItems: jest.fn(),
}));

const mockGoToBuy = jest.fn();
jest.mock('../../UI/Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: jest.fn(() => ({ goToBuy: mockGoToBuy })),
}));

const mockRampsOrders: unknown[] = [];
jest.mock('../../UI/Ramp/hooks/useRampsOrders', () => ({
  useRampsOrders: jest.fn(() => ({ orders: mockRampsOrders })),
}));

jest.mock('../../../reducers/fiatOrders', () => ({
  getOrders: jest.fn(
    (state: { fiatOrders?: unknown[] }) => state.fiatOrders ?? [],
  ),
}));

jest.mock('../../UI/Ramp/Aggregator/Views/OrderDetails/OrderDetails', () => {
  const RoutesActual = jest.requireActual(
    '../../../constants/navigation/Routes',
  );
  return {
    createOrderDetailsNavDetails: (params: { orderId: string }) => [
      RoutesActual.default.RAMP.ORDER_DETAILS,
      params,
    ],
  };
});

jest.mock('../../UI/Ramp/Views/OrderDetails', () => {
  const RoutesActual = jest.requireActual(
    '../../../constants/navigation/Routes',
  );
  return {
    createRampsOrderDetailsNavDetails: (params: { orderId: string }) => [
      RoutesActual.default.RAMP.RAMPS_ORDER_DETAILS,
      params,
    ],
  };
});

jest.mock(
  '../../UI/Ramp/Views/OrderDetails/DepositOrderDetails/DepositOrderDetails',
  () => {
    const RoutesActual = jest.requireActual(
      '../../../constants/navigation/Routes',
    );
    return {
      createDepositOrderDetailsNavDetails: (params: { orderId: string }) => [
        RoutesActual.default.DEPOSIT.ORDER_DETAILS,
        params,
      ],
    };
  },
);

jest.mock('./useUnifiedTxActions', () => ({
  useUnifiedTxActions: jest.fn(),
}));

jest.mock('../../UI/ActivityListItemRow/ActivityListItemRow', () => ({
  ActivityListItemRow: ({
    item,
    onPress,
    title,
  }: {
    item: {
      type?: string;
      hash?: string;
      status?: string;
      raw?: { type: string; data: { primaryTransaction: { id: string } } };
    };
    onPress: (item: unknown) => void;
    title?: string;
  }) => {
    const { Text, TouchableOpacity } = jest.requireActual('react-native');
    const hash = item.hash ?? 'no-hash';
    return (
      <TouchableOpacity testID={`row-${hash}`} onPress={() => onPress(item)}>
        <Text testID={`row-kind-${hash}`}>{item.type}</Text>
        <Text testID={`row-status-${hash}`}>{item.status}</Text>
        <Text>{title ?? item.hash}</Text>
      </TouchableOpacity>
    );
  },
  resolveActivityListItemTitle: jest.fn(() => 'Activity title'),
}));

jest.mock('../../UI/Transactions/TransactionsFooter', () => {
  const { Text, TouchableOpacity } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ onViewBlockExplorer }: { onViewBlockExplorer: () => void }) => (
      <TouchableOpacity testID="evm-footer" onPress={onViewBlockExplorer}>
        <Text>EVM footer</Text>
      </TouchableOpacity>
    ),
  };
});

jest.mock('../MultichainTransactionsView/MultichainTransactionsFooter', () => {
  const { Text, TouchableOpacity } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ onViewMore }: { onViewMore: () => void }) => (
      <TouchableOpacity testID="non-evm-footer" onPress={onViewMore}>
        <Text>Non-EVM footer</Text>
      </TouchableOpacity>
    ),
  };
});

jest.mock('../confirmations/components/modals/cancel-speedup-modal', () => {
  const { View } = jest.requireActual('react-native');
  return {
    CancelSpeedupModal: ({ isVisible }: { isVisible: boolean }) =>
      isVisible ? <View testID="cancel-speedup-modal" /> : null,
  };
});

jest.mock('../../hooks/useBlockExplorer', () => ({
  __esModule: true,
  default: () => ({
    getBlockExplorerName: jest.fn(() => 'Explorer'),
    getBlockExplorerUrl: jest.fn(() => 'https://explorer.test/address/0xevm'),
  }),
}));

jest.mock('../../UI/Bridge/hooks/useBridgeHistoryItemBySrcTxHash', () => ({
  ...jest.requireActual(
    '../../UI/Bridge/hooks/useBridgeHistoryItemBySrcTxHash',
  ),
  useBridgeHistoryItemBySrcTxHash: jest.fn(() => ({
    bridgeHistoryItemsBySrcTxHash: {
      '0xconfirmed': {
        title: 'bridge-history',
        quote: {
          srcChainId: '0x1',
          destChainId: '0x1',
          srcAsset: { chainId: '0x1' },
          destAsset: { chainId: '0x1' },
        },
      },
      // Same-chain swap (src and dest chains match → not a cross-chain bridge).
      solanaBridge: {
        title: 'solana-bridge',
        quote: {
          srcChainId: 'solana:mainnet',
          destChainId: 'solana:mainnet',
          srcAsset: { chainId: 'solana:mainnet' },
          destAsset: { chainId: 'solana:mainnet' },
        },
      },
      // Cross-chain bridge whose destination leg hasn't landed yet.
      solanaCross: {
        title: 'solana-cross-bridge',
        quote: {
          srcChainId: 'solana:mainnet',
          destChainId: 1,
          srcAsset: { chainId: 'solana:mainnet' },
          destAsset: { chainId: 1 },
        },
        status: { status: 'PENDING', srcChain: { txHash: 'solanaCross' } },
      },
      // Cross-chain bridge whose destination leg has landed.
      solanaCrossDone: {
        title: 'solana-cross-bridge-done',
        quote: {
          srcChainId: 'solana:mainnet',
          destChainId: 1,
          srcAsset: { chainId: 'solana:mainnet' },
          destAsset: { chainId: 1 },
        },
        status: {
          status: 'COMPLETE',
          srcChain: { txHash: 'solanaCrossDone' },
          destChain: { txHash: '0xdest' },
        },
      },
    },
  })),
}));

jest.mock('../../UI/Bridge/utils/transaction-history', () => ({
  getSwapBridgeTxActivityTitle: jest.fn(() => 'Bridge title'),
  handleUnifiedSwapsTxHistoryItemClick: jest.fn(),
  // Mirrors the real predicate: cross-chain when quote src/dest chains differ.
  isBridgeTxHistoryItemBridge: jest.fn(
    (item: { quote: { srcChainId?: unknown; destChainId?: unknown } }) =>
      item.quote.srcChainId !== item.quote.destChainId,
  ),
}));

jest.mock('../../../util/multichain/multichainTransactionTokenScan', () => ({
  filterMultichainTransactionsExcludingMaliciousTokenActivity: jest.fn(
    (txs) => txs,
  ),
}));

jest.mock(
  '../../hooks/useMultichainActivityMaliciousTokenKeys/useMultichainActivityMaliciousTokenKeys',
  () => ({
    useMultichainActivityMaliciousTokenKeys: jest.fn(() => ({
      maliciousTokenKeys: new Set(),
    })),
  }),
);

jest.mock('../../../core/Multichain/utils', () => ({
  getAddressUrl: jest.fn(() => 'https://solana.explorer/address/sol'),
}));

jest.mock('../../../util/networks', () => ({
  getBlockExplorerAddressUrl: jest.fn(() => ({
    title: 'Configured Explorer',
    url: 'https://configured.explorer/address/0xevm',
  })),
  getBlockExplorerName: jest.fn(() => 'Configured'),
}));

jest.mock('./helpers/transformations', () => {
  const actual = jest.requireActual('./helpers/transformations');
  return {
    ...actual,
    mergeTransactionsByTime: jest.fn(
      (local, confirmed, nonEvm, perps = [], predict = [], ramp = []) => [
        ...perps,
        ...predict,
        ...ramp,
        ...local,
        ...confirmed,
        ...nonEvm,
      ],
    ),
  };
});

jest.mock('../../UI/Perps', () => ({
  selectPerpsEnabledFlag: jest.fn(
    (state: { perpsEnabled: boolean }) => state.perpsEnabled,
  ),
}));

let mockPerpsSourceState: {
  items: unknown[];
  isLoading: boolean;
  error: string | null;
  refetch?: () => Promise<void>;
  loadMore?: () => Promise<void>;
  hasMore?: boolean;
  isFetchingMore?: boolean;
} = { items: [], isLoading: false, error: null };

let mockPredictSourceState: {
  items: unknown[];
  isLoading: boolean;
  error: string | null;
  refetch?: () => Promise<void>;
  loadMore?: () => Promise<void>;
  hasMore?: boolean;
  isFetchingMore?: boolean;
} = { items: [], isLoading: false, error: null };

jest.mock('./perps/usePerpsActivityItems', () => ({
  usePerpsActivityItems: jest.fn(() => mockPerpsSourceState),
}));

const mockIsInactivePredictVenueItem = jest.fn((_item: unknown) => false);

jest.mock('../../UI/PredictNext', () => ({
  selectPredictAvailability: jest.fn(
    (state: { predictEnabled: boolean }) => state.predictEnabled,
  ),
  usePredictActivityItems: jest.fn(() => ({
    isInactiveVenueItem: mockIsInactivePredictVenueItem,
    ...mockPredictSourceState,
  })),
}));

const mockLimitOrdersRefetch = jest.fn(() => Promise.resolve());
const mockLimitOrdersFetchNextPage = jest.fn();
let mockFilledLimitOrdersState: {
  orders: { id: string; timingData: { closedAt?: string } }[];
  isLoading: boolean;
  isFetchingNextPage: boolean;
} = { orders: [], isLoading: false, isFetchingNextPage: false };

jest.mock('./hooks/useFilledLimitOrders', () => ({
  useFilledLimitOrders: jest.fn(() => ({
    ...mockFilledLimitOrdersState,
    refetch: mockLimitOrdersRefetch,
    fetchNextPage: mockLimitOrdersFetchNextPage,
  })),
}));

jest.mock('../../UI/Bridge/components/LimitOrderTabRow', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    LimitOrderTabRow: ({ order }: { order: { id: string } }) => (
      <Text>{`limit-order-row-${order.id}`}</Text>
    ),
  };
});

const usePerpsActivityItemsMock = jest.mocked(usePerpsActivityItems);
const usePredictActivityItemsMock = jest.mocked(usePredictActivityItems);
const useFilledLimitOrdersMock = jest.mocked(useFilledLimitOrders);

const mockUseActivityScreenViewed = jest.fn();
jest.mock('../ActivityScreen/hooks/useActivityScreenViewed', () => ({
  useActivityScreenViewed: (params: unknown) =>
    mockUseActivityScreenViewed(params),
}));

const mockNavigate = jest.fn();
const mockFetchNextPage = jest.fn();
const mockRefetch = jest.fn(() => Promise.resolve());

const selectorValues = {
  bridgeHistory: {
    solanaBridge: { status: { srcChain: { txHash: 'solanaBridge' } } },
  } as Record<string, unknown>,
  currentCurrency: 'usd',
  fiatOrders: [] as unknown[],
  enabledEvm: ['0x1'],
  enabledNonEvm: [] as string[],
  evmConfigs: {
    '0x1': {
      blockExplorerUrls: ['https://configured.explorer'],
      defaultBlockExplorerUrlIndex: 0,
    },
  },
  nonEvmState: { transactions: [] as unknown[] },
  perpsEnabled: false,
  predictEnabled: false,
  providerType: 'mainnet',
  related: new Map(),
  selectedAccount: { address: '0xselected' },
  selectedGroupAccounts: [{ address: '0xevm', type: 'eip155:eoa' }],
  localTransactions: [] as unknown[],
};

const confirmedItem = {
  type: 'send',
  chainId: 'eip155:1',
  status: 'success',
  timestamp: 3,
  hash: '0xconfirmed',
  data: {
    from: '0xevm',
    to: '0xto',
    token: { symbol: 'ETH' },
  },
};

const localPendingItem = {
  type: 'send',
  chainId: 'eip155:1',
  status: 'pending',
  timestamp: 4,
  hash: '0xlocal',
  data: {},
};

const rampItem = {
  type: 'buy',
  chainId: 'eip155:59144',
  status: 'success',
  timestamp: 5,
  hash: '0xramp',
  data: {
    from: '0xevm',
    token: { amount: '5.01', symbol: 'mUSD', direction: 'in' },
  },
};

describe('ActivityList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    selectorValues.enabledEvm = ['0x1'];
    selectorValues.enabledNonEvm = [];
    selectorValues.nonEvmState = { transactions: [] };
    selectorValues.perpsEnabled = false;
    selectorValues.predictEnabled = false;
    selectorValues.localTransactions = [];
    selectorValues.fiatOrders = [];
    mockPerpsSourceState = { items: [], isLoading: false, error: null };
    mockPredictSourceState = { items: [], isLoading: false, error: null };
    mockFilledLimitOrdersState = {
      orders: [],
      isLoading: false,
      isFetchingNextPage: false,
    };
    selectorValues.selectedGroupAccounts = [
      { address: '0xevm', type: 'eip155:eoa' },
    ];
    (useNavigation as jest.Mock).mockReturnValue({ navigate: mockNavigate });
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [confirmedItem] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: true,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });
    (useLocalActivityItems as jest.Mock).mockReturnValue([localPendingItem]);
    (useRampActivityItems as jest.Mock).mockReturnValue([]);
    (useUnifiedTxActions as jest.Mock).mockReturnValue({
      cancelIsOpen: false,
      cancelTransaction: jest.fn(),
      cancelUnsignedQRTransaction: jest.fn(),
      confirmDisabled: false,
      existingTx: null,
      onCancelAction: jest.fn(),
      onSpeedUpAction: jest.fn(),
      onSpeedUpCancelCompleted: jest.fn(),
      signLedgerTransaction: jest.fn(),
      signQRTransaction: jest.fn(),
      speedUpIsOpen: false,
      speedUpTransaction: jest.fn(),
    });
    (useSelector as unknown as jest.Mock).mockImplementation((selector) =>
      selector(selectorValues),
    );
  });

  describe('Activity Screen Viewed settling', () => {
    it('does not report the Perps list as settled before its source has loaded', () => {
      selectorValues.perpsEnabled = true;
      mockPerpsSourceState = { items: [], isLoading: true, error: null };

      render(
        <ActivityList
          header={<></>}
          trackScreenViewed
          typeFilter={ActivityTypeFilter.Perps}
        />,
      );

      const [firstCall] = mockUseActivityScreenViewed.mock.calls;
      expect(firstCall[0].isSettled).toBe(false);
    });

    it('reports the Perps list as settled once its source has loaded', () => {
      selectorValues.perpsEnabled = true;
      mockPerpsSourceState = { items: [], isLoading: false, error: null };

      render(
        <ActivityList
          header={<></>}
          trackScreenViewed
          typeFilter={ActivityTypeFilter.Perps}
        />,
      );

      const lastCall =
        mockUseActivityScreenViewed.mock.calls[
          mockUseActivityScreenViewed.mock.calls.length - 1
        ];
      expect(lastCall[0].isSettled).toBe(true);
    });

    it('reports EVM-backed filters as settled without waiting on Perps or Predict', () => {
      selectorValues.perpsEnabled = true;

      render(
        <ActivityList
          header={<></>}
          trackScreenViewed
          typeFilter={ActivityTypeFilter.Transactions}
        />,
      );

      const [firstCall] = mockUseActivityScreenViewed.mock.calls;
      expect(firstCall[0].isSettled).toBe(true);
    });
  });

  it('renders local pending and confirmed rows, refreshes, paginates, and opens the EVM explorer', async () => {
    render(<ActivityList header={<></>} />);

    expect(
      screen.getByTestId(ActivityListSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    // Pending local EVM rows now render through ActivityListItemRow, not the
    // legacy TransactionElement.
    expect(screen.getByTestId('row-0xlocal')).toBeOnTheScreen();
    expect(screen.getByTestId('row-0xconfirmed')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('mock-refresh'));
    });
    expect(mockRefetch).toHaveBeenCalledTimes(1);

    // Scrolling should not throw (drives the UI-thread scroll handler).
    fireEvent.press(screen.getByTestId('mock-scroll'));

    fireEvent.press(screen.getByTestId('mock-viewable'));
    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId('evm-footer'));
    expect(mockNavigate).toHaveBeenCalledWith('Webview', {
      params: {
        title: 'Configured Explorer',
        url: 'https://configured.explorer/address/0xevm',
      },
      screen: 'SimpleWebview',
    });
    expect(jest.mocked(trackBlockExplorerLinkClicked)).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({
        location: 'activity_tab',
        url: 'https://configured.explorer/address/0xevm',
      }),
    );
  });

  it('keeps the typed local staking row over the generic confirmed copy', () => {
    const stakingHash = '0xstake';
    const localStakingDeposit = {
      type: 'deposit',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 5,
      hash: stakingHash,
      data: { token: { symbol: 'ETH' } },
    };
    // Backend categorises the pooled-staking call as a generic contract call.
    const confirmedStakingContractCall = {
      type: 'contractInteraction',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 5,
      hash: stakingHash,
      data: { from: '0xevm', to: '0xpool' },
    };
    (useLocalActivityItems as jest.Mock).mockReturnValue([localStakingDeposit]);
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [confirmedStakingContractCall] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });

    render(<ActivityList header={<></>} />);

    // One row for the hash, and it's the typed staking deposit — the generic
    // confirmed "contractInteraction" copy is deduped away (not the reverse).
    expect(screen.getAllByTestId(`row-${stakingHash}`)).toHaveLength(1);
    expect(screen.getByTestId(`row-kind-${stakingHash}`)).toHaveTextContent(
      'deposit',
    );
  });

  // TMCU-1066: a perps deposit/withdrawal is a real Arbitrum USDC tx, so it also
  // lands in the generic EVM stream. The perps source already surfaces it, so
  // the generic copy is dropped to stop it double-rendering across filters.
  const makePerpsLocalTx = (
    txType: TransactionType,
    options: {
      nestedTxTypes?: TransactionType[];
      originalType?: TransactionType;
      initialTransactionType?: TransactionType;
    } = {},
  ) => {
    const primaryTransaction = {
      chainId: '0x1',
      hash: '0xperpsdep',
      id: 'perps-dep-id',
      type: txType,
      ...(options.originalType ? { originalType: options.originalType } : {}),
      ...(options.nestedTxTypes
        ? {
            nestedTransactions: options.nestedTxTypes.map((type) => ({
              type,
            })),
          }
        : {}),
      txParams: { from: '0xevm', nonce: '0x1' },
    };
    const initialTransaction = options.initialTransactionType
      ? {
          chainId: '0x1',
          hash: '0xperpsdep-initial',
          id: 'perps-dep-id-initial',
          type: options.initialTransactionType,
          txParams: { from: '0xevm', nonce: '0x1' },
        }
      : undefined;
    selectorValues.localTransactions = initialTransaction
      ? [primaryTransaction, initialTransaction]
      : [primaryTransaction];
    return {
      type: 'contractInteraction' as const,
      chainId: 'eip155:1',
      status: 'pending' as const,
      timestamp: 9,
      hash: '0xperpsdep',
      data: { from: '0xevm', to: '0xusdc' },
    };
  };

  it.each([
    ['perpsDeposit', TransactionType.perpsDeposit],
    ['perpsDepositAndOrder', TransactionType.perpsDepositAndOrder],
    ['perpsLighterDeposit', TransactionType.perpsLighterDeposit],
    [
      'perpsLighterDepositAndOrder',
      TransactionType.perpsLighterDepositAndOrder,
    ],
    ['perpsLighterWithdraw', TransactionType.perpsLighterWithdraw],
    ['perpsWithdraw', TransactionType.perpsWithdraw],
  ])(
    'suppresses the generic EVM copy of a %s tx when perps is enabled',
    (_label, txType) => {
      selectorValues.perpsEnabled = true;
      (useLocalActivityItems as jest.Mock).mockReturnValue([
        makePerpsLocalTx(txType),
      ]);
      (useTransactionsQuery as jest.Mock).mockReturnValue({
        data: { pages: [{ data: [] }] },
        fetchNextPage: mockFetchNextPage,
        hasNextPage: false,
        isFetchingNextPage: false,
        isInitialLoading: false,
        refetch: mockRefetch,
      });

      render(<ActivityList header={<></>} />);

      expect(screen.queryByTestId('row-0xperpsdep')).toBeNull();
    },
  );

  it.each([
    TransactionType.perpsLighterWithdraw,
    TransactionType.perpsWithdraw,
  ])(
    'suppresses the generic EVM copy of a batch-wrapped %s when perps is enabled',
    (nestedType) => {
      selectorValues.perpsEnabled = true;
      (useLocalActivityItems as jest.Mock).mockReturnValue([
        makePerpsLocalTx(TransactionType.batch, {
          nestedTxTypes: [nestedType],
        }),
      ]);
      (useTransactionsQuery as jest.Mock).mockReturnValue({
        data: { pages: [{ data: [] }] },
        fetchNextPage: mockFetchNextPage,
        hasNextPage: false,
        isFetchingNextPage: false,
        isInitialLoading: false,
        refetch: mockRefetch,
      });

      render(<ActivityList header={<></>} />);

      expect(screen.queryByTestId('row-0xperpsdep')).toBeNull();
    },
  );

  // After a speed-up/cancel the group's primaryTransaction is the replacement
  // meta ('retry'/'cancel'); the perps type survives only on originalType and
  // on the group's initialTransaction.
  it.each([
    ['sped-up (retry)', TransactionType.retry],
    ['cancelled', TransactionType.cancel],
  ])(
    'suppresses the generic EVM copy of a %s perps deposit when perps is enabled',
    (_label, replacementType) => {
      selectorValues.perpsEnabled = true;
      (useLocalActivityItems as jest.Mock).mockReturnValue([
        makePerpsLocalTx(replacementType, {
          originalType: TransactionType.perpsDeposit,
          initialTransactionType: TransactionType.perpsDeposit,
        }),
      ]);
      (useTransactionsQuery as jest.Mock).mockReturnValue({
        data: { pages: [{ data: [] }] },
        fetchNextPage: mockFetchNextPage,
        hasNextPage: false,
        isFetchingNextPage: false,
        isInitialLoading: false,
        refetch: mockRefetch,
      });

      render(<ActivityList header={<></>} />);

      expect(screen.queryByTestId('row-0xperpsdep')).toBeNull();
    },
  );

  it('keeps the generic EVM copy of a perps deposit when perps is disabled', () => {
    selectorValues.perpsEnabled = false;
    (useLocalActivityItems as jest.Mock).mockReturnValue([
      makePerpsLocalTx(TransactionType.perpsDeposit),
    ]);
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });

    render(<ActivityList header={<></>} />);

    // Perps off → the perps source emits nothing, so the generic copy is the
    // only representation and must remain.
    expect(screen.getByTestId('row-0xperpsdep')).toBeOnTheScreen();
  });

  it.each([
    { typeFilter: ActivityTypeFilter.Transactions, isShown: true },
    { typeFilter: ActivityTypeFilter.BuySell, isShown: false },
  ])(
    'sets a local perps deposit shown to $isShown under $typeFilter when perps is disabled',
    ({ typeFilter, isShown }) => {
      selectorValues.perpsEnabled = false;
      (useLocalActivityItems as jest.Mock).mockReturnValue([
        {
          ...makePerpsLocalTx(TransactionType.perpsDeposit),
          type: 'perpsAddFunds',
        },
      ]);
      (useTransactionsQuery as jest.Mock).mockReturnValue({
        data: { pages: [{ data: [] }] },
        fetchNextPage: mockFetchNextPage,
        hasNextPage: false,
        isFetchingNextPage: false,
        isInitialLoading: false,
        refetch: mockRefetch,
      });

      render(<ActivityList header={<></>} typeFilter={typeFilter} />);

      expect(screen.queryAllByTestId('row-0xperpsdep')).toHaveLength(
        isShown ? 1 : 0,
      );
    },
  );

  it('keeps the typed local smart-account-upgrade row over the generic confirmed copy', () => {
    const upgradeHash = '0xupgrade';
    const localUpgrade = {
      type: 'smartAccountUpgrade',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 6,
      hash: upgradeHash,
      data: { from: '0xevm', to: '0xevm' },
    };
    // Backend can't recognise a 7702 upgrade — the confirmed copy is a generic
    // contract call with the same hash.
    const confirmedUpgradeContractCall = {
      type: 'contractInteraction',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 6,
      hash: upgradeHash,
      data: { from: '0xevm', to: '0xevm' },
    };
    (useLocalActivityItems as jest.Mock).mockReturnValue([localUpgrade]);
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [confirmedUpgradeContractCall] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });

    render(<ActivityList header={<></>} />);

    // The typed "smartAccountUpgrade" row wins; the generic confirmed copy is
    // deduped away (it must not regress to "Smart contract interaction").
    expect(screen.getAllByTestId(`row-${upgradeHash}`)).toHaveLength(1);
    expect(screen.getByTestId(`row-kind-${upgradeHash}`)).toHaveTextContent(
      'smartAccountUpgrade',
    );
  });

  it('keeps the quote-enriched local swap row over a bare confirmed contractInteraction copy', () => {
    const swapHash = '0xswap';
    const localSwap = {
      type: 'swap',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 7,
      hash: swapHash,
      data: {
        sourceToken: { direction: 'out', symbol: 'POL', decimals: 18 },
        destinationToken: { direction: 'in', symbol: 'USDT', decimals: 6 },
      },
    };
    // Indexer hasn't classified the swap yet — the confirmed copy is a bare
    // contract call with the same hash.
    const confirmedSwapContractCall = {
      type: 'contractInteraction',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 7,
      hash: swapHash,
      data: { from: '0xevm', to: '0xrouter' },
    };
    (useLocalActivityItems as jest.Mock).mockReturnValue([localSwap]);
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [confirmedSwapContractCall] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });

    render(<ActivityList header={<></>} />);

    // One row, and it's the typed swap (with both tokens) — the bare confirmed
    // "contractInteraction" copy is deduped away, not the reverse.
    expect(screen.getAllByTestId(`row-${swapHash}`)).toHaveLength(1);
    expect(screen.getByTestId(`row-kind-${swapHash}`)).toHaveTextContent(
      'swap',
    );
  });

  it('keeps the local approve row with the cap amount over the amount-less confirmed copy', () => {
    const approveHash = '0xapprovecap';
    const localApprove = {
      type: 'approveSpendingCap',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 7,
      hash: approveHash,
      data: {
        token: {
          direction: 'out',
          amount: '100000',
          decimals: 6,
          symbol: 'USDC',
        },
      },
    };
    // The accounts API returns no calldata for an approve, so the confirmed
    // copy carries no cap amount.
    const confirmedApproveNoAmount = {
      type: 'approveSpendingCap',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 7,
      hash: approveHash,
      data: {},
    };
    (useLocalActivityItems as jest.Mock).mockReturnValue([localApprove]);
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [confirmedApproveNoAmount] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });

    render(<ActivityList header={<></>} />);

    // One row, and it's the local copy (which carries the cap amount) — the
    // amount-less confirmed copy is deduped away, not the reverse.
    expect(screen.getAllByTestId(`row-${approveHash}`)).toHaveLength(1);
    expect(screen.getByTestId(`row-kind-${approveHash}`)).toHaveTextContent(
      'approveSpendingCap',
    );
  });

  it('navigates to transaction details when a confirmed row is pressed', () => {
    render(<ActivityList header={<></>} />);

    fireEvent.press(screen.getByTestId('row-0xconfirmed'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.ACTIVITY_DETAILS, {
      chainId: 'eip155:1',
      txIdentifier: '0xconfirmed',
      activityKind: 'send',
    });
  });

  it('routes Ramp sell rows to legacy OrderDetails', () => {
    const sellOrder = {
      id: 'ramp-sell-order-id',
      sellTxHash: '0xramp-sell',
      provider: FIAT_ORDER_PROVIDERS.AGGREGATOR,
      orderType: 'SELL',
    };
    selectorValues.fiatOrders = [sellOrder];
    (useRampActivityItems as jest.Mock).mockReturnValue([
      {
        ...rampItem,
        type: 'sell',
        hash: '0xramp-sell',
      },
    ]);

    render(<ActivityList header={<></>} />);

    fireEvent.press(screen.getByTestId('row-0xramp-sell'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.RAMP.ORDER_DETAILS, {
      orderId: 'ramp-sell-order-id',
    });
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.ACTIVITY_DETAILS,
      expect.anything(),
    );
  });

  it('routes Ramp rows to the redesigned ActivityDetails screen when the transactions redesign flag is on', () => {
    selectorValues.fiatOrders = [
      {
        id: 'ramp-order-id',
        hash: '0xramp',
        provider: FIAT_ORDER_PROVIDERS.AGGREGATOR,
      },
    ];
    (useRampActivityItems as jest.Mock).mockReturnValue([rampItem]);

    render(<ActivityList header={<></>} />);

    fireEvent.press(screen.getByTestId('row-0xramp'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.ACTIVITY_DETAILS, {
      chainId: 'eip155:59144',
      txIdentifier: '0xramp',
      activityKind: 'buy',
    });
  });

  it('routes deposit CREATED rows to goToBuy', () => {
    const depositCreatedOrder = {
      id: 'deposit-created-id',
      txHash: '0xdeposit-created',
      provider: FIAT_ORDER_PROVIDERS.DEPOSIT,
      state: FIAT_ORDER_STATES.CREATED,
    };
    selectorValues.fiatOrders = [depositCreatedOrder];
    (useRampActivityItems as jest.Mock).mockReturnValue([
      {
        ...rampItem,
        hash: '0xdeposit-created',
      },
    ]);

    render(<ActivityList header={<></>} />);

    fireEvent.press(screen.getByTestId('row-0xdeposit-created'));

    expect(mockGoToBuy).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('uses unique chain-aware fallback keys for rows without hashes', () => {
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: {
        pages: [
          {
            data: [
              {
                ...confirmedItem,
                chainId: 'eip155:1',
                hash: undefined,
                timestamp: 123,
              },
              {
                ...confirmedItem,
                chainId: 'eip155:137',
                hash: undefined,
                timestamp: 123,
              },
            ],
          },
        ],
      },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });
    (useLocalActivityItems as jest.Mock).mockReturnValue([]);
    selectorValues.enabledEvm = ['0x1', '0x89'];

    render(<ActivityList header={<></>} />);

    expect(
      screen.getByTestId('mock-key-eip155:1:123:send:1'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('mock-key-eip155:137:123:send:2'),
    ).toBeOnTheScreen();
  });

  it('exposes a scrollToTop handle that scrolls the list to the top', () => {
    const ref = React.createRef<ActivityListHandle>();
    render(<ActivityList ref={ref} header={<></>} />);

    ref.current?.scrollToTop();

    expect(mockScrollToOffset).toHaveBeenCalledWith({
      offset: 0,
      animated: true,
    });
  });

  it('scrolls to top when the type filter changes (but not on initial render)', () => {
    const { rerender } = render(
      <ActivityList
        header={<></>}
        typeFilter={ActivityTypeFilter.Transactions}
      />,
    );

    // No scroll on initial mount.
    expect(mockScrollToOffset).not.toHaveBeenCalled();

    rerender(
      <ActivityList header={<></>} typeFilter={ActivityTypeFilter.Perps} />,
    );

    // Non-animated so the new filter presents at the top instead of visibly
    // scrolling up from FlashList's retained offset.
    expect(mockScrollToOffset).toHaveBeenCalledWith({
      offset: 0,
      animated: false,
    });
  });

  it('resets the list on a filter change without remounting it', () => {
    const { rerender } = render(
      <ActivityList
        header={<></>}
        typeFilter={ActivityTypeFilter.Transactions}
      />,
    );
    expect(mockFlashListMount).toHaveBeenCalledTimes(1);

    rerender(
      <ActivityList header={<></>} typeFilter={ActivityTypeFilter.Perps} />,
    );

    // The reset goes through the list ref. It must not remount the list: a
    // remount resets the offset the same way but rebuilds every mounted cell.
    expect(mockScrollToOffset).toHaveBeenCalledWith({
      offset: 0,
      animated: false,
    });
    expect(mockFlashListMount).toHaveBeenCalledTimes(1);
  });

  it('does not treat a new networkFilter array with the same content as a filter change', () => {
    const { rerender } = render(
      <ActivityList header={<></>} networkFilter={['eip155:1']} />,
    );

    rerender(<ActivityList header={<></>} networkFilter={['eip155:1']} />);

    // Parents rebuild this array on each render; only its content is the filter.
    expect(mockScrollToOffset).not.toHaveBeenCalled();
  });

  it('resets scrollY to 0 when the type filter changes so the pinned filter bar unpins', () => {
    // The programmatic scroll-to-offset above doesn't emit `onScroll`, so
    // without this reset `scrollY` keeps its pre-switch value and the parent
    // keeps a duplicate (pinned) filter bar rendered over the reset header.
    const scrollY = { value: 500 };

    const { rerender } = render(
      <ActivityList
        header={<></>}
        typeFilter={ActivityTypeFilter.Transactions}
        scrollY={scrollY as unknown as SharedValue<number>}
      />,
    );

    // Untouched on initial render.
    expect(scrollY.value).toBe(500);

    rerender(
      <ActivityList
        header={<></>}
        typeFilter={ActivityTypeFilter.Perps}
        scrollY={scrollY as unknown as SharedValue<number>}
      />,
    );

    expect(scrollY.value).toBe(0);
  });

  it('hides rows whose kind does not match the type filter', () => {
    render(<ActivityList typeFilter={ActivityTypeFilter.Perps} />);

    expect(screen.queryByTestId('row-0xconfirmed')).toBeNull();
    expect(screen.queryByTestId('row-0xlocal')).toBeNull();
  });

  it('keeps rows whose kind matches the type filter', () => {
    render(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);

    expect(screen.getByTestId('row-0xconfirmed')).toBeOnTheScreen();
    expect(screen.getByTestId('row-0xlocal')).toBeOnTheScreen();
  });

  it('hides rows outside the selected network filter', () => {
    render(<ActivityList networkFilter={['eip155:59144']} />);

    expect(screen.queryByTestId('row-0xconfirmed')).toBeNull();
  });

  it('renders perps items when the perps flag is on and the Perps filter is selected', () => {
    selectorValues.perpsEnabled = true;
    mockPerpsSourceState = {
      items: [
        {
          type: 'perpsOpenLong',
          chainId: 'eip155:42161',
          status: 'success',
          timestamp: 5,
          hash: 'perps-fill-1',
          data: { token: { symbol: 'USD' } },
        },
      ],
      isLoading: false,
      error: null,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Perps} />);

    expect(screen.getByTestId('row-perps-fill-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('row-0xconfirmed')).toBeNull();
  });

  const perpsItem = {
    type: 'perpsOpenLong',
    chainId: 'eip155:42161',
    status: 'success',
    timestamp: 5,
    hash: 'perps-fill-1',
    data: { token: { symbol: 'USD' } },
  };
  const predictItem = {
    type: 'predictionPlaced',
    chainId: 'eip155:137',
    status: 'success',
    timestamp: 5,
    hash: 'predict-1',
    data: { token: { symbol: 'USDC' } },
  };

  it('advances the perps source when scrolled near the bottom and more history exists', () => {
    selectorValues.perpsEnabled = true;
    const perpsLoadMore = jest.fn(() => Promise.resolve());
    mockPerpsSourceState = {
      items: [perpsItem],
      isLoading: false,
      error: null,
      loadMore: perpsLoadMore,
      hasMore: true,
      isFetchingMore: false,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Perps} />);
    fireEvent.press(screen.getByTestId('mock-viewable'));

    expect(perpsLoadMore).toHaveBeenCalled();
  });

  it('does not advance a domain source whose load is already in flight', () => {
    selectorValues.perpsEnabled = true;
    const perpsLoadMore = jest.fn(() => Promise.resolve());
    mockPerpsSourceState = {
      items: [perpsItem],
      isLoading: false,
      error: null,
      loadMore: perpsLoadMore,
      hasMore: true,
      isFetchingMore: true,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Perps} />);
    fireEvent.press(screen.getByTestId('mock-viewable'));

    expect(perpsLoadMore).not.toHaveBeenCalled();
  });

  it('advances the predict source when scrolled near the bottom and more history exists', () => {
    selectorValues.predictEnabled = true;
    const predictLoadMore = jest.fn(() => Promise.resolve());
    mockPredictSourceState = {
      items: [predictItem],
      isLoading: false,
      error: null,
      loadMore: predictLoadMore,
      hasMore: true,
      isFetchingMore: false,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Predictions} />);
    fireEvent.press(screen.getByTestId('mock-viewable'));

    expect(predictLoadMore).toHaveBeenCalled();
  });

  it('does not advance the predict source under a non-Predictions filter', () => {
    selectorValues.predictEnabled = true;
    const predictLoadMore = jest.fn(() => Promise.resolve());
    mockPredictSourceState = {
      items: [predictItem],
      isLoading: false,
      error: null,
      loadMore: predictLoadMore,
      hasMore: true,
      isFetchingMore: false,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);
    fireEvent.press(screen.getByTestId('mock-viewable'));

    expect(predictLoadMore).not.toHaveBeenCalled();
  });

  it('shows the load-more indicator while a domain source is fetching more', () => {
    selectorValues.predictEnabled = true;
    mockPredictSourceState = {
      items: [predictItem],
      isLoading: false,
      error: null,
      loadMore: jest.fn(() => Promise.resolve()),
      hasMore: true,
      isFetchingMore: true,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Predictions} />);

    expect(
      screen.getByTestId(ActivityListSelectorsIDs.LOAD_MORE_INDICATOR),
    ).toBeOnTheScreen();
  });

  it('hides the load-more indicator for a domain fetch not shown under the active filter', () => {
    selectorValues.predictEnabled = true;
    mockPredictSourceState = {
      items: [predictItem],
      isLoading: false,
      error: null,
      loadMore: jest.fn(() => Promise.resolve()),
      hasMore: true,
      isFetchingMore: true,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);

    expect(
      screen.queryByTestId(ActivityListSelectorsIDs.LOAD_MORE_INDICATOR),
    ).toBeNull();
  });

  it('keeps All loading while predict is loading', () => {
    selectorValues.perpsEnabled = true;
    selectorValues.predictEnabled = true;
    mockPredictSourceState = { items: [], isLoading: true, error: null };
    const { rerender } = render(
      <ActivityList typeFilter={ActivityTypeFilter.All} />,
    );

    expect(
      screen.getByTestId(ActivityListSelectorsIDs.LOADING_INDICATOR),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('row-0xconfirmed')).not.toBeOnTheScreen();

    mockPredictSourceState = { items: [], isLoading: false, error: null };
    rerender(<ActivityList typeFilter={ActivityTypeFilter.All} />);

    expect(screen.getByTestId('row-0xconfirmed')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(ActivityListSelectorsIDs.LOADING_INDICATOR),
    ).not.toBeOnTheScreen();
  });

  it('does not auto-scroll when All settles after predict loading', async () => {
    selectorValues.perpsEnabled = true;
    selectorValues.predictEnabled = true;
    mockPredictSourceState = { items: [], isLoading: true, error: null };
    const { rerender } = render(
      <ActivityList typeFilter={ActivityTypeFilter.All} />,
    );

    mockPredictSourceState = { items: [], isLoading: false, error: null };
    rerender(<ActivityList typeFilter={ActivityTypeFilter.All} />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));

    expect(screen.getByTestId('row-0xconfirmed')).toBeOnTheScreen();
    expect(mockScrollToOffset).not.toHaveBeenCalled();
  });

  it('keeps partial local activity hidden while the initial EVM query loads', () => {
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: true,
      refetch: mockRefetch,
    });

    render(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);

    expect(
      screen.getByTestId(ActivityListSelectorsIDs.LOADING_INDICATOR),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('row-0xlocal')).not.toBeOnTheScreen();
  });

  it('does not auto-scroll when initial API activity replaces partial local activity', async () => {
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: true,
      refetch: mockRefetch,
    });
    const { rerender } = render(
      <ActivityList typeFilter={ActivityTypeFilter.Transactions} />,
    );
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [confirmedItem] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });
    (useLocalActivityItems as jest.Mock).mockReturnValue([]);

    rerender(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));

    expect(screen.getByTestId('row-0xconfirmed')).toBeOnTheScreen();
    expect(mockScrollToOffset).not.toHaveBeenCalled();
  });

  it('shows the loading indicator (not the empty state) while Perps is still loading after the EVM query settles', () => {
    selectorValues.perpsEnabled = true;
    // Perps source still loading with nothing yet...
    mockPerpsSourceState = { items: [], isLoading: true, error: null };
    // ...and the EVM query has already settled with no rows.
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });
    (useLocalActivityItems as jest.Mock).mockReturnValue([]);

    render(<ActivityList typeFilter={ActivityTypeFilter.Perps} />);

    expect(
      screen.getByTestId(ActivityListSelectorsIDs.LOADING_INDICATOR),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('activity-empty-state')).toBeNull();
  });

  it('shows the empty state once every enabled source has settled with no rows', () => {
    selectorValues.perpsEnabled = true;
    mockPerpsSourceState = { items: [], isLoading: false, error: null };
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });
    (useLocalActivityItems as jest.Mock).mockReturnValue([]);

    render(<ActivityList typeFilter={ActivityTypeFilter.Perps} />);

    expect(screen.getByTestId('activity-empty-state')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(ActivityListSelectorsIDs.LOADING_INDICATOR),
    ).toBeNull();
  });

  it('keeps the empty state mounted across re-renders so a press on its button is not lost', () => {
    const { rerender } = render(
      <ActivityList header={<></>} typeFilter={ActivityTypeFilter.Perps} />,
    );
    const emptyState = screen.getByTestId('activity-empty-state');

    rerender(
      <ActivityList header={<></>} typeFilter={ActivityTypeFilter.Perps} />,
    );

    expect(emptyState).toBeOnTheScreen();
  });

  it.each([
    { isPerpsEnabled: true, refetchCalls: 1 },
    { isPerpsEnabled: false, refetchCalls: 0 },
  ])(
    'refetches Perps history $refetchCalls times on refresh when Perps enabled is $isPerpsEnabled',
    async ({ isPerpsEnabled, refetchCalls }) => {
      const perpsRefetch = jest.fn().mockResolvedValue(undefined);
      selectorValues.perpsEnabled = isPerpsEnabled;
      mockPerpsSourceState = {
        items: [],
        isLoading: false,
        error: null,
        refetch: perpsRefetch,
      };
      render(<ActivityList header={<></>} />);

      await act(async () => {
        fireEvent.press(screen.getByTestId('mock-refresh'));
      });

      expect(mockRefetch).toHaveBeenCalled();
      expect(perpsRefetch).toHaveBeenCalledTimes(refetchCalls);
    },
  );

  it('shows the Transactions empty state once EVM settles, even while Perps is still loading', () => {
    // Perps flag on and its source still loading...
    selectorValues.perpsEnabled = true;
    mockPerpsSourceState = { items: [], isLoading: true, error: null };
    // ...but the EVM query has settled with no rows, and we're on Transactions.
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });
    (useLocalActivityItems as jest.Mock).mockReturnValue([]);

    render(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);

    // Perps loading is irrelevant to the Transactions filter, so the empty
    // state shows rather than a spinner blocked on the domain fetch.
    expect(screen.getByTestId('activity-empty-state')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(ActivityListSelectorsIDs.LOADING_INDICATOR),
    ).toBeNull();
  });

  it('does not render perps items when the perps flag is disabled', () => {
    selectorValues.perpsEnabled = false;
    mockPerpsSourceState = {
      items: [
        {
          type: 'perpsOpenLong',
          chainId: 'eip155:42161',
          status: 'success',
          timestamp: 5,
          hash: 'perps-fill-1',
          data: { token: { symbol: 'USD' } },
        },
      ],
      isLoading: false,
      error: null,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Perps} />);

    expect(screen.queryByTestId('row-perps-fill-1')).toBeNull();
  });

  it('renders predict items when the predict flag is on and the Predictions filter is selected', () => {
    selectorValues.predictEnabled = true;
    mockPredictSourceState = {
      items: [
        {
          type: 'predictionPlaced',
          chainId: 'eip155:137',
          status: 'success',
          timestamp: 6,
          hash: 'predict-1',
          data: { token: { symbol: 'USDC' } },
        },
      ],
      isLoading: false,
      error: null,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Predictions} />);

    expect(screen.getByTestId('row-predict-1')).toBeOnTheScreen();
    expect(usePredictActivityItemsMock).toHaveBeenCalledWith({ enabled: true });
  });

  it.each([
    [ActivityTypeFilter.Predictions, false],
    [ActivityTypeFilter.All, true],
  ])('under %s, shows an inactive Venue row: %s', (typeFilter, isShown) => {
    selectorValues.predictEnabled = true;
    mockPredictSourceState = {
      items: [
        {
          type: 'predictionPlaced',
          chainId: 'kalshi:mainnet',
          status: 'success',
          timestamp: 7,
          hash: 'active-venue-row',
          data: { token: { symbol: 'USD' } },
        },
        {
          type: 'predictionPlaced',
          chainId: 'eip155:137',
          status: 'success',
          timestamp: 6,
          hash: 'inactive-venue-row',
          data: { token: { symbol: 'USDC' } },
        },
      ],
      isLoading: false,
      error: null,
    };
    mockIsInactivePredictVenueItem.mockImplementation(
      (item) => (item as { hash?: string }).hash === 'inactive-venue-row',
    );

    render(<ActivityList typeFilter={typeFilter} />);

    expect(screen.getByTestId('row-active-venue-row')).toBeOnTheScreen();
    expect(Boolean(screen.queryByTestId('row-inactive-venue-row'))).toBe(
      isShown,
    );
    mockIsInactivePredictVenueItem.mockImplementation(() => false);
  });

  it('does not enable the predict query on the Transactions tab', () => {
    selectorValues.predictEnabled = true;

    render(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);

    expect(usePredictActivityItemsMock).toHaveBeenCalledWith({
      enabled: false,
    });
  });

  it('does not enable the perps query on the Transactions tab', () => {
    selectorValues.perpsEnabled = true;

    render(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);

    expect(usePerpsActivityItemsMock).toHaveBeenCalledWith({
      enabled: false,
      aggregateFills: true,
    });
  });

  it('disables the perps query on the Transactions tab after leaving Perps', () => {
    selectorValues.perpsEnabled = true;

    const { rerender } = render(
      <ActivityList typeFilter={ActivityTypeFilter.Perps} />,
    );
    expect(usePerpsActivityItemsMock).toHaveBeenCalledWith({
      enabled: true,
      aggregateFills: true,
    });

    rerender(<ActivityList typeFilter={ActivityTypeFilter.Transactions} />);
    expect(usePerpsActivityItemsMock).toHaveBeenLastCalledWith({
      enabled: false,
      aggregateFills: true,
    });
  });

  it('does not render predict items when the predict flag is disabled', () => {
    selectorValues.predictEnabled = false;
    mockPredictSourceState = {
      items: [
        {
          type: 'predictionPlaced',
          chainId: 'eip155:137',
          status: 'success',
          timestamp: 6,
          hash: 'predict-1',
          data: { token: { symbol: 'USDC' } },
        },
      ],
      isLoading: false,
      error: null,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Predictions} />);

    expect(screen.queryByTestId('row-predict-1')).toBeNull();
  });

  it('routes perps rows to ActivityDetails', () => {
    selectorValues.perpsEnabled = true;
    const perpsRedesignItem = {
      type: 'perpsOpenLong',
      chainId: 'eip155:42161',
      status: 'success',
      timestamp: 5,
      hash: 'perps-fill-2',
      data: { token: { symbol: 'USD' } },
    };
    mockPerpsSourceState = {
      items: [perpsRedesignItem],
      isLoading: false,
      error: null,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Perps} />);
    fireEvent.press(screen.getByTestId('row-perps-fill-2'));

    // Params stay serializable; details rematch the row.
    const call = mockNavigate.mock.calls.find(
      ([route]) => route === Routes.ACTIVITY_DETAILS,
    );
    const params = call?.[1] as
      | { chainId: string; txIdentifier: string }
      | undefined;
    expect(params).toEqual({
      chainId: 'eip155:42161',
      txIdentifier: 'perps-fill-2',
      // The real kinds are the `PERPS_ORDER_KINDS` values, not this fixture's
      // label, so assert shape without pinning the fixture type.
      activityKind: 'perpsOpenLong',
    });
    expect(mockNavigate).not.toHaveBeenCalledWith(
      'PerpsPositionTransaction',
      expect.anything(),
    );
  });

  it('routes predict rows to ActivityDetails', () => {
    selectorValues.predictEnabled = true;
    const predictListItem = {
      type: 'predictionPlaced',
      chainId: 'eip155:137',
      status: 'success',
      timestamp: 1_700_000_000_000,
      hash: 'predict-1',
      data: { token: { symbol: 'USDC' } },
    };
    mockPredictSourceState = {
      items: [predictListItem],
      isLoading: false,
      error: null,
    };

    render(<ActivityList typeFilter={ActivityTypeFilter.Predictions} />);
    fireEvent.press(screen.getByTestId('row-predict-1'));

    const call = mockNavigate.mock.calls.find(
      ([route]) => route === Routes.ACTIVITY_DETAILS,
    );
    const params = call?.[1] as
      | { chainId: string; txIdentifier: string }
      | undefined;
    expect(params).toEqual({
      chainId: 'eip155:137',
      txIdentifier: 'predict-1',
      activityKind: 'predictionPlaced',
    });
  });

  it('renders non-EVM swap/bridge rows through ActivityListItemRow', () => {
    selectorValues.enabledEvm = [];
    selectorValues.enabledNonEvm = ['solana:mainnet'];
    selectorValues.nonEvmState = {
      transactions: [
        { chain: 'solana:mainnet', id: 'solanaBridge', from: [], to: [] },
      ],
    };
    selectorValues.selectedGroupAccounts = [
      { address: 'solana-address', type: 'solana:data-account' },
    ];
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });
    (useLocalActivityItems as jest.Mock).mockReturnValue([]);

    render(<ActivityList chainId="solana:mainnet" />);

    expect(screen.getByTestId('row-solanaBridge')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('non-evm-footer'));
    expect(mockNavigate).toHaveBeenCalledWith('Webview', {
      params: { url: 'https://solana.explorer/address/sol' },
      screen: 'SimpleWebview',
    });
  });

  it('includes bridge transactions for configured destination chains without duplicate rows', () => {
    selectorValues.enabledNonEvm = [];
    selectorValues.nonEvmState = {
      transactions: [
        { chain: 'solana:mainnet', id: 'solanaCross', from: [], to: [] },
        { chain: 'solana:mainnet', id: 'solanaCross', from: [], to: [] },
      ],
    };
    (useTransactionsQuery as jest.Mock).mockReturnValue({
      data: { pages: [{ data: [] }] },
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isInitialLoading: false,
      refetch: mockRefetch,
    });
    (useLocalActivityItems as jest.Mock).mockReturnValue([]);

    render(<ActivityList header={<></>} />);

    expect(screen.getAllByTestId('row-solanaCross')).toHaveLength(1);
  });

  it('routes non-EVM cross-chain bridge taps to ActivityDetails', () => {
    selectorValues.enabledNonEvm = ['solana:mainnet'];
    selectorValues.nonEvmState = {
      transactions: [
        { chain: 'solana:mainnet', id: 'solanaCross', from: [], to: [] },
      ],
    };

    render(<ActivityList header={<></>} />);

    fireEvent.press(screen.getByTestId('row-solanaCross'));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.ACTIVITY_DETAILS,
      expect.objectContaining({
        chainId: 'solana:mainnet',
        txIdentifier: 'solanaCross',
      }),
    );
  });

  it('routes non-EVM same-chain swaps with bridge history to ActivityDetails', () => {
    selectorValues.enabledNonEvm = ['solana:mainnet'];
    selectorValues.nonEvmState = {
      transactions: [
        { chain: 'solana:mainnet', id: 'solanaBridge', from: [], to: [] },
      ],
    };

    render(<ActivityList header={<></>} />);

    fireEvent.press(screen.getByTestId('row-solanaBridge'));

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.ACTIVITY_DETAILS,
      expect.objectContaining({
        chainId: 'solana:mainnet',
        txIdentifier: 'solanaBridge',
      }),
    );
  });

  it('presents in-flight non-EVM cross-chain bridges as pending bridge rows', () => {
    selectorValues.enabledNonEvm = ['solana:mainnet'];
    selectorValues.nonEvmState = {
      transactions: [
        {
          chain: 'solana:mainnet',
          id: 'solanaCross',
          status: 'confirmed',
          from: [],
          to: [],
        },
        {
          chain: 'solana:mainnet',
          id: 'solanaBridge',
          type: 'swap',
          status: 'confirmed',
          from: [],
          to: [],
        },
      ],
    };

    render(<ActivityList header={<></>} />);

    // The destination leg hasn't landed, so the confirmed source tx must not
    // present the row as completed.
    expect(screen.getByTestId('row-kind-solanaCross')).toHaveTextContent(
      'bridge',
    );
    expect(screen.getByTestId('row-status-solanaCross')).toHaveTextContent(
      'pending',
    );
    // Same-chain swaps keep their mapped kind and source-tx status.
    expect(screen.getByTestId('row-kind-solanaBridge')).toHaveTextContent(
      'swap',
    );
    expect(screen.getByTestId('row-status-solanaBridge')).toHaveTextContent(
      'success',
    );
  });

  it('marks non-EVM cross-chain bridges successful once the destination leg lands', () => {
    selectorValues.enabledNonEvm = ['solana:mainnet'];
    selectorValues.nonEvmState = {
      transactions: [
        { chain: 'solana:mainnet', id: 'solanaCrossDone', from: [], to: [] },
      ],
    };

    render(<ActivityList header={<></>} />);

    expect(screen.getByTestId('row-kind-solanaCrossDone')).toHaveTextContent(
      'bridge',
    );
    expect(screen.getByTestId('row-status-solanaCrossDone')).toHaveTextContent(
      'success',
    );
  });

  it('keeps failed non-EVM cross-chain bridges failed instead of pending', () => {
    selectorValues.enabledNonEvm = ['solana:mainnet'];
    selectorValues.nonEvmState = {
      transactions: [
        {
          chain: 'solana:mainnet',
          id: 'solanaCross',
          status: 'failed',
          from: [],
          to: [],
        },
      ],
    };

    render(<ActivityList header={<></>} />);

    expect(screen.getByTestId('row-kind-solanaCross')).toHaveTextContent(
      'bridge',
    );
    expect(screen.getByTestId('row-status-solanaCross')).toHaveTextContent(
      'failed',
    );
  });

  describe('Limit orders filter', () => {
    const filledOrder = {
      id: 'filled-1',
      timingData: { closedAt: '2026-09-04T13:00:00.000Z' },
    };

    it('fetches filled limit orders only while the filter is active', () => {
      const { rerender } = render(
        <ActivityList
          header={<></>}
          typeFilter={ActivityTypeFilter.Transactions}
        />,
      );
      expect(useFilledLimitOrdersMock).toHaveBeenLastCalledWith({
        walletAddress: '0xevm',
        chainId: undefined,
        enabled: false,
      });

      rerender(
        <ActivityList
          header={<></>}
          typeFilter={ActivityTypeFilter.LimitOrders}
          networkFilter={['eip155:1']}
        />,
      );

      expect(useFilledLimitOrdersMock).toHaveBeenLastCalledWith({
        walletAddress: '0xevm',
        chainId: 'eip155:1',
        enabled: true,
      });
    });

    it('renders filled limit orders in place of transaction rows', () => {
      mockFilledLimitOrdersState.orders = [filledOrder];

      render(
        <ActivityList
          header={<></>}
          typeFilter={ActivityTypeFilter.LimitOrders}
        />,
      );

      expect(
        screen.getByTestId(ActivityListSelectorsIDs.LIMIT_ORDERS_CONTAINER),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(activityListLimitOrderRowTestId('filled-1')),
      ).toHaveTextContent('limit-order-row-filled-1');
      expect(screen.queryByTestId('row-kind-0xconfirmed')).toBeNull();
      expect(
        screen.queryByTestId(ActivityListSelectorsIDs.CONTAINER),
      ).toBeNull();
    });

    it('shows the loading indicator while filled orders load', () => {
      mockFilledLimitOrdersState = {
        orders: [filledOrder],
        isLoading: true,
        isFetchingNextPage: false,
      };

      render(
        <ActivityList
          header={<></>}
          typeFilter={ActivityTypeFilter.LimitOrders}
        />,
      );

      expect(
        screen.getByTestId(ActivityListSelectorsIDs.LOADING_INDICATOR),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(activityListLimitOrderRowTestId('filled-1')),
      ).toBeNull();
    });

    it('shows the Limit orders empty state when there are no filled orders', () => {
      render(
        <ActivityList
          header={<></>}
          typeFilter={ActivityTypeFilter.LimitOrders}
        />,
      );

      expect(screen.getByTestId('activity-empty-state')).toHaveTextContent(
        `empty:${ActivityTypeFilter.LimitOrders}`,
      );
    });

    it('shows the load-more indicator while the next page loads', () => {
      mockFilledLimitOrdersState = {
        orders: [filledOrder],
        isLoading: false,
        isFetchingNextPage: true,
      };

      render(
        <ActivityList
          header={<></>}
          typeFilter={ActivityTypeFilter.LimitOrders}
        />,
      );

      expect(
        screen.getByTestId(ActivityListSelectorsIDs.LOAD_MORE_INDICATOR),
      ).toBeOnTheScreen();
    });

    it('refetches filled orders on pull to refresh', async () => {
      render(
        <ActivityList
          header={<></>}
          typeFilter={ActivityTypeFilter.LimitOrders}
        />,
      );

      await act(async () => {
        fireEvent.press(screen.getByTestId('mock-refresh'));
      });

      expect(mockLimitOrdersRefetch).toHaveBeenCalledTimes(1);
    });

    it('does not refetch filled orders on refresh under other filters', async () => {
      render(
        <ActivityList
          header={<></>}
          typeFilter={ActivityTypeFilter.Transactions}
        />,
      );

      await act(async () => {
        fireEvent.press(screen.getByTestId('mock-refresh'));
      });

      expect(mockRefetch).toHaveBeenCalled();
      expect(mockLimitOrdersRefetch).not.toHaveBeenCalled();
    });

    it('reports screen viewed as empty or non-empty from the filled orders', () => {
      const { rerender } = render(
        <ActivityList
          header={<></>}
          trackScreenViewed
          typeFilter={ActivityTypeFilter.LimitOrders}
        />,
      );
      expect(mockUseActivityScreenViewed).toHaveBeenLastCalledWith(
        expect.objectContaining({
          isSettled: true,
          isEmpty: true,
          typeFilter: ActivityTypeFilter.LimitOrders,
        }),
      );

      mockFilledLimitOrdersState.orders = [filledOrder];
      rerender(
        <ActivityList
          header={<></>}
          trackScreenViewed
          typeFilter={ActivityTypeFilter.LimitOrders}
        />,
      );

      expect(mockUseActivityScreenViewed).toHaveBeenLastCalledWith(
        expect.objectContaining({ isSettled: true, isEmpty: false }),
      );
    });

    it('scrolls the limit orders list to the top through the handle', () => {
      const ref = React.createRef<ActivityListHandle>();
      render(
        <ActivityList
          ref={ref}
          header={<></>}
          typeFilter={ActivityTypeFilter.LimitOrders}
        />,
      );

      ref.current?.scrollToTop();

      expect(mockScrollToOffset).toHaveBeenCalledWith({
        offset: 0,
        animated: true,
      });
    });
  });
});
