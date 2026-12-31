import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { clearMoneyAccountPlusTrialEligibilityCache } from '../../../hooks/moneyAccountPlusTrialEligibility';
import {
  useWithdrawMembership,
  WITHDRAW_RESULTS,
} from './useWithdrawMembership';

const mockCancelSubscription = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      SubscriptionController: {
        cancelSubscription: (...args: unknown[]) =>
          mockCancelSubscription(...args),
      },
    },
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../../../hooks/moneyAccountPlusTrialEligibility', () => ({
  clearMoneyAccountPlusTrialEligibilityCache: jest.fn(),
}));

const apiError = (code: string) =>
  new Error('Failed to make request', {
    cause: new Error(`error: x, statusCode: 400, errorCode: ${code}`),
  });

const setup = () => {
  const queryClient = new QueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useWithdrawMembership(), { wrapper });
  return { ...hook, invalidate };
};

const args = {
  subscriptionId: 'sub-1',
  expectedRefundAmount: 4999,
  cancellationReason: 'changed_mind' as const,
};

describe('useWithdrawMembership', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCancelSubscription.mockResolvedValue(undefined);
  });

  it('requests a refund and never sets cancelAtPeriodEnd', async () => {
    const { result } = setup();

    let outcome;
    await act(async () => {
      outcome = await result.current.withdraw(args);
    });

    expect(outcome).toEqual({ result: WITHDRAW_RESULTS.SUCCESS });
    expect(mockCancelSubscription).toHaveBeenCalledWith({
      subscriptionId: 'sub-1',
      requestRefund: true,
      expectedRefundAmount: 4999,
      cancellationReason: 'changed_mind',
    });
    expect(clearMoneyAccountPlusTrialEligibilityCache).toHaveBeenCalled();
  });

  it('omits the reason when none is given', async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.withdraw({
        subscriptionId: 'sub-1',
        expectedRefundAmount: 4999,
      });
    });

    expect(mockCancelSubscription).toHaveBeenCalledWith({
      subscriptionId: 'sub-1',
      requestRefund: true,
      expectedRefundAmount: 4999,
    });
  });

  it('returns amount_changed on E706 and refreshes the preview', async () => {
    mockCancelSubscription.mockRejectedValue(apiError('E706'));
    const { result, invalidate } = setup();

    let outcome;
    await act(async () => {
      outcome = await result.current.withdraw(args);
    });

    expect(outcome).toEqual({
      result: WITHDRAW_RESULTS.AMOUNT_CHANGED,
      errorCode: 'E706',
    });
    expect(invalidate).toHaveBeenCalled();
  });

  it.each(['E700', 'E702', 'E703', 'E704'])(
    'returns not_eligible on %s',
    async (code) => {
      mockCancelSubscription.mockRejectedValue(apiError(code));
      const { result, invalidate } = setup();

      let outcome;
      await act(async () => {
        outcome = await result.current.withdraw(args);
      });

      expect(outcome).toEqual({
        result: WITHDRAW_RESULTS.NOT_ELIGIBLE,
        errorCode: code,
      });
      expect(invalidate).toHaveBeenCalled();
    },
  );

  it('returns failed for any other error', async () => {
    mockCancelSubscription.mockRejectedValue(new Error('network down'));
    const { result } = setup();

    let outcome;
    await act(async () => {
      outcome = await result.current.withdraw(args);
    });

    expect(outcome).toEqual({
      result: WITHDRAW_RESULTS.FAILED,
      errorCode: undefined,
    });
  });

  it('ignores a second call while a request runs', async () => {
    let resolveRequest: () => void = () => undefined;
    mockCancelSubscription.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveRequest = resolve;
      }),
    );
    const { result } = setup();

    let first: Promise<unknown> = Promise.resolve();
    let secondOutcome;
    await act(async () => {
      first = result.current.withdraw(args);
      secondOutcome = await result.current.withdraw(args);
    });
    await act(async () => {
      resolveRequest();
      await first;
    });

    expect(secondOutcome).toEqual({ result: WITHDRAW_RESULTS.BUSY });
    expect(mockCancelSubscription).toHaveBeenCalledTimes(1);
  });
});
