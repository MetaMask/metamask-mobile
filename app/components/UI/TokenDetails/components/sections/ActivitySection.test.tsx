import React from 'react';
import { act, render, fireEvent } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import Routes from '../../../../../constants/navigation/Routes';
import { selectSelectedInternalAccount } from '../../../../../selectors/accountsController';
import { selectEvmNetworkConfigurationsByChainId } from '../../../../../selectors/networkController';
import { selectBridgeHistoryForAccount } from '../../../../../selectors/bridgeStatusController';
import {
  useTokenTransactions,
  type UseTokenTransactionsResult,
} from '../../hooks/useTokenTransactions';
import { type TokenDetailsRouteParams } from '../../constants/constants';
import type {
  HardwareTier,
  NetworkTier,
} from '../../../../../util/deviceCapability/types';
import ActivitySection, {
  TOKEN_DETAILS_ACTIVITY_LOADING_MORE_TEST_ID,
  TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID,
  TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID,
} from './ActivitySection';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

jest.mock('../../../../../selectors/accountsController', () => ({
  selectSelectedInternalAccount: jest.fn(),
}));

jest.mock('../../../../../selectors/networkController', () => ({
  selectEvmNetworkConfigurationsByChainId: jest.fn(),
}));

jest.mock('../../../../../selectors/bridgeStatusController', () => ({
  selectBridgeHistoryForAccount: jest.fn(),
}));

jest.mock('../../hooks/useTokenTransactions', () => ({
  useTokenTransactions: jest.fn(),
}));

jest.mock('../../hooks/useTokenCaipAssetId', () => ({
  useTokenCaipAssetId: jest.fn(),
}));

jest.mock('../../../../Views/ActivityList/hooks/useLocalActivityItems', () => ({
  useLocalActivityItems: jest.fn(() => []),
}));

jest.mock('../../../../Views/ActivityList/useTransactionsQuery', () => ({
  useTransactionsQuery: jest.fn(() => ({ data: { pages: [] } })),
  // Tests set fetchNextVisiblePage on the mocked query result.
  useFetchNextVisiblePage: (query: { fetchNextVisiblePage?: unknown }) =>
    query.fetchNextVisiblePage,
}));

let mockNetworkTier: NetworkTier | null = 'WIFI';
jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier,
}));

const mockGetHardwareTier = jest.fn();
jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: () => mockGetHardwareTier(),
}));

jest.mock('../../../../Views/ActivityList/getActivityDetailsRoute', () => ({
  getActivityDetailsRoute: jest.fn(
    (item: { chainId: string; hash: string }) => ({
      chainId: item.chainId,
      txIdentifier: item.hash,
    }),
  ),
}));

jest.mock('../../../../Views/Asset/ActivityHeader', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () => <View testID="mock-activity-header" />,
  };
});

jest.mock('../../../Transactions/AssetDetailsActivityListItem', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ transaction }: { transaction: { id: string } }) => (
      <View testID={`mock-activity-item-${transaction.id}`} />
    ),
  };
});

jest.mock('../../../ActivityListItemRow/ActivityListItemRow', () => {
  const { View, TouchableOpacity } = jest.requireActual('react-native');
  return {
    ActivityListItemRow: ({
      item,
      onPress,
    }: {
      item: { hash?: string; type: string };
      onPress?: (item: unknown) => void;
    }) => (
      <TouchableOpacity
        testID={`mock-api-activity-item-${item.hash ?? item.type}`}
        onPress={() => onPress?.(item)}
      >
        <View />
      </TouchableOpacity>
    ),
  };
});

jest.mock('../../../Transactions/AssetDetailsActivityListItem.utils', () => ({
  mapTransactionToActivityItem: ({
    transaction,
  }: {
    transaction: {
      id: string;
      time: number;
      chainId: string;
      status: string;
    };
  }) => ({
    chainId: transaction.chainId,
    timestamp: transaction.time * 1000,
    type: 'transaction',
    hash: transaction.id,
    status: transaction.status,
    data: {},
  }),
}));

jest.mock('./EvmActivityFooter', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () => <View testID="mock-evm-activity-footer" />,
  };
});

jest.mock('../../../Transactions/utils', () => ({
  filterDuplicateOutgoingTransactions: (list: unknown[]) => list,
}));

jest.mock('../../../ActivityListItemRow/ActivityListDateHeader', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ timestamp, label }: { timestamp?: number; label?: string }) => (
      <View
        testID={
          label ? `mock-date-header-${label}` : `mock-date-header-${timestamp}`
        }
      />
    ),
  };
});

const mockUseSelector = jest.mocked(useSelector);
const mockUseNavigation = jest.mocked(useNavigation);
const mockSelectSelectedInternalAccount = jest.mocked(
  selectSelectedInternalAccount,
);
const mockUseTokenTransactions = jest.mocked(useTokenTransactions);
const mockUseTokenCaipAssetId = jest.mocked(
  jest.requireMock('../../hooks/useTokenCaipAssetId').useTokenCaipAssetId,
);
const mockUseTransactionsQuery = jest.mocked(
  jest.requireMock('../../../../Views/ActivityList/useTransactionsQuery')
    .useTransactionsQuery,
);

const emptyTransactionsQueryResult = () => ({
  data: { pages: [] as { data: unknown[] }[] },
  isLoading: false,
  isFetchingNextPage: false,
  isError: false,
  isFetchNextPageError: false,
  hasNextPage: false,
  fetchNextVisiblePage: jest.fn(),
});

const NOW = 1_700_000_000;

const token = {
  address: '0xabc',
  chainId: '0x1',
  decimals: 18,
  symbol: 'PEPE',
  name: 'Pepe',
} as unknown as TokenDetailsRouteParams;

const makeTransaction = (
  id: string,
  offsetSeconds: number,
  status = 'confirmed',
) => ({
  id,
  chainId: '0x1',
  time: NOW - offsetSeconds,
  status,
});

const mockTransactionsResult = (
  overrides: Partial<UseTokenTransactionsResult> = {},
): UseTokenTransactionsResult =>
  ({
    transactions: [],
    submittedTxs: [],
    confirmedTxs: [],
    loading: false,
    refreshing: false,
    transactionsUpdated: false,
    selectedAddress: '0x123',
    conversionRate: 1,
    currentCurrency: 'usd',
    isNonEvmAsset: false,
    bridgeArrivalTxs: [],
    onRefresh: async () => undefined,
    ...overrides,
  }) as unknown as UseTokenTransactionsResult;

describe('ActivitySection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseTransactionsQuery.mockReset();
    mockUseTransactionsQuery.mockImplementation(emptyTransactionsQueryResult);
    mockNetworkTier = 'WIFI';
    mockGetHardwareTier.mockReturnValue('HIGH');
    mockUseSelector.mockImplementation((selector: unknown) =>
      (selector as (state: undefined) => unknown)(undefined),
    );
    mockSelectSelectedInternalAccount.mockReturnValue({
      address: '0x123',
      metadata: {
        name: 'Test Account',
        importTime: 0,
        keyring: { type: 'HD Key Tree' },
      },
    } as never);
    mockUseNavigation.mockReturnValue({
      navigate: jest.fn(),
    });
    mockUseTokenTransactions.mockReturnValue(mockTransactionsResult());
    mockUseTokenCaipAssetId.mockReturnValue('eip155:1/erc20:0xabc');
  });

  it('renders the activity rows grouped by date', () => {
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [
          makeTransaction('tx-recent', 2 * 60 * 60),
          makeTransaction('tx-latest', 60),
          makeTransaction('tx-yesterday', 24 * 60 * 60 + 60),
        ],
      }),
    );

    const { getByTestId, getAllByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(
      getByTestId(TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID),
    ).toBeOnTheScreen();
    expect(getAllByTestId(/^mock-date-header-\d+$/)).toHaveLength(2);
    expect(getByTestId('mock-activity-item-tx-recent')).toBeOnTheScreen();
    expect(getByTestId('mock-activity-item-tx-latest')).toBeOnTheScreen();
    expect(getByTestId('mock-activity-item-tx-yesterday')).toBeOnTheScreen();
    expect(queryByTestId('mock-date-header-Pending')).not.toBeOnTheScreen();
  });

  it('renders a pending header before the pending rows', () => {
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        submittedTxs: [makeTransaction('tx-pending', 30, 'pending')],
        confirmedTxs: [makeTransaction('tx-confirmed', 60)],
      }),
    );

    const { getByTestId, getAllByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(getAllByTestId(/^mock-date-header-/)).toHaveLength(2);
    expect(getByTestId('mock-date-header-Pending')).toBeOnTheScreen();
    expect(getByTestId('mock-activity-item-tx-pending')).toBeOnTheScreen();
    expect(getByTestId('mock-activity-item-tx-confirmed')).toBeOnTheScreen();
  });

  it('hides the activity section when there are no transactions', () => {
    const { queryByTestId } = render(<ActivitySection token={token} />);
    expect(queryByTestId(TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID)).toBeNull();
  });

  it('hides the activity section while API history loads with no rows', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    useTransactionsQuery.mockReturnValue({
      data: undefined,
      isLoading: true,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextVisiblePage: jest.fn(),
    });

    const { queryByTestId } = render(<ActivitySection token={token} />);

    expect(queryByTestId(TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID)).toBeNull();
  });

  it('hides the activity section when API history fails and there are no items', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    useTransactionsQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      hasNextPage: false,
      fetchNextVisiblePage: jest.fn(),
    });

    const { queryByTestId } = render(<ActivitySection token={token} />);

    expect(
      queryByTestId(TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID),
    ).not.toBeOnTheScreen();
  });

  it('hides the activity section for non-EVM assets', () => {
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [makeTransaction('tx-solana', 60)],
        isNonEvmAsset: true,
      }),
    );

    const { queryByTestId } = render(<ActivitySection token={token} />);
    expect(queryByTestId(TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID)).toBeNull();
  });

  it('paginates by rows: 3 initially, +5 per "View more" press until all visible', () => {
    const txs = Array.from({ length: 12 }, (_, i) =>
      makeTransaction(`tx-${i}`, i * 60),
    );
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: txs,
      }),
    );

    // 1 date header + 12 tx rows. Only the first 3 rows render initially.
    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(getByTestId('mock-activity-item-tx-0')).toBeOnTheScreen();
    expect(getByTestId('mock-activity-item-tx-1')).toBeOnTheScreen();
    expect(getByTestId('mock-activity-item-tx-2')).toBeOnTheScreen();
    expect(queryByTestId('mock-activity-item-tx-3')).not.toBeOnTheScreen();
    expect(
      getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID),
    ).toBeOnTheScreen();

    // First press: +5 rows (8 visible), button still present.
    fireEvent.press(getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID));
    expect(getByTestId('mock-activity-item-tx-7')).toBeOnTheScreen();
    expect(queryByTestId('mock-activity-item-tx-8')).not.toBeOnTheScreen();
    expect(
      getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID),
    ).toBeOnTheScreen();

    // Second press: remaining 4 rows, button disappears once exhausted.
    fireEvent.press(getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID));
    expect(getByTestId('mock-activity-item-tx-11')).toBeOnTheScreen();
    expect(
      queryByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID),
    ).not.toBeOnTheScreen();
  });

  it('renders API ERC-20 receives from useTransactionsQuery', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [
              {
                chainId: 'eip155:1',
                timestamp: NOW * 1000,
                type: 'receive',
                hash: '0xapiReceive',
                status: 'confirmed',
                data: {
                  from: '0xSender',
                  to: '0x123',
                  token: {
                    assetId: 'eip155:1/erc20:0xabc',
                    decimals: 18,
                    symbol: 'PEPE',
                    amount: '100',
                    direction: 'in',
                  },
                },
              },
            ],
          },
        ],
      },
    });

    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [makeTransaction('tx-local', 60)],
      }),
    );

    const mockNavigate = jest.fn();
    mockUseNavigation.mockReturnValue({
      navigate: mockNavigate,
    });

    const { getByTestId } = render(<ActivitySection token={token} />);

    expect(getByTestId('mock-activity-item-tx-local')).toBeOnTheScreen();
    expect(
      getByTestId('mock-api-activity-item-0xapiReceive'),
    ).toBeOnTheScreen();

    // Press the API row and verify navigation
    fireEvent.press(getByTestId('mock-api-activity-item-0xapiReceive'));
    expect(mockNavigate).toHaveBeenCalledWith(Routes.ACTIVITY_DETAILS, {
      chainId: 'eip155:1',
      txIdentifier: '0xapiReceive',
    });
  });

  it('keeps local swap over API receive with same hash (collision precedence)', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    const utils = jest.requireMock(
      '../../../Transactions/AssetDetailsActivityListItem.utils',
    );

    const mapperSpy = jest
      .spyOn(utils, 'mapTransactionToActivityItem')
      .mockReturnValue({
        chainId: 'eip155:137',
        timestamp: NOW * 1000,
        type: 'swap',
        hash: '0xCollision',
        status: 'confirmed',
      });

    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [
              {
                chainId: 'eip155:137',
                timestamp: NOW * 1000,
                type: 'receive',
                hash: '0xCollision',
                status: 'confirmed',
                data: {
                  from: '0xSender',
                  to: '0x123',
                  token: {
                    assetId: 'eip155:137/erc20:0xabc',
                    decimals: 18,
                    symbol: 'PEPE',
                    amount: '100',
                    direction: 'in',
                  },
                },
              },
            ],
          },
        ],
      },
    });

    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [makeTransaction('0xCollision', 60)],
      }),
    );

    const polygonToken = {
      chainId: '0x89',
      address: '0xabc',
      symbol: 'PEPE',
      decimals: 18,
      name: 'Pepe',
    } as unknown as TokenDetailsRouteParams;

    mockUseTokenCaipAssetId.mockReturnValue('eip155:137/erc20:0xabc');

    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={polygonToken} />,
    );

    expect(useTransactionsQuery).toHaveBeenCalledWith({
      assetId: 'eip155:137/erc20:0xabc',
    });

    expect(getByTestId('mock-activity-item-0xCollision')).toBeOnTheScreen();
    expect(
      queryByTestId('mock-api-activity-item-0xCollision'),
    ).not.toBeOnTheScreen();

    mapperSpy.mockRestore();
  });

  it('shows the API receive instead of a same-wallet native send', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [{ data: [apiReceive('0xSelfSend')] }],
      },
    });

    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [sameWalletNativeSend('0xSelfSend')],
      }),
    );

    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(queryByTestId('mock-activity-item-0xSelfSend')).toBeNull();
    expect(getByTestId('mock-api-activity-item-0xSelfSend')).toBeOnTheScreen();
  });

  it('keeps a simple send from the selected account', () => {
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [
          {
            ...makeTransaction('tx-own-send', 60),
            type: 'simpleSend',
            txParams: {
              from: '0x123',
              to: '0x1111111111111111111111111111111111111111',
            },
          },
        ],
      }),
    );

    const { getByTestId } = render(<ActivitySection token={token} />);

    expect(getByTestId('mock-activity-item-tx-own-send')).toBeOnTheScreen();
  });

  it('keeps a same-wallet native send when no API receive has that hash', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [{ data: [apiReceive('0xOther')] }],
      },
      isLoading: false,
      isError: false,
    });

    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [sameWalletNativeSend('0xSelfSend')],
      }),
    );

    const { getByTestId } = render(<ActivitySection token={token} />);

    expect(getByTestId('mock-activity-item-0xSelfSend')).toBeOnTheScreen();
    expect(getByTestId('mock-api-activity-item-0xOther')).toBeOnTheScreen();
  });

  it('keeps a same-wallet native send while API history is loading', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    useTransactionsQuery.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    });

    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [sameWalletNativeSend('0xSelfSend')],
      }),
    );

    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(getByTestId('mock-activity-item-0xSelfSend')).toBeOnTheScreen();
    expect(queryByTestId('mock-api-activity-item-0xSelfSend')).toBeNull();
  });

  it('keeps a same-wallet native send when API history fails', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    useTransactionsQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    });

    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [sameWalletNativeSend('0xSelfSend')],
      }),
    );

    const { getByTestId } = render(<ActivitySection token={token} />);

    expect(getByTestId('mock-activity-item-0xSelfSend')).toBeOnTheScreen();
  });

  it('keeps a same-wallet native send when API history is disabled', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    mockUseTokenCaipAssetId.mockReturnValue(null);
    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [{ data: [apiReceive('0xSelfSend')] }],
      },
    });

    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [sameWalletNativeSend('0xSelfSend')],
      }),
    );

    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(getByTestId('mock-activity-item-0xSelfSend')).toBeOnTheScreen();
    expect(queryByTestId('mock-api-activity-item-0xSelfSend')).toBeNull();
  });

  it('does not render API rows when caipAssetId is null', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );

    mockUseTokenCaipAssetId.mockReturnValue(null);

    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [
              {
                chainId: 'eip155:1',
                timestamp: NOW * 1000,
                type: 'receive',
                hash: '0xShouldNotRender',
                status: 'confirmed',
                data: {
                  from: '0xSender',
                  to: '0x123',
                  token: {
                    assetId: 'eip155:1/erc20:0xabc',
                    decimals: 18,
                    symbol: 'PEPE',
                    amount: '100',
                    direction: 'in',
                  },
                },
              },
            ],
          },
        ],
      },
    });

    mockUseTokenTransactions.mockReturnValue(mockTransactionsResult());

    const { queryByTestId } = render(<ActivitySection token={token} />);

    expect(useTransactionsQuery).toHaveBeenCalledWith({ enabled: false });
    expect(
      queryByTestId('mock-api-activity-item-0xShouldNotRender'),
    ).not.toBeOnTheScreen();
  });

  it('fetches next page when first page has no matching rows', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );

    const mockFetchNextVisiblePage = jest.fn();

    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [],
          },
        ],
      },
      hasNextPage: true,
      isFetchingNextPage: false,
      isError: false,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });

    mockUseTokenTransactions.mockReturnValue(mockTransactionsResult());

    render(<ActivitySection token={token} />);

    expect(mockFetchNextVisiblePage).toHaveBeenCalledWith({
      minVisibleItems: 3,
      countVisibleItems: expect.any(Function),
    });
  });

  const renderWithEmptyFirstPage = () => {
    const mockFetchNextVisiblePage = jest.fn();
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: { pages: [{ data: [] }] },
      hasNextPage: true,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });
    const view = render(<ActivitySection token={token} />);
    return { ...view, mockFetchNextVisiblePage };
  };

  it.each<[HardwareTier | null, NetworkTier]>([
    ['HIGH', 'NONE'],
    ['HIGH', 'SLOW_CELLULAR'],
    ['LOW', 'WIFI'],
  ])(
    'skips the first-screen fill on %s hardware with %s network',
    (hardwareTier, networkTier) => {
      mockGetHardwareTier.mockReturnValue(hardwareTier);
      mockNetworkTier = networkTier;

      const { mockFetchNextVisiblePage } = renderWithEmptyFirstPage();

      expect(mockFetchNextVisiblePage).not.toHaveBeenCalled();
    },
  );

  it.each<[HardwareTier | null, NetworkTier | null]>([
    ['LOW', null],
    [null, 'FAST_CELLULAR'],
  ])(
    'fills the first screen on %s hardware with %s network',
    (hardwareTier, networkTier) => {
      mockGetHardwareTier.mockReturnValue(hardwareTier);
      mockNetworkTier = networkTier;

      const { mockFetchNextVisiblePage } = renderWithEmptyFirstPage();

      expect(mockFetchNextVisiblePage).toHaveBeenCalledTimes(1);
    },
  );

  it('still loads older rows from View more on slow cellular', () => {
    mockNetworkTier = 'SLOW_CELLULAR';
    const mockFetchNextVisiblePage = jest.fn();
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: { pages: [{ data: [apiReceive('0xOnlyOne')] }] },
      hasNextPage: true,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });

    const { getByTestId } = render(<ActivitySection token={token} />);
    expect(mockFetchNextVisiblePage).not.toHaveBeenCalled();

    fireEvent.press(getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID));

    expect(mockFetchNextVisiblePage).toHaveBeenCalledWith({
      minVisibleItems: 8,
      countVisibleItems: expect.any(Function),
    });
  });

  it('fills the first screen once the network is back', () => {
    mockNetworkTier = 'NONE';
    const { mockFetchNextVisiblePage, rerender } = renderWithEmptyFirstPage();
    expect(mockFetchNextVisiblePage).not.toHaveBeenCalled();

    mockNetworkTier = 'WIFI';
    // New props object: the component is memoized.
    rerender(<ActivitySection token={{ ...token }} />);

    expect(mockFetchNextVisiblePage).toHaveBeenCalledTimes(1);
  });

  it('waits for a background refresh before filling the first screen', () => {
    const mockFetchNextVisiblePage = jest.fn();
    const queryResult = {
      data: { pages: [{ data: [] }] },
      hasNextPage: true,
      isFetching: true,
      isFetchingNextPage: false,
      isError: false,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    };
    mockUseTransactionsQuery.mockReturnValue(queryResult);
    mockUseTokenTransactions.mockReturnValue(mockTransactionsResult());

    const { rerender } = render(<ActivitySection token={token} />);

    expect(mockFetchNextVisiblePage).not.toHaveBeenCalled();

    mockUseTransactionsQuery.mockReturnValue({
      ...queryResult,
      isFetching: false,
    });
    rerender(<ActivitySection token={{ ...token }} />);

    expect(mockFetchNextVisiblePage).toHaveBeenCalledWith({
      minVisibleItems: 3,
      countVisibleItems: expect.any(Function),
    });
  });

  it('does not fetch next page after a failed fetch', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );

    const mockFetchNextVisiblePage = jest.fn();

    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [],
          },
        ],
      },
      hasNextPage: true,
      isFetchingNextPage: false,
      isError: true,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });

    mockUseTokenTransactions.mockReturnValue(mockTransactionsResult());

    render(<ActivitySection token={token} />);

    expect(mockFetchNextVisiblePage).not.toHaveBeenCalled();
  });

  it('does not auto-fetch again after a next page fails', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    const mockFetchNextVisiblePage = jest.fn();
    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [],
          },
        ],
      },
      hasNextPage: true,
      isFetchingNextPage: false,
      isError: false,
      isFetchNextPageError: true,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });

    render(<ActivitySection token={token} />);

    expect(mockFetchNextVisiblePage).not.toHaveBeenCalled();
  });

  it('does not auto-fetch when the first page already fills the list', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    const mockFetchNextVisiblePage = jest.fn();
    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [
              apiReceive('0x1'),
              apiReceive('0x2', NOW * 1000 - 1000),
              apiReceive('0x3', NOW * 1000 - 2000),
            ],
          },
        ],
      },
      hasNextPage: true,
      isFetchingNextPage: false,
      isError: false,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });

    const { getByTestId } = render(<ActivitySection token={token} />);

    expect(mockFetchNextVisiblePage).not.toHaveBeenCalled();
    expect(
      getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID),
    ).toBeOnTheScreen();
  });

  it('requests older API pages when View more runs out of loaded rows', () => {
    const { useTransactionsQuery } = jest.requireMock(
      '../../../../Views/ActivityList/useTransactionsQuery',
    );
    const mockFetchNextVisiblePage = jest.fn();
    useTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [apiReceive('0xOnlyOne')],
          },
        ],
      },
      hasNextPage: true,
      isFetchingNextPage: false,
      isError: false,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });

    const { getByTestId } = render(<ActivitySection token={token} />);

    expect(mockFetchNextVisiblePage).toHaveBeenCalledWith({
      minVisibleItems: 3,
      countVisibleItems: expect.any(Function),
    });

    fireEvent.press(getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID));

    expect(mockFetchNextVisiblePage).toHaveBeenLastCalledWith({
      minVisibleItems: 8,
      countVisibleItems: expect.any(Function),
    });
  });

  it('keeps View more after a fetch round that adds no rows while older pages remain', async () => {
    const queryResult = {
      ...emptyTransactionsQueryResult(),
      data: { pages: [{ data: [apiReceive('0xOnlyOne')] }] },
      hasNextPage: true,
      fetchNextVisiblePage: jest.fn().mockResolvedValue(undefined),
    };
    mockUseTransactionsQuery.mockReturnValue(queryResult);

    const { getByTestId } = render(<ActivitySection token={token} />);
    await act(async () => {
      fireEvent.press(getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID));
    });

    expect(
      getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID),
    ).toBeOnTheScreen();
    expect(getByTestId('mock-api-activity-item-0xOnlyOne')).toBeOnTheScreen();
  });

  it('reveals only the rows a fetch round added, never more than 5', async () => {
    const receives = Array.from({ length: 12 }, (_, i) =>
      apiReceive(`0xRow${i}`, (NOW - i) * 1000),
    );
    const withRows = (count: number) => ({
      ...emptyTransactionsQueryResult(),
      data: { pages: [{ data: receives.slice(0, count) }] },
      hasNextPage: true,
      fetchNextVisiblePage: jest.fn(async () => {
        mockUseTransactionsQuery.mockReturnValue(withRows(5));
      }),
    });
    mockUseTransactionsQuery.mockReturnValue(withRows(3));

    const { getByTestId, queryByTestId, rerender } = render(
      <ActivitySection token={token} />,
    );
    await act(async () => {
      fireEvent.press(getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID));
    });

    expect(getByTestId('mock-api-activity-item-0xRow4')).toBeOnTheScreen();
    expect(
      getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID),
    ).toBeOnTheScreen();

    // A later refresh brings more rows; the count stays where the tap left it.
    mockUseTransactionsQuery.mockReturnValue(withRows(12));
    rerender(<ActivitySection token={{ ...token }} />);

    expect(getByTestId('mock-api-activity-item-0xRow4')).toBeOnTheScreen();
    expect(queryByTestId('mock-api-activity-item-0xRow5')).toBeNull();
  });

  it('shows a loading indicator while the next API page is fetching', () => {
    mockUseTransactionsQuery.mockReturnValue({
      data: {
        pages: [
          {
            data: [apiReceive('0xOnlyOne')],
          },
        ],
      },
      hasNextPage: true,
      isLoading: false,
      isFetchingNextPage: true,
      isError: false,
      fetchNextVisiblePage: jest.fn(),
    });

    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(
      getByTestId(TOKEN_DETAILS_ACTIVITY_LOADING_MORE_TEST_ID),
    ).toBeOnTheScreen();
    expect(queryByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID)).toBeNull();
    expect(getByTestId('mock-api-activity-item-0xOnlyOne')).toBeOnTheScreen();
  });

  it('shows the API receive instead of a same-wallet ERC-20 transfer', () => {
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: { pages: [{ data: [apiReceive('0xTokenSelfSend')] }] },
    });
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [sameWalletTokenTransfer('0xTokenSelfSend')],
      }),
    );

    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(queryByTestId('mock-activity-item-0xTokenSelfSend')).toBeNull();
    expect(
      getByTestId('mock-api-activity-item-0xTokenSelfSend'),
    ).toBeOnTheScreen();
  });

  it('keeps a same-wallet ERC-20 transfer when API history has no receive for it', () => {
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [sameWalletTokenTransfer('0xTokenSelfSend')],
      }),
    );

    const { getByTestId } = render(<ActivitySection token={token} />);

    expect(getByTestId('mock-activity-item-0xTokenSelfSend')).toBeOnTheScreen();
  });

  it('hides the section once loaded API pages have no rows for this token', () => {
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: { pages: [{ data: [] }] },
      hasNextPage: true,
    });

    const { queryByTestId } = render(<ActivitySection token={token} />);

    expect(queryByTestId(TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID)).toBeNull();
    expect(queryByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID)).toBeNull();
  });

  it('hides the section and explorer footer while API history loads with no rows', () => {
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: undefined,
      isLoading: true,
    });

    const { queryByTestId } = render(
      <ActivitySection token={token} showEvmFooter />,
    );

    expect(queryByTestId(TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID)).toBeNull();
    expect(queryByTestId('mock-evm-activity-footer')).toBeNull();
  });

  it('shows the explorer footer once the section has rows', () => {
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({ transactions: [makeTransaction('tx-1', 60)] }),
    );

    const { getByTestId } = render(
      <ActivitySection token={token} showEvmFooter />,
    );

    expect(getByTestId('mock-evm-activity-footer')).toBeOnTheScreen();
  });

  it('falls back to ETH for local rows when the token has no symbol', () => {
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({ transactions: [makeTransaction('tx-1', 60)] }),
    );

    const mapperSpy = jest.spyOn(
      jest.requireMock(
        '../../../Transactions/AssetDetailsActivityListItem.utils',
      ),
      'mapTransactionToActivityItem',
    );

    render(<ActivitySection token={{ ...token, symbol: '' }} />);

    expect(mapperSpy).toHaveBeenCalledWith(
      expect.objectContaining({ assetSymbol: 'ETH' }),
    );
    mapperSpy.mockRestore();
  });

  it('keeps the local spending cap row when the API copy has no cap amount', () => {
    const capToken = { assetId: 'eip155:1/erc20:0xabc', decimals: 18 };
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({ transactions: [makeTransaction('0xCap', 60)] }),
    );
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: {
        pages: [
          {
            data: [
              {
                ...apiReceive('0xCap'),
                type: 'approveSpendingCap',
                data: { from: '0x123', to: '0xSpender', token: capToken },
              },
            ],
          },
        ],
      },
    });
    const mapperSpy = jest
      .spyOn(
        jest.requireMock(
          '../../../Transactions/AssetDetailsActivityListItem.utils',
        ),
        'mapTransactionToActivityItem',
      )
      .mockReturnValue({
        chainId: 'eip155:1',
        timestamp: NOW * 1000,
        type: 'approveSpendingCap',
        hash: '0xCap',
        status: 'confirmed',
        data: {
          from: '0x123',
          to: '0xSpender',
          token: { ...capToken, amount: '100' },
        },
      });

    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(getByTestId('mock-activity-item-0xCap')).toBeOnTheScreen();
    expect(queryByTestId('mock-api-activity-item-0xCap')).not.toBeOnTheScreen();
    mapperSpy.mockRestore();
  });

  it('keeps the local row that draws the account import divider', () => {
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [
          { ...makeTransaction('0xImport', 60), insertImportTime: true },
        ],
      }),
    );
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: {
        pages: [{ data: [{ ...apiReceive('0xImport'), type: 'transaction' }] }],
      },
    });

    const { getByTestId, queryByTestId } = render(
      <ActivitySection token={token} />,
    );

    expect(getByTestId('mock-activity-item-0xImport')).toBeOnTheScreen();
    expect(
      queryByTestId('mock-api-activity-item-0xImport'),
    ).not.toBeOnTheScreen();
  });

  it('fills the first screen again after an account switch', () => {
    const mockFetchNextVisiblePage = jest.fn();
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: { pages: [{ data: [] }] },
      hasNextPage: true,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });

    const { rerender } = render(<ActivitySection token={token} />);
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({ selectedAddress: '0x456' }),
    );
    // New props object: the component is memoized.
    rerender(<ActivitySection token={{ ...token }} />);

    expect(mockFetchNextVisiblePage).toHaveBeenCalledTimes(2);
  });

  it('shows the first 3 rows again after an account switch', () => {
    const txs = Array.from({ length: 12 }, (_, i) =>
      makeTransaction(`tx-${i}`, i * 60),
    );
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({ transactions: txs }),
    );
    const { getByTestId, queryByTestId, rerender } = render(
      <ActivitySection token={token} />,
    );
    fireEvent.press(getByTestId(TOKEN_DETAILS_ACTIVITY_SHOW_MORE_TEST_ID));
    expect(getByTestId('mock-activity-item-tx-7')).toBeOnTheScreen();

    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({ transactions: txs, selectedAddress: '0x456' }),
    );
    // New props object: the component is memoized.
    rerender(<ActivitySection token={{ ...token }} />);

    expect(getByTestId('mock-activity-item-tx-2')).toBeOnTheScreen();
    expect(queryByTestId('mock-activity-item-tx-3')).not.toBeOnTheScreen();
  });

  it('sizes the first-screen fill from rows left after dedupe', () => {
    const mockFetchNextVisiblePage = jest.fn();
    mockUseTransactionsQuery.mockReturnValue({
      ...emptyTransactionsQueryResult(),
      data: {
        pages: [
          {
            data: [
              { ...apiReceive('tx-a'), type: 'transaction' },
              { ...apiReceive('tx-b'), type: 'transaction' },
            ],
          },
        ],
      },
      hasNextPage: true,
      fetchNextVisiblePage: mockFetchNextVisiblePage,
    });
    mockUseTokenTransactions.mockReturnValue(
      mockTransactionsResult({
        transactions: [
          makeTransaction('tx-a', 60),
          makeTransaction('tx-b', 120),
        ],
      }),
    );

    render(<ActivitySection token={token} />);

    // Both loaded API items repeat local rows, so 1 new API item fills the
    // first screen, and repeats of local rows don't count toward it.
    expect(mockFetchNextVisiblePage).toHaveBeenCalledWith({
      minVisibleItems: 1,
      countVisibleItems: expect.any(Function),
    });
    const { countVisibleItems } = mockFetchNextVisiblePage.mock.calls[0][0];
    expect(countVisibleItems([apiReceive('tx-a'), apiReceive('tx-c')])).toBe(1);
  });
});

function sameWalletTokenTransfer(id: string) {
  return {
    ...makeTransaction(id, 60),
    type: 'tokenMethodTransfer',
    hash: id,
    txParams: {
      from: '0x1111111111111111111111111111111111111111',
      to: '0xabc',
    },
  };
}

function sameWalletNativeSend(id: string) {
  return {
    ...makeTransaction(id, 60),
    type: 'simpleSend',
    hash: id,
    txParams: {
      from: '0x1111111111111111111111111111111111111111',
      to: '0x123',
    },
  };
}

function apiReceive(hash: string, timestamp = NOW * 1000) {
  return {
    chainId: 'eip155:1',
    timestamp,
    type: 'receive',
    hash,
    status: 'confirmed',
    data: {
      from: '0xSender',
      to: '0x123',
      token: {
        assetId: 'eip155:1/erc20:0xabc',
        decimals: 18,
        symbol: 'PEPE',
        amount: '100',
        direction: 'in',
      },
    },
  };
}
