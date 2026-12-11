import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { isVenueBalanceFunded } from './venueFunding';

describe('isVenueBalanceFunded', () => {
  it('is true for Lighter', () => {
    expect(isVenueBalanceFunded(PROVIDER_CONFIG.LighterProvider)).toBe(true);
  });

  it.each([PROVIDER_CONFIG.DefaultProvider, 'aggregated', undefined, null])(
    'is false for %s',
    (providerId) => {
      expect(isVenueBalanceFunded(providerId)).toBe(false);
    },
  );
});
