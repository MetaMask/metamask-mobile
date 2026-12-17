import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import { strings } from '../../../../../locales/i18n';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import type { RootState } from '../../../../reducers';
import configureStore from '../../../../util/test/configureStore';
import { useResumeMembership } from './useResumeMembership';

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      SubscriptionController: {
        unCancelSubscription: jest.fn(),
      },
    },
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

const mockUnCancelSubscription = Engine.context.SubscriptionController
  .unCancelSubscription as jest.Mock;

// Date.now is stubbed to 123 in test setup. Resume compares new Date().
const futurePeriodEnd = new Date(
  new Date().getTime() + 24 * 60 * 60 * 1000,
).toISOString();

const subscription: Subscription = {
  id: 'money-account-plus-subscription',
  products: [
    {
      name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      currency: 'usd',
      unitAmount: 9900,
      unitDecimals: 2,
    },
  ],
  currentPeriodStart: '2026-07-20T00:00:00.000Z',
  currentPeriodEnd: futurePeriodEnd,
  status: SUBSCRIPTION_STATUSES.active,
  interval: RECURRING_INTERVALS.year,
  paymentMethod: {
    type: PAYMENT_TYPES.byCrypto,
    crypto: {
      payerAddress: '0x1111111111111111111111111111111111111111',
      chainId: '0x1',
      tokenSymbol: 'USDC',
    },
  },
  cancelType: CANCEL_TYPES.ALLOWED_AT_PERIOD_END,
  isEligibleForSupport: true,
};

const createStoreState = (
  membershipSubscription: Subscription = subscription,
) =>
  ({
    engine: {
      backgroundState: {
        SubscriptionController: {
          subscriptions: [membershipSubscription],
          trialedProducts: [],
        },
      },
    },
  }) as unknown as RootState;

const renderResumeHook = (
  membershipSubscription: Subscription = subscription,
) =>
  renderHook(() => useResumeMembership(), {
    wrapper: ({ children }) => (
      <Provider
        store={configureStore(createStoreState(membershipSubscription))}
      >
        {children}
      </Provider>
    ),
  });

describe('useResumeMembership', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUnCancelSubscription.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('starts idle with no error and sheet hidden', () => {
    const { result } = renderResumeHook();

    expect(result.current.isResuming).toBe(false);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.isResumedSheetVisible).toBe(false);
  });

  it('uncancels the pending subscription and shows the resumed sheet', async () => {
    const pendingCancellation: Subscription = {
      ...subscription,
      cancelAtPeriodEnd: true,
    };
    const { result } = renderResumeHook(pendingCancellation);

    await act(async () => {
      await result.current.resumeMembership();
    });

    expect(mockUnCancelSubscription).toHaveBeenCalledWith({
      subscriptionId: pendingCancellation.id,
    });
    expect(result.current.isResuming).toBe(false);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.isResumedSheetVisible).toBe(true);
  });

  it('hides the resumed sheet when dismissed', async () => {
    const { result } = renderResumeHook({
      ...subscription,
      cancelAtPeriodEnd: true,
    });
    await act(async () => {
      await result.current.resumeMembership();
    });

    act(() => {
      result.current.dismissResumedSheet();
    });

    expect(result.current.isResumedSheetVisible).toBe(false);
  });

  it('does not uncancel when the membership cannot be resumed', async () => {
    const { result } = renderResumeHook();

    await act(async () => {
      await result.current.resumeMembership();
    });

    expect(mockUnCancelSubscription).not.toHaveBeenCalled();
    expect(result.current.isResuming).toBe(false);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.isResumedSheetVisible).toBe(false);
  });

  it('does not uncancel after the period end has passed', async () => {
    const expiredCancellation: Subscription = {
      ...subscription,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2020-01-01T00:00:00.000Z',
    };
    const { result } = renderResumeHook(expiredCancellation);

    await act(async () => {
      await result.current.resumeMembership();
    });

    expect(mockUnCancelSubscription).not.toHaveBeenCalled();
    expect(result.current.isResuming).toBe(false);
  });

  it('ignores a second press while resume is in flight', async () => {
    let resolveResume: (() => void) | undefined;
    mockUnCancelSubscription.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveResume = resolve;
      }),
    );
    const pendingCancellation: Subscription = {
      ...subscription,
      cancelAtPeriodEnd: true,
    };
    const { result } = renderResumeHook(pendingCancellation);

    await act(async () => {
      const firstResume = result.current.resumeMembership();
      const secondResume = result.current.resumeMembership();
      resolveResume?.();
      await firstResume;
      await secondResume;
    });

    expect(mockUnCancelSubscription).toHaveBeenCalledTimes(1);
  });

  it('exposes the resume error when uncancel fails', async () => {
    const startError = new Error('request failed');
    mockUnCancelSubscription.mockRejectedValueOnce(startError);
    const pendingCancellation: Subscription = {
      ...subscription,
      cancelAtPeriodEnd: true,
    };
    const { result } = renderResumeHook(pendingCancellation);

    await act(async () => {
      await result.current.resumeMembership();
    });

    await waitFor(() =>
      expect(result.current.errorMessage).toBe(
        strings('pro_hub.membership.resume_failed'),
      ),
    );
    expect(Logger.error).toHaveBeenCalledWith(
      startError,
      expect.objectContaining({
        tags: {
          feature: 'money_account_plus',
          operation: 'uncancel_subscription',
        },
      }),
    );
    expect(result.current.isResuming).toBe(false);
    expect(result.current.isResumedSheetVisible).toBe(false);
  });

  it('clears the resume error after a later uncancel resolves', async () => {
    mockUnCancelSubscription
      .mockRejectedValueOnce(new Error('request failed'))
      .mockResolvedValueOnce(undefined);
    const pendingCancellation: Subscription = {
      ...subscription,
      cancelAtPeriodEnd: true,
    };
    const { result } = renderResumeHook(pendingCancellation);

    await act(async () => {
      await result.current.resumeMembership();
    });

    await waitFor(() =>
      expect(result.current.errorMessage).toBe(
        strings('pro_hub.membership.resume_failed'),
      ),
    );

    await act(async () => {
      await result.current.resumeMembership();
    });

    expect(result.current.errorMessage).toBeNull();
    expect(mockUnCancelSubscription).toHaveBeenCalledTimes(2);
  });

  it('announces when resume is in progress', () => {
    const announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    mockUnCancelSubscription.mockReturnValueOnce(
      new Promise<void>(() => undefined),
    );
    const { result } = renderResumeHook({
      ...subscription,
      cancelAtPeriodEnd: true,
    });

    act(() => {
      void result.current.resumeMembership();
    });

    expect(announceSpy).toHaveBeenCalledWith(
      strings('pro_hub.membership.resume_in_progress'),
    );
  });

  it('announces when resume fails', async () => {
    const announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    mockUnCancelSubscription.mockRejectedValueOnce(new Error('request failed'));
    const { result } = renderResumeHook({
      ...subscription,
      cancelAtPeriodEnd: true,
    });

    await act(async () => {
      await result.current.resumeMembership();
    });

    expect(announceSpy).toHaveBeenCalledWith(
      strings('pro_hub.membership.resume_failed'),
    );
  });
});
