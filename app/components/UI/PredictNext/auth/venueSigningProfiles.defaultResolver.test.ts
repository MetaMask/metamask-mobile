import { Platform } from 'react-native';

import { PredictApiReadClient } from '../adapters/remote/PredictApiReadClient';
import { RemoteVenueProfileClient } from './RemoteVenueProfileClient';
import { refreshVenueProfile } from './venueSigningProfiles';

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
});
