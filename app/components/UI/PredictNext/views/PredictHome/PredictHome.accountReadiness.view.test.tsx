import '../../../../../../tests/component-view/mocks';
import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { focusManager, onlineManager } from '@tanstack/react-query';
import { Text } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import {
  configurePredictNextFeeds,
  makePredictNextSummary,
  messengerCall,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { findTrackedEvent } from '../../../../../../tests/component-view/helpers/analytics';
import { createEngineStateHarness } from '../../../../../../tests/component-view/helpers/createEngineStateHarness';
import { createComponentViewQueryClient } from '../../../../../../tests/component-view/render';
import {
  PREDICT_KALSHI_KEYRING_ID,
  renderPredictNext,
} from '../../../../../../tests/component-view/renderers/predictNext';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { recordKalshiOnboardingStatus } from '../../accountReadiness';
import { KalshiOnboardingClient } from '../../adapters/remote/KalshiOnboardingClient';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import type { KalshiOnboardingStatus } from '../../contracts/v1/onboarding';
import { PredictError, PredictErrorCode } from '../../errors';
import { usePredictPortfolioValue } from '../../portfolio';
import { portfolioQueries } from '../../queries/portfolioQueries';
import { PredictHomeTestIds as Ids } from './PredictHome.testIds';

const READ_DEVICE_AUTH = 'PredictDeviceAuthService:getA2t';
const READ_SUMMARY = 'PredictPortfolioService:getPortfolioSummary';
const READ_POSITIONS = 'PredictPortfolioService:getPositions';
const GEO_BLOCKED = { country: 'PT' };
const APPROVED = { step: 'decision', status: 'approved' } as const;
const APPROVED_WITH_READ = { ...APPROVED, canReadStatus: true };
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

const readActions = (action: string): unknown[][] =>
  messengerCall.mock.calls.filter(([name]) => name === action);

const mockDeviceAuthRead = (read: () => Promise<unknown>): void => {
  const fixture = messengerCall.getMockImplementation();
  messengerCall.mockImplementation((action: string, ...args: unknown[]) =>
    action === READ_DEVICE_AUTH ? read() : fixture?.(action, ...args),
  );
};

const expectHomeViewed = async (
  trackEvent: jest.SpyInstance,
  balanceState: string,
): Promise<void> =>
  waitFor(() =>
    expect(
      findTrackedEvent(
        trackEvent,
        MetaMetricsEvents.PREDICT_HOME_VIEWED.category,
      )?.properties,
    ).toEqual(expect.objectContaining({ balance_state: balanceState })),
  );

/** A Home Viewed with no `balance_state`: an account that is not set up
 * has no balance to report. */
const expectHomeViewedWithoutBalanceState = async (
  trackEvent: jest.SpyInstance,
): Promise<void> =>
  waitFor(() => {
    const properties = findTrackedEvent(
      trackEvent,
      MetaMetricsEvents.PREDICT_HOME_VIEWED.category,
    )?.properties;
    expect(properties).toBeDefined();
    expect(properties).not.toHaveProperty('balance_state');
  });

/** An account that is not set up still reads its Summary, to find funds a
 * wrong readiness would hide, but never its Positions. */
const expectNoPositionsRead = (): void => {
  expect(readActions(READ_POSITIONS)).toHaveLength(0);
};

const EMPTY_SUMMARY = makePredictNextSummary({
  availableBalance: '0',
  positionsValue: '0',
  claimableValue: '0',
  totalValue: '0',
  unrealizedPnl: '0',
});

const WalletHomeValueProbe = () => {
  const value = usePredictPortfolioValue();
  return <Text testID="wallet-home-value">{value.status}</Text>;
};

const expectNoBalanceOrActions = (
  view: ReturnType<typeof renderPredictNext>,
): void => {
  expect(view.queryByTestId(Ids.BALANCE)).not.toBeOnTheScreen();
  expect(view.queryByTestId(Ids.BALANCE_AMOUNT)).not.toBeOnTheScreen();
  expect(view.queryByTestId(Ids.BALANCE_LOADING)).not.toBeOnTheScreen();
  expect(view.queryByTestId(Ids.BALANCE_ERROR)).not.toBeOnTheScreen();
  expect(view.queryByTestId(Ids.BALANCE_RETRY)).not.toBeOnTheScreen();
  expect(view.queryByTestId(Ids.ACTIONS)).not.toBeOnTheScreen();
};

describe('Predict Home account readiness', () => {
  beforeEach(() => {
    messengerCall.mockReset();
    // No funds: an unready account with funds keeps its balance and actions.
    configurePredictNextFeeds({ summary: EMPTY_SUMMARY });
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    jest.restoreAllMocks();
  });

  it('shows the balance and portfolio actions for an active account', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const queryClient = createComponentViewQueryClient();
    queryClient.setQueryData(
      portfolioQueries.getPortfolioSummary(KALSHI_VENUE_ID).queryKey,
      makePredictNextSummary(),
    );

    const view = renderPredictNext(false, { queryClient });

    await expectHomeViewed(trackEvent, 'ready');
    await waitFor(() =>
      expect(view.getByTestId(Ids.BALANCE_AMOUNT)).toHaveTextContent('$168.13'),
    );
    expect(view.getByTestId(Ids.POSITIONS)).toBeOnTheScreen();
    expect(view.getByTestId(Ids.ADD_FUNDS)).toBeOnTheScreen();
    expect(view.getByTestId(Ids.WITHDRAW)).toBeOnTheScreen();
  });

  it('shows portfolio actions with a zero balance', async () => {
    configurePredictNextFeeds({
      summary: makePredictNextSummary({
        availableBalance: '0',
        positionsValue: '0',
        totalValue: '0',
      }),
    });

    const view = renderPredictNext();

    await waitFor(() =>
      expect(view.getByTestId(Ids.BALANCE_AMOUNT)).toHaveTextContent('$0.00'),
    );
    expect(view.getByTestId(Ids.ACTIONS)).toBeOnTheScreen();
    expect(view.queryByTestId(Ids.BALANCE_ERROR)).not.toBeOnTheScreen();
  });

  it.each([
    ['setup required', { step: 'terms', status: null }],
    ['identity setup in progress', { step: 'sumsub', status: 'none' }],
    ['decision pending', { step: 'decision', status: 'pending' }],
    [
      'approved without activation',
      { ...APPROVED, onboardingStatus: 'approved' },
    ],
    ['ineligible', { step: 'decision', status: 'rejected' }],
  ] as const)(
    'shows only the banner in the portfolio area for %s',
    async (_, kalshiAccount) => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');

      const view = renderPredictNext(false, { kalshiAccount });

      await expectHomeViewedWithoutBalanceState(trackEvent);
      expect(view.getByTestId(Ids.GET_STARTED_BANNER)).toBeOnTheScreen();
      expectNoBalanceOrActions(view);
      expect(view.queryByTestId(Ids.BALANCE_GEO_BLOCKED)).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(Ids.ACCOUNT_STATUS_UNAVAILABLE),
      ).not.toBeOnTheScreen();
      expectNoPositionsRead();
    },
  );

  it.each([
    ['setup required', { step: 'terms', status: null }],
    [
      'approved without activation',
      { ...APPROVED, onboardingStatus: 'approved' },
    ],
    ['ineligible', { step: 'decision', status: 'rejected' }],
    ['an account status that cannot be read', APPROVED],
  ] as const)(
    'shows the balance and portfolio actions for %s when the account holds funds',
    async (_, kalshiAccount) => {
      configurePredictNextFeeds({ summary: makePredictNextSummary() });

      const view = renderPredictNext(false, { kalshiAccount });

      // Add funds and Withdraw follow the Venue catalog, which can load after
      // the Summary, so wait for every action rather than the balance alone.
      await waitFor(() => {
        expect(view.getByTestId(Ids.BALANCE_AMOUNT)).toHaveTextContent(
          '$168.13',
        );
        expect(view.getByTestId(Ids.POSITIONS)).toBeOnTheScreen();
        expect(view.getByTestId(Ids.ADD_FUNDS)).toBeOnTheScreen();
        expect(view.getByTestId(Ids.WITHDRAW)).toBeOnTheScreen();
      });
      expect(
        view.queryByTestId(Ids.ACCOUNT_STATUS_UNAVAILABLE),
      ).not.toBeOnTheScreen();
    },
  );

  it('reports a ready balance on Home Viewed for an unready account with a cached funded Summary', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const queryClient = createComponentViewQueryClient();
    queryClient.setQueryData(
      portfolioQueries.getPortfolioSummary(KALSHI_VENUE_ID).queryKey,
      makePredictNextSummary(),
    );

    const view = renderPredictNext(false, {
      queryClient,
      kalshiAccount: { step: 'terms', status: null },
    });

    await expectHomeViewed(trackEvent, 'ready');
    expect(view.getByTestId(Ids.BALANCE_AMOUNT)).toHaveTextContent('$168.13');
    expect(view.getByTestId(Ids.ACTIONS)).toBeOnTheScreen();
  });

  it('waits for the Summary of an unready account before reporting Home Viewed', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    let resolveSummary: (summary: unknown) => void = () => undefined;
    const fixture = messengerCall.getMockImplementation();
    messengerCall.mockImplementation((action: string, ...args: unknown[]) =>
      action === READ_SUMMARY
        ? new Promise((resolve) => {
            resolveSummary = resolve;
          })
        : fixture?.(action, ...args),
    );

    const view = renderPredictNext(false, {
      kalshiAccount: { step: 'terms', status: null },
    });

    // The feeds have settled: an NFL event row is on screen.
    await view.findByTestId(Ids.event('kalshi', 'nfl-1'));
    expect(readActions(READ_SUMMARY)).toHaveLength(1);
    expect(
      findTrackedEvent(
        trackEvent,
        MetaMetricsEvents.PREDICT_HOME_VIEWED.category,
      ),
    ).toBeUndefined();

    await act(async () => resolveSummary(makePredictNextSummary()));

    await expectHomeViewed(trackEvent, 'ready');
  });

  it('keeps the balance and actions hidden when the Summary of an unready account fails', async () => {
    configurePredictNextFeeds({ summary: new Error('No venue session') });
    const queryClient = createComponentViewQueryClient();
    const summaryKey =
      portfolioQueries.getPortfolioSummary(KALSHI_VENUE_ID).queryKey;

    const view = renderPredictNext(false, {
      queryClient,
      kalshiAccount: { step: 'terms', status: null },
    });

    await waitFor(() =>
      expect(queryClient.getQueryState(summaryKey)?.status).toBe('error'),
    );
    // Let the query observer re-render Home with the failure.
    await act(async () => undefined);
    expect(view.getByTestId(Ids.GET_STARTED_BANNER)).toBeOnTheScreen();
    expectNoBalanceOrActions(view);
    expectNoPositionsRead();
  });

  it('does not fetch more pages from a cached portfolio while setup is required', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const queryClient = createComponentViewQueryClient();
    queryClient.setQueryData(
      portfolioQueries.getPositions(KALSHI_VENUE_ID, {
        status: ['open'],
        limit: 50,
      }).queryKey,
      {
        pages: [{ venueId: 'kalshi', positions: [], nextCursor: 'page-2' }],
        pageParams: [undefined],
      },
    );

    const view = renderPredictNext(false, {
      queryClient,
      kalshiAccount: { step: 'terms', status: null },
    });

    await expectHomeViewedWithoutBalanceState(trackEvent);
    expect(view.getByTestId(Ids.GET_STARTED_BANNER)).toBeOnTheScreen();
    expectNoBalanceOrActions(view);
    expectNoPositionsRead();
  });

  it('shows a skeleton while checking, then reads the portfolio once active', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    mockDeviceAuthRead(async () => new Promise(() => undefined));
    const view = renderPredictNext(false, {
      kalshiAccount: APPROVED_WITH_READ,
    });

    await waitFor(() => expect(readActions(READ_DEVICE_AUTH)).toHaveLength(1));
    await expectHomeViewed(trackEvent, 'loading');
    expect(view.getByTestId(Ids.BALANCE_LOADING)).toBeOnTheScreen();
    expect(view.queryByTestId(Ids.ACTIONS)).not.toBeOnTheScreen();
    expectNoPositionsRead();

    act(() =>
      recordKalshiOnboardingStatus(PREDICT_KALSHI_KEYRING_ID, 'active'),
    );

    await view.findByTestId(Ids.BALANCE_AMOUNT);
    expect(view.getByTestId(Ids.ACTIONS)).toBeOnTheScreen();
    expect(readActions(READ_SUMMARY)).toHaveLength(1);
    expect(readActions(READ_POSITIONS)).toHaveLength(1);
  });

  it('settles Predict Home after Wallet Home rechecks a refused account', async () => {
    configurePredictNextFeeds({ summary: EMPTY_SUMMARY });
    let resolveRecheck: (status: KalshiOnboardingStatus) => void = () =>
      undefined;
    const recheckStatus = new Promise<KalshiOnboardingStatus>((resolve) => {
      resolveRecheck = resolve;
    });
    const lookup = jest
      .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
      .mockResolvedValueOnce({ state: 'active' })
      .mockReturnValueOnce(recheckStatus);
    const queryClient = createComponentViewQueryClient();
    const view = renderPredictNext(false, {
      queryClient,
      kalshiAccount: { ...APPROVED_WITH_READ, onboardingStatus: 'active' },
      extra: WalletHomeValueProbe,
    });

    await waitFor(() =>
      expect(view.getByTestId('wallet-home-value')).toHaveTextContent('ready'),
    );
    await waitFor(() =>
      expect(view.getByTestId(Ids.BALANCE_AMOUNT)).toHaveTextContent('$0.00'),
    );
    expect(lookup).toHaveBeenCalledTimes(1);

    configurePredictNextFeeds({
      summary: PredictError.from(PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED),
    });
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey:
          portfolioQueries.getPortfolioSummary(KALSHI_VENUE_ID).queryKey,
      });
    });
    await waitFor(() => expect(lookup).toHaveBeenCalledTimes(2));
    expect(view.getByTestId(Ids.BALANCE_LOADING)).toBeOnTheScreen();

    configurePredictNextFeeds({ summary: EMPTY_SUMMARY });
    await act(async () => resolveRecheck({ state: 'active' }));

    await waitFor(() =>
      expect(view.getByTestId('wallet-home-value')).toHaveTextContent('ready'),
    );
    await waitFor(() =>
      expect(view.getByTestId(Ids.BALANCE_AMOUNT)).toHaveTextContent('$0.00'),
    );
    expect(view.queryByTestId(Ids.BALANCE_LOADING)).not.toBeOnTheScreen();
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('does not read the account status on focus or reconnect after locking before React commits', async () => {
    const wasFocused = focusManager.isFocused();
    const wasOnline = onlineManager.isOnline();
    mockDeviceAuthRead(async () => {
      throw new Error('Device auth failed');
    });
    const queryClient = createComponentViewQueryClient();
    const view = renderPredictNext(false, {
      queryClient,
      kalshiAccount: APPROVED_WITH_READ,
      extra: WalletHomeValueProbe,
    });

    await view.findByTestId(Ids.ACCOUNT_STATUS_UNAVAILABLE);
    await waitFor(() =>
      expect(readActions(READ_DEVICE_AUTH).length).toBeGreaterThan(0),
    );
    await waitFor(() =>
      expect(
        queryClient
          .getQueryCache()
          .findAll({ queryKey: ['predict.kalshi.account'] })
          .every((query) => query.state.fetchStatus === 'idle'),
      ).toBe(true),
    );
    await act(async () => {
      await Promise.resolve();
    });
    const readsBefore = readActions(READ_DEVICE_AUTH).length;
    const keyring = createEngineStateHarness(view.store, 'KeyringController');
    try {
      const keyringState =
        view.store.getState().engine.backgroundState.KeyringController;
      await act(async () => {
        // Publish the lock and the focus/reconnect events in one batch, before
        // React commits the locked tree that disables the account check.
        keyring.publish({ ...keyringState, isUnlocked: false });
        focusManager.setFocused(false);
        focusManager.setFocused(true);
        onlineManager.setOnline(false);
        onlineManager.setOnline(true);
      });
      await act(async () => {
        await Promise.resolve();
      });
    } finally {
      keyring.cleanup();
      focusManager.setFocused(wasFocused);
      onlineManager.setOnline(wasOnline);
    }

    expect(readActions(READ_DEVICE_AUTH)).toHaveLength(readsBefore);
  });

  it('shows only the banner while a completed read still lags an approved KYC decision', async () => {
    const view = renderPredictNext(false, {
      kalshiAccount: { step: 'decision', status: 'pending' },
    });
    await view.findByTestId(Ids.GET_STARTED_BANNER);
    act(() =>
      recordKalshiOnboardingStatus(PREDICT_KALSHI_KEYRING_ID, 'kyc_review'),
    );

    const kyc = createEngineStateHarness(
      view.store,
      'VendorOnboardingController',
    );
    const onboardingState =
      view.store.getState().engine.backgroundState.VendorOnboardingController;
    try {
      act(() =>
        kyc.publish({
          ...onboardingState,
          vendors: {
            ...onboardingState.vendors,
            kalshi: {
              step: { id: 'decision' },
              status: 'approved',
              reasons: [],
              mfaCompleted: false,
              pendingConsents: null,
            },
          },
        }),
      );
    } finally {
      kyc.cleanup();
    }

    expect(await view.findByText('Identity verified')).toBeOnTheScreen();
    expect(
      view.queryByTestId(Ids.ACCOUNT_STATUS_UNAVAILABLE),
    ).not.toBeOnTheScreen();
    expectNoBalanceOrActions(view);
    expectNoPositionsRead();
  });

  it('retries the account status read after a failure instead of retrying the balance', async () => {
    const error = new Error('Device auth failed');
    let failRetry: (error: Error) => void = () => undefined;
    const readStatus = jest
      .fn(
        async () =>
          new Promise<never>((_, reject) => {
            failRetry = reject;
          }),
      )
      .mockRejectedValueOnce(error);
    mockDeviceAuthRead(readStatus);
    const view = renderPredictNext(false, {
      kalshiAccount: APPROVED_WITH_READ,
    });

    await waitFor(() => {
      expect(
        view.getByTestId(Ids.ACCOUNT_STATUS_UNAVAILABLE),
      ).toBeOnTheScreen();
      expect(view.getByTestId(Ids.ACCOUNT_STATUS_RETRY)).toBeOnTheScreen();
    });
    expect(readActions(READ_DEVICE_AUTH)).toHaveLength(1);
    expectNoBalanceOrActions(view);

    fireEvent.press(view.getByTestId(Ids.ACCOUNT_STATUS_RETRY));

    // Keep the retry in flight until Home shows that it is checking again.
    await view.findByTestId(Ids.BALANCE_LOADING);
    await waitFor(() => expect(readActions(READ_DEVICE_AUTH)).toHaveLength(2));
    failRetry(error);

    await view.findByTestId(Ids.ACCOUNT_STATUS_RETRY);
    expectNoBalanceOrActions(view);
    expectNoPositionsRead();
  });

  it('omits retry when the account status read cannot run', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');

    const view = renderPredictNext(false, { kalshiAccount: APPROVED });

    await view.findByTestId(Ids.ACCOUNT_STATUS_UNAVAILABLE);
    await expectHomeViewedWithoutBalanceState(trackEvent);
    expect(view.queryByTestId(Ids.ACCOUNT_STATUS_RETRY)).not.toBeOnTheScreen();
    expect(readActions(READ_DEVICE_AUTH)).toHaveLength(0);
    expectNoBalanceOrActions(view);
    expectNoPositionsRead();
  });

  it('omits retry after an account status failure while offline', async () => {
    netInfoMock.__setMockNetInfo({ type: 'none', isInternetReachable: false });
    mockDeviceAuthRead(async () => {
      throw new Error('Offline');
    });

    const view = renderPredictNext(false, {
      kalshiAccount: APPROVED_WITH_READ,
    });

    await view.findByTestId(Ids.ACCOUNT_STATUS_UNAVAILABLE);
    expect(view.queryByTestId(Ids.ACCOUNT_STATUS_RETRY)).not.toBeOnTheScreen();
    expect(readActions(READ_DEVICE_AUTH)).toHaveLength(1);
    expectNoPositionsRead();
  });

  it.each([
    ['ready', { ...APPROVED, onboardingStatus: 'active' }, true],
    ['unready', { step: 'terms', status: null }, false],
  ] as const)(
    'shows the regional message for a %s account',
    async (_, kalshiAccount, ready) => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');

      const view = renderPredictNext(false, {
        kalshiAccount,
        geolocation: GEO_BLOCKED,
      });

      await view.findByTestId(Ids.BALANCE_GEO_BLOCKED);
      await expectHomeViewed(trackEvent, 'geo_blocked');
      expect(view.queryByTestId(Ids.BALANCE_AMOUNT)).not.toBeOnTheScreen();
      if (ready) {
        expect(view.getByTestId(Ids.ACTIONS)).toBeOnTheScreen();
      } else {
        expect(view.queryByTestId(Ids.ACTIONS)).not.toBeOnTheScreen();
        expectNoPositionsRead();
      }
    },
  );
});
