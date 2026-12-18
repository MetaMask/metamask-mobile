import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query';
import {
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  SubscriptionControllerErrorMessage,
  type SubscriptionBenefitsState,
  type Subscription,
} from '@metamask/subscription-controller';
import type { RootState } from '../../../../reducers';
import configureStore from '../../../../util/test/configureStore';
import Engine from '../../../../core/Engine';
import { updateBgState } from '../../../../core/redux/slices/engine';
import Logger from '../../../../util/Logger';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import {
  MoneyAccountPlusAccess,
  useMoneyAccountPlusAccessState,
} from '../../../../hooks/useMoneyAccountPlusAccess';
import {
  BENEFITS_QUERY_KEY,
  MoneyAccountPlusBenefitsStatus,
  useMoneyAccountPlusBenefits,
} from './useMoneyAccountPlusBenefits';

jest.mock('../../../../util/Logger', () => ({
  error: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    SubscriptionController: {
      getBenefits: jest.fn(),
    },
    SubscriptionService: {
      getBenefits: jest.fn(),
    },
  },
}));

jest.mock('../../../../hooks/useMoneyAccountPlusAccess', () => ({
  ...jest.requireActual('../../../../hooks/useMoneyAccountPlusAccess'),
  useMoneyAccountPlusAccessState: jest.fn(),
}));

jest.mock('../../../../selectors/identity', () => ({
  ...jest.requireActual('../../../../selectors/identity'),
  selectIsSignedIn: jest.fn(),
}));

jest.mock('../../../../selectors/keyringController', () => ({
  ...jest.requireActual('../../../../selectors/keyringController'),
  selectIsUnlocked: jest.fn(),
}));

const mockUseMoneyAccountPlusAccessState = jest.mocked(
  useMoneyAccountPlusAccessState,
);

const mockAccess = (
  access: MoneyAccountPlusAccess,
  isSubscriptionsSettled = true,
) => {
  mockUseMoneyAccountPlusAccessState.mockReturnValue({
    access,
    isSubscriptionsSettled,
  });
};
const mockSelectIsSignedIn = jest.mocked(selectIsSignedIn);
const mockSelectIsUnlocked = jest.mocked(selectIsUnlocked);
const mockGetBenefits = jest.mocked(
  Engine.context.SubscriptionController.getBenefits,
);
const subscriptionService = Engine.context.SubscriptionService;
if (!subscriptionService) {
  throw new Error('SubscriptionService mock is missing');
}
const mockGetPausedBenefits = jest.mocked(subscriptionService.getBenefits);

const BENEFITS: SubscriptionBenefitsState = {
  billingPeriodId: 'bp_2026_08_15',
  benefitPeriodEnd: '2026-09-15T00:00:00.000Z',
  swaps: {
    feeBips: '0',
    capMicroUsd: 500_000_000,
    consumedMicroUsd: 310_000_000,
    remainingMicroUsd: 190_000_000,
    exhausted: false,
  },
  perps: {
    builderFeeBips: '0',
    capMicroUsd: 1_000_000_000,
    consumedMicroUsd: 240_000_000,
    remainingMicroUsd: 760_000_000,
    exhausted: false,
  },
  predict: {
    builderCode: 'code',
    capTxCount: 1,
    consumedTxCount: 0,
    remainingTxCount: 1,
    exhausted: false,
  },
};

const PAUSED_BENEFITS_RESPONSE = {
  eligible: false,
  benefitPeriodId: BENEFITS.billingPeriodId,
  billingPeriodId: BENEFITS.billingPeriodId,
  benefitPeriodEnd: BENEFITS.benefitPeriodEnd,
  products: {
    swaps: { ...BENEFITS.swaps, feeBips: null },
    perps: { ...BENEFITS.perps, builderFeeBips: null },
    predict: { ...BENEFITS.predict, builderCode: null },
  },
};

const createPlusSubscription = (
  status: Subscription['status'] = SUBSCRIPTION_STATUSES.active,
): Subscription =>
  ({
    id: 'sub-plus',
    currentPeriodStart: '2026-08-15T12:00:00.000Z',
    currentPeriodEnd: '2026-09-15T12:00:00.000Z',
    status,
    products: [
      {
        name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        currency: 'usd',
        unitAmount: 499,
        unitDecimals: 2,
      },
    ],
  }) as Subscription;

const createState = ({
  isSignedIn = true,
  isUnlocked = true,
  benefits,
  subscriptionStatus = SUBSCRIPTION_STATUSES.active,
  hasPlusSubscription = true,
}: {
  isSignedIn?: boolean;
  isUnlocked?: boolean;
  benefits?: SubscriptionBenefitsState;
  subscriptionStatus?: Subscription['status'];
  hasPlusSubscription?: boolean;
} = {}) =>
  ({
    engine: {
      backgroundState: {
        AuthenticationController: { isSignedIn },
        KeyringController: { isUnlocked, keyrings: [] },
        SubscriptionController: {
          subscriptions: hasPlusSubscription
            ? [createPlusSubscription(subscriptionStatus)]
            : [],
          trialedProducts: [],
          ...(benefits ? { benefits } : {}),
        },
      },
    },
  }) as unknown as RootState;

const createQueryClient = (staleTime = 0) =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime } },
  });

const applyAuthFromState = (state: RootState) => {
  mockSelectIsSignedIn.mockReturnValue(
    Boolean(state.engine.backgroundState.AuthenticationController?.isSignedIn),
  );
  mockSelectIsUnlocked.mockReturnValue(
    Boolean(state.engine.backgroundState.KeyringController?.isUnlocked),
  );
};

const renderBenefits = (
  state: RootState,
  queryClient = createQueryClient(),
) => {
  applyAuthFromState(state);

  const store = configureStore(state);

  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </Provider>
  );

  return {
    store,
    ...renderHook(() => useMoneyAccountPlusBenefits(), { wrapper: Wrapper }),
  };
};

const setSubscriptionStatus = (status: Subscription['status']) => {
  Object.assign(Engine, {
    state: {
      SubscriptionController: {
        subscriptions: [createPlusSubscription(status)],
        trialedProducts: [],
      },
    },
  });
};

describe('useMoneyAccountPlusBenefits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Reflect.deleteProperty(Engine, 'state');
    mockAccess(MoneyAccountPlusAccess.Subscriber);
    mockSelectIsSignedIn.mockReturnValue(true);
    mockSelectIsUnlocked.mockReturnValue(true);
    mockGetBenefits.mockResolvedValue({
      eligible: true,
      billingPeriodId: BENEFITS.billingPeriodId,
      benefitPeriodEnd: BENEFITS.benefitPeriodEnd,
      products: {
        swaps: BENEFITS.swaps,
        perps: BENEFITS.perps,
        predict: BENEFITS.predict,
      },
    });
  });

  it('does not fetch benefits for a non-subscriber', async () => {
    mockAccess(MoneyAccountPlusAccess.Eligible);

    const { result } = renderBenefits(
      createState({ hasPlusSubscription: false }),
    );

    expect(mockGetBenefits).not.toHaveBeenCalled();
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Loading);
  });

  it('does not fetch benefits while Plus access is unknown', () => {
    mockAccess(MoneyAccountPlusAccess.Unknown, false);

    const { result } = renderBenefits(
      createState({ hasPlusSubscription: false }),
    );

    expect(mockGetBenefits).not.toHaveBeenCalled();
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Loading);
  });

  it('exposes lifetime waived fees from a stored benefits snapshot', () => {
    const benefits: SubscriptionBenefitsState = {
      ...BENEFITS,
      swaps: { ...BENEFITS.swaps, lifetimeWaivedFeeMicroUsd: 1_200_000 },
      perps: { ...BENEFITS.perps, lifetimeWaivedFeeMicroUsd: 800_000 },
      predict: { ...BENEFITS.predict, lifetimeWaivedFeeMicroUsd: 250_000 },
    };

    const { result } = renderBenefits(createState({ benefits }));

    expect(result.current.lifetimeEarnings).toEqual({
      swaps: 1_200_000,
      perps: 800_000,
      predict: 250_000,
    });
  });

  it('uses zero for missing lifetime waived fees', () => {
    const { result } = renderBenefits(createState({ benefits: BENEFITS }));

    expect(result.current.lifetimeEarnings).toEqual({
      swaps: 0,
      perps: 0,
      predict: 0,
    });
  });

  it('hides the section without fetching for an entitled past_due subscriber with a persisted snapshot', () => {
    const { result } = renderBenefits(
      createState({
        benefits: BENEFITS,
        subscriptionStatus: SUBSCRIPTION_STATUSES.pastDue,
      }),
    );

    expect(mockGetBenefits).not.toHaveBeenCalled();
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Empty);
    expect(result.current.items).toEqual([]);
    expect(result.current.lifetimeEarnings).toEqual({
      swaps: 0,
      perps: 0,
      predict: 0,
    });
    expect(result.current.resetsOn).toBeUndefined();
  });

  it('hides the section without fetching when an entitled past_due subscriber has no snapshot', () => {
    const { result } = renderBenefits(
      createState({
        subscriptionStatus: SUBSCRIPTION_STATUSES.pastDue,
      }),
    );

    expect(mockGetBenefits).not.toHaveBeenCalled();
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Empty);
    expect(result.current.items).toEqual([]);
  });

  it.each([SUBSCRIPTION_STATUSES.paused, SUBSCRIPTION_STATUSES.unpaid])(
    'shows paused usage for a %s membership without treating it as a waiver',
    async (subscriptionStatus) => {
      mockGetPausedBenefits.mockResolvedValue(PAUSED_BENEFITS_RESPONSE);

      const { result } = renderBenefits(
        createState({
          benefits: BENEFITS,
          subscriptionStatus,
        }),
      );

      await waitFor(() =>
        expect(result.current.status).toBe(
          MoneyAccountPlusBenefitsStatus.Ready,
        ),
      );

      expect(mockGetBenefits).not.toHaveBeenCalled();
      expect(mockGetPausedBenefits).toHaveBeenCalledTimes(1);
      expect(result.current.benefitsPaused).toBe(true);
      expect(result.current.items).toHaveLength(3);
      expect(result.current.items[0]).toEqual(
        expect.objectContaining({ id: 'swaps', used: 310, allowance: 500 }),
      );
    },
  );

  it('exposes lifetime waived fees from a paused response instead of stored benefits', async () => {
    const pausedBenefits = {
      ...PAUSED_BENEFITS_RESPONSE,
      products: {
        swaps: {
          ...PAUSED_BENEFITS_RESPONSE.products.swaps,
          lifetimeWaivedFeeMicroUsd: 1_200_000,
        },
        perps: {
          ...PAUSED_BENEFITS_RESPONSE.products.perps,
          lifetimeWaivedFeeMicroUsd: 800_000,
        },
        predict: {
          ...PAUSED_BENEFITS_RESPONSE.products.predict,
          lifetimeWaivedFeeMicroUsd: 250_000,
        },
      },
    };
    mockGetPausedBenefits.mockResolvedValue(pausedBenefits);

    const { result } = renderBenefits(
      createState({
        benefits: BENEFITS,
        subscriptionStatus: SUBSCRIPTION_STATUSES.paused,
      }),
    );
    await waitFor(() => expect(result.current.benefitsPaused).toBe(true));

    expect(result.current.lifetimeEarnings).toEqual({
      swaps: 1_200_000,
      perps: 800_000,
      predict: 250_000,
    });
  });

  it('hides member pricing when a paused membership has no benefit window', async () => {
    mockGetPausedBenefits.mockResolvedValue({
      eligible: false,
      benefitPeriodId: null,
      billingPeriodId: null,
      products: {
        swaps: {
          feeBips: null,
          remainingMicroUsd: null,
          exhausted: false,
        },
        perps: {
          builderFeeBips: null,
          remainingMicroUsd: null,
          exhausted: false,
        },
        predict: {
          builderCode: null,
          remainingTxCount: null,
          exhausted: false,
        },
      },
    });

    const { result } = renderBenefits(
      createState({ subscriptionStatus: SUBSCRIPTION_STATUSES.paused }),
    );

    await waitFor(() =>
      expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Empty),
    );

    expect(mockGetBenefits).not.toHaveBeenCalled();
    expect(result.current.items).toEqual([]);
    expect(result.current.benefitsPaused).toBe(false);
  });

  it('keeps lifetime savings when a paused membership has no benefit window', async () => {
    mockGetPausedBenefits.mockResolvedValue({
      eligible: false,
      benefitPeriodId: null,
      billingPeriodId: null,
      products: {
        swaps: {
          feeBips: null,
          remainingMicroUsd: null,
          exhausted: false,
          lifetimeWaivedFeeMicroUsd: 1_500_000,
        },
        perps: {
          builderFeeBips: null,
          remainingMicroUsd: null,
          exhausted: false,
          lifetimeWaivedFeeMicroUsd: 800_000,
        },
        predict: {
          builderCode: null,
          remainingTxCount: null,
          exhausted: false,
          lifetimeWaivedFeeMicroUsd: 250_000,
        },
      },
    });

    const { result } = renderBenefits(
      createState({ subscriptionStatus: SUBSCRIPTION_STATUSES.paused }),
    );

    await waitFor(() =>
      expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Empty),
    );

    expect(result.current.lifetimeEarnings).toEqual({
      swaps: 1_500_000,
      perps: 800_000,
      predict: 250_000,
    });
  });

  it('shows paused usage for an unpaid membership that is not a hub subscriber', async () => {
    mockAccess(MoneyAccountPlusAccess.Eligible);
    mockGetPausedBenefits.mockResolvedValue(PAUSED_BENEFITS_RESPONSE);

    const { result } = renderBenefits(
      createState({
        subscriptionStatus: SUBSCRIPTION_STATUSES.unpaid,
      }),
    );

    await waitFor(() => expect(result.current.benefitsPaused).toBe(true));

    expect(mockGetBenefits).not.toHaveBeenCalled();
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Ready);
    expect(result.current.items).toHaveLength(3);
    expect(result.current.resetsOn).toBeUndefined();
  });

  it.each([SUBSCRIPTION_STATUSES.pastDue, SUBSCRIPTION_STATUSES.awaitingFunds])(
    'hides the section without fetching for a %s plan with no entitlement',
    (subscriptionStatus) => {
      mockAccess(MoneyAccountPlusAccess.Eligible);

      const { result } = renderBenefits(createState({ subscriptionStatus }));

      expect(mockGetBenefits).not.toHaveBeenCalled();
      expect(mockGetPausedBenefits).not.toHaveBeenCalled();
      expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Empty);
    },
  );

  it('fetches paused usage again when the billing period changes but the status stays paused', async () => {
    mockGetPausedBenefits.mockResolvedValue(PAUSED_BENEFITS_RESPONSE);
    const { result, store } = renderBenefits(
      createState({ subscriptionStatus: SUBSCRIPTION_STATUSES.paused }),
    );

    await waitFor(() => expect(result.current.benefitsPaused).toBe(true));
    expect(mockGetPausedBenefits).toHaveBeenCalledTimes(1);

    Object.assign(Engine, {
      state: {
        SubscriptionController: {
          subscriptions: [
            {
              ...createPlusSubscription(SUBSCRIPTION_STATUSES.paused),
              currentPeriodEnd: '2026-10-15T12:00:00.000Z',
            },
          ],
          trialedProducts: [],
        },
      },
    });
    await act(async () => {
      store.dispatch(updateBgState({ key: 'SubscriptionController' }));
    });

    await waitFor(() => expect(mockGetPausedBenefits).toHaveBeenCalledTimes(2));
  });

  it('hides the section for an entitled past_due subscriber even before subscriptions settle', () => {
    mockAccess(MoneyAccountPlusAccess.Subscriber, false);

    const { result } = renderBenefits(
      createState({
        benefits: BENEFITS,
        subscriptionStatus: SUBSCRIPTION_STATUSES.pastDue,
      }),
    );

    expect(mockGetBenefits).not.toHaveBeenCalled();
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Empty);
  });

  it('does not fetch benefits when the user is signed out', () => {
    renderBenefits(createState({ isSignedIn: false }));

    expect(mockGetBenefits).not.toHaveBeenCalled();
  });

  it('does not fetch benefits when the keyring is locked', () => {
    renderBenefits(createState({ isUnlocked: false }));

    expect(mockGetBenefits).not.toHaveBeenCalled();
  });

  it('reports loading while the subscriptions refresh is in flight', () => {
    mockAccess(MoneyAccountPlusAccess.Subscriber, false);

    const { result } = renderBenefits(createState());

    expect(mockGetBenefits).not.toHaveBeenCalled();
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Loading);
    expect(result.current.items).toEqual([]);
  });

  it('fetches benefits once when the subscriptions refresh left no snapshot', async () => {
    renderBenefits(createState());

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
  });

  it('refetches cached benefits on mount and reports isRefreshing while in flight', async () => {
    let resolveBenefits!: (
      value: Awaited<
        ReturnType<typeof Engine.context.SubscriptionController.getBenefits>
      >,
    ) => void;
    mockGetBenefits.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveBenefits = resolve;
        }),
    );

    const { result } = renderBenefits(createState({ benefits: BENEFITS }));

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Ready);
    expect(result.current.items).toHaveLength(3);
    expect(result.current.resetsOn).toBe('Sep 15, 2026');
    expect(result.current.isRefreshing).toBe(true);

    await act(async () => {
      resolveBenefits({
        eligible: true,
        billingPeriodId: BENEFITS.billingPeriodId,
        benefitPeriodEnd: BENEFITS.benefitPeriodEnd,
        products: {
          swaps: BENEFITS.swaps,
          perps: BENEFITS.perps,
          predict: BENEFITS.predict,
        },
      });
    });

    await waitFor(() => expect(result.current.isRefreshing).toBe(false));
  });

  it('refetches on remount even within a 5-minute default staleTime', async () => {
    const queryClient = createQueryClient(5 * 60 * 1000);
    const state = createState({ benefits: BENEFITS });
    applyAuthFromState(state);
    const store = configureStore(state);
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </Provider>
    );

    const first = renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    first.unmount();

    renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(2));
  });

  it('keeps isRefreshing false when subscriptions refetch after mount', async () => {
    const queryClient = createQueryClient(5 * 60 * 1000);
    const state = createState({ benefits: BENEFITS });
    applyAuthFromState(state);
    const store = configureStore(state);
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </Provider>
    );

    const { result, rerender } = renderHook(
      () => useMoneyAccountPlusBenefits(),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.isRefreshing).toBe(false));

    mockAccess(MoneyAccountPlusAccess.Subscriber, false);
    await act(async () => {
      rerender(undefined);
    });
    expect(result.current.isRefreshing).toBe(false);

    mockAccess(MoneyAccountPlusAccess.Subscriber, true);
    await act(async () => {
      rerender(undefined);
    });
    expect(result.current.isRefreshing).toBe(false);
    expect(mockGetBenefits).toHaveBeenCalledTimes(1);
  });

  it('keeps isRefreshing false when mounted offline with cached benefits', () => {
    onlineManager.setOnline(false);
    let unmount: (() => void) | undefined;
    try {
      const rendered = renderBenefits(createState({ benefits: BENEFITS }));
      unmount = rendered.unmount;

      expect(rendered.result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Ready,
      );
      expect(rendered.result.current.isRefreshing).toBe(false);
      expect(mockGetBenefits).not.toHaveBeenCalled();
    } finally {
      unmount?.();
      onlineManager.setOnline(true);
    }
  });

  it('refetches fresh cached benefits once subscriptions settle after remount', async () => {
    const queryClient = createQueryClient(5 * 60 * 1000);
    const state = createState({ benefits: BENEFITS });
    applyAuthFromState(state);
    const store = configureStore(state);
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </Provider>
    );

    const first = renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(first.result.current.isRefreshing).toBe(false));
    first.unmount();

    mockAccess(MoneyAccountPlusAccess.Subscriber, false);
    const second = renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });
    expect(second.result.current.isRefreshing).toBe(false);

    mockAccess(MoneyAccountPlusAccess.Subscriber, true);
    await act(async () => {
      second.rerender(undefined);
    });
    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(second.result.current.isRefreshing).toBe(false));
  });

  it('stays Loading and skips logging before subscriptions settle with cached eligible: false', async () => {
    mockGetBenefits.mockResolvedValue({
      ...PAUSED_BENEFITS_RESPONSE,
      billingPeriodId: null,
      benefitPeriodId: null,
      benefitPeriodEnd: null,
    });

    const queryClient = createQueryClient(5 * 60 * 1000);
    const state = createState();
    state.engine.backgroundState.SubscriptionController.subscriptions = [
      createPlusSubscription(SUBSCRIPTION_STATUSES.active),
    ];
    applyAuthFromState(state);
    const store = configureStore(state);
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </Provider>
    );

    const first = renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(first.result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Unavailable,
      ),
    );
    mockAccess(MoneyAccountPlusAccess.Subscriber, false);
    first.rerender(undefined);
    expect(first.result.current.status).toBe(
      MoneyAccountPlusBenefitsStatus.Unavailable,
    );
    mockAccess(MoneyAccountPlusAccess.Subscriber, true);
    first.rerender(undefined);
    expect(Logger.error).toHaveBeenCalledTimes(1);
    expect(mockGetBenefits).toHaveBeenCalledTimes(1);
    first.unmount();
    (Logger.error as jest.Mock).mockClear();

    mockAccess(MoneyAccountPlusAccess.Subscriber, false);
    const second = renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });
    expect(second.result.current.status).toBe(
      MoneyAccountPlusBenefitsStatus.Loading,
    );
    expect(Logger.error).not.toHaveBeenCalled();

    mockAccess(MoneyAccountPlusAccess.Subscriber, true);
    second.rerender(undefined);
    await waitFor(() =>
      expect(second.result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Unavailable,
      ),
    );
    expect(mockGetBenefits).toHaveBeenCalledTimes(2);
    expect(Logger.error).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      SUBSCRIPTION_STATUSES.active,
      PAUSED_BENEFITS_RESPONSE,
      MoneyAccountPlusBenefitsStatus.Unavailable,
    ],
    [
      SUBSCRIPTION_STATUSES.provisional,
      PAUSED_BENEFITS_RESPONSE,
      MoneyAccountPlusBenefitsStatus.Pending,
    ],
    [
      SUBSCRIPTION_STATUSES.active,
      undefined,
      MoneyAccountPlusBenefitsStatus.Loading,
    ],
  ] as const)(
    'maps offline membership to the expected status (case %#)',
    (subscriptionStatus, cachedResponse, expectedStatus) => {
      const client = createQueryClient();
      const subscription = createPlusSubscription(subscriptionStatus);
      client.setQueryData(
        [
          ...BENEFITS_QUERY_KEY,
          subscription.status,
          subscription.id,
          subscription.currentPeriodEnd,
        ],
        cachedResponse,
      );
      onlineManager.setOnline(false);
      try {
        const { result, unmount } = renderBenefits(
          createState({ subscriptionStatus }),
          client,
        );
        expect(result.current.status).toBe(expectedStatus);
        expect(mockGetBenefits).not.toHaveBeenCalled();
        expect(Logger.error).not.toHaveBeenCalled();
        unmount();
      } finally {
        onlineManager.setOnline(true);
      }
    },
  );

  it('returns Failed instead of Unavailable when a refetch fails after a cached ineligible response', async () => {
    mockGetBenefits
      .mockResolvedValueOnce({
        ...PAUSED_BENEFITS_RESPONSE,
        billingPeriodId: null,
        benefitPeriodId: null,
        benefitPeriodEnd: null,
      })
      .mockRejectedValueOnce(new Error('network error'));

    const queryClient = createQueryClient(5 * 60 * 1000);
    const state = createState();
    state.engine.backgroundState.SubscriptionController.subscriptions = [
      createPlusSubscription(SUBSCRIPTION_STATUSES.active),
    ];
    applyAuthFromState(state);
    const store = configureStore(state);
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </Provider>
    );

    const first = renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(first.result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Unavailable,
      ),
    );
    expect(Logger.error).toHaveBeenCalledTimes(1);
    first.unmount();
    (Logger.error as jest.Mock).mockClear();

    const second = renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(second.result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Failed,
      ),
    );
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('returns Pending when getBenefits resolves with eligible: false for a provisional member', async () => {
    mockGetBenefits.mockResolvedValue({
      ...PAUSED_BENEFITS_RESPONSE,
      billingPeriodId: null,
      benefitPeriodId: null,
      benefitPeriodEnd: null,
    });

    const state = createState();
    state.engine.backgroundState.SubscriptionController.subscriptions = [
      createPlusSubscription(SUBSCRIPTION_STATUSES.provisional),
    ];

    const { result } = renderBenefits(state);

    await waitFor(() =>
      expect(result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Pending,
      ),
    );
    expect(result.current.isRefreshing).toBe(false);
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it.each([SUBSCRIPTION_STATUSES.active, SUBSCRIPTION_STATUSES.trialing])(
    'returns Unavailable and logs an error when getBenefits resolves with eligible: false for a %s member',
    async (status) => {
      mockGetBenefits.mockResolvedValue({
        ...PAUSED_BENEFITS_RESPONSE,
        billingPeriodId: null,
        benefitPeriodId: null,
        benefitPeriodEnd: null,
      });

      const state = createState();
      state.engine.backgroundState.SubscriptionController.subscriptions = [
        createPlusSubscription(status),
      ];

      const { result } = renderBenefits(state);

      await waitFor(() =>
        expect(result.current.status).toBe(
          MoneyAccountPlusBenefitsStatus.Unavailable,
        ),
      );
      expect(result.current.isRefreshing).toBe(false);
      expect(Logger.error).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message: SubscriptionControllerErrorMessage.UserNotSubscribed,
        }),
        expect.objectContaining({
          tags: expect.objectContaining({
            operation: 'benefits_not_eligible',
          }),
        }),
      );
    },
  );

  it('returns isRefreshing false when status moves to past_due mid-fetch', async () => {
    mockGetBenefits.mockImplementation(
      async () => new Promise(() => undefined),
    );

    const { result, store } = renderBenefits(
      createState({ benefits: BENEFITS }),
    );
    await waitFor(() => expect(result.current.isRefreshing).toBe(true));

    await act(async () => {
      setSubscriptionStatus(SUBSCRIPTION_STATUSES.pastDue);
      store.dispatch(updateBgState({ key: 'SubscriptionController' }));
    });

    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Empty);
    expect(result.current.isRefreshing).toBe(false);
  });

  it('shows the monthly reset day from benefitPeriodEnd when the period ends at midnight UTC', async () => {
    const { result } = renderBenefits(
      createState({
        benefits: { ...BENEFITS, benefitPeriodEnd: '2026-10-15T00:00:00.000Z' },
      }),
    );

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    expect(result.current.resetsOn).toBe('Oct 15, 2026');
  });

  it('shows the monthly reset day, not the yearly renewal, for an annual membership', async () => {
    const state = createState({
      benefits: { ...BENEFITS, benefitPeriodEnd: '2026-10-15T00:00:00.000Z' },
    });
    state.engine.backgroundState.SubscriptionController.subscriptions = [
      {
        ...createPlusSubscription(),
        interval: RECURRING_INTERVALS.year,
        currentPeriodStart: '2026-09-15T12:00:00.000Z',
        currentPeriodEnd: '2027-09-15T12:00:00.000Z',
      },
    ];

    const { result } = renderBenefits(state);

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    expect(result.current.resetsOn).toBe('Oct 15, 2026');
  });

  it('hides Resets on when the benefits response has no benefitPeriodEnd, even with a currentPeriodEnd', async () => {
    const { result } = renderBenefits(
      createState({
        benefits: { ...BENEFITS, benefitPeriodEnd: undefined },
      }),
    );

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Ready);
    expect(result.current.resetsOn).toBeUndefined();
  });

  it('hides Resets on for a cancelled monthly membership when benefitPeriodEnd reaches currentPeriodEnd', async () => {
    const state = createState({
      benefits: { ...BENEFITS, benefitPeriodEnd: '2099-12-05T00:00:00.000Z' },
    });
    state.engine.backgroundState.SubscriptionController.subscriptions = [
      {
        ...createPlusSubscription(),
        cancelAtPeriodEnd: true,
        currentPeriodEnd: '2099-12-05T00:00:00.000Z',
      },
    ];

    const { result } = renderBenefits(state);

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Ready);
    expect(result.current.resetsOn).toBeUndefined();
  });

  it('keeps Resets on for a cancelled annual membership when a monthly reset occurs before currentPeriodEnd', async () => {
    const state = createState({
      benefits: { ...BENEFITS, benefitPeriodEnd: '2099-01-15T00:00:00.000Z' },
    });
    state.engine.backgroundState.SubscriptionController.subscriptions = [
      {
        ...createPlusSubscription(),
        interval: RECURRING_INTERVALS.year,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: '2099-12-15T00:00:00.000Z',
      },
    ];

    const { result } = renderBenefits(state);

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Ready);
    expect(result.current.resetsOn).toBe('Jan 15, 2099');
  });

  it('keeps Resets on hidden for a cancelled membership after currentPeriodEnd has passed', async () => {
    const nowSpy = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2020-12-06T00:00:00.000Z'));

    try {
      const state = createState({
        benefits: { ...BENEFITS, benefitPeriodEnd: '2020-11-05T00:00:00.000Z' },
      });
      state.engine.backgroundState.SubscriptionController.subscriptions = [
        {
          ...createPlusSubscription(),
          cancelAtPeriodEnd: true,
          currentPeriodEnd: '2020-12-05T00:00:00.000Z',
        },
      ];

      const { result } = renderBenefits(state);

      await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
      expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Ready);
      expect(result.current.resetsOn).toBeUndefined();
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('reports partial when a product cannot be mapped', async () => {
    const { result } = renderBenefits(
      createState({
        benefits: {
          ...BENEFITS,
          predict: {
            builderCode: 'code',
            remainingTxCount: null,
            exhausted: false,
          },
        },
      }),
    );

    await waitFor(() =>
      expect(result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Incomplete,
      ),
    );

    expect(result.current.items.map((item) => item.id)).toEqual([
      'swaps',
      'perps',
    ]);
  });

  it('shows pending confirmation when a provisional subscriber is not eligible yet', async () => {
    mockGetBenefits.mockRejectedValue(
      new Error(SubscriptionControllerErrorMessage.UserNotSubscribed),
    );

    const { result } = renderBenefits(
      createState({
        subscriptionStatus: SUBSCRIPTION_STATUSES.provisional,
      }),
    );

    await waitFor(() =>
      expect(result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Pending,
      ),
    );

    expect(result.current.items).toEqual([]);
    expect(result.current.resetsOn).toBeUndefined();
  });

  it('refetches benefits when a provisional membership becomes active', async () => {
    let rejectConfirmedRequest: (error: Error) => void = () => undefined;
    mockGetBenefits.mockRejectedValueOnce(
      new Error(SubscriptionControllerErrorMessage.UserNotSubscribed),
    );
    mockGetBenefits.mockImplementationOnce(
      async () =>
        new Promise((_resolve, reject) => {
          rejectConfirmedRequest = reject;
        }),
    );

    const { result, store } = renderBenefits(
      createState({
        subscriptionStatus: SUBSCRIPTION_STATUSES.provisional,
      }),
    );

    await waitFor(() =>
      expect(result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Pending,
      ),
    );
    expect(mockGetBenefits).toHaveBeenCalledTimes(1);
    expect(Logger.error).not.toHaveBeenCalled();

    setSubscriptionStatus(SUBSCRIPTION_STATUSES.active);
    await act(async () => {
      store.dispatch(updateBgState({ key: 'SubscriptionController' }));
    });

    expect(mockGetBenefits).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Loading);
    expect(Logger.error).not.toHaveBeenCalled();

    await act(async () => {
      rejectConfirmedRequest(
        new Error(SubscriptionControllerErrorMessage.UserNotSubscribed),
      );
      // React Query notifies observers on a timeout. Flush it inside act.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    await waitFor(() =>
      expect(result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Unavailable,
      ),
    );
    expect(Logger.error).toHaveBeenCalledTimes(1);
  });

  it.each([SUBSCRIPTION_STATUSES.active, SUBSCRIPTION_STATUSES.trialing])(
    'reports unavailable when a %s subscriber is not eligible',
    async (subscriptionStatus) => {
      mockGetBenefits.mockRejectedValue(
        new Error(SubscriptionControllerErrorMessage.UserNotSubscribed),
      );

      const { result } = renderBenefits(
        createState({
          subscriptionStatus,
        }),
      );

      await waitFor(() =>
        expect(result.current.status).toBe(
          MoneyAccountPlusBenefitsStatus.Unavailable,
        ),
      );
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message: SubscriptionControllerErrorMessage.UserNotSubscribed,
        }),
        expect.objectContaining({
          tags: expect.objectContaining({
            operation: 'benefits_not_eligible',
          }),
        }),
      );
    },
  );

  it('shows pending confirmation when a provisional benefits response is incomplete', async () => {
    const incompleteResponse = new Error(
      'At path: products.perps.builderCode -- Expected a string, but received: undefined',
    );
    incompleteResponse.name = 'StructError';
    mockGetBenefits.mockRejectedValue(incompleteResponse);

    const { result } = renderBenefits(
      createState({
        subscriptionStatus: SUBSCRIPTION_STATUSES.provisional,
      }),
    );

    await waitFor(() =>
      expect(result.current.status).toBe(
        MoneyAccountPlusBenefitsStatus.Pending,
      ),
    );
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('keeps the error state when a confirmed subscriber gets an incomplete benefits response', async () => {
    const incompleteResponse = new Error(
      'At path: products.perps.builderCode -- Expected a string, but received: undefined',
    );
    incompleteResponse.name = 'StructError';
    mockGetBenefits.mockRejectedValue(incompleteResponse);

    const { result } = renderBenefits(createState());

    await waitFor(() =>
      expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Failed),
    );
  });

  it('keeps the error state when a provisional subscriber hits a real load failure', async () => {
    mockGetBenefits.mockRejectedValue(new Error('network down'));

    const { result } = renderBenefits(
      createState({
        subscriptionStatus: SUBSCRIPTION_STATUSES.provisional,
      }),
    );

    await waitFor(() =>
      expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Failed),
    );
  });

  it('reports error when the fetch fails and no cache exists', async () => {
    mockGetBenefits.mockRejectedValue(new Error('network down'));

    const { result } = renderBenefits(createState());

    await waitFor(() =>
      expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Failed),
    );

    expect(result.current.items).toEqual([]);
  });

  it('keeps cached rows when a refresh fails', async () => {
    const { result } = renderBenefits(createState({ benefits: BENEFITS }));

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));
    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Ready);

    mockGetBenefits.mockRejectedValue(new Error('network down'));
    await act(async () => {
      result.current.retry();
    });

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(2));

    expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Ready);
    expect(result.current.items).toHaveLength(3);
  });

  it('retries a failed fetch from the error state', async () => {
    mockGetBenefits.mockRejectedValueOnce(new Error('network down'));

    const { result } = renderBenefits(createState());

    await waitFor(() =>
      expect(result.current.status).toBe(MoneyAccountPlusBenefitsStatus.Failed),
    );

    await act(async () => {
      result.current.retry();
    });

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(2));
  });

  it('clears the query when the session ends so the next subscriber re-fetches', async () => {
    const queryClient = createQueryClient(Infinity);
    const state = createState();
    applyAuthFromState(state);

    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={configureStore(state)}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </Provider>
    );

    const { rerender } = renderHook(() => useMoneyAccountPlusBenefits(), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(1));

    mockSelectIsSignedIn.mockReturnValue(false);
    await act(async () => {
      rerender(undefined);
    });

    await waitFor(() =>
      expect(queryClient.getQueryData(BENEFITS_QUERY_KEY)).toBeUndefined(),
    );

    mockSelectIsSignedIn.mockReturnValue(true);
    await act(async () => {
      rerender(undefined);
    });

    await waitFor(() => expect(mockGetBenefits).toHaveBeenCalledTimes(2));
  });
});
