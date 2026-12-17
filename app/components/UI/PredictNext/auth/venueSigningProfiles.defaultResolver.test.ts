import ReduxService from '../../../../core/redux';
import type { RootState } from '../../../../reducers';
import { TEST_PRODUCTION_VENUE_PROFILE_RAW } from '../../../../../tests/fixtures/predict/venueProfiles';
import {
  ensureVenueProfile,
  isVenueProfileSnapshotEligible,
  venueProfileSha256,
} from './venueSigningProfiles';

jest.mock('../../../../core/redux', () => ({ store: { getState: jest.fn() } }));
jest.mock('../config/predictClusterUrls', () => ({
  getPredictCluster: () => 'prod',
  getPredictApiUrl: () => 'https://predict.example',
}));
jest.mock('./venueProfileStore');

it('uses the production API path and stops admitting cached bytes when the flag expires', async () => {
  const original = global.fetch;
  jest.useFakeTimers();
  try {
    const raw = TEST_PRODUCTION_VENUE_PROFILE_RAW;
    const pin = {
      id: 'kalshi-prod-signing',
      version: 1,
      sha256: venueProfileSha256(raw),
    };
    jest.mocked(ReduxService.store.getState).mockReturnValue({
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            cacheTimestamp: Date.now(),
            remoteFeatureFlags: {
              predictConfig: {
                enabled: true,
                venues: {
                  polymarket: { enabled: false },
                  kalshi: { enabled: true, signingProfile: pin },
                },
                venueSelection: { enabled: false },
              },
            },
          },
        },
      },
    } as unknown as RootState);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      arrayBuffer: async () => new TextEncoder().encode(raw).buffer,
    });
    const snapshot = await ensureVenueProfile();
    if (!snapshot) throw new Error('missing snapshot');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://predict.example/v1/venues/kalshi/signing-profiles/kalshi-prod-signing/versions/1',
      expect.any(Object),
    );
    expect(isVenueProfileSnapshotEligible(snapshot)).toBe(true);
    jest.advanceTimersByTime(60 * 60 * 1000);
    expect(isVenueProfileSnapshotEligible(snapshot)).toBe(false);
    await expect(ensureVenueProfile()).resolves.toBeUndefined();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  } finally {
    global.fetch = original;
    jest.useRealTimers();
  }
});
