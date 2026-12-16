import '../../../../../tests/component-view/mocks';
import { Icon, IconName } from '@metamask/design-system-react-native';
import { lightTheme } from '@metamask/design-tokens';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { strings } from '../../../../../locales/i18n';
import {
  configurePredictNextFeeds,
  messengerCall,
} from '../../../../../tests/component-view/fixtures/predictNext';
import {
  renderPredictRoot,
  type RenderPredictRootOptions,
} from '../../../../../tests/component-view/renderers/predictNext';
import Engine from '../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { updateBgState } from '../../../../core/redux/slices/engine';
import { analytics } from '../../../../util/analytics/analytics';
import Routes from '../../../../constants/navigation/Routes';
import {
  PredictHomeSelectorsIDs,
  PredictMarketListSelectorsIDs,
  PredictSearchSelectorsIDs,
} from '../../Predict/Predict.testIds';
import type { PredictConfig } from '../config/predictConfig';
import type { PredictConfiguredVenue } from '../implementation';
import { parsePredictLink, resolvePredictLink } from '../navigation/entry/link';
import type { PredictVenueId } from '../types';
import { PredictHomeTestIds } from '../views/PredictHome/PredictHome.testIds';
import { PredictVenueSelectorTestIds } from './PredictVenueSelector.testIds';
import {
  holdResolvedVenueChange,
  takeResolvedVenueChange,
} from '../analytics/venueSelectionChange';

const BOTH_VENUES: PredictConfig = {
  enabled: true,
  venues: {
    polymarket: { enabled: true },
    kalshi: { enabled: true },
  },
  venueSelection: { enabled: true },
};

const KALSHI_VENUE_ID = 'kalshi' as PredictVenueId;

/** A non-US session: Polymarket (the legacy home) is the regional default. */
const POLYMARKET_SESSION = {
  sessionDefault: { venue: 'polymarket', source: 'geolocation' },
} as const;

type RootView = ReturnType<typeof renderPredictRoot>;

const engine = Engine as unknown as { state: Record<string, unknown> };
const originalEngineState = engine.state;

/**
 * Answers the B1 messenger action as `PredictVenueController` does: stores
 * the preference and publishes the controller state to Redux.
 */
const handleVenueSelectionPreference = (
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
        venueSelectionPreference: params[0] as PredictConfiguredVenue | null,
      },
    };
    view.store.dispatch(updateBgState({ key: 'PredictVenueController' }));
    return undefined;
  });
};

const renderRoot = (options: Partial<RenderPredictRootOptions> = {}) => {
  // The handler needs the store, which exists only once the render returns.
  const rendered: { view?: RootView } = {};
  handleVenueSelectionPreference(() => rendered.view);
  rendered.view = renderPredictRoot({
    predictConfig: BOTH_VENUES,
    venueState: POLYMARKET_SESSION,
    ...options,
  });
  return rendered.view;
};

const findLegacyHome = (view: RootView) =>
  view.findByTestId(PredictMarketListSelectorsIDs.CONTAINER);

const findNextHome = (view: RootView) =>
  view.findByTestId(PredictHomeTestIds.HOME);

const openPicker = async (view: RootView) => {
  fireEvent.press(await view.findByTestId(PredictVenueSelectorTestIds.BUTTON));
  return view.findByTestId(PredictVenueSelectorTestIds.SHEET);
};

const isMarked = (view: RootView, venue: PredictConfiguredVenue) =>
  view.getByTestId(PredictVenueSelectorTestIds.option(venue)).props
    .accessibilityState?.checked;

const chooseVenue = async (view: RootView, venue: PredictConfiguredVenue) => {
  await openPicker(view);
  await act(async () => {
    fireEvent.press(
      view.getByTestId(PredictVenueSelectorTestIds.option(venue)),
    );
  });
};

const storedPreference = (view: RootView) =>
  view.store.getState().engine.backgroundState.PredictVenueController
    .venueSelectionPreference;

describe('PredictVenueSelectorButton', () => {
  beforeEach(() => {
    configurePredictNextFeeds();
  });

  afterEach(() => {
    takeResolvedVenueChange();
    engine.state = originalEngineState;
    jest.restoreAllMocks();
  });

  it('explains the venues and marks only the active one', async () => {
    const view = renderRoot();
    await findLegacyHome(view);

    const sheet = await openPicker(view);
    const polymarket = view.getByTestId(
      PredictVenueSelectorTestIds.option('polymarket'),
    );
    const kalshi = view.getByTestId(
      PredictVenueSelectorTestIds.option('kalshi'),
    );

    expect(
      within(sheet).getByText(strings('predict_next.venue_selector.title')),
    ).toBeOnTheScreen();
    expect(
      within(sheet).getByText(strings('predict_next.venue_selector.subtitle')),
    ).toBeOnTheScreen();
    expect(
      within(polymarket).getByText(
        strings('predict_next.venue_selector.venues.polymarket'),
      ),
    ).toBeOnTheScreen();
    expect(
      within(polymarket).getByText(
        strings('predict_next.venue_selector.venue_descriptions.polymarket'),
      ),
    ).toBeOnTheScreen();
    expect(
      within(kalshi).getByText(
        strings('predict_next.venue_selector.venues.kalshi'),
      ),
    ).toBeOnTheScreen();
    expect(
      within(kalshi).getByText(
        strings('predict_next.venue_selector.venue_descriptions.kalshi'),
      ),
    ).toBeOnTheScreen();

    expect(polymarket).toHaveProp('accessibilityRole', 'radio');
    expect(polymarket).toHaveProp('accessibilityState', { checked: true });
    expect(kalshi).toHaveProp('accessibilityRole', 'radio');
    expect(kalshi).toHaveProp('accessibilityState', { checked: false });
    expect(polymarket).toHaveStyle({
      backgroundColor: lightTheme.colors.background.muted,
    });
    expect(kalshi).not.toHaveStyle({
      backgroundColor: lightTheme.colors.background.muted,
    });
    const selectedIcons = within(polymarket).UNSAFE_getAllByType(Icon);
    expect(selectedIcons).toHaveLength(1);
    expect(selectedIcons[0].props.name).toBe(IconName.Check);
    expect(within(kalshi).UNSAFE_queryByType(Icon)).toBeNull();
  });

  it('switches the root route from the legacy home to the PredictNext home and back', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderRoot();
    await findLegacyHome(view);

    await openPicker(view);
    expect(
      within(
        view.getByTestId(PredictVenueSelectorTestIds.option('polymarket')),
      ).getByText(strings('predict_next.venue_selector.venues.polymarket')),
    ).toBeOnTheScreen();
    expect(
      within(
        view.getByTestId(PredictVenueSelectorTestIds.option('kalshi')),
      ).getByText(strings('predict_next.venue_selector.venues.kalshi')),
    ).toBeOnTheScreen();
    expect(isMarked(view, 'polymarket')).toBe(true);
    expect(isMarked(view, 'kalshi')).toBe(false);

    await act(async () => {
      fireEvent.press(
        view.getByTestId(PredictVenueSelectorTestIds.option('kalshi')),
      );
    });

    expect(await findNextHome(view)).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictMarketListSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
    expect(storedPreference(view)).toBe('kalshi');
    expect(trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
        properties: expect.objectContaining({
          previous_venue: 'polymarket',
          selected_venue: 'kalshi',
          selection_reason: 'preference',
          had_prior_preference: false,
          venue: 'kalshi',
          // Chosen on the Polymarket home.
          predict_implementation: 'legacy',
        }),
      }),
    );

    // Search shows once the Kalshi catalog is read, which holds its environment.
    await view.findByTestId(PredictHomeTestIds.SEARCH);
    await openPicker(view);
    expect(isMarked(view, 'kalshi')).toBe(true);
    await act(async () => {
      fireEvent.press(
        view.getByTestId(PredictVenueSelectorTestIds.option('polymarket')),
      );
    });

    expect(await findLegacyHome(view)).toBeOnTheScreen();
    expect(view.queryByTestId(PredictHomeTestIds.HOME)).not.toBeOnTheScreen();
    expect(storedPreference(view)).toBe('polymarket');
    expect(trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
        properties: {
          previous_venue: 'kalshi',
          selected_venue: 'polymarket',
          selection_reason: 'preference',
          had_prior_preference: true,
          venue: 'polymarket',
          // Chosen on the Kalshi home: the PredictNext visit's properties.
          predict_implementation: 'next',
          account_readiness: 'unknown',
          entry_point: 'venue_picker',
          attribution_source: 'organic',
          predict_screen: 'predict_home',
          predict_component: 'venue_picker',
          predict_session_id: expect.any(String),
          venue_environment: 'production',
        },
      }),
    );
    expect(trackEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.SETTINGS_UPDATED.category,
      }),
    );
    const selectionEvents = trackEvent.mock.calls.filter(
      ([event]) =>
        event.name ===
        MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
    );
    // One per switch: the remount after each sends no duplicate.
    expect(selectionEvents).toHaveLength(2);
  });

  it('keeps the link a visit opened with on the PredictNext home', async () => {
    const link = resolvePredictLink(
      parsePredictLink({
        predictPath: '?venue=kalshi&utm_source=user_shared&utm_campaign=nfl',
        origin: 'deeplink',
      }),
      { status: 'ready', implementation: 'next', venueId: KALSHI_VENUE_ID },
    );
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderRoot({
      venueState: {
        sessionDefault: { venue: 'kalshi', source: 'geolocation' },
      },
      entryParams: link.navigation.params as Record<string, unknown>,
    });
    await findNextHome(view);

    await chooseVenue(view, 'polymarket');

    expect(trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
        properties: expect.objectContaining({
          selected_venue: 'polymarket',
          venue: 'polymarket',
          predict_implementation: 'next',
          entry_point: 'deeplink',
          attribution_source: 'share',
          utm_source: 'user_shared',
          utm_campaign: 'nfl',
          predict_screen: 'predict_home',
        }),
      }),
    );
  });

  it('sends nothing when the Active Venue is chosen again', async () => {
    const link = resolvePredictLink(
      parsePredictLink({
        predictPath: '?venue=kalshi&utm_source=user_shared&utm_campaign=nfl',
        origin: 'deeplink',
      }),
      { status: 'ready', implementation: 'next', venueId: KALSHI_VENUE_ID },
    );
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderRoot({
      venueState: {
        sessionDefault: { venue: 'kalshi', source: 'geolocation' },
      },
      entryParams: link.navigation.params as Record<string, unknown>,
    });
    await findNextHome(view);
    await chooseVenue(view, 'kalshi');
    await findNextHome(view);

    expect(trackEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
      }),
    );
    trackEvent.mockClear();

    await chooseVenue(view, 'polymarket');

    expect(trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
        properties: expect.objectContaining({
          selected_venue: 'polymarket',
          had_prior_preference: true,
          entry_point: 'venue_picker',
          attribution_source: 'share',
          utm_source: 'user_shared',
          utm_campaign: 'nfl',
        }),
      }),
    );
  });

  it('reports a Venue the app picked once, inside the visit a link opened', async () => {
    holdResolvedVenueChange({
      previous_venue: 'polymarket',
      selected_venue: 'kalshi',
      selection_reason: 'geolocation',
      had_prior_preference: false,
    });
    const link = resolvePredictLink(
      parsePredictLink({
        predictPath: '?venue=kalshi&utm_source=user_shared&utm_campaign=nfl',
        origin: 'deeplink',
      }),
      { status: 'ready', implementation: 'next', venueId: KALSHI_VENUE_ID },
    );
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderRoot({
      venueState: {
        sessionDefault: { venue: 'kalshi', source: 'geolocation' },
      },
      entryParams: link.navigation.params as Record<string, unknown>,
    });
    await findNextHome(view);

    const selectionEvents = trackEvent.mock.calls.filter(
      ([event]) =>
        event.name ===
        MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
    );
    expect(selectionEvents).toHaveLength(1);
    expect(selectionEvents[0][0].properties).toMatchObject({
      selected_venue: 'kalshi',
      selection_reason: 'geolocation',
      venue: 'kalshi',
      predict_implementation: 'next',
      entry_point: 'deeplink',
      attribution_source: 'share',
      utm_source: 'user_shared',
      predict_screen: 'predict_home',
    });
  });

  it('reports a Venue the app picked on the legacy home', async () => {
    holdResolvedVenueChange({
      previous_venue: 'kalshi',
      selected_venue: 'polymarket',
      selection_reason: 'geolocation',
      had_prior_preference: false,
    });
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderRoot();
    await findLegacyHome(view);

    expect(trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED.category,
        properties: {
          previous_venue: 'kalshi',
          selected_venue: 'polymarket',
          selection_reason: 'geolocation',
          had_prior_preference: false,
          venue: 'polymarket',
          predict_implementation: 'legacy',
        },
      }),
    );
  });

  it('places the picker next to search on the redesigned legacy home', async () => {
    const view = renderRoot({
      remoteFeatureFlags: {
        predictHomeRedesign: {
          enabled: true,
          featureVersion: '1.0.0',
          minimumVersion: '0.0.1',
        },
      },
    });

    expect(
      await view.findByTestId(PredictHomeSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictSearchSelectorsIDs.SEARCH_BUTTON),
    ).toBeOnTheScreen();
    await chooseVenue(view, 'kalshi');

    expect(await findNextHome(view)).toBeOnTheScreen();
  });

  it('keeps the chosen venue across a remount', async () => {
    const first = renderRoot();
    await chooseVenue(first, 'kalshi');
    await findNextHome(first);
    const persistedState = first.store.getState();
    first.unmount();

    const second = renderRoot({ state: persistedState });

    expect(await findNextHome(second)).toBeOnTheScreen();
    await openPicker(second);
    expect(isMarked(second, 'kalshi')).toBe(true);
  });

  it('is absent from both homes while venue selection is off', async () => {
    const gateOff = { ...BOTH_VENUES, venueSelection: { enabled: false } };
    const legacy = renderRoot({ predictConfig: gateOff });
    await findLegacyHome(legacy);
    expect(
      legacy.getByTestId(PredictSearchSelectorsIDs.SEARCH_BUTTON),
    ).toBeOnTheScreen();
    expect(
      legacy.queryByTestId(PredictVenueSelectorTestIds.BUTTON),
    ).not.toBeOnTheScreen();
    legacy.unmount();

    const next = renderRoot({
      predictConfig: gateOff,
      venueState: {
        sessionDefault: { venue: 'kalshi', source: 'geolocation' },
      },
    });
    expect(
      await next.findByTestId(PredictHomeTestIds.SEARCH),
    ).toBeOnTheScreen();
    expect(
      next.queryByTestId(PredictVenueSelectorTestIds.BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('ignores a stored preference while venue selection is off, without deleting it', async () => {
    const view = renderRoot({
      predictConfig: { ...BOTH_VENUES, venueSelection: { enabled: false } },
      venueState: { ...POLYMARKET_SESSION, venueSelectionPreference: 'kalshi' },
    });

    expect(await findLegacyHome(view)).toBeOnTheScreen();
    expect(storedPreference(view)).toBe('kalshi');
  });

  it('is absent when only one venue is selectable', async () => {
    const view = renderRoot({
      predictConfig: {
        ...BOTH_VENUES,
        venues: {
          polymarket: { enabled: false },
          kalshi: { enabled: true },
        },
      },
    });

    expect(
      await view.findByTestId(PredictHomeTestIds.SEARCH),
    ).toBeOnTheScreen();
    await waitFor(() =>
      expect(
        view.queryByTestId(PredictVenueSelectorTestIds.BUTTON),
      ).not.toBeOnTheScreen(),
    );
  });
});
