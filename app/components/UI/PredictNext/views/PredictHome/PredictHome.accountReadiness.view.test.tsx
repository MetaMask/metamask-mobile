import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import type { VendorOnboardingControllerState } from '@metamask/kyc-controller';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import {
  configurePredictNextFeeds,
  makePredictNextSummary,
  messengerCall,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { findTrackedEvent } from '../../../../../../tests/component-view/helpers/analytics';
import { createEngineStateHarness } from '../../../../../../tests/component-view/helpers/createEngineStateHarness';
import {
  createComponentViewQueryClient,
  getRouteProbeTestId,
} from '../../../../../../tests/component-view/render';
import {
  PREDICT_KALSHI_KEYRING_ID,
  renderPredictNext,
} from '../../../../../../tests/component-view/renderers/predictNext';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { recordKalshiOnboardingStatus } from '../../accountReadiness';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { PredictNextRoutes } from '../../navigation/routes';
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

const expectNoPortfolioReads = (): void => {
  expect(readActions(READ_SUMMARY)).toHaveLength(0);
  expect(readActions(READ_POSITIONS)).toHaveLength(0);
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
    configurePredictNextFeeds();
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
      expectNoPortfolioReads();
    },
  );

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
    expectNoPortfolioReads();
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
    expectNoPortfolioReads();

    act(() =>
      recordKalshiOnboardingStatus(PREDICT_KALSHI_KEYRING_ID, 'active'),
    );

    await view.findByTestId(Ids.BALANCE_AMOUNT);
    expect(view.getByTestId(Ids.ACTIONS)).toBeOnTheScreen();
    expect(readActions(READ_SUMMARY)).toHaveLength(1);
    expect(readActions(READ_POSITIONS)).toHaveLength(1);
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
    expectNoPortfolioReads();
  });

  describe('after the verified card was closed', () => {
    type KalshiVendorState =
      VendorOnboardingControllerState['vendors']['kalshi'];

    const readKalshi = (
      view: ReturnType<typeof renderPredictNext>,
    ): KalshiVendorState =>
      view.store.getState().engine.backgroundState.VendorOnboardingController
        .vendors.kalshi;

    const publishKalshi = (
      view: ReturnType<typeof renderPredictNext>,
      kalshi?: KalshiVendorState,
    ): void => {
      const kyc = createEngineStateHarness(
        view.store,
        'VendorOnboardingController',
      );
      const onboardingState =
        view.store.getState().engine.backgroundState.VendorOnboardingController;
      const { kalshi: _previous, ...otherVendors } = onboardingState.vendors;
      try {
        act(() =>
          kyc.publish({
            ...onboardingState,
            vendors: kalshi ? { ...otherVendors, kalshi } : otherVendors,
          }),
        );
      } finally {
        kyc.cleanup();
      }
    };

    const renderAfterClosingVerified = async () => {
      const view = renderPredictNext(undefined, {
        kalshiAccount: { ...APPROVED, onboardingStatus: 'approved' },
      });
      await view.findByText('Identity verified');
      fireEvent.press(view.getByTestId(Ids.GET_STARTED_BANNER_DISMISS));
      expect(view.queryByTestId(Ids.GET_STARTED_BANNER)).not.toBeOnTheScreen();
      return view;
    };

    it('offers KYC again once the Kalshi onboarding is reset', async () => {
      const view = await renderAfterClosingVerified();

      publishKalshi(view);

      await view.findByText('Get started in a few steps');
      fireEvent.press(view.getByTestId(Ids.GET_STARTED_BANNER));
      await waitFor(() =>
        expect(
          view.getByTestId(
            getRouteProbeTestId(PredictNextRoutes.KALSHI_ONBOARDING),
          ),
        ).toBeOnTheScreen(),
      );
    });

    it('keeps the verified card closed when kyc-api answers verified straight after a reset', async () => {
      const view = await renderAfterClosingVerified();
      const verified = readKalshi(view);

      publishKalshi(view);
      await view.findByText('Get started in a few steps');
      publishKalshi(view, verified);

      await waitFor(() =>
        expect(
          view.queryByTestId(Ids.GET_STARTED_BANNER),
        ).not.toBeOnTheScreen(),
      );
      expect(view.store.getState().banners.dismissedBanners).toContain(
        'predict-kalshi-kyc-verified',
      );
    });

    it('shows the verified card again when the user is verified after a reset', async () => {
      const view = await renderAfterClosingVerified();
      const verified = readKalshi(view);

      publishKalshi(view);
      publishKalshi(view, {
        ...verified,
        step: { id: 'mfa' },
        status: 'none',
      } as KalshiVendorState);
      await view.findByText('Get started in a few steps');
      publishKalshi(view, verified);

      await waitFor(() =>
        expect(
          view.getByTestId(Ids.GET_STARTED_BANNER_DISMISS),
        ).toBeOnTheScreen(),
      );
      expect(view.getByText('Identity verified')).toBeOnTheScreen();
    });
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
    expectNoPortfolioReads();
  });

  it('omits retry when the account status read cannot run', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');

    const view = renderPredictNext(false, { kalshiAccount: APPROVED });

    await view.findByTestId(Ids.ACCOUNT_STATUS_UNAVAILABLE);
    await expectHomeViewedWithoutBalanceState(trackEvent);
    expect(view.queryByTestId(Ids.ACCOUNT_STATUS_RETRY)).not.toBeOnTheScreen();
    expect(readActions(READ_DEVICE_AUTH)).toHaveLength(0);
    expectNoBalanceOrActions(view);
    expectNoPortfolioReads();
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
    expectNoPortfolioReads();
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
        expectNoPortfolioReads();
      }
    },
  );
});
