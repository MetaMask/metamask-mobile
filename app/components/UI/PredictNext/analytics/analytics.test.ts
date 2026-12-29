import { PredictEventProperties, PredictEventValues } from '.';

describe('Predict analytics vocabulary', () => {
  it('exports the venue and Event property keys', () => {
    expect(PredictEventProperties).toStrictEqual({
      VENUE: 'venue',
      PREDICT_IMPLEMENTATION: 'predict_implementation',
      EVENT_ID: 'event_id',
      EVENT_TITLE: 'event_title',
    });
  });

  it('preserves the venue, implementation and entry point values', () => {
    expect(PredictEventValues).toStrictEqual({
      VENUE: {
        POLYMARKET: 'polymarket',
        KALSHI: 'kalshi',
      },
      PREDICT_IMPLEMENTATION: {
        LEGACY: 'legacy',
        NEXT: 'next',
      },
      ENTRY_POINT: {
        CAROUSEL: 'carousel',
        PREDICT_FEED: 'predict_feed',
        PREDICT_MARKET_DETAILS: 'predict_market_details',
        SEARCH: 'search',
        HOMEPAGE_POSITIONS: 'homepage_positions',
        HOMEPAGE_NEW_PREDICTION: 'homepage_new_prediction',
        HOMEPAGE_BALANCE: 'homepage_balance',
        HOMEPAGE_FEATURED_CAROUSEL: 'homepage_featured_carousel',
        HOMEPAGE_FEATURED_LIST: 'homepage_featured_list',
        MAIN_TRADE_BUTTON: 'main_trade_button',
        HOMESCREEN_PILL: 'homescreen_pill',
        HOMESCREEN_BALANCE_BREAKDOWN: 'homescreen_balance_breakdown',
        REWARDS: 'rewards',
        GTM_MODAL: 'gtm_modal',
        BACKGROUND: 'background',
        TRENDING_SEARCH: 'trending_search',
        TRENDING: 'trending',
        BUY_PREVIEW: 'buy_preview',
        HOME_SECTION: 'home_section',
        EXPLORE: 'explore',
        EXPLORE_SEARCH: 'explore_search',
      },
    });
  });
});
