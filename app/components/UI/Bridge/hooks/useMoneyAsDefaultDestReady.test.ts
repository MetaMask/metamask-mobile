/**
 * Unit test: pure readiness predicate. No screen for component-view, and it
 * does not call a controller.
 */
import { isMoneyAsDefaultDestReady } from './useMoneyAsDefaultDestReady';

describe('isMoneyAsDefaultDestReady', () => {
  it('returns false when flags have not been fetched and the AB key is absent', () => {
    expect(
      isMoneyAsDefaultDestReady({
        cacheTimestamp: 0,
        hasAbTestFlag: false,
        geolocationStatus: 'complete',
      }),
    ).toBe(false);
  });

  it('returns false while geolocation is loading', () => {
    expect(
      isMoneyAsDefaultDestReady({
        cacheTimestamp: 1,
        hasAbTestFlag: true,
        geolocationStatus: 'loading',
      }),
    ).toBe(false);
  });

  it('returns false while geolocation is idle', () => {
    expect(
      isMoneyAsDefaultDestReady({
        cacheTimestamp: 1,
        hasAbTestFlag: true,
        geolocationStatus: 'idle',
      }),
    ).toBe(false);
  });

  it('returns true when flags have been fetched and geo is complete', () => {
    expect(
      isMoneyAsDefaultDestReady({
        cacheTimestamp: 1,
        hasAbTestFlag: false,
        geolocationStatus: 'complete',
      }),
    ).toBe(true);
  });

  it('returns true when the AB key is present even if cacheTimestamp is 0', () => {
    expect(
      isMoneyAsDefaultDestReady({
        cacheTimestamp: 0,
        hasAbTestFlag: true,
        geolocationStatus: 'complete',
      }),
    ).toBe(true);
  });

  it('returns true when geolocation status is missing', () => {
    expect(
      isMoneyAsDefaultDestReady({
        cacheTimestamp: 1,
        hasAbTestFlag: false,
      }),
    ).toBe(true);
  });
});
