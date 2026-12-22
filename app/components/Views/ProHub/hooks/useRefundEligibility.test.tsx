import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Provider } from 'react-redux';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import type { RootState } from '../../../../reducers';
import configureStore from '../../../../util/test/configureStore';
import { useRefundEligibility } from './useRefundEligibility';

const mockGetRefundEligibility = jest.fn();

jest.mock('react-native-device-info', () => ({
  getVersion: () => '7.99.0',
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      SubscriptionController: {
        getRefundEligibility: (...args: unknown[]) =>
          mockGetRefundEligibility(...args),
      },
    },
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const subscription: Subscription = {
  id: 'sub-1',
  products: [
    {
      name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      currency: 'usd',
      unitAmount: 4999,
      unitDecimals: 2,
    },
  ],
  currentPeriodStart: '2027-11-12T00:00:00.000Z',
  currentPeriodEnd: '2028-11-12T00:00:00.000Z',
  status: SUBSCRIPTION_STATUSES.active,
  interval: RECURRING_INTERVALS.year,
  paymentMethod: { type: PAYMENT_TYPES.byCrypto },
  cancelType: CANCEL_TYPES.ALLOWED_IMMEDIATE,
  isEligibleForSupport: true,
};

const eligible = {
  eligible: true,
  reason: null,
  unitAmount: 4999,
  unitDecimals: 2,
  currency: 'usd',
  breakdown: { paidUnitAmount: 4999, deliveryFeeUnitAmount: 0 },
  windowEndsAt: null,
};

const render = ({
  flagEnabled = true,
  subscriptions = [subscription],
}: { flagEnabled?: boolean; subscriptions?: Subscription[] } = {}) => {
  const state = {
    engine: {
      backgroundState: {
        SubscriptionController: { subscriptions, trialedProducts: [] },
        RemoteFeatureFlagController: {
          remoteFeatureFlags: {
            moneyAccountRefund: {
              enabled: flagEnabled,
              minimumVersion: '0.0.0',
            },
          },
        },
      },
    },
  } as unknown as RootState;
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={configureStore(state)}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </Provider>
  );
  return renderHook(() => useRefundEligibility(), { wrapper });
};

describe('useRefundEligibility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetRefundEligibility.mockResolvedValue(eligible);
  });

  it('loads the preview for the Plus subscription', async () => {
    const { result } = render();

    await waitFor(() => expect(result.current.data).toEqual(eligible));
    expect(mockGetRefundEligibility).toHaveBeenCalledWith({
      subscriptionId: 'sub-1',
    });
  });

  it('does not call the API when the flag is off', () => {
    render({ flagEnabled: false });

    expect(mockGetRefundEligibility).not.toHaveBeenCalled();
  });

  it('does not call the API for a canceled subscription', () => {
    render({
      subscriptions: [
        { ...subscription, status: SUBSCRIPTION_STATUSES.canceled },
      ],
    });

    expect(mockGetRefundEligibility).not.toHaveBeenCalled();
  });

  it('does not call the API when the subscription has a refund', () => {
    render({
      subscriptions: [
        {
          ...subscription,
          refund: {
            id: 'sub-1',
            status: 'pending',
            unitAmount: 4999,
            unitDecimals: 2,
            currency: 'usd',
            requestedAt: '2027-11-18T10:00:00.000Z',
            deadline: '2027-12-02T10:00:00.000Z',
          },
        },
      ],
    });

    expect(mockGetRefundEligibility).not.toHaveBeenCalled();
  });

  it('exposes a failed request as an error without data', async () => {
    mockGetRefundEligibility.mockRejectedValue(new Error('boom'));
    const { result } = render();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
