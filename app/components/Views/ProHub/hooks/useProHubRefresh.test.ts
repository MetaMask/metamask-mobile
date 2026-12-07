import { act, renderHook } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import ReactQueryService from '../../../../core/ReactQueryService';
import Logger from '../../../../util/Logger';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../UI/Money/queryKeys';
import { invalidateMoneyAccountBalanceCaches } from '../../../UI/Money/utils/invalidateMoneyAccountBalanceCaches';
import { useProHubRefresh } from './useProHubRefresh';

const MONEY_ACCOUNT_ADDRESS = '0x1234567890abcdef1234567890abcdef12345678';
let mockMoneyAccountAddress: string | undefined;

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: () => mockMoneyAccountAddress,
}));

jest.mock(
  '../../../UI/Money/utils/invalidateMoneyAccountBalanceCaches',
  () => ({
    invalidateMoneyAccountBalanceCaches: jest.fn(),
  }),
);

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
const mockInvalidateBalanceCaches =
  invalidateMoneyAccountBalanceCaches as jest.Mock;

describe('useProHubRefresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMoneyAccountAddress = MONEY_ACCOUNT_ADDRESS;
    mockInvalidateBalanceCaches.mockResolvedValue(undefined);
    mockGetSubscriptions.mockResolvedValue({ subscriptions: [] });
    mockMessengerCall.mockResolvedValue(undefined);
    mockInvalidateQueries.mockResolvedValue(undefined);
  });

  it('starts with refreshing set to false', () => {
    const { result } = renderHook(() => useProHubRefresh());

    expect(result.current.refreshing).toBe(false);
  });

  it('reloads the subscriptions and clears the earnings and APY caches', async () => {
    const { result } = renderHook(() => useProHubRefresh());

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
      refetchType: 'all',
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS],
      refetchType: 'all',
    });
    expect(mockLoggerError).not.toHaveBeenCalled();
    expect(result.current.refreshing).toBe(false);
  });

  it('refreshes the balance of the selected Money account', async () => {
    const { result } = renderHook(() => useProHubRefresh());

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockInvalidateBalanceCaches).toHaveBeenCalledWith(
      MONEY_ACCOUNT_ADDRESS,
    );
  });

  it('uses the new account after the selected Money account changes', async () => {
    const { result, rerender } = renderHook(() => useProHubRefresh());
    mockMoneyAccountAddress = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
    rerender({});

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockInvalidateBalanceCaches).toHaveBeenCalledWith(
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd',
    );
    expect(mockInvalidateBalanceCaches).not.toHaveBeenCalledWith(
      MONEY_ACCOUNT_ADDRESS,
    );
  });

  it('skips the balance when there is no Money account', async () => {
    mockMoneyAccountAddress = undefined;
    const { result } = renderHook(() => useProHubRefresh());

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockInvalidateBalanceCaches).not.toHaveBeenCalled();
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(2);
  });

  it('shows the loading state until the refresh ends', async () => {
    let resolveSubscriptions: () => void = () => undefined;
    mockGetSubscriptions.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveSubscriptions = resolve;
      }),
    );
    const { result } = renderHook(() => useProHubRefresh());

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
    const { result } = renderHook(() => useProHubRefresh());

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
    const { result } = renderHook(() => useProHubRefresh());

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(2);
    expect(result.current.refreshing).toBe(false);
  });

  it('logs a failed cache refresh and still reloads the subscriptions', async () => {
    mockMessengerCall.mockRejectedValue(new Error('invalidate failed'));
    const { result } = renderHook(() => useProHubRefresh());

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockGetSubscriptions).toHaveBeenCalledTimes(1);
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(result.current.refreshing).toBe(false);
  });

  it('clears the screen cache even when the service cache fails', async () => {
    mockMessengerCall.mockRejectedValue(new Error('invalidate failed'));
    const { result } = renderHook(() => useProHubRefresh());

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST],
      refetchType: 'all',
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS],
      refetchType: 'all',
    });
  });

  it('still refreshes the earnings when the balance refresh fails', async () => {
    mockInvalidateBalanceCaches.mockRejectedValue(new Error('balance failed'));
    const { result } = renderHook(() => useProHubRefresh());

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(mockInvalidateQueries).toHaveBeenCalledTimes(2);
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
  });
});
