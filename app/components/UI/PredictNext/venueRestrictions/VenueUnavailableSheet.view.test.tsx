import '../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import Engine from '../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { updateBgState } from '../../../../core/redux/slices/engine';
import { analytics } from '../../../../util/analytics/analytics';
import { strings } from '../../../../../locales/i18n';
import {
  BOTH_VENUES_PREDICT_CONFIG,
  configurePredictNextFeeds,
  messengerCall,
  predictVenueState,
} from '../../../../../tests/component-view/fixtures/predictNext';
import {
  renderPredictRoot,
  type PredictNextGeolocation,
  type RenderPredictRootOptions,
} from '../../../../../tests/component-view/renderers/predictNext';
import { createComponentViewQueryClient } from '../../../../../tests/component-view/render';
import { PredictMarketListSelectorsIDs } from '../../Predict/Predict.testIds';
import type { PredictConfig } from '../config/predictConfig';
import type { PredictConfiguredVenue } from '../implementation';
import { marketDataQueries } from '../queries/marketDataQueries';
import type { PredictVenueId } from '../types';
import { PredictHomeTestIds } from '../views/PredictHome/PredictHome.testIds';
import { VenueUnavailableSheetTestIds } from './VenueUnavailableSheet.testIds';

const PORTUGAL: PredictNextGeolocation = { country: 'PT' };
const KALSHI_VENUE_ID = 'kalshi' as PredictVenueId;
const KALSHI = strings('predict_next.venue_selector.venues.kalshi');
const POLYMARKET = strings('predict_next.venue_selector.venues.polymarket');
const TERMS_URL = 'https://kalshi.com/regulatory/agreement';

const KALSHI_ONLY: PredictConfig = {
  enabled: true,
  venues: {
    polymarket: { enabled: false },
    kalshi: { enabled: true },
  },
  venueSelection: { enabled: true },
};

const VENUE_SELECTION_OFF: PredictConfig = {
  ...BOTH_VENUES_PREDICT_CONFIG,
  venueSelection: { enabled: false },
};

type RootView = ReturnType<typeof renderPredictRoot>;

const engine = Engine as unknown as { state: Record<string, unknown> };
const originalEngineState = engine.state;

let currentView: RootView | undefined;
let venueStatusResponse: { termsUrl?: string } | undefined;
let baseMessengerImplementation:
  | ((action: string, ...params: never[]) => unknown)
  | undefined;

const installMessenger = () => {
  baseMessengerImplementation = messengerCall.getMockImplementation();
  messengerCall.mockImplementation((action: string, ...params: unknown[]) => {
    if (action === 'PredictMarketDataService:getVenueStatus') {
      return Promise.resolve({
        venueId: 'kalshi',
        status: 'available',
        checkedAt: new Date().toISOString(),
        ...(venueStatusResponse?.termsUrl === undefined
          ? {}
          : { termsUrl: venueStatusResponse.termsUrl }),
      });
    }
    if (
      action === 'PredictVenueController:setVenueSelectionPreference' &&
      currentView
    ) {
      engine.state = {
        ...engine.state,
        PredictVenueController: {
          ...currentView.store.getState().engine.backgroundState
            .PredictVenueController,
          venueSelectionPreference: params[0] as PredictConfiguredVenue | null,
        },
      };
      currentView.store.dispatch(
        updateBgState({ key: 'PredictVenueController' }),
      );
      return undefined;
    }
    return baseMessengerImplementation?.(action, ...(params as never[]));
  });
};

const renderRoot = ({
  predictConfig = BOTH_VENUES_PREDICT_CONFIG,
  venueState = predictVenueState('kalshi'),
  geolocation = PORTUGAL,
  ...options
}: Partial<RenderPredictRootOptions> = {}) => {
  currentView = renderPredictRoot({
    predictConfig,
    venueState,
    geolocation,
    readyKalshi: true,
    isSignedIn: true,
    ...options,
  });
  return currentView;
};

const storedPreference = (view: RootView) =>
  view.store.getState().engine.backgroundState.PredictVenueController
    .venueSelectionPreference;

const blockedEvents = (trackEvent: jest.SpyInstance) =>
  trackEvent.mock.calls.filter(
    ([event]) => event.name === MetaMetricsEvents.PREDICT_BLOCKED.category,
  );

const openSheet = async (view: RootView) => {
  await view.findByTestId(PredictHomeTestIds.BALANCE_GEO_BLOCKED);
  await act(async () => {
    fireEvent.press(view.getByTestId(PredictHomeTestIds.ADD_FUNDS));
  });
  return view.findByTestId(VenueUnavailableSheetTestIds.SHEET);
};

describe('VenueUnavailableSheet', () => {
  beforeEach(() => {
    configurePredictNextFeeds();
    installMessenger();
    messengerCall.mockClear();
    venueStatusResponse = undefined;
    currentView = undefined;
  });

  afterEach(() => {
    currentView = undefined;
    engine.state = originalEngineState;
    jest.restoreAllMocks();
  });

  it('offers Polymarket when Kalshi is region-blocked', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderRoot();
    await openSheet(view);

    expect(
      view.getByText(strings('predict_next.venue_unavailable.title')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(VenueUnavailableSheetTestIds.DESCRIPTION),
    ).toHaveTextContent(
      strings('predict_next.venue_unavailable.description_switch', {
        venue: KALSHI,
        alternative: POLYMARKET,
      }),
    );
    expect(
      view.getByTestId(VenueUnavailableSheetTestIds.SWITCH),
    ).toHaveTextContent(
      strings('predict_next.venue_unavailable.switch_button', {
        alternative: POLYMARKET,
      }),
    );
    expect(
      view.queryByTestId(VenueUnavailableSheetTestIds.CLOSE),
    ).not.toBeOnTheScreen();
    expect(blockedEvents(trackEvent)).toEqual([
      [
        expect.objectContaining({
          properties: expect.objectContaining({
            venue: 'kalshi',
            predict_implementation: 'next',
            block_reason: 'geo_blocked',
            error_code: 'GEO_BLOCKED',
            attempted_action: 'deposit',
            resolution_offered: 'switch_venue',
          }),
        }),
      ],
    ]);
  });

  it('switches to Polymarket from the unavailable sheet', async () => {
    const view = renderRoot();
    await openSheet(view);

    await act(async () => {
      fireEvent.press(view.getByTestId(VenueUnavailableSheetTestIds.SWITCH));
      fireEvent.press(view.getByTestId(VenueUnavailableSheetTestIds.SWITCH));
    });

    await view.findByTestId(PredictMarketListSelectorsIDs.CONTAINER);
    expect(
      view.getByTestId(PredictMarketListSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(view.queryByTestId(PredictHomeTestIds.HOME)).not.toBeOnTheScreen();
    expect(storedPreference(view)).toBe('polymarket');
    expect(
      messengerCall.mock.calls.filter(
        ([action]) =>
          action === 'PredictVenueController:setVenueSelectionPreference',
      ),
    ).toHaveLength(1);
  });

  it('switches to Polymarket from a blocked Order Flow buy', async () => {
    const view = renderRoot();
    const card = await view.findByTestId(
      PredictHomeTestIds.event('kalshi', 'nfl-1'),
    );
    fireEvent.press(
      within(card).getByTestId(PredictHomeTestIds.gameQuote('nfl-1', 'away')),
    );
    await view.findByTestId(VenueUnavailableSheetTestIds.SHEET);

    await act(async () => {
      fireEvent.press(view.getByTestId(VenueUnavailableSheetTestIds.SWITCH));
    });

    await view.findByTestId(PredictMarketListSelectorsIDs.CONTAINER);
    expect(
      view.getByTestId(PredictMarketListSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(view.queryByTestId(PredictHomeTestIds.HOME)).not.toBeOnTheScreen();
    expect(storedPreference(view)).toBe('polymarket');
  });

  it.each<
    [string, PredictConfig, Partial<ReturnType<typeof predictVenueState>>]
  >([
    ['only Kalshi is rolled out', KALSHI_ONLY, predictVenueState('kalshi')],
    [
      'venue selection is off',
      VENUE_SELECTION_OFF,
      {
        venueSelectionPreference: null,
        sessionDefault: { venue: 'kalshi', source: 'geolocation' },
      },
    ],
  ])(
    'keeps the fallback copy and Got it when no other Venue is selectable (%s)',
    async (_, predictConfig, venueState) => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      const view = renderRoot({ predictConfig, venueState });
      await openSheet(view);

      expect(
        view.getByTestId(VenueUnavailableSheetTestIds.DESCRIPTION),
      ).toHaveTextContent(
        strings('predict_next.venue_unavailable.description', {
          venue: KALSHI,
        }),
      );
      expect(
        view.getByTestId(VenueUnavailableSheetTestIds.CLOSE),
      ).toHaveTextContent(strings('predict_next.venue_unavailable.button'));
      expect(
        view.queryByTestId(VenueUnavailableSheetTestIds.SWITCH),
      ).not.toBeOnTheScreen();
      expect(blockedEvents(trackEvent)).toEqual([
        [
          expect.objectContaining({
            properties: expect.objectContaining({
              block_reason: 'geo_blocked',
              attempted_action: 'deposit',
              resolution_offered: 'none',
            }),
          }),
        ],
      ]);
    },
  );

  it('opens the backend terms URL from the inline terms link', async () => {
    venueStatusResponse = { termsUrl: TERMS_URL };
    jest.spyOn(InAppBrowser, 'isAvailable').mockResolvedValue(true);
    const open = jest
      .spyOn(InAppBrowser, 'open')
      .mockResolvedValue({ type: 'cancel' });
    const view = renderRoot();
    await openSheet(view);

    const link = await view.findByTestId(
      VenueUnavailableSheetTestIds.TERMS_LINK,
    );
    expect(link).toHaveTextContent(
      strings('predict_next.venue_unavailable.terms_link', {
        venue: KALSHI,
      }),
    );

    await act(async () => {
      fireEvent.press(link);
    });

    await waitFor(() => expect(open).toHaveBeenCalledWith(TERMS_URL));
    expect(
      view.getByTestId(VenueUnavailableSheetTestIds.SHEET),
    ).toBeOnTheScreen();
  });

  it('hides the terms link when the venue publishes none', async () => {
    const queryClient = createComponentViewQueryClient();
    queryClient.setQueryData(
      marketDataQueries.getVenueStatus(KALSHI_VENUE_ID).queryKey,
      {
        venueId: 'kalshi',
        status: 'available',
        checkedAt: new Date().toISOString(),
      },
    );
    const view = renderRoot({ queryClient });
    await openSheet(view);

    expect(
      view.getByTestId(VenueUnavailableSheetTestIds.DESCRIPTION),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(VenueUnavailableSheetTestIds.TERMS_LINK),
    ).not.toBeOnTheScreen();
  });

  it('still shows the terms link with the fallback copy', async () => {
    venueStatusResponse = { termsUrl: TERMS_URL };
    const view = renderRoot({ predictConfig: KALSHI_ONLY });
    await openSheet(view);

    const termsLink = strings('predict_next.venue_unavailable.terms_link', {
      venue: KALSHI,
    });
    await waitFor(() => {
      expect(
        view.getByTestId(VenueUnavailableSheetTestIds.TERMS_LINK),
      ).toHaveTextContent(termsLink);
      expect(
        view.getByTestId(VenueUnavailableSheetTestIds.DESCRIPTION),
      ).toHaveTextContent(
        strings('predict_next.venue_unavailable.description', {
          venue: KALSHI,
        }),
      );
      expect(
        view.getByTestId(VenueUnavailableSheetTestIds.CLOSE),
      ).toHaveTextContent(strings('predict_next.venue_unavailable.button'));
    });
    expect(
      view.queryByTestId(VenueUnavailableSheetTestIds.SWITCH),
    ).not.toBeOnTheScreen();
  });
});
