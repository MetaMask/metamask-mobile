import {
  getLinkAttributionSource,
  hasPredictVisitEntry,
  readPredictVisitEntry,
  toPredictVisitEntry,
} from './visitEntry';
import type { PredictAttributionSource } from './sharedProperties';

describe('getLinkAttributionSource', () => {
  it.each<[string, PredictAttributionSource]>([
    ['deeplink', 'deeplink'],
    ['qr-code', 'deeplink'],
    ['in-app-browser', 'deeplink'],
    ['notifications', 'notification'],
    ['push-notification', 'notification'],
    ['braze', 'campaign'],
    ['carousel', 'campaign'],
    ['perps-outreach', 'campaign'],
    ['whatsapp', 'unknown'],
  ])('maps link origin %s to %s', (origin, source) => {
    expect(getLinkAttributionSource({ origin })).toBe(source);
  });

  it('attributes the Predict share link to share, whatever its origin', () => {
    expect(
      getLinkAttributionSource({ origin: 'braze', utmSource: 'user_shared' }),
    ).toBe('share');
  });

  it('keeps the origin for any other utm_source', () => {
    expect(
      getLinkAttributionSource({ origin: 'qr-code', utmSource: 'twitter' }),
    ).toBe('deeplink');
  });
});

describe('toPredictVisitEntry', () => {
  it('sends plain deeplink for every link, with its origin and UTM tags', () => {
    expect(
      toPredictVisitEntry({
        entryPoint: 'push-notification_braze',
        link: {
          origin: 'push-notification',
          utmSource: 'braze',
          utmMedium: 'push',
          utmCampaign: 'nfl-week-1',
        },
      }),
    ).toEqual({
      entryPoint: 'deeplink',
      attributionSource: 'notification',
      utmSource: 'braze',
      utmMedium: 'push',
      utmCampaign: 'nfl-week-1',
    });
  });

  it('is an organic visit from an in-app surface', () => {
    expect(toPredictVisitEntry({ entryPoint: 'homepage_balance' })).toEqual({
      entryPoint: 'homepage_balance',
      attributionSource: 'organic',
    });
  });

  it('drops an entry point that is not in the fixed list', () => {
    expect(toPredictVisitEntry({ entryPoint: 'somewhere_else' })).toEqual({
      attributionSource: 'organic',
    });
  });

  it('keeps the A/B test assignments the visit opened with', () => {
    const transactionActiveAbTests = [
      {
        key: 'predictHomeTest',
        value: 'treatment',
        key_value_pair: 'predictHomeTest=treatment',
      },
    ];

    expect(
      toPredictVisitEntry({ entryPoint: 'carousel', transactionActiveAbTests }),
    ).toEqual({
      entryPoint: 'carousel',
      attributionSource: 'organic',
      transactionActiveAbTests,
    });
  });
});

describe('readPredictVisitEntry', () => {
  it('reads the entry a PredictNext target set on the root route', () => {
    const predictEntry = toPredictVisitEntry({ entryPoint: 'rewards' });

    expect(
      readPredictVisitEntry({ screen: 'PredictNextHome', predictEntry }),
    ).toEqual(predictEntry);
  });

  it('reads the legacy params Home opens with before the Venue resolves', () => {
    const transactionActiveAbTests = [
      { key: 'test', value: 'control', key_value_pair: 'test=control' },
    ];

    expect(
      readPredictVisitEntry({
        screen: 'PredictMarketList',
        params: { entryPoint: 'homescreen_pill', transactionActiveAbTests },
      }),
    ).toEqual({
      entryPoint: 'homescreen_pill',
      attributionSource: 'organic',
      transactionActiveAbTests,
    });
  });

  it('reads a legacy link entry point as a link', () => {
    expect(
      readPredictVisitEntry({
        screen: 'PredictMarketList',
        params: { entryPoint: 'deeplink_user_shared' },
      }),
    ).toEqual({
      entryPoint: 'deeplink',
      attributionSource: 'share',
      utmSource: 'user_shared',
    });
  });

  it('reads a bare legacy deeplink entry point as a link with no UTM tags', () => {
    expect(
      readPredictVisitEntry({
        screen: 'PredictMarketList',
        params: { entryPoint: 'deeplink' },
      }),
    ).toEqual({ entryPoint: 'deeplink', attributionSource: 'deeplink' });
  });

  it('reads a legacy carousel entry point as the in-app carousel', () => {
    expect(
      readPredictVisitEntry({
        screen: 'PredictMarketList',
        params: { entryPoint: 'carousel' },
      }),
    ).toEqual({ entryPoint: 'carousel', attributionSource: 'organic' });
  });

  it('keeps the valid fields of a route entry and drops the rest', () => {
    expect(
      readPredictVisitEntry({
        screen: 'PredictNextHome',
        predictEntry: {
          entryPoint: 'deeplink_twitter',
          attributionSource: 'email',
          utmSource: 'twitter',
          utmMedium: 42,
        },
      }),
    ).toEqual({ attributionSource: 'unknown', utmSource: 'twitter' });
  });

  it.each([undefined, {}, { screen: 'PredictNextHome' }])(
    'is an organic visit with no entry for %p',
    (params) => {
      expect(readPredictVisitEntry(params)).toEqual({
        attributionSource: 'organic',
      });
    },
  );
});

describe('hasPredictVisitEntry', () => {
  it.each<[string, unknown, boolean]>([
    [
      'a PredictNext entry',
      { screen: 'PredictNextHome', predictEntry: {} },
      true,
    ],
    [
      'a legacy entry point',
      { screen: 'PredictMarketList', params: { entryPoint: 'carousel' } },
      true,
    ],
    [
      'only a screen and its params',
      { screen: 'PredictNextDeposit', params: { venueId: 'kalshi' } },
      false,
    ],
    ['nothing', undefined, false],
  ])('with %s: %s', (_, params, expected) => {
    expect(hasPredictVisitEntry(params)).toBe(expected);
  });
});
