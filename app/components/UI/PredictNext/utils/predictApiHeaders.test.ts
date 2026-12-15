import {
  buildPredictApiHeaders,
  PREDICT_API_ANALYTICS_ENABLED_HEADER,
} from './predictApiHeaders';

const makeHeaders = (getAnalyticsEnabled: () => boolean) =>
  buildPredictApiHeaders({
    clientVersion: '7.60.0',
    clientPlatform: 'ios',
    getAnalyticsEnabled,
  });

describe('buildPredictApiHeaders', () => {
  it('sends true when analytics is enabled', () => {
    const headers = makeHeaders(() => true);

    expect(headers).toEqual({
      'x-metamask-clientproduct': 'metamask-mobile',
      'x-metamask-clientversion': '7.60.0',
      'x-metamask-clientplatform': 'ios',
      [PREDICT_API_ANALYTICS_ENABLED_HEADER]: 'true',
    });
  });

  it('sends false when analytics is disabled', () => {
    const headers = makeHeaders(() => false);

    expect(headers[PREDICT_API_ANALYTICS_ENABLED_HEADER]).toBe('false');
  });

  it.each([undefined, null, 'true', 1])(
    'sends false for unknown analytics reading %j',
    (value) => {
      const headers = makeHeaders(() => value as unknown as boolean);

      expect(headers[PREDICT_API_ANALYTICS_ENABLED_HEADER]).toBe('false');
    },
  );

  it('sends false when reading the analytics setting throws', () => {
    const headers = makeHeaders(() => {
      throw new Error('analytics state unavailable');
    });

    expect(headers[PREDICT_API_ANALYTICS_ENABLED_HEADER]).toBe('false');
  });

  it('reads the analytics setting on every call', () => {
    let enabled = false;
    const getAnalyticsEnabled = jest.fn(() => enabled);

    const first = makeHeaders(getAnalyticsEnabled);
    enabled = true;
    const second = makeHeaders(getAnalyticsEnabled);

    expect(first[PREDICT_API_ANALYTICS_ENABLED_HEADER]).toBe('false');
    expect(second[PREDICT_API_ANALYTICS_ENABLED_HEADER]).toBe('true');
    expect(getAnalyticsEnabled).toHaveBeenCalledTimes(2);
  });
});
