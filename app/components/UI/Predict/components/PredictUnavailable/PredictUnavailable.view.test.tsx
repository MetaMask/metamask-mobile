import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { TESTID_BOTTOMSHEETFOOTER_BUTTON } from '../../../../../component-library/components/BottomSheets/BottomSheetFooter/BottomSheetFooter.constants';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { updateBgState } from '../../../../../core/redux/slices/engine';
import Routes from '../../../../../constants/navigation/Routes';
import { analytics } from '../../../../../util/analytics/analytics';
import { strings } from '../../../../../../locales/i18n';
import {
  configurePredictNextFeeds,
  messengerCall,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { findTrackedEvent } from '../../../../../../tests/component-view/helpers/analytics';
import {
  PREDICT_MODALS_ROUTE_PROBE_TEST_ID,
  renderPredictRootWithRegionBlock,
} from '../../../../../../tests/component-view/renderers/predictNext';
import { PredictHomeTestIds } from '../../../PredictNext/views/PredictHome/PredictHome.testIds';
import { PredictMarketListSelectorsIDs } from '../../Predict.testIds';
import { PREDICT_UNAVAILABLE_TEST_IDS } from './PredictUnavailable.testIds';

const BOTH_VENUES = {
  enabled: true,
  venues: { polymarket: { enabled: true }, kalshi: { enabled: true } },
  venueSelection: { enabled: true },
} as const;

const KALSHI_DISABLED = {
  enabled: true,
  venues: { polymarket: { enabled: true }, kalshi: { enabled: false } },
  venueSelection: { enabled: true },
} as const;

const POLYMARKET_SESSION = {
  sessionDefault: { venue: 'polymarket', source: 'geolocation' },
} as const;

const LEGACY_LINK_PARAMS = {
  screen: Routes.PREDICT.MARKET_LIST,
  params: { entryPoint: 'deeplink_user_shared' },
} as const;

type RootView = ReturnType<typeof renderPredictRootWithRegionBlock>;
type VenueState = Parameters<
  typeof renderPredictRootWithRegionBlock
>[0]['venueState'];

const engine = Engine as unknown as { state: Record<string, unknown> };
const originalEngineState = engine.state;

/**
 * Answers the venue preference action as `PredictVenueController` does:
 * stores the preference and publishes the controller state to Redux.
 */
const persistVenueSelectionPreference = (
  getView: () => RootView | undefined,
) => {
  const feeds = messengerCall.getMockImplementation();
  messengerCall.mockImplementation((action: string, ...params: unknown[]) => {
    const view = getView();
    if (
      action !== 'PredictVenueController:setVenueSelectionPreference' ||
      !view
    ) {
      return feeds?.(action, ...params);
    }
    engine.state = {
      ...engine.state,
      PredictVenueController: {
        ...view.store.getState().engine.backgroundState.PredictVenueController,
        venueSelectionPreference: params[0],
      },
    };
    view.store.dispatch(updateBgState({ key: 'PredictVenueController' }));
    return undefined;
  });
};

const renderBlockedLegacyHome = (
  predictConfig: Parameters<
    typeof renderPredictRootWithRegionBlock
  >[0]['predictConfig'] = BOTH_VENUES,
  venueState: VenueState = POLYMARKET_SESSION,
  rootParams?: Parameters<
    typeof renderPredictRootWithRegionBlock
  >[0]['rootParams'],
) => {
  const rendered: { view?: RootView } = {};
  persistVenueSelectionPreference(() => rendered.view);
  rendered.view = renderPredictRootWithRegionBlock({
    predictConfig,
    venueState,
    rootParams,
  });
  return rendered.view;
};

const storedPreference = (view: RootView) =>
  view.store.getState().engine.backgroundState.PredictVenueController
    .venueSelectionPreference;

describe('PredictUnavailable region block', () => {
  beforeEach(() => {
    configurePredictNextFeeds();
  });

  afterEach(() => {
    engine.state = originalEngineState;
    jest.restoreAllMocks();
  });

  it('shows the Kalshi copy and switch button when Kalshi is selectable', async () => {
    const view = renderBlockedLegacyHome();

    const description = await view.findByTestId(
      PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION,
    );

    expect(description).toHaveTextContent(
      `${strings('predict.unavailable.description_with_kalshi')} ${strings(
        'predict.unavailable.link',
      )}.`,
    );
    expect(
      view.getByTestId(PREDICT_UNAVAILABLE_TEST_IDS.SWITCH_TO_KALSHI_BUTTON),
    ).toBeOnTheScreen();
  });

  it('closes the sheet and lands on the Kalshi home with Kalshi stored as the preference', async () => {
    const view = renderBlockedLegacyHome();
    await view.findByTestId(PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION);
    expect(
      view.getByTestId(PREDICT_MODALS_ROUTE_PROBE_TEST_ID),
    ).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(
        view.getByTestId(PREDICT_UNAVAILABLE_TEST_IDS.SWITCH_TO_KALSHI_BUTTON),
      );
    });

    await waitFor(() => {
      expect(
        view.queryByTestId(PREDICT_MODALS_ROUTE_PROBE_TEST_ID),
      ).not.toBeOnTheScreen();
    });
    await view.findByTestId(PredictHomeTestIds.HOME);
    expect(view.getByTestId(PredictHomeTestIds.HOME)).toBeOnTheScreen();
    expect(
      view.queryByTestId(PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION),
    ).not.toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictMarketListSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
    expect(storedPreference(view)).toBe('kalshi');
  });

  it('attributes the switch to the region block and keeps the visit entry', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderBlockedLegacyHome(
      BOTH_VENUES,
      POLYMARKET_SESSION,
      LEGACY_LINK_PARAMS,
    );
    await view.findByTestId(PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION);

    await act(async () => {
      fireEvent.press(
        view.getByTestId(PREDICT_UNAVAILABLE_TEST_IDS.SWITCH_TO_KALSHI_BUTTON),
      );
    });

    await view.findByTestId(PredictHomeTestIds.HOME);
    await waitFor(() => {
      expect(
        findTrackedEvent(
          trackEvent,
          MetaMetricsEvents.PREDICT_HOME_VIEWED.category,
        )?.properties,
      ).toEqual(
        expect.objectContaining({
          entry_point: 'region_block',
          attribution_source: 'share',
          utm_source: 'user_shared',
        }),
      );
    });
    expect(
      findTrackedEvent(
        trackEvent,
        MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
      )?.properties,
    ).toEqual(
      expect.objectContaining({
        selected_venue: 'kalshi',
        venue: 'kalshi',
      }),
    );
  });

  it('shows the fallback copy and Got it when Kalshi is not selectable', async () => {
    const view = renderBlockedLegacyHome(KALSHI_DISABLED);

    const description = await view.findByTestId(
      PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION,
    );

    expect(description).toHaveTextContent(
      `${strings('predict.unavailable.description')} ${strings(
        'predict.unavailable.link',
      )}.`,
    );
    expect(
      view.queryByTestId(PREDICT_UNAVAILABLE_TEST_IDS.SWITCH_TO_KALSHI_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('closes the sheet without changing the preference when Got it is pressed', async () => {
    const view = renderBlockedLegacyHome(KALSHI_DISABLED);
    await view.findByTestId(PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION);

    await act(async () => {
      fireEvent.press(view.getByTestId(TESTID_BOTTOMSHEETFOOTER_BUTTON));
    });

    await waitFor(() => {
      expect(
        view.queryByTestId(PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION),
      ).not.toBeOnTheScreen();
    });
    expect(
      view.getByTestId(PredictMarketListSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(storedPreference(view)).toBeNull();
  });
});
