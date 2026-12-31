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
  REFUND_STATUSES,
  type Subscription,
  type SubscriptionRefund,
} from '@metamask/subscription-controller';
import type { RootState } from '../../../../reducers';
import configureStore from '../../../../util/test/configureStore';
import { useSubscriptionRefund } from './useSubscriptionRefund';

const mockGetSubscriptionRefund = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      SubscriptionController: {
        getSubscriptionRefund: (...args: unknown[]) =>
          mockGetSubscriptionRefund(...args),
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

const refund: SubscriptionRefund = {
  id: 'sub-1',
  status: REFUND_STATUSES.PENDING,
  unitAmount: 4999,
  unitDecimals: 2,
  currency: 'usd',
  requestedAt: '2027-11-18T10:00:00.000Z',
  statusUpdatedAt: '2027-11-18T10:00:00.000Z',
  deadline: '2027-12-02T10:00:00.000Z',
  confirmationFileUrl: null,
};

const render = ({
  subscriptions = [subscription],
  lastSubscription,
}: {
  subscriptions?: Subscription[];
  lastSubscription?: Subscription;
} = {}) => {
  const state = {
    engine: {
      backgroundState: {
        SubscriptionController: {
          subscriptions,
          lastSubscription,
          trialedProducts: [],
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
  return renderHook(() => useSubscriptionRefund(), { wrapper });
};

describe('useSubscriptionRefund', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSubscriptionRefund.mockResolvedValue(refund);
  });

  it('does not call the API when no refund was requested', () => {
    render();

    expect(mockGetSubscriptionRefund).not.toHaveBeenCalled();
  });

  it('fetches the refund of the last subscription after a withdrawal', async () => {
    const { result } = render({
      subscriptions: [],
      lastSubscription: {
        ...subscription,
        status: SUBSCRIPTION_STATUSES.canceled,
        refundRequestedAt: '2027-11-18T10:00:00.000Z',
      },
    });

    await waitFor(() => expect(result.current.data).toEqual(refund));
    expect(mockGetSubscriptionRefund).toHaveBeenCalledWith({
      subscriptionId: 'sub-1',
    });
  });

  it('exposes a failed request as an error without data', async () => {
    mockGetSubscriptionRefund.mockRejectedValue(new Error('boom'));
    const { result } = render({
      subscriptions: [{ ...subscription, refundRequestedAt: '2027-11-18' }],
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
