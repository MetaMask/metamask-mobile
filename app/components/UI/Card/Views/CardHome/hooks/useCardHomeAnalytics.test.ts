import { renderHook } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import { useAnalytics } from '../../../../../hooks/useAnalytics/useAnalytics';
import { useCardHomeAnalytics } from './useCardHomeAnalytics';
import type { CardHomeData } from '../../../../../../core/Engine/controllers/card-controller/provider-types';
import {
  selectCardActiveProviderId,
  selectCardHomeDataError,
  selectIsCardAuthenticated,
} from '../../../../../../selectors/cardController';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: jest.fn(),
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;
const mockUseAnalytics = useAnalytics as jest.MockedFunction<
  typeof useAnalytics
>;

const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn();

const mockData: CardHomeData = {
  primaryFundingAsset: {
    address: '0xtoken',
    name: 'USD Coin',
    symbol: 'USDC',
    decimals: 6,
    walletAddress: '0xwallet',
    chainId: 'eip155:59144' as `eip155:${number}`,
    spendableBalance: '100',
    spendingCap: '100',
    priority: 1,
    status: 'active' as never,
  },
  fundingAssets: [],
  availableFundingAssets: [],
  card: null,
  account: null,
  walletProvisioning: null,
  alerts: [],
  actions: [],
  delegationSettings: null,
};

function setupHook(
  params: Partial<Parameters<typeof useCardHomeAnalytics>[0]> & {
    isAuthenticated?: boolean;
    activeProviderId?: string | null;
    cardHomeDataError?: {
      reason: string;
      code: string | null;
      statusCode: number | null;
      at: number;
    } | null;
  } = {},
) {
  const {
    isAuthenticated = true,
    activeProviderId = 'baanx',
    cardHomeDataError = null,
    ...hookParams
  } = params;
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectIsCardAuthenticated) {
      return isAuthenticated;
    }
    if (selector === selectCardActiveProviderId) {
      return activeProviderId;
    }
    if (selector === selectCardHomeDataError) {
      return cardHomeDataError;
    }
    return undefined;
  });
  mockCreateEventBuilder.mockReturnValue({
    addProperties: jest.fn().mockReturnThis(),
    build: jest.fn().mockReturnValue({}),
  });
  mockUseAnalytics.mockReturnValue({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  } as never);

  const mergedData = hookParams.data ?? mockData;
  const hasSetupActions =
    hookParams.hasSetupActions ??
    (mergedData?.actions ?? []).some((a) => a.type === 'enable_card');

  return renderHook(() =>
    useCardHomeAnalytics({
      data: mergedData,
      isLoading: false,
      isError: false,
      hasSetupActions,
      balanceFormatted: '$10.00',
      rawTokenBalance: 10,
      rawFiatNumber: 10,
      ...hookParams,
    }),
  );
}

describe('useCardHomeAnalytics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not track while isLoading is true', () => {
    setupHook({ isLoading: true });
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('does not track while activeProviderId is null', () => {
    setupHook({ activeProviderId: null });
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('tracks once provider resolves after a null provider render', () => {
    let activeProviderId: string | null = null;
    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectIsCardAuthenticated) {
        return true;
      }
      if (selector === selectCardActiveProviderId) {
        return activeProviderId;
      }
      return undefined;
    });
    mockCreateEventBuilder.mockReturnValue({
      addProperties: jest.fn().mockReturnThis(),
      build: jest.fn().mockReturnValue({}),
    });
    mockUseAnalytics.mockReturnValue({
      trackEvent: mockTrackEvent,
      createEventBuilder: mockCreateEventBuilder,
    } as never);

    const { rerender } = renderHook(() =>
      useCardHomeAnalytics({
        data: mockData,
        isLoading: false,
        isError: false,
        hasSetupActions: false,
        balanceFormatted: '$10.00',
        rawTokenBalance: 10,
        rawFiatNumber: 10,
      }),
    );

    expect(mockTrackEvent).not.toHaveBeenCalled();

    activeProviderId = 'baanx';
    rerender();

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'baanx' }),
    );
  });

  it('tracks once when data is loaded and balance is available', () => {
    setupHook();
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
  });

  it('does not track twice on re-render (hasTrackedView guard)', () => {
    const { rerender } = setupHook();
    rerender();
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
  });

  it('tracks a later card-home state without repeating a balance refresh', () => {
    const view = {
      alerts: [] as CardHomeData['alerts'],
      balanceFormatted: '$10.00',
      rawTokenBalance: 10,
    };
    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectIsCardAuthenticated) return true;
      if (selector === selectCardActiveProviderId) return 'immersve';
      if (selector === selectCardHomeDataError) return null;
      return undefined;
    });
    mockCreateEventBuilder.mockImplementation(() => ({
      addProperties: jest.fn().mockReturnThis(),
      build: jest.fn().mockReturnValue({}),
    }));
    mockUseAnalytics.mockReturnValue({
      trackEvent: mockTrackEvent,
      createEventBuilder: mockCreateEventBuilder,
    } as never);

    const { rerender } = renderHook(() =>
      useCardHomeAnalytics({
        data: { ...mockData, alerts: view.alerts },
        isLoading: false,
        isError: false,
        hasSetupActions: false,
        balanceFormatted: view.balanceFormatted,
        rawTokenBalance: view.rawTokenBalance,
        rawFiatNumber: 10,
      }),
    );

    view.alerts = [{ type: 'card_provisioning', dismissable: false }];
    rerender();
    view.balanceFormatted = '$11.00';
    view.rawTokenBalance = 11;
    rerender();

    expect(mockTrackEvent).toHaveBeenCalledTimes(2);
    const states = mockCreateEventBuilder.mock.results.map((result) => {
      const builder = result.value as { addProperties: jest.Mock };
      return builder.addProperties.mock.calls[0][0].state;
    });
    expect(states).toEqual(['VERIFIED', 'PROVISIONING_CARD']);
  });

  it("sets state to 'PENDING' when not authenticated", () => {
    setupHook({ isAuthenticated: false });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'PENDING' }),
    );
  });

  it("sets state to 'PENDING' when authenticated and kyc_pending alert exists", () => {
    setupHook({
      data: {
        ...mockData,
        alerts: [{ type: 'kyc_pending', dismissable: false }],
      },
    });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'PENDING' }),
    );
  });

  it("sets state to 'PROVISIONING_CARD' when authenticated and card_provisioning alert exists", () => {
    setupHook({
      data: {
        ...mockData,
        alerts: [{ type: 'card_provisioning', dismissable: false }],
      },
    });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'PROVISIONING_CARD' }),
    );
  });

  it("sets state to 'ENABLE_CARD' when authenticated and enable_card action exists", () => {
    setupHook({
      data: {
        ...mockData,
        actions: [{ type: 'enable_card' }],
      },
    });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'ENABLE_CARD' }),
    );
  });

  it("sets state to 'UNFUNDED' when authenticated with zero balance", () => {
    setupHook({ rawTokenBalance: 0 });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'UNFUNDED' }),
    );
  });

  it("sets state to 'UNFUNDED' when authenticated with undefined balance", () => {
    setupHook({ rawTokenBalance: undefined });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'UNFUNDED' }),
    );
  });

  it("sets state to 'VERIFIED' when authenticated with positive balance", () => {
    setupHook({ rawTokenBalance: 10 });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'VERIFIED' }),
    );
  });

  it('converts NaN rawTokenBalance to 0 in the event payload', () => {
    setupHook({ rawTokenBalance: NaN });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ token_raw_balance_priority: 0 }),
    );
  });

  it('converts NaN rawFiatNumber to 0 in the event payload', () => {
    setupHook({ rawFiatNumber: NaN });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({ token_fiat_balance_priority: 0 }),
    );
  });

  it('sets token balance fields to undefined when there is no primaryFundingAsset', () => {
    setupHook({
      data: { ...mockData, primaryFundingAsset: null },
      balanceFormatted: undefined,
      rawTokenBalance: undefined,
      rawFiatNumber: undefined,
    });
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        token_raw_balance_priority: undefined,
        token_fiat_balance_priority: undefined,
      }),
    );
  });

  it('does not track when balanceFormatted is the loading sentinel string', () => {
    // When primaryAsset is present but balance is still loading, isLoaded is false
    setupHook({ balanceFormatted: 'tokenBalanceLoading' });
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('tracks CARD_HOME_ERROR instead of CARD_HOME_VIEWED when isError is true', () => {
    setupHook({
      isError: true,
      data: null,
      cardHomeDataError: {
        reason: 'no_evm_address',
        code: null,
        statusCode: null,
        at: 1,
      },
    });

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.CARD_HOME_ERROR,
    );
    expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
      MetaMetricsEvents.CARD_HOME_VIEWED,
    );
    const builder = mockCreateEventBuilder.mock.results[0].value;
    expect(builder.addProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'baanx',
        error_reason: 'no_evm_address',
      }),
    );
  });

  it('tracks CARD_HOME_ERROR once while the error persists', () => {
    const { rerender } = setupHook({
      isError: true,
      data: null,
      cardHomeDataError: {
        reason: 'network',
        code: null,
        statusCode: null,
        at: 1,
      },
    });
    rerender();

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
  });

  it('tracks CARD_HOME_VIEWED after recovering from an error', () => {
    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectIsCardAuthenticated) {
        return true;
      }
      if (selector === selectCardActiveProviderId) {
        return 'baanx';
      }
      if (selector === selectCardHomeDataError) {
        return null;
      }
      return undefined;
    });
    mockCreateEventBuilder.mockReturnValue({
      addProperties: jest.fn().mockReturnThis(),
      build: jest.fn().mockReturnValue({}),
    });
    mockUseAnalytics.mockReturnValue({
      trackEvent: mockTrackEvent,
      createEventBuilder: mockCreateEventBuilder,
    } as never);

    let isError = true;
    const { rerender } = renderHook(() =>
      useCardHomeAnalytics({
        data: isError ? null : mockData,
        isLoading: false,
        isError,
        hasSetupActions: false,
        balanceFormatted: '$10.00',
        rawTokenBalance: 10,
        rawFiatNumber: 10,
      }),
    );

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.CARD_HOME_ERROR,
    );

    isError = false;
    rerender();

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.CARD_HOME_VIEWED,
    );
    expect(mockTrackEvent).toHaveBeenCalledTimes(2);
  });
});
