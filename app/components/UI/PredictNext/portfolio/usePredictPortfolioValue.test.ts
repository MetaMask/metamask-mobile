import React from 'react';
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
  onlineManager,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import StorageWrapper from '../../../../store/storage-wrapper';
import {
  recordKalshiOnboardingStatus,
  resetKalshiOnboardingStatusForTesting,
} from '../accountReadiness';
import { KalshiOnboardingClient } from '../adapters/remote/KalshiOnboardingClient';
import { PredictError, PredictErrorCode } from '../errors';
import { KALSHI_STATIC_VENUE_CATALOG } from '../contracts/v1/fixtures/kalshiVenueCatalog';
import type { KalshiOnboardingStatus } from '../contracts/v1/onboarding';
import { usePredictPortfolio } from '../../Predict/hooks/usePredictPortfolio';
import {
  markPolymarketEdgeBlocked,
  resetPolymarketEdgeBlockedForTesting,
} from '../../Predict/providers/polymarket/edgeBlock';
import {
  PredictPositionStatus,
  type PredictPosition,
} from '../../Predict/types';
import { usePredictAvailability } from '../availability';
import { useActiveVenue } from '../implementation/activeVenue';
import { expectInactiveHookHasNoSideEffects } from '../implementation/inactiveHook.testUtils';
import type { ActiveVenueResolution } from '../implementation/types';
import { usePredictPortfolioValue } from './usePredictPortfolioValue';

const mockGetBalance = jest.fn();
const mockGetPositions = jest.fn();
jest.mock('../../../../core/Engine', () => ({
  context: {
    PredictController: {
      getBalance: (...args: unknown[]) => mockGetBalance(...args),
      getPositions: (...args: unknown[]) => mockGetPositions(...args),
    },
  },
}));

jest.mock('../../Predict/utils/accounts', () => ({
  getEvmAccountFromSelectedAccountGroup: () => ({
    address: '0x1234567890123456789012345678901234567890',
  }),
}));

const mockEnsurePolygonNetworkExists = jest.fn<Promise<void>, []>();
jest.mock('../../Predict/hooks/usePredictNetworkManagement', () => ({
  usePredictNetworkManagement: () => ({
    ensurePolygonNetworkExists: mockEnsurePolygonNetworkExists,
  }),
}));

// Live prices, trading actions and account state are not part of the
// portfolio value; the Homepage Predictions section owns live prices.
jest.mock('../../Predict/hooks/usePredictLivePositions', () => ({
  usePredictLivePositions: jest.fn(),
}));
jest.mock('../../Predict/hooks/usePredictClaim', () => ({
  usePredictClaim: () => ({ claim: jest.fn(), isClaimPending: false }),
}));
jest.mock('../../Predict/hooks/usePredictDeposit', () => ({
  usePredictDeposit: () => ({ deposit: jest.fn(), isDepositPending: false }),
}));
jest.mock('../../Predict/hooks/usePredictWithdraw', () => ({
  usePredictWithdraw: () => ({
    withdraw: jest.fn(),
    withdrawTransaction: undefined,
  }),
}));
jest.mock('../../Predict/hooks/usePredictAccountState', () => ({
  usePredictAccountState: () => ({
    data: undefined,
    error: null,
    isRefetching: false,
    refetch: jest.fn(),
  }),
}));

jest.mock(
  '../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    selectSelectedAccountGroupId: jest.fn(() => 'mock-account-group-id'),
  }),
);

let mockAccount: jest.SpiedFunction<KalshiOnboardingClient['getStatus']>;
const owner = 'test-primary';
const walletState = (step?: string, id = owner, isUnlocked = true) => ({
  engine: {
    backgroundState: {
      AuthenticationController: { isSignedIn: true },
      KeyringController: {
        isUnlocked,
        keyrings: [{ type: 'HD Key Tree', accounts: [], metadata: { id } }],
      },
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          predictConfig: {
            enabled: true,
            venues: {
              kalshi: { enabled: true },
              polymarket: { enabled: false },
            },
            venueSelection: { enabled: false },
          },
        },
      },
      VendorOnboardingController: {
        vendors: {
          kalshi: step
            ? {
                step: { id: step },
                status: step === 'decision' ? 'approved' : 'none',
              }
            : {},
        },
      },
    },
  },
});

let mockReduxState: unknown;

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: (state: unknown) => unknown) =>
    selector(mockReduxState),
}));

jest.mock('../availability', () => ({ usePredictAvailability: jest.fn() }));

jest.mock('../implementation/activeVenue', () => ({
  useActiveVenue: jest.fn(),
}));

const POLYMARKET: ActiveVenueResolution = {
  status: 'ready',
  venue: 'polymarket',
  source: 'legacyLane',
};
const KALSHI: ActiveVenueResolution = {
  status: 'ready',
  venue: 'kalshi',
  source: 'rollout',
};

const position = (
  id: string,
  currentValue: number,
  overrides: Partial<PredictPosition> = {},
): PredictPosition => ({
  amount: 10,
  avgPrice: 0.5,
  cashPnl: 0,
  claimable: false,
  currentValue,
  endDate: '2026-12-01T00:00:00Z',
  icon: 'icon',
  id,
  initialValue: currentValue,
  marketId: `market-${id}`,
  outcome: 'Yes',
  outcomeId: `outcome-${id}`,
  outcomeIndex: 0,
  outcomeTokenId: `token-${id}`,
  percentPnl: 0,
  price: 0.5,
  providerId: 'polymarket',
  size: 10,
  status: PredictPositionStatus.OPEN,
  title: `Market ${id}`,
  ...overrides,
});

/** 12.5 cash + 25.25 open + 4 won; the lost claimable position counts for nothing. */
const POSITIONS = [
  position('open', 25.25),
  position('won', 4, { claimable: true, status: PredictPositionStatus.WON }),
  position('lost', 9, { claimable: true, status: PredictPositionStatus.LOST }),
];

const givenPredict = ({
  available = true,
  venue = POLYMARKET,
}: { available?: boolean; venue?: ActiveVenueResolution } = {}) => {
  jest.mocked(usePredictAvailability).mockReturnValue(available);
  jest.mocked(useActiveVenue).mockReturnValue(venue);
};

const mockMessengerCall = jest.fn();

const KALSHI_SUMMARY = {
  venueId: 'kalshi',
  currency: 'USD',
  availableBalance: '123.13',
  positionsValue: '45.00',
  claimableValue: '0',
  totalValue: '168.13',
  unrealizedPnl: '3.75',
  asOf: '2026-10-23T12:00:05.120Z',
  complete: true,
};

/** Legacy reads bring their own query functions; canonical reads use the
 * default one, which calls the messenger as the app's UI query client does. */
const createClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
        queryFn: ({ queryKey }) =>
          mockMessengerCall(...(queryKey as [string, ...unknown[]])),
      },
    },
  });
const createWrapper =
  (queryClient = createClient()) =>
  ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

const expectNothingRead = () => {
  expect(mockMessengerCall).not.toHaveBeenCalled();
  expect(mockGetBalance).not.toHaveBeenCalled();
  expect(mockGetPositions).not.toHaveBeenCalled();
  expect(mockEnsurePolygonNetworkExists).not.toHaveBeenCalled();
};
const ACCOUNT_KEY = expect.stringMatching(/^predict\.kalshi\.account\./u);
const SUMMARY_KEY = ['PredictPortfolioService:getPortfolioSummary', 'kalshi'];
const expectSavedAccount = (value: string) =>
  expect(StorageWrapper.setItem).toHaveBeenCalledWith(ACCOUNT_KEY, value);
const renderValue = (client = createClient()) =>
  renderHook(() => usePredictPortfolioValue(), {
    wrapper: createWrapper(client),
  });
const refreshSummary = async (client: QueryClient) =>
  act(async () => {
    await client.invalidateQueries({ queryKey: SUMMARY_KEY });
  });

describe('usePredictPortfolioValue', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAccount = jest.spyOn(KalshiOnboardingClient.prototype, 'getStatus');
    resetPolymarketEdgeBlockedForTesting();
    resetKalshiOnboardingStatusForTesting();
    jest.mocked(StorageWrapper.setItem).mockResolvedValue(undefined);
    jest.mocked(StorageWrapper.removeItem).mockResolvedValue(undefined);
    jest.mocked(StorageWrapper.getItemSync).mockReturnValue(null);
    mockReduxState = walletState('decision');
    recordKalshiOnboardingStatus(owner, 'active');
    mockGetBalance.mockResolvedValue(12.5);
    mockGetPositions.mockResolvedValue(POSITIONS);
    mockEnsurePolygonNetworkExists.mockResolvedValue(undefined);
  });

  afterEach(() => {
    mockAccount.mockRestore();
    resetPolymarketEdgeBlockedForTesting();
  });

  describe('while the legacy implementation is active', () => {
    it("returns usePredictPortfolio's portfolio value unchanged", async () => {
      givenPredict();

      const { result } = renderHook(
        () => ({
          value: usePredictPortfolioValue(),
          legacy: usePredictPortfolio({ livePriceUpdates: false }),
        }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => expect(result.current.value.status).toBe('ready'));
      expect(result.current.value).toEqual({
        status: 'ready',
        valueUsd: 41.75,
      });
      expect(result.current.value.valueUsd).toBe(
        result.current.legacy.portfolioValue,
      );
      expect(mockMessengerCall).not.toHaveBeenCalled();
    });

    it('is ready at zero for an empty legacy portfolio', async () => {
      givenPredict();
      mockGetBalance.mockResolvedValue(0);
      mockGetPositions.mockResolvedValue([]);

      const { result } = renderHook(() => usePredictPortfolioValue(), {
        wrapper: createWrapper(),
      });

      await waitFor(() =>
        expect(result.current).toEqual({ status: 'ready', valueUsd: 0 }),
      );
    });

    it('is loading, without a value, while the legacy reads are in flight', () => {
      givenPredict();
      mockGetBalance.mockReturnValue(new Promise(() => undefined));

      const { result } = renderHook(() => usePredictPortfolioValue(), {
        wrapper: createWrapper(),
      });

      expect(result.current).toEqual({ status: 'loading' });
    });

    it('is an error, without a value, when a legacy read fails', async () => {
      givenPredict();
      mockGetBalance.mockRejectedValue(new Error('balance request timed out'));

      const { result } = renderHook(() => usePredictPortfolioValue(), {
        wrapper: createWrapper(),
      });

      await waitFor(() => expect(result.current).toEqual({ status: 'error' }));
    });
  });

  describe('while the next implementation is active', () => {
    describe('account access', () => {
      beforeEach(() => givenPredict({ venue: KALSHI }));

      it('loads a returning account without visiting Predict and hides its cached total for another wallet', async () => {
        mockReduxState = walletState(undefined, 'returning');
        mockAccount
          .mockResolvedValueOnce({ state: 'active' })
          .mockResolvedValueOnce({ state: 'none' });
        mockMessengerCall.mockResolvedValue(KALSHI_SUMMARY);
        const { result, rerender } = renderValue();
        expectNothingRead();
        await waitFor(() =>
          expect(result.current).toEqual({ status: 'ready', valueUsd: 168.13 }),
        );
        expectSavedAccount('returning:true');
        mockReduxState = walletState(undefined, 'other');
        rerender(undefined);
        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current.status).toBe('unavailable'));
        expect(mockMessengerCall).toHaveBeenCalledTimes(1);
      });

      it('rechecks a saved negative after sign-in and cancels it when the wallet changes', async () => {
        const signedOut = walletState(undefined, 'signed-out');
        signedOut.engine.backgroundState.AuthenticationController.isSignedIn = false;
        mockReduxState = signedOut;
        jest
          .mocked(StorageWrapper.getItemSync)
          .mockReturnValue('signed-out:false');
        mockAccount
          .mockReturnValueOnce(new Promise(() => undefined))
          .mockResolvedValueOnce({ state: 'active' });
        mockMessengerCall.mockResolvedValueOnce(KALSHI_SUMMARY);
        const { result, rerender } = renderValue();
        expect(mockAccount).not.toHaveBeenCalled();
        mockReduxState = walletState(undefined, 'signed-out');
        rerender(undefined);
        expect(result.current.status).toBe('unavailable');
        expectNothingRead();
        const signal = mockAccount.mock.calls[0][0]?.signal;
        mockReduxState = walletState(undefined, 'new-wallet');
        rerender(undefined);
        expect(signal?.aborted).toBe(true);
        await waitFor(() => expect(result.current.valueUsd).toBe(168.13));
        expect(mockMessengerCall).toHaveBeenCalledTimes(1);
      });

      it('does not cache a failed account check as no account', async () => {
        mockReduxState = walletState(undefined, 'offline');
        mockAccount.mockRejectedValueOnce(new Error('timeout'));
        const { result } = renderValue();
        await waitFor(() => expect(result.current.status).toBe('unavailable'));
        expect(StorageWrapper.setItem).not.toHaveBeenCalled();
        expectNothingRead();
      });

      it('keeps a saved positive hint when the account check is inconsistent', async () => {
        mockReduxState = walletState(undefined, 'remembered');
        jest
          .mocked(StorageWrapper.getItemSync)
          .mockReturnValue('remembered:true');
        mockAccount.mockResolvedValueOnce({ state: 'inconsistent' });
        mockMessengerCall.mockResolvedValueOnce(KALSHI_SUMMARY);
        const { result } = renderValue();
        await waitFor(() => expect(result.current.valueUsd).toBe(168.13));
        expect(StorageWrapper.setItem).not.toHaveBeenCalled();
      });

      it('does not reuse the first wallet’s fresh Summary when the next wallet also has an account', async () => {
        mockMessengerCall
          .mockResolvedValueOnce(KALSHI_SUMMARY)
          .mockResolvedValueOnce({ ...KALSHI_SUMMARY, totalValue: '5' });
        const { result, rerender } = renderValue();
        await waitFor(() => expect(result.current.valueUsd).toBe(168.13));
        mockReduxState = walletState('decision', 'another');
        act(() => recordKalshiOnboardingStatus('another', 'active'));
        rerender(undefined);
        expect(result.current.valueUsd).toBeUndefined();
        await waitFor(() => expect(result.current.valueUsd).toBe(5));
        expect(mockMessengerCall).toHaveBeenCalledTimes(2);
      });

      it('rechecks a remembered account in the background without flashing a warning from a stale hint', async () => {
        mockReduxState = walletState(undefined, 'remembered');
        jest
          .mocked(StorageWrapper.getItemSync)
          .mockReturnValue('remembered:true');
        const accountCheck = createDeferredPromise<KalshiOnboardingStatus>();
        mockAccount.mockReturnValueOnce(accountCheck.promise);
        mockMessengerCall.mockRejectedValueOnce(new Error('signing failed'));
        const client = createClient();
        const { result } = renderValue(client);
        expect(mockMessengerCall).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(client.isFetching()).toBe(1));
        expect(result.current.status).toBe('loading');
        act(() => accountCheck.resolve({ state: 'none' }));
        await waitFor(() => expect(result.current.status).toBe('unavailable'));
        expectSavedAccount('remembered:false');
      });

      it('discards a saved hint from before a wallet reset even with a fresh query client', async () => {
        mockReduxState = walletState(undefined, 'replacement');
        jest
          .mocked(StorageWrapper.getItemSync)
          .mockReturnValue('previous:true');
        mockAccount.mockRejectedValueOnce(new Error('offline'));
        const { result } = renderValue();
        await waitFor(() => expect(result.current.status).toBe('unavailable'));
        expectNothingRead();
        expect(StorageWrapper.removeItem).toHaveBeenCalledWith(ACCOUNT_KEY);
      });

      it('rechecks an approved wallet on an account refusal and drops its stale Summary when confirmed inactive', async () => {
        jest
          .mocked(StorageWrapper.getItemSync)
          .mockReturnValue(`${owner}:true`);
        mockAccount.mockResolvedValueOnce({ state: 'none' });
        mockMessengerCall
          .mockResolvedValueOnce(KALSHI_SUMMARY)
          .mockRejectedValueOnce(
            PredictError.from(PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED),
          );
        const client = createClient();
        const { result } = renderValue(client);
        await waitFor(() => expect(result.current.valueUsd).toBe(168.13));
        await refreshSummary(client);
        await waitFor(() =>
          expect(StorageWrapper.setItem).toHaveBeenCalledWith(
            expect.any(String),
            `${owner}:false`,
          ),
        );
        expect(result.current).toEqual({ status: 'unavailable' });
        expect(mockAccount).toHaveBeenCalledTimes(1);
        expect(mockMessengerCall).toHaveBeenCalledTimes(2);
      });

      it.each([
        [PredictError.from(PredictErrorCode.GEO_BLOCKED), 'ready', 168.13],
        [new Error('503'), 'error', undefined],
        [
          PredictError.from(PredictErrorCode.UNAUTHENTICATED),
          'error',
          undefined,
        ],
      ] as const)(
        'projects a failed refresh (%s) over a known positive total',
        async (error, status, valueUsd) => {
          mockMessengerCall
            .mockResolvedValueOnce(KALSHI_SUMMARY)
            .mockRejectedValueOnce(error);
          const client = createClient();
          const { result } = renderValue(client);
          await waitFor(() => expect(result.current.status).toBe('ready'));
          await refreshSummary(client);
          expect(mockMessengerCall).toHaveBeenCalledTimes(2);
          await waitFor(() =>
            expect(result.current).toEqual({ status, valueUsd }),
          );
        },
      );

      it.each([
        PredictErrorCode.GEO_BLOCKED,
        PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED,
      ])('hides a %s refusal when there is no known balance', async (code) => {
        mockMessengerCall.mockRejectedValueOnce(PredictError.from(code));
        mockAccount.mockResolvedValue({ state: 'none' });
        const { result } = renderValue();
        await waitFor(() => expect(result.current.status).toBe('unavailable'));
        expect(mockAccount).toHaveBeenCalledTimes(
          code === PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED ? 1 : 0,
        );
      });

      it.each([
        ['venue', undefined, 'unavailable'],
        ['category', ['sports'], 'error'],
      ] as const)(
        'handles a %s restriction on Summary failure without a transient warning',
        async (_, categories, expected) => {
          mockReduxState = {
            engine: {
              backgroundState: {
                ...walletState('decision').engine.backgroundState,
                GeolocationController: { country: 'US', region: 'UT' },
              },
            },
          };
          mockMessengerCall
            .mockRejectedValueOnce(new Error('503'))
            .mockResolvedValueOnce({
              ...KALSHI_STATIC_VENUE_CATALOG,
              restrictions: [
                { effect: 'deny', country: 'US', region: 'US-UT', categories },
              ],
            });
          const frames: string[] = [];
          const { result } = renderHook(
            () => {
              const value = usePredictPortfolioValue();
              frames.push(value.status);
              return value;
            },
            { wrapper: createWrapper() },
          );
          await waitFor(() => expect(result.current.status).toBe(expected));
          expect(
            frames.every(
              (status) => status === 'loading' || status === expected,
            ),
          ).toBe(true);
        },
      );

      it('skips the Summary and hides the row before Kalshi setup', () => {
        mockReduxState = walletState('terms');
        const { result } = renderValue();
        expectNothingRead();
        expect(mockAccount).not.toHaveBeenCalled();
        expect(result.current).toEqual({ status: 'unavailable' });
      });

      it('shows a warm positive Summary at the terms step without a read, and hides it for another wallet', async () => {
        mockReduxState = walletState('terms');
        const client = createClient();
        client.setQueryData(SUMMARY_KEY, KALSHI_SUMMARY);
        const { result, rerender } = renderValue(client);
        expect(result.current).toEqual({ status: 'ready', valueUsd: 168.13 });
        expectNothingRead();
        expect(mockAccount).not.toHaveBeenCalled();
        mockReduxState = walletState('terms', 'other');
        rerender(undefined);
        expect(result.current).toEqual({ status: 'unavailable' });
        await waitFor(() =>
          expect(client.getQueryData(SUMMARY_KEY)).toBeUndefined(),
        );
        expectNothingRead();
        expect(mockAccount).not.toHaveBeenCalled();
      });

      it('does not refetch the account check on focus or reconnect after lock before React commits', async () => {
        resetKalshiOnboardingStatusForTesting();
        const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
        const wasFocused = focusManager.isFocused();
        const wasOnline = onlineManager.isOnline();
        try {
          mockAccount.mockResolvedValueOnce({ state: 'none' });
          const { result, rerender } = renderValue();
          await waitFor(() =>
            expect(result.current).toEqual({ status: 'unavailable' }),
          );
          expect(mockAccount).toHaveBeenCalledTimes(1);
          mockAccount.mockClear();
          mockReduxState = walletState('decision', owner, false);
          now.mockReturnValue(61_001);
          await act(async () => {
            focusManager.setFocused(false);
            focusManager.setFocused(true);
            onlineManager.setOnline(false);
            onlineManager.setOnline(true);
          });
          expect(mockAccount).not.toHaveBeenCalled();
          rerender(undefined);
          expect(result.current).toEqual({ status: 'unavailable' });
          expect(mockAccount).not.toHaveBeenCalled();
        } finally {
          now.mockRestore();
          focusManager.setFocused(wasFocused);
          onlineManager.setOnline(wasOnline);
        }
      });

      it('shares the cold start check and waits for activation before requesting a Summary', async () => {
        mockReduxState = walletState(undefined, 'new-owner');
        mockAccount.mockResolvedValue({ state: 'none' });
        mockMessengerCall.mockResolvedValue(KALSHI_SUMMARY);
        const { result } = renderHook(
          () => [usePredictPortfolioValue(), usePredictPortfolioValue()],
          { wrapper: createWrapper() },
        );
        expect(result.current[0].status).toBe('loading');
        await waitFor(() =>
          expect(result.current[0].status).toBe('unavailable'),
        );
        expect(mockAccount).toHaveBeenCalledTimes(1);
        expectNothingRead();
        act(() => recordKalshiOnboardingStatus('new-owner', 'active'));
        await waitFor(() =>
          expect(result.current[1]).toEqual({
            status: 'ready',
            valueUsd: 168.13,
          }),
        );
        expect(mockMessengerCall).toHaveBeenCalledTimes(1);
      });
    });

    it("is the Venue's Portfolio Summary total, never the legacy value", async () => {
      givenPredict({ venue: KALSHI });
      mockMessengerCall.mockResolvedValue(KALSHI_SUMMARY);

      const { result } = renderHook(() => usePredictPortfolioValue(), {
        wrapper: createWrapper(),
      });

      expect(result.current).toEqual({ status: 'loading' });
      await waitFor(() =>
        expect(result.current).toEqual({ status: 'ready', valueUsd: 168.13 }),
      );
      expect(mockMessengerCall.mock.calls).toEqual([
        ['PredictPortfolioService:getPortfolioSummary', 'kalshi'],
      ]);
    });

    it('switches branch in the render that changes the Venue', async () => {
      givenPredict();
      mockMessengerCall.mockReturnValue(new Promise(() => undefined));
      const { result, rerender } = renderHook(
        () => usePredictPortfolioValue(),
        { wrapper: createWrapper() },
      );
      await waitFor(() =>
        expect(result.current).toEqual({ status: 'ready', valueUsd: 41.75 }),
      );

      givenPredict({ venue: KALSHI });
      rerender(undefined);

      expect(result.current).toEqual({ status: 'loading' });
    });

    it('never ensures Polygon or reads the legacy portfolio', async () => {
      givenPredict({ venue: KALSHI });

      await expectInactiveHookHasNoSideEffects({
        useInactiveHook: usePredictPortfolioValue,
        sideEffects: [
          mockEnsurePolygonNetworkExists,
          mockGetBalance,
          mockGetPositions,
        ],
        wrapper: createWrapper(),
      });
    });

    it('keeps a zero Kalshi balance ready and Kalshi errors as error regardless of Polymarket restriction', async () => {
      mockReduxState = {
        engine: {
          backgroundState: {
            ...walletState('decision').engine.backgroundState,
            PredictController: {
              eligibility: { status: 'ineligible', country: 'US' },
            },
          },
        },
      };
      markPolymarketEdgeBlocked();
      givenPredict({ venue: KALSHI });
      mockMessengerCall.mockResolvedValue({
        ...KALSHI_SUMMARY,
        totalValue: '0',
      });

      const { result } = renderHook(() => usePredictPortfolioValue(), {
        wrapper: createWrapper(),
      });

      await waitFor(() =>
        expect(result.current).toEqual({ status: 'ready', valueUsd: 0 }),
      );

      mockMessengerCall.mockRejectedValue(new Error('Summary failed'));
      const errorHook = renderHook(() => usePredictPortfolioValue(), {
        wrapper: createWrapper(),
      });

      await waitFor(() =>
        expect(errorHook.result.current).toEqual({ status: 'error' }),
      );
    });
  });

  it('is unavailable, and reads nothing, while Predict is unavailable', async () => {
    givenPredict({ available: false });

    await expectInactiveHookHasNoSideEffects({
      useInactiveHook: usePredictPortfolioValue,
      sideEffects: [
        mockMessengerCall,
        mockEnsurePolygonNetworkExists,
        mockGetBalance,
        mockGetPositions,
      ],
      wrapper: createWrapper(),
    });
    const { result } = renderHook(() => usePredictPortfolioValue(), {
      wrapper: createWrapper(),
    });
    expect(result.current).toEqual({ status: 'unavailable' });
  });

  it('is loading, and reads nothing, while the Active Venue resolves', () => {
    givenPredict({ venue: { status: 'resolving' } });

    const { result } = renderHook(() => usePredictPortfolioValue(), {
      wrapper: createWrapper(),
    });

    expect(result.current).toEqual({ status: 'loading' });
    expectNothingRead();
  });
});
