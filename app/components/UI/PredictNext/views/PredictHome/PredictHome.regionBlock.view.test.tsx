import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import {
  renderPredictNext,
  type PredictNextGeolocation,
} from '../../../../../../tests/component-view/renderers/predictNext';
import { getRouteProbeTestId } from '../../../../../../tests/component-view/render';
import {
  configurePredictNextCatalog,
  configurePredictNextFeeds,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { strings } from '../../../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import { PredictNextRoutes } from '../../navigation/routes';
import { VenueUnavailableSheetTestIds } from '../../venueRestrictions';
import { PredictWithdrawFlowTestIds } from '../PredictWithdrawFlow/internal/PredictWithdrawFlow.testIds';
import { PredictHomeTestIds } from './PredictHome.testIds';

const PORTUGAL: PredictNextGeolocation = { country: 'PT' };
const UTAH: PredictNextGeolocation = { country: 'US', region: 'UT' };

const renderHomeIn = (geolocation?: PredictNextGeolocation) =>
  renderPredictNext(false, { geolocation });

const blockedEvents = (trackEvent: jest.SpyInstance) =>
  trackEvent.mock.calls.filter(
    ([event]) => event.name === MetaMetricsEvents.PREDICT_BLOCKED.category,
  );

describe('PredictHome where Kalshi is blocked by location', () => {
  beforeEach(() => {
    configurePredictNextFeeds();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the regional message in place of the balance', async () => {
    const view = renderHomeIn(PORTUGAL);

    expect(
      await view.findByTestId(PredictHomeTestIds.BALANCE_GEO_BLOCKED),
    ).toHaveTextContent(strings('predict_next.unavailable_in_region'));
    expect(
      view.queryByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
    ).not.toBeOnTheScreen();
  });

  it('opens the unavailable sheet from Add funds instead of the deposit, and reports one blocked attempt', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderHomeIn(PORTUGAL);

    fireEvent.press(await view.findByTestId(PredictHomeTestIds.ADD_FUNDS));

    expect(
      await view.findByTestId(VenueUnavailableSheetTestIds.SHEET),
    ).toBeOnTheScreen();
    expect(
      view.getByText(strings('predict_next.venue_unavailable.title')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(VenueUnavailableSheetTestIds.DESCRIPTION),
    ).toHaveTextContent(
      "Kalshi isn't available in your region. You can still cash out your positions and withdraw your funds.",
    );
    expect(
      view.queryByTestId(getRouteProbeTestId(PredictNextRoutes.DEPOSIT)),
    ).not.toBeOnTheScreen();
    expect(blockedEvents(trackEvent)).toEqual([
      [
        expect.objectContaining({
          // The seam stamps the shared properties on top, so assert the
          // blocked-action properties rather than the whole bag.
          properties: expect.objectContaining({
            venue: 'kalshi',
            predict_implementation: 'next',
            block_reason: 'geo_blocked',
            error_code: 'GEO_BLOCKED',
            attempted_action: 'deposit',
          }),
        }),
      ],
    ]);
  });

  it('closes the sheet from Got it and reports each later attempt again', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderHomeIn(PORTUGAL);
    fireEvent.press(await view.findByTestId(PredictHomeTestIds.ADD_FUNDS));
    await view.findByTestId(VenueUnavailableSheetTestIds.SHEET);

    await act(async () => {
      fireEvent.press(view.getByTestId(VenueUnavailableSheetTestIds.CLOSE));
    });

    await waitFor(() =>
      expect(
        view.queryByTestId(VenueUnavailableSheetTestIds.SHEET),
      ).not.toBeOnTheScreen(),
    );
    fireEvent.press(view.getByTestId(PredictHomeTestIds.ADD_FUNDS));
    expect(
      await view.findByTestId(VenueUnavailableSheetTestIds.SHEET),
    ).toBeOnTheScreen();
    expect(blockedEvents(trackEvent)).toHaveLength(2);
  });

  it('ignores repeated taps while the unavailable sheet is already open', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderHomeIn(PORTUGAL);
    const addFunds = await view.findByTestId(PredictHomeTestIds.ADD_FUNDS);

    fireEvent.press(addFunds);
    fireEvent.press(addFunds);

    expect(
      await view.findByTestId(VenueUnavailableSheetTestIds.SHEET),
    ).toBeOnTheScreen();
    expect(blockedEvents(trackEvent)).toHaveLength(1);
  });

  it('opens the unavailable sheet from the get-started banner instead of onboarding', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderPredictNext(false, {
      geolocation: PORTUGAL,
      kalshiAccount: { step: 'terms', status: null },
    });
    // The block applies once the catalog has loaded.
    await view.findByTestId(PredictHomeTestIds.BALANCE_GEO_BLOCKED);

    fireEvent.press(view.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(
      await view.findByTestId(VenueUnavailableSheetTestIds.SHEET),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(
        getRouteProbeTestId(PredictNextRoutes.KALSHI_ONBOARDING),
      ),
    ).not.toBeOnTheScreen();
    expect(blockedEvents(trackEvent)).toEqual([
      [
        expect.objectContaining({
          properties: expect.objectContaining({ attempted_action: 'setup' }),
        }),
      ],
    ]);
  });

  it('still opens Withdraw', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderHomeIn(PORTUGAL);

    fireEvent.press(await view.findByTestId(PredictHomeTestIds.WITHDRAW));

    expect(
      await view.findByTestId(PredictWithdrawFlowTestIds.SCREEN),
    ).toBeOnTheScreen();
    expect(blockedEvents(trackEvent)).toEqual([]);
  });

  it('never reports a block while the user only browses', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderHomeIn(PORTUGAL);

    await view.findByTestId(PredictHomeTestIds.BALANCE_GEO_BLOCKED);

    expect(blockedEvents(trackEvent)).toEqual([]);
  });

  it.each<[string, PredictNextGeolocation | undefined, unknown]>([
    ['a user in the US', UTAH, KALSHI_STATIC_VENUE_CATALOG],
    ['an unknown location', undefined, KALSHI_STATIC_VENUE_CATALOG],
    [
      'a catalog without restrictions',
      PORTUGAL,
      { ...KALSHI_STATIC_VENUE_CATALOG, restrictions: undefined },
    ],
  ])(
    'shows the balance and opens the deposit for %s',
    async (_, geolocation, catalog) => {
      configurePredictNextCatalog(catalog);
      const view = renderHomeIn(geolocation);

      expect(
        await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
      ).toBeOnTheScreen();
      fireEvent.press(await view.findByTestId(PredictHomeTestIds.ADD_FUNDS));

      expect(
        await view.findByTestId(getRouteProbeTestId(PredictNextRoutes.DEPOSIT)),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(VenueUnavailableSheetTestIds.SHEET),
      ).not.toBeOnTheScreen();
    },
  );
});
