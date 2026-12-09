import {
  act,
  renderHook,
  type RenderHookResult,
} from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import {
  selectCardHomeData,
  selectCardHomeDataStatus,
  selectCardPrimaryToken,
  selectCardAvailableTokens,
  selectCardFundingTokens,
  selectIsCardAuthenticated,
  selectHasCard,
  selectCardHomeDataFetchedThisSession,
} from '../../../../selectors/cardController';
import {
  cardMoneySyncSessionStartedAt,
  resetMoneyFlowCardSyncForTests,
  useCardHomeData,
} from './useCardHomeData';
import { useAssetBalances } from './useAssetBalances';
import { getAssetBalanceKey } from '../util/getAssetBalanceKey';
import Engine from '../../../../core/Engine';
import {
  FundingAssetStatus,
  type CardFundingAsset,
} from '../../../../core/Engine/controllers/card-controller/provider-types';
import { FundingStatus, type CardFundingToken } from '../types';
import {
  selectLastLocalMoneyFlow,
  type PersistedLocalMoneyFlow,
} from '../../../../core/redux/slices/moneyBalance';

const mockFetchCardHomeData = jest.fn();

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../core/Engine', () => ({
  context: {
    CardController: {
      fetchCardHomeData: jest.fn(),
    },
  },
}));
jest.mock('./useAssetBalances', () => ({ useAssetBalances: jest.fn() }));
jest.mock('../util/getAssetBalanceKey');
jest.mock('../util/ensureCardFundingTokensImported', () => ({
  ensureCardFundingTokensImported: jest.fn(() => Promise.resolve()),
}));
jest.mock('./useEnsureCardNetworkExists', () => ({
  useEnsureCardNetworkExists: () => ({
    ensureNetworkExists: jest.fn(() => Promise.resolve('client-id')),
  }),
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;
const mockUseAssetBalances = useAssetBalances as jest.MockedFunction<
  typeof useAssetBalances
>;
const mockGetAssetBalanceKey = getAssetBalanceKey as jest.MockedFunction<
  typeof getAssetBalanceKey
>;

const mockAsset: CardFundingAsset = {
  symbol: 'USDC',
  name: 'USD Coin',
  address: '0xUSDCAddress',
  walletAddress: '0xWalletAddr',
  decimals: 6,
  chainId: 'eip155:59144',
  spendableBalance: '500',
  spendingCap: '1000',
  priority: 1,
  status: FundingAssetStatus.Active,
};

const mockFundingToken: CardFundingToken = {
  address: '0xUSDCAddress',
  decimals: 6,
  symbol: 'USDC',
  name: 'USD Coin',
  caipChainId: 'eip155:59144',
  fundingStatus: FundingStatus.Enabled,
  spendableBalance: '500',
  spendingCap: '1000',
  walletAddress: '0xWalletAddr',
  priority: 1,
  stagingTokenAddress: null,
};

const mockBalanceEntry = {
  asset: undefined,
  balanceFiat: '$500.00',
  balanceFormatted: '500 USDC',
  rawFiatNumber: 500,
  rawTokenBalance: 500,
};

interface CardOwnership {
  isCardholder: boolean;
  isCardAuthenticated: boolean;
}

const CARDHOLDER: CardOwnership = {
  isCardholder: true,
  isCardAuthenticated: true,
};

// Dispatch on selector identity, not call order: a positional mapping fails
// silently (every value shifts by one) when the next selector is added.
function setupSelectors(
  data: unknown,
  status: 'idle' | 'loading' | 'success' | 'error',
  primaryToken: CardFundingToken | null = null,
  availableTokens: CardFundingToken[] = [],
  fundingTokens: CardFundingToken[] = [],
  ownership: CardOwnership = CARDHOLDER,
  // Defaults to already-fetched so only opt-in tests hit the revalidation path.
  fetchedThisSession: boolean = true,
  lastLocalMoneyFlow: PersistedLocalMoneyFlow | number | null = null,
) {
  const valuesBySelector = new Map<unknown, unknown>([
    [selectCardHomeData, data],
    [selectCardHomeDataStatus, status],
    [selectCardPrimaryToken, primaryToken],
    [selectCardAvailableTokens, availableTokens],
    [selectCardFundingTokens, fundingTokens],
    [selectHasCard, ownership.isCardholder],
    [selectIsCardAuthenticated, ownership.isCardAuthenticated],
    [selectCardHomeDataFetchedThisSession, fetchedThisSession],
    [selectLastLocalMoneyFlow, lastLocalMoneyFlow],
  ]);

  mockUseSelector.mockImplementation((selector) => {
    if (!valuesBySelector.has(selector)) {
      throw new Error(
        'useCardHomeData read an unmapped selector — add it to setupSelectors',
      );
    }
    return valuesBySelector.get(selector);
  });
}

describe('useCardHomeData', () => {
  beforeEach(() => {
    resetMoneyFlowCardSyncForTests();
    jest.clearAllMocks();
    (Engine.context.CardController.fetchCardHomeData as jest.Mock) =
      mockFetchCardHomeData;
    mockFetchCardHomeData.mockResolvedValue(undefined);
    mockUseAssetBalances.mockReturnValue(new Map());
    mockGetAssetBalanceKey.mockReturnValue('mock-key');
  });

  describe('useEffect status-driven fetch', () => {
    it("triggers fetchCardHomeData when status is 'idle'", () => {
      setupSelectors(null, 'idle');
      renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
    });

    it("does NOT trigger fetchCardHomeData when status is 'loading'", () => {
      setupSelectors(null, 'loading');
      renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it("does NOT trigger fetchCardHomeData when status is 'success'", () => {
      setupSelectors({ primaryFundingAsset: null }, 'success');
      renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it("triggers fetchCardHomeData when status is 'error'", () => {
      setupSelectors(null, 'error');
      renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
    });

    it("triggers fetchCardHomeData when status transitions back to 'idle'", () => {
      setupSelectors({ primaryFundingAsset: null }, 'success');
      const { rerender } = renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).not.toHaveBeenCalled();

      setupSelectors(null, 'idle');
      rerender();

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
    });

    it('does NOT trigger fetchCardHomeData for a logged-out cardholder', () => {
      setupSelectors(null, 'idle', null, [], [], {
        isCardholder: true,
        isCardAuthenticated: false,
      });
      renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('does NOT trigger fetchCardHomeData when the user has no card', () => {
      setupSelectors(null, 'idle', null, [], [], {
        isCardholder: false,
        isCardAuthenticated: false,
      });
      renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('triggers fetchCardHomeData for an authenticated user who is not yet a listed cardholder', () => {
      setupSelectors(null, 'idle', null, [], [], {
        isCardholder: false,
        isCardAuthenticated: true,
      });
      renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
    });

    it('revalidates persisted data that has not been fetched yet this session', () => {
      setupSelectors(null, 'success', null, [], [], CARDHOLDER, false);

      renderHook(() => useCardHomeData());

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
    });

    it('does not revalidate again once the session has fetched', () => {
      setupSelectors(null, 'success', null, [], [], CARDHOLDER, true);

      renderHook(() => useCardHomeData());

      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('does not revalidate persisted data for a user with no card', () => {
      setupSelectors(
        null,
        'success',
        null,
        [],
        [],
        { isCardholder: false, isCardAuthenticated: false },
        false,
      );

      renderHook(() => useCardHomeData());

      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('triggers fetchCardHomeData once the user is authenticated', () => {
      setupSelectors(null, 'idle', null, [], [], {
        isCardholder: false,
        isCardAuthenticated: false,
      });
      const { rerender } = renderHook(() => useCardHomeData());
      expect(mockFetchCardHomeData).not.toHaveBeenCalled();

      setupSelectors(null, 'idle');
      rerender();

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
    });
  });

  describe('isLoading', () => {
    it("is true when status is 'idle'", () => {
      setupSelectors(null, 'idle');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isLoading).toBe(true);
    });

    it('is false when logged out and status is idle', () => {
      setupSelectors(null, 'idle', null, [], [], {
        isCardholder: true,
        isCardAuthenticated: false,
      });
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isLoading).toBe(false);
    });

    it("is true when status is 'loading'", () => {
      setupSelectors(null, 'loading');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isLoading).toBe(true);
    });

    it("is false when status is 'loading' with cached data", () => {
      setupSelectors({ primaryFundingAsset: null }, 'loading');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isLoading).toBe(false);
    });

    it("is false when status is 'success'", () => {
      setupSelectors({ primaryFundingAsset: null }, 'success');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isLoading).toBe(false);
    });

    it("is false when status is 'error'", () => {
      setupSelectors(null, 'error');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('isError', () => {
    it("is true when status is 'error'", () => {
      setupSelectors(null, 'error');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isError).toBe(true);
    });

    it("is false when status is 'error' with cached data", () => {
      setupSelectors({ primaryFundingAsset: null }, 'error');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isError).toBe(false);
    });

    it("is false when status is 'success'", () => {
      setupSelectors({ primaryFundingAsset: null }, 'success');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isError).toBe(false);
    });

    it("is false when status is 'idle'", () => {
      setupSelectors(null, 'idle');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isError).toBe(false);
    });
  });

  describe('isRefreshing', () => {
    it("is true when status is 'loading' with cached data", () => {
      setupSelectors({ primaryFundingAsset: null }, 'loading');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isRefreshing).toBe(true);
    });

    it("is false when status is 'loading' without cached data", () => {
      setupSelectors(null, 'loading');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.isRefreshing).toBe(false);
    });
  });

  describe('data', () => {
    it('reflects the value from selectCardHomeData', () => {
      const mockData = {
        primaryFundingAsset: null,
        fundingAssets: [],
        card: null,
      };
      setupSelectors(mockData, 'success');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.data).toStrictEqual(mockData);
    });

    it('is null when no data is loaded', () => {
      setupSelectors(null, 'idle');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.data).toBeNull();
    });
  });

  describe('refetch', () => {
    it('calls Engine.context.CardController.fetchCardHomeData with force', () => {
      setupSelectors(null, 'success');
      const { result } = renderHook(() => useCardHomeData());

      result.current.refetch();

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
      expect(mockFetchCardHomeData).toHaveBeenCalledWith({ force: true });
    });
  });

  describe('primaryToken', () => {
    it('is null when data is null', () => {
      setupSelectors(null, 'success');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.primaryToken).toBeNull();
    });

    it('is null when primaryFundingAsset is null', () => {
      setupSelectors({ primaryFundingAsset: null }, 'success');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.primaryToken).toBeNull();
    });

    it('returns enriched token when primaryFundingAsset exists and balance map has a match', () => {
      setupSelectors(
        {
          primaryFundingAsset: mockAsset,
          availableFundingAssets: [],
          fundingAssets: [],
        },
        'success',
        mockFundingToken,
        [],
        [],
      );
      mockGetAssetBalanceKey.mockReturnValue('mock-key');
      mockUseAssetBalances.mockReturnValue(
        new Map([['mock-key', mockBalanceEntry]]),
      );

      const { result } = renderHook(() => useCardHomeData());

      expect(result.current.primaryToken).toEqual({
        ...mockFundingToken,
        balanceFiat: '$500.00',
        balanceFormatted: '500 USDC',
        rawFiatNumber: 500,
        rawTokenBalance: 500,
      });
    });

    it('returns enriched token with undefined balance fields when map has no match', () => {
      setupSelectors(
        {
          primaryFundingAsset: mockAsset,
          availableFundingAssets: [],
          fundingAssets: [],
        },
        'success',
        mockFundingToken,
        [],
        [],
      );
      mockUseAssetBalances.mockReturnValue(new Map());

      const { result } = renderHook(() => useCardHomeData());

      expect(result.current.primaryToken).toEqual({
        ...mockFundingToken,
        balanceFiat: undefined,
        balanceFormatted: undefined,
        rawFiatNumber: undefined,
        rawTokenBalance: undefined,
      });
    });
  });

  describe('availableTokens', () => {
    it('is an empty array when availableFundingAssets is absent', () => {
      setupSelectors({ primaryFundingAsset: null }, 'success');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.availableTokens).toEqual([]);
    });

    it('converts each supported token and merges balance data', () => {
      setupSelectors(
        {
          primaryFundingAsset: null,
          availableFundingAssets: [mockAsset],
          fundingAssets: [],
        },
        'success',
        null,
        [mockFundingToken],
        [],
      );
      mockGetAssetBalanceKey.mockReturnValue('mock-key');
      mockUseAssetBalances.mockReturnValue(
        new Map([['mock-key', mockBalanceEntry]]),
      );

      const { result } = renderHook(() => useCardHomeData());

      expect(result.current.availableTokens).toHaveLength(1);
      expect(result.current.availableTokens[0]).toEqual({
        ...mockFundingToken,
        balanceFiat: '$500.00',
        balanceFormatted: '500 USDC',
        rawFiatNumber: 500,
        rawTokenBalance: 500,
      });
    });
  });

  describe('fundingTokens', () => {
    it('is an empty array when fundingAssets is absent', () => {
      setupSelectors({ primaryFundingAsset: null }, 'success');
      const { result } = renderHook(() => useCardHomeData());
      expect(result.current.fundingTokens).toEqual([]);
    });

    it('converts each funding token and merges balance data', () => {
      setupSelectors(
        {
          primaryFundingAsset: null,
          availableFundingAssets: [],
          fundingAssets: [mockAsset],
        },
        'success',
        null,
        [],
        [mockFundingToken],
      );
      mockGetAssetBalanceKey.mockReturnValue('mock-key');
      mockUseAssetBalances.mockReturnValue(
        new Map([['mock-key', mockBalanceEntry]]),
      );

      const { result } = renderHook(() => useCardHomeData());

      expect(result.current.fundingTokens).toHaveLength(1);
      expect(result.current.fundingTokens[0]).toEqual({
        ...mockFundingToken,
        balanceFiat: '$500.00',
        balanceFormatted: '500 USDC',
        rawFiatNumber: 500,
        rawTokenBalance: 500,
      });
    });
  });

  describe('balanceMap', () => {
    it('returns the map from useAssetBalances', () => {
      const mockMap = new Map([['key', mockBalanceEntry]]);
      setupSelectors({ primaryFundingAsset: null }, 'success');
      mockUseAssetBalances.mockReturnValue(mockMap);

      const { result } = renderHook(() => useCardHomeData());

      expect(result.current.balanceMap).toBe(mockMap);
    });
  });

  describe('money flow refresh', () => {
    const moneyToken: CardFundingToken = {
      ...mockFundingToken,
      isMoneyAccountEntry: true,
    };

    const flow = (
      offsetMs: number,
      address = '0xWalletAddr',
    ): PersistedLocalMoneyFlow => ({
      address,
      confirmedAt: cardMoneySyncSessionStartedAt + offsetMs,
    });

    const renderWithFlow = (
      lastLocalMoneyFlow: PersistedLocalMoneyFlow | number | null,
      primaryToken: CardFundingToken | null = moneyToken,
      ownership: CardOwnership = CARDHOLDER,
    ): RenderHookResult<unknown, ReturnType<typeof useCardHomeData>> => {
      setupSelectors(
        { primaryFundingAsset: null },
        'success',
        primaryToken,
        [],
        [],
        ownership,
        true,
        lastLocalMoneyFlow,
      );
      return renderHook(() => useCardHomeData());
    };

    it('forces one card refresh when a Money flow confirms for the funding account', () => {
      renderWithFlow(flow(1_000));

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
      expect(mockFetchCardHomeData).toHaveBeenCalledWith({ force: true });
    });

    it('does not refresh again for the same confirmation, including a surface mounted later', () => {
      renderWithFlow(flow(1_000));
      renderWithFlow(flow(1_000));

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
    });

    it('refreshes again when a newer Money flow confirms', () => {
      const { rerender } = renderWithFlow(flow(1_000));

      setupSelectors(
        { primaryFundingAsset: null },
        'success',
        moneyToken,
        [],
        [],
        CARDHOLDER,
        true,
        flow(2_000),
      );
      rerender();

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(2);
    });

    it('does not refresh for an older confirmation', () => {
      const { rerender } = renderWithFlow(flow(2_000));

      setupSelectors(
        { primaryFundingAsset: null },
        'success',
        moneyToken,
        [],
        [],
        CARDHOLDER,
        true,
        flow(1_000),
      );
      rerender();

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(1);
    });

    it('does not refresh when the flow belongs to another account', () => {
      renderWithFlow(flow(1_000, '0xSomeoneElse'));

      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('does not refresh when the card session is logged out', () => {
      renderWithFlow(flow(1_000), moneyToken, {
        isCardholder: true,
        isCardAuthenticated: false,
      });

      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('does not refresh when the primary token is not a Money entry', () => {
      renderWithFlow(flow(1_000), mockFundingToken);

      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('does not refresh for a legacy bare timestamp', () => {
      renderWithFlow(1_000);

      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('does not force a refresh for a Money flow confirmed before this process', () => {
      renderWithFlow(flow(-60_000));

      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
    });

    it('retries a failed refresh and only skips it once one succeeds', async () => {
      mockFetchCardHomeData
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce(undefined);

      renderWithFlow(flow(1_000));

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(2);
      expect(mockFetchCardHomeData).toHaveBeenNthCalledWith(1, { force: true });
      expect(mockFetchCardHomeData).toHaveBeenNthCalledWith(2, { force: true });

      renderWithFlow(flow(1_000));

      expect(mockFetchCardHomeData).toHaveBeenCalledTimes(2);
    });
  });
});
