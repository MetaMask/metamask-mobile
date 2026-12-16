import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import configureStore from '../../../../util/test/configureStore';
import { updateBgState } from '../../../../core/redux/slices/engine';
import Engine from '../../../../core/Engine';
import type { CardEarningsSummaryDto } from '../../../../core/Engine/controllers/rewards-money-controller/types';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import {
  CARD_EARNINGS_SUMMARY_QUERY_KEY,
  useProHubCardEarnings,
} from './useProHubCardEarnings';

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    state: {},
    controllerMessenger: {
      call: jest.fn(),
    },
  },
}));

jest.mock('../../../../selectors/identity', () => ({
  ...jest.requireActual('../../../../selectors/identity'),
  selectIsSignedIn: jest.fn(),
}));

jest.mock('../../../../selectors/keyringController', () => ({
  ...jest.requireActual('../../../../selectors/keyringController'),
  selectIsUnlocked: jest.fn(),
}));

const mockMessengerCall = jest.mocked(Engine.controllerMessenger.call);
const mockSelectIsSignedIn = jest.mocked(selectIsSignedIn);
const mockSelectIsUnlocked = jest.mocked(selectIsUnlocked);

const createSummary = (lifetimeTotal: string): CardEarningsSummaryDto => ({
  lifetime_total: lifetimeTotal,
  claimable: lifetimeTotal,
  held: '0',
  blocked: '0',
  voided: '0',
  pending: '0',
  claimed: '0',
  minimum_musd_base_units: '10000',
  blocking_reason: null,
  pairing_pending: false,
});

const createTestHarness = (
  queryClient: QueryClient,
): {
  store: ReturnType<typeof configureStore>;
  wrapper: ({ children }: { children: React.ReactNode }) => React.JSX.Element;
} => {
  const store = configureStore({});
  const wrapper = ({
    children,
  }: {
    children: React.ReactNode;
  }): React.JSX.Element => (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </Provider>
  );
  return { store, wrapper };
};

describe('useProHubCardEarnings', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    mockSelectIsSignedIn.mockReturnValue(true);
    mockSelectIsUnlocked.mockReturnValue(true);
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('formats lifetime_total from the card summary endpoint', async () => {
    mockMessengerCall.mockResolvedValue(createSummary('12500000'));
    const { wrapper } = createTestHarness(queryClient);

    const { result } = renderHook(() => useProHubCardEarnings(), { wrapper });

    await waitFor(() => {
      expect(result.current).toEqual({ amount: '$12.50', isLoading: false });
    });
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'RewardsMoneyController:getCardEarningsSummary',
    );
  });

  it('returns the placeholder when the request fails', async () => {
    mockMessengerCall.mockRejectedValue(new Error('network error'));
    const { wrapper } = createTestHarness(queryClient);

    const { result } = renderHook(() => useProHubCardEarnings(), { wrapper });

    await waitFor(() => {
      expect(result.current).toEqual({ amount: '—', isLoading: false });
    });
  });

  it('returns the placeholder when lifetime_total cannot be formatted', async () => {
    mockMessengerCall.mockResolvedValue(createSummary(''));
    const { wrapper } = createTestHarness(queryClient);

    const { result } = renderHook(() => useProHubCardEarnings(), { wrapper });

    await waitFor(() => {
      expect(result.current).toEqual({ amount: '—', isLoading: false });
    });
  });

  it('does not fetch when signed out', () => {
    mockSelectIsSignedIn.mockReturnValue(false);
    const { wrapper } = createTestHarness(queryClient);

    const { result } = renderHook(() => useProHubCardEarnings(), { wrapper });

    expect(result.current).toEqual({ amount: '$0.00', isLoading: false });
    expect(mockMessengerCall).not.toHaveBeenCalled();
  });

  it('removes cached data on lock', async () => {
    mockMessengerCall.mockResolvedValue(createSummary('41750000'));
    const { store, wrapper } = createTestHarness(queryClient);

    const { result } = renderHook(() => useProHubCardEarnings(), { wrapper });

    await waitFor(() => {
      expect(result.current.amount).toBe('$41.75');
    });
    expect(
      queryClient.getQueryData(CARD_EARNINGS_SUMMARY_QUERY_KEY),
    ).toBeDefined();

    mockSelectIsUnlocked.mockReturnValue(false);
    act(() => {
      store.dispatch(updateBgState({ key: 'KeyringController' }));
    });

    await waitFor(() => {
      expect(
        queryClient.getQueryData(CARD_EARNINGS_SUMMARY_QUERY_KEY),
      ).toBeUndefined();
    });
    expect(result.current.amount).toBe('$0.00');
    expect(mockMessengerCall).toHaveBeenCalledTimes(1);
  });
});
