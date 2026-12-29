import '../../../../../../tests/component-view/mocks';
import { act, fireEvent } from '@testing-library/react-native';
import { renderPredictNext } from '../../../../../../tests/component-view/renderers/predictNext';
import {
  configurePredictNextCatalog,
  configurePredictNextFeeds,
  messengerCall,
  mockPredictNextMessenger,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import { PredictError, PredictErrorCode } from '../../errors';
import { PredictHomeTestIds } from './PredictHome.testIds';

const sent = (
  trackEvent: jest.SpyInstance,
  event: { category: string },
): Record<string, unknown>[] =>
  trackEvent.mock.calls
    .filter(([tracked]) => tracked.name === event.category)
    .map(([tracked]) => tracked.properties);

describe('PredictHome venue analytics', () => {
  let trackEvent: jest.SpyInstance;

  beforeEach(() => {
    messengerCall.mockClear();
    configurePredictNextFeeds();
    trackEvent = jest.spyOn(analytics, 'trackEvent');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports a region-blocked balance once per Home view as a Venue unavailable, never as a blocked action', async () => {
    const callFixture = messengerCall.getMockImplementation();
    mockPredictNextMessenger((action: string, ...params: unknown[]) =>
      action === 'PredictPortfolioService:getPortfolioSummary'
        ? Promise.reject(PredictError.from(PredictErrorCode.GEO_BLOCKED))
        : callFixture?.(action, ...params),
    );
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_GEO_BLOCKED);
    // Home keeps rendering as its Feeds arrive.
    await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1'));

    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_VENUE_UNAVAILABLE),
    ).toEqual([
      expect.objectContaining({
        venue: 'kalshi',
        predict_implementation: 'next',
        unavailable_reason: 'geo_blocked',
        attempted_action: 'browse',
      }),
    ]);
    expect(sent(trackEvent, MetaMetricsEvents.PREDICT_BLOCKED)).toEqual([]);
  });

  it('sends nothing while browsing a Venue with a loaded balance', async () => {
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1'));

    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_VENUE_UNAVAILABLE),
    ).toEqual([]);
    expect(sent(trackEvent, MetaMetricsEvents.PREDICT_BLOCKED)).toEqual([]);
  });

  it('reports a Venue whose catalog has no Home section it can show', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      home: { sections: [] },
    });
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.SECTIONS_UNAVAILABLE);

    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_VENUE_UNAVAILABLE),
    ).toEqual([
      expect.objectContaining({
        venue: 'kalshi',
        unavailable_reason: 'no_supported_sections',
        attempted_action: 'browse',
      }),
    ]);
  });

  it('reports a failed catalog read once, and nothing more once a retry loads it', async () => {
    configurePredictNextCatalog(
      PredictError.from(PredictErrorCode.SERVICE_DEGRADED),
    );
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.SECTIONS_ERROR);

    configurePredictNextCatalog(KALSHI_STATIC_VENUE_CATALOG);
    await act(async () => {
      fireEvent.press(view.getByTestId(PredictHomeTestIds.SECTIONS_RETRY));
    });
    await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1'));

    const unavailable = sent(
      trackEvent,
      MetaMetricsEvents.PREDICT_VENUE_UNAVAILABLE,
    );
    expect(unavailable).toEqual([
      expect.objectContaining({
        unavailable_reason: 'catalog_unavailable',
        catalog_unavailable_reason: 'error',
        attempted_action: 'browse',
      }),
    ]);
    // The catalog is not read: nothing reports its environment yet.
    expect(unavailable[0]).toMatchObject({ venue_environment: 'unknown' });
  });
});
