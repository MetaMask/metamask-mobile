import React, { type ReactNode } from 'react';
import { Provider } from 'react-redux';
import type { Store } from 'redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { RootState } from '../../../../reducers';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { createMockUseAnalyticsHook } from '../../../../util/test/analyticsMock';
import { KALSHI_STATIC_VENUE_CATALOG } from '../contracts/v1/fixtures/kalshiVenueCatalog';
import { selectActiveVenue } from '../implementation/activeVenue';
import type { ActiveVenueResolution } from '../implementation/types';
import { PredictNextRoutes } from '../navigation/routes';
import { marketDataQueries } from '../queries/marketDataQueries';
import type { PredictVenueId } from '../types';
import { resetPredictSessionForTesting } from './predictSession';
import { PredictVisitProvider } from './PredictVisitContext';
import { usePredictAnalytics } from './usePredictAnalytics';
import type { PredictVisitEntry } from './visitEntry';

jest.mock('../../../hooks/useAnalytics/useAnalytics');
jest.mock('../implementation/activeVenue', () => ({
  selectActiveVenue: jest.fn(),
}));

const KALSHI_ACTIVE: ActiveVenueResolution = {
  status: 'ready',
  venue: 'kalshi',
  source: 'rollout',
};

const STATE = {
  engine: {
    backgroundState: {
      VendorOnboardingController: {
        vendors: { kalshi: { step: { id: 'sumsub' }, status: 'pending' } },
      },
    },
  },
} as unknown as RootState;

const SHARE_ENTRY: PredictVisitEntry = {
  entryPoint: 'deeplink',
  attributionSource: 'share',
  utmSource: 'user_shared',
};

const mockTrackEvent = jest.fn();

let focusedRouteName: string | undefined;

const focus = (routeName: string) => {
  focusedRouteName = routeName;
};

const renderPredictAnalytics = ({
  entry,
  withCatalog = true,
}: { entry?: PredictVisitEntry; withCatalog?: boolean } = {}) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  if (withCatalog) {
    queryClient.setQueryData(
      marketDataQueries.getVenueCatalog('kalshi' as PredictVenueId).queryKey,
      KALSHI_STATIC_VENUE_CATALOG,
    );
  }
  const store = {
    getState: () => STATE,
    subscribe: () => () => undefined,
    dispatch: jest.fn(),
  } as unknown as Store;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        {entry ? (
          <PredictVisitProvider
            entry={entry}
            getFocusedRouteName={() => focusedRouteName}
          >
            {children}
          </PredictVisitProvider>
        ) : (
          children
        )}
      </QueryClientProvider>
    </Provider>
  );
  return renderHook(() => usePredictAnalytics({ component: 'order_sheet' }), {
    wrapper,
  });
};

const sentProperties = (call = 0) =>
  mockTrackEvent.mock.calls[call][0].properties;

describe('usePredictAnalytics', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    resetPredictSessionForTesting();
    focusedRouteName = undefined;
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
      }),
    );
    jest.mocked(selectActiveVenue).mockReturnValue(KALSHI_ACTIVE);
  });

  it('adds every shared property to a new Predict event', () => {
    const { result } = renderPredictAnalytics({ entry: SHARE_ENTRY });
    focus(PredictNextRoutes.EVENT);

    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED, {
      settings_group: 'predict',
    });

    expect(sentProperties()).toEqual({
      settings_group: 'predict',
      venue: 'kalshi',
      predict_implementation: 'next',
      account_readiness: 'setup_in_progress',
      entry_point: 'deeplink',
      attribution_source: 'share',
      utm_source: 'user_shared',
      predict_screen: 'predict_event',
      predict_component: 'order_sheet',
      predict_session_id: expect.any(String),
      venue_environment: 'production',
    });
  });

  it('sends nothing while the Active Venue is resolving', () => {
    jest.mocked(selectActiveVenue).mockReturnValue({ status: 'resolving' });
    const { result } = renderPredictAnalytics({ entry: SHARE_ENTRY });

    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('describes the Venue the event is about, not the Active Venue', () => {
    const { result } = renderPredictAnalytics({ entry: SHARE_ENTRY });

    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED, {
      venue: 'polymarket',
    });

    expect(sentProperties()).toEqual({
      venue: 'polymarket',
      predict_implementation: 'legacy',
    });
  });

  it('describes the surface Venue in every shared property but venue', () => {
    const { result } = renderPredictAnalytics({ entry: SHARE_ENTRY });

    result.current.trackEvent(
      MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED,
      { venue: 'polymarket' },
      { surfaceVenue: 'kalshi' },
    );

    expect(sentProperties()).toMatchObject({
      venue: 'polymarket',
      predict_implementation: 'next',
      entry_point: 'deeplink',
    });
  });

  it('leaves out the screen and entry point outside Predict', () => {
    const { result } = renderPredictAnalytics();

    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(sentProperties()).not.toHaveProperty('predict_screen');
    expect(sentProperties()).not.toHaveProperty('entry_point');
    expect(sentProperties()).toMatchObject({
      attribution_source: 'organic',
      predict_implementation: 'next',
    });
  });

  it('reports an unknown environment before the Venue catalog is read', () => {
    const { result } = renderPredictAnalytics({ withCatalog: false });

    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(sentProperties()).toHaveProperty('venue_environment', 'unknown');
  });

  it('keeps the visit a tracker captured after the screen changes', () => {
    const { result } = renderPredictAnalytics({ entry: SHARE_ENTRY });
    focus(PredictNextRoutes.EVENT);
    const captured = result.current.capture();
    focus(PredictNextRoutes.PORTFOLIO);

    captured.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);
    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(sentProperties(0)).toHaveProperty('predict_screen', 'predict_event');
    expect(sentProperties(1)).toHaveProperty(
      'predict_screen',
      'predict_portfolio',
    );
  });

  it('keeps the Venue a tracker captured after the Active Venue changes', () => {
    const { result } = renderPredictAnalytics({ entry: SHARE_ENTRY });
    const captured = result.current.capture();
    jest.mocked(selectActiveVenue).mockReturnValue({
      status: 'ready',
      venue: 'polymarket',
      source: 'preference',
    });

    captured.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(sentProperties()).toMatchObject({
      venue: 'kalshi',
      predict_implementation: 'next',
    });
  });

  it('restores a captured tracker from its snapshot, with the origin it was captured for', () => {
    const { result } = renderPredictAnalytics({ entry: SHARE_ENTRY });
    focus(PredictNextRoutes.HOME);
    const { snapshot } = result.current.capture({
      component: 'home_games_card',
    });
    focus(PredictNextRoutes.PORTFOLIO);

    result.current
      .restore(snapshot)
      .trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(sentProperties()).toMatchObject({
      venue: 'kalshi',
      entry_point: 'deeplink',
      predict_screen: 'predict_home',
      predict_component: 'home_games_card',
    });
  });

  it('captures the fallback entry of a surface outside Predict', () => {
    const { result } = renderPredictAnalytics();

    result.current
      .capture({
        component: 'homepage_discovery_card',
        fallbackEntry: {
          entryPoint: 'home_section',
          attributionSource: 'organic',
        },
      })
      .trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(sentProperties()).toMatchObject({
      entry_point: 'home_section',
      predict_component: 'homepage_discovery_card',
    });
    expect(sentProperties()).not.toHaveProperty('predict_screen');
  });

  it('keeps one session ID for every event of the visit', () => {
    const { result } = renderPredictAnalytics({ entry: SHARE_ENTRY });

    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);
    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(sentProperties(1).predict_session_id).toBe(
      sentProperties(0).predict_session_id,
    );
  });

  it('drops an event whose visit entry holds a value the schema does not allow', () => {
    const { result } = renderPredictAnalytics({
      entry: {
        entryPoint: 'deeplink_twitter',
        attributionSource: 'organic',
      } as unknown as PredictVisitEntry,
    });

    result.current.trackEvent(MetaMetricsEvents.SETTINGS_UPDATED);

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });
});
