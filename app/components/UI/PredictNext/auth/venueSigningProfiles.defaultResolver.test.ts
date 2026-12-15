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

  it('passes the platform to both of its Predict API clients', async () => {
    await refreshVenueProfile(true);

    expect(jest.mocked(RemoteVenueProfileClient)).toHaveBeenCalledWith(
      expect.objectContaining({ clientPlatform: 'android' }),
    );
    expect(jest.mocked(PredictApiReadClient)).toHaveBeenCalledWith(
      expect.objectContaining({ clientPlatform: 'android' }),
    );
  });

  it('passes a request-time analytics getter to both of its Predict API clients', async () => {
    await refreshVenueProfile(true);
    jest.mocked(analytics.isEnabled).mockReturnValue(true);

    const remoteOptions = jest.mocked(RemoteVenueProfileClient).mock
      .calls[0][0] as { getAnalyticsEnabled?: () => boolean };
    const readOptions = jest.mocked(PredictApiReadClient).mock.calls[0][0] as {
      getAnalyticsEnabled?: () => boolean;
    };

    expect(remoteOptions.getAnalyticsEnabled?.()).toBe(true);
    expect(readOptions.getAnalyticsEnabled?.()).toBe(true);
    expect(analytics.isEnabled).toHaveBeenCalledTimes(2);
  });
});
