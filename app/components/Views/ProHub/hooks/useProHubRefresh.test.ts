import { act, renderHook } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import ReactQueryService from '../../../../core/ReactQueryService';
import Logger from '../../../../util/Logger';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../UI/Money/queryKeys';
import { CARD_EARNINGS_SUMMARY_QUERY_KEY } from './useProHubCardEarnings';
import { useProHubRefresh } from './useProHubRefresh';

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      SubscriptionController: {
        getSubscriptions: jest.fn(),
      },
    },
    controllerMessenger: {
      call: jest.fn(),
    },
  },
}));

jest.mock('../../../../core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    queryClient: {
      invalidateQueries: jest.fn(),
    },
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

const mockGetSubscriptions = Engine.context.SubscriptionController
  .getSubscriptions as jest.Mock;
const mockMessengerCall = Engine.controllerMessenger.call as jest.Mock;
const mockInvalidateQueries = ReactQueryService.queryClient
  .invalidateQueries as jest.Mock;
const mockLoggerError = Logger.error as jest.Mock;
const mockRefetchBalance = jest.fn();

describe('useProHubRefresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRefetchBalance.mockResolvedValue(undefined);
    mockGetSubscriptions.mockResolvedValue({ subscriptions: [] });
    mockMessengerCall.mockResolvedValue(undefined);
    mockInvalidateQueries.mockResolvedValue(undefined);
  });

  it('starts with refreshing set to false', () => {
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    expect(result.current.refreshing).toBe(false);
  });

  it('reloads the subscriptions and clears the earnings and APY caches', async () => {
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockGetSubscriptions).toHaveBeenCalledTimes(1);
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MoneyAccountApiDataService:invalidateQueries',
      { queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST] },
    );
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MoneyAccountApiDataService:invalidateQueries',
      { queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS] },
    );
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST],
      refetchType: 'active',
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS],
      refetchType: 'active',
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: CARD_EARNINGS_SUMMARY_QUERY_KEY,
      refetchType: 'active',
    });
    expect(mockLoggerError).not.toHaveBeenCalled();
    expect(result.current.refreshing).toBe(false);
  });

  it('reloads the balance with the balance hook', async () => {
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockRefetchBalance).toHaveBeenCalledTimes(1);
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(3);
  });

  it('shows the loading state until the refresh ends', async () => {
    let resolveSubscriptions: () => void = () => undefined;
    mockGetSubscriptions.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveSubscriptions = resolve;
      }),
    );
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    let refreshPromise: Promise<void> = Promise.resolve();
    act(() => {
      refreshPromise = result.current.onRefresh();
    });

    expect(result.current.refreshing).toBe(true);

    await act(async () => {
      resolveSubscriptions();
      await refreshPromise;
    });

    expect(result.current.refreshing).toBe(false);
  });

  it('ignores a second refresh while one runs', async () => {
    let resolveSubscriptions: () => void = () => undefined;
    mockGetSubscriptions.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveSubscriptions = resolve;
      }),
    );
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    let firstRefresh: Promise<void> = Promise.resolve();
    act(() => {
      firstRefresh = result.current.onRefresh();
    });
    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockGetSubscriptions).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSubscriptions();
      await firstRefresh;
    });
  });

  it('logs a failed subscription reload and still clears the caches', async () => {
    mockGetSubscriptions.mockRejectedValue(new Error('network down'));
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(3);
    expect(result.current.refreshing).toBe(false);
  });

  it('logs a failed cache refresh and still reloads the subscriptions', async () => {
    mockMessengerCall.mockRejectedValue(new Error('invalidate failed'));
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockGetSubscriptions).toHaveBeenCalledTimes(1);
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(result.current.refreshing).toBe(false);
  });

  it('clears the screen cache even when the service cache fails', async () => {
    mockMessengerCall.mockRejectedValue(new Error('invalidate failed'));
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST],
      refetchType: 'active',
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS],
      refetchType: 'active',
    });
  });

  it('still refreshes the earnings when the balance refresh fails', async () => {
    mockRefetchBalance.mockRejectedValue(new Error('balance failed'));
    const { result } = renderHook(() => useProHubRefresh(mockRefetchBalance));

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockInvalidateQueries).toHaveBeenCalledTimes(3);
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
  });
});
