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
    fetchRevoked: jest.fn().mockResolvedValue({ status: 'not-modified' }),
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

  it('passes the platform to both clients and the analytics getter only to the Predict API client', async () => {
    jest.mocked(analytics.isEnabled).mockReset().mockReturnValue(false);

    await refreshVenueProfile(true);

    expect(analytics.isEnabled).not.toHaveBeenCalled();
    expect(jest.mocked(RemoteVenueProfileClient)).toHaveBeenCalledWith(
      expect.objectContaining({ clientPlatform: 'android' }),
    );
    expect(jest.mocked(PredictApiReadClient)).toHaveBeenCalledWith(
      expect.objectContaining({ clientPlatform: 'android' }),
    );

    const [[remoteOptions]] = jest.mocked(RemoteVenueProfileClient).mock.calls;
    const [[readOptions]] = jest.mocked(PredictApiReadClient).mock.calls;
    expect(remoteOptions).not.toHaveProperty('getAnalyticsEnabled');

    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    expect(readOptions.getAnalyticsEnabled()).toBe(true);
    jest.mocked(analytics.isEnabled).mockReturnValue(false);
    expect(readOptions.getAnalyticsEnabled()).toBe(false);
    expect(analytics.isEnabled).toHaveBeenCalledTimes(2);
  });

  it('wires the production profile id to the resolver and store when MM_API_ENV=prod', async () => {
    const originalApiEnv = process.env.MM_API_ENV;
    const originalPredictApiUrl = process.env.MM_PREDICT_API_URL;
    process.env.MM_API_ENV = 'prod';
    delete process.env.MM_PREDICT_API_URL;
    jest.resetModules();

    try {
      const [
        { VenueProfileStore },
        { RemoteVenueProfileClient: FreshRemoteVenueProfileClient },
        { refreshVenueProfile: refreshFreshVenueProfile },
      ] = await Promise.all([
        import('./venueProfileStore'),
        import('./RemoteVenueProfileClient'),
        import('./venueSigningProfiles'),
      ]);

      const fetchRevoked = jest
        .fn()
        .mockResolvedValue({ status: 'not-modified' });
      jest.mocked(FreshRemoteVenueProfileClient).mockImplementationOnce(
        () =>
          ({
            fetchProfile: jest.fn().mockRejectedValue(new Error('offline')),
            fetchRevoked,
          }) as unknown as InstanceType<typeof FreshRemoteVenueProfileClient>,
      );

      await refreshFreshVenueProfile(true);

      expect(jest.mocked(VenueProfileStore)).toHaveBeenCalledWith(
        expect.objectContaining({
          environment: 'prod',
          profileId: 'kalshi-prod-signing',
        }),
      );
      expect(fetchRevoked).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'kalshi-prod-signing' }),
      );
    } finally {
      if (originalApiEnv === undefined) {
        delete process.env.MM_API_ENV;
      } else {
        process.env.MM_API_ENV = originalApiEnv;
      }
      if (originalPredictApiUrl === undefined) {
        delete process.env.MM_PREDICT_API_URL;
      } else {
        process.env.MM_PREDICT_API_URL = originalPredictApiUrl;
      }
    }
  });
});
