import '../../../../../tests/component-view/mocks';
import { waitFor } from '@testing-library/react-native';
import {
  activityPredictTradingEnabledFlag,
  initialStateActivity,
} from '../../../../../tests/component-view/presets/activity';
import { renderActivityDetailsTemplateView } from '../../../../../tests/component-view/renderers/activity';
import {
  makePredictNextSettlement,
  makePredictNextTrade,
} from '../../../../../tests/component-view/fixtures/predictNext';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { KALSHI_VENUE_CHAIN_ID } from '../../../../util/activity-adapters';
import { analytics } from '../../../../util/analytics/analytics';
import type { PredictActivityEntry } from '../types';
import { mapActivityEntry } from './internal/next/mapActivityEntry';

const KALSHI_CONFIG = {
  enabled: true,
  venues: { polymarket: { enabled: false }, kalshi: { enabled: true } },
  venueSelection: { enabled: false },
};

const kalshiState = () =>
  initialStateActivity()
    .withRemoteFeatureFlags({
      ...activityPredictTradingEnabledFlag,
      predictConfig: KALSHI_CONFIG,
    })
    .build();

const activityViewed = (trackEvent: jest.SpyInstance) =>
  trackEvent.mock.calls
    .map(([built]) => built as { name: string; properties: object })
    .filter(
      (built) =>
        built.name === MetaMetricsEvents.PREDICT_ACTIVITY_VIEWED.category,
    )
    .map((built) => built.properties);

describe('PredictActivityDetails analytics', () => {
  let trackEvent: jest.SpyInstance;

  beforeEach(() => {
    trackEvent = jest.spyOn(analytics, 'trackEvent');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends one Activity Viewed for a Trade detail, read from the item', async () => {
    const sell = makePredictNextTrade() as PredictActivityEntry;
    renderActivityDetailsTemplateView({
      state: kalshiState(),
      item: mapActivityEntry(sell, KALSHI_VENUE_CHAIN_ID),
    });

    await waitFor(() =>
      expect(activityViewed(trackEvent)).toEqual([
        expect.objectContaining({
          venue: 'kalshi',
          predict_implementation: 'next',
          surface: 'wallet_activity_detail',
          activity_type: 'trade',
          order_action: 'sell',
          activity_id: sell.id,
        }),
      ]),
    );
    // Outside Predict there is no Predict screen.
    expect(activityViewed(trackEvent)[0]).not.toHaveProperty('predict_screen');
  });

  it("sends the Market's result for a Settlement detail, not whether the user won", async () => {
    const settlement = makePredictNextSettlement({
      side: 'no',
      result: 'yes',
    }) as PredictActivityEntry;
    renderActivityDetailsTemplateView({
      state: kalshiState(),
      item: mapActivityEntry(settlement, KALSHI_VENUE_CHAIN_ID),
    });

    await waitFor(() =>
      expect(activityViewed(trackEvent)).toEqual([
        expect.objectContaining({
          surface: 'wallet_activity_detail',
          activity_type: 'settlement',
          market_result: 'yes',
          activity_id: settlement.id,
        }),
      ]),
    );
    expect(activityViewed(trackEvent)[0]).not.toHaveProperty('order_action');
  });
});
