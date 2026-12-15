import { Platform } from 'react-native';

import { PredictApiReadClient } from '../adapters/remote/PredictApiReadClient';
import { RemoteVenueProfileClient } from './RemoteVenueProfileClient';
import { refreshVenueProfile } from './venueSigningProfiles';
import { analytics } from '../../../../util/analytics/analytics';

jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: { isEnabled: jest.fn() },
}));
jest.mock('./venueProfileRegistryUrl', () => ({
  getVenueProfileRegistryUrl: () => 'https://registry.example/',
}));
jest.mock('./venueProfileStore');
jest.mock('./RemoteVenueProfileClient', () => ({
  RemoteVenueProfileClient: jest.fn(() => ({
    fetchProfile: jest.fn().mockRejectedValue(new Error('offline')),
  })),
}));
jest.mock('../adapters/remote/PredictApiReadClient', () => ({
  PredictApiReadClient: jest.fn(() => ({
    getSigningProfile: jest.fn().mockRejectedValue(new Error('offline')),
  })),
}));

describe('default venue profile resolver', () => {
  // Jest defaults to iOS: run as Android so a hard-coded 'ios' fails.
  const jestPlatform = Platform.OS;
  beforeAll(() => {
    Platform.OS = 'android';
  });
  afterAll(() => {
    Platform.OS = jestPlatform;
  });

  it('passes the platform and a request-time analytics getter to both Predict API clients', async () => {
    jest.mocked(analytics.isEnabled).mockReset().mockReturnValue(false);

    await refreshVenueProfile(true);

    expect(analytics.isEnabled).not.toHaveBeenCalled();
    expect(jest.mocked(RemoteVenueProfileClient)).toHaveBeenCalledWith(
      expect.objectContaining({ clientPlatform: 'android' }),
    );
    expect(jest.mocked(PredictApiReadClient)).toHaveBeenCalledWith(
      expect.objectContaining({ clientPlatform: 'android' }),
    );

    const remoteOptions = jest.mocked(RemoteVenueProfileClient).mock
      .calls[0][0] as { getAnalyticsEnabled: () => boolean };
    const readOptions = jest.mocked(PredictApiReadClient).mock.calls[0][0] as {
      getAnalyticsEnabled: () => boolean;
    };
    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    expect(remoteOptions.getAnalyticsEnabled()).toBe(true);
    expect(readOptions.getAnalyticsEnabled()).toBe(true);
    jest.mocked(analytics.isEnabled).mockReturnValue(false);
    expect(remoteOptions.getAnalyticsEnabled()).toBe(false);
    expect(readOptions.getAnalyticsEnabled()).toBe(false);
    expect(analytics.isEnabled).toHaveBeenCalledTimes(4);
  });
});
