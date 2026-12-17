import { VenueProfileStore } from './venueProfileStore';
import { TEST_PRODUCTION_VENUE_PROFILE_RAW } from '../../../../../tests/fixtures/predict/venueProfiles';
import {
  configureVenueProfileFlags,
  ensureVenueProfile,
  isVenueProfileSnapshotEligible,
  refreshVenueProfile,
  venueProfileSha256,
} from './venueSigningProfiles';

jest.mock('../config/predictClusterUrls', () => ({
  getPredictCluster: () => 'prod',
  getPredictApiUrl: () => 'https://predict.example',
}));
jest.mock('./venueProfileStore');

it('uses the production API path and stops admitting cached bytes when the flag expires', async () => {
  const original = global.fetch;
  const override = process.env.MM_PREDICT_API_URL;
  delete process.env.MM_PREDICT_API_URL;
  jest.useFakeTimers();
  try {
    const raw = TEST_PRODUCTION_VENUE_PROFILE_RAW;
    const pin = {
      id: 'kalshi-prod-signing',
      version: 1,
      sha256: venueProfileSha256(raw),
    };
    let flags = {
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
    };
    const refresh = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(async () => {
        flags = { ...flags, cacheTimestamp: Date.now() };
      });
    const isBasicFunctionalityEnabled = jest.fn(() => true);
    configureVenueProfileFlags({
      getState: () => flags,
      refresh,
      isBasicFunctionalityEnabled,
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      arrayBuffer: async () => new TextEncoder().encode(raw).buffer,
    });
    const snapshot = await ensureVenueProfile();
    if (!snapshot) throw new Error('missing snapshot');
    expect(VenueProfileStore).toHaveBeenCalledWith({
      environment: 'prod',
      profileId: 'kalshi-prod-signing',
    });
    expect(refresh).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledWith(
      'https://predict.example/v1/venues/kalshi/signing-profiles/kalshi-prod-signing/versions/1',
      expect.any(Object),
    );
    expect(isVenueProfileSnapshotEligible(snapshot)).toBe(true);
    isBasicFunctionalityEnabled.mockReturnValue(false);
    expect(isVenueProfileSnapshotEligible(snapshot)).toBe(false);
    await expect(ensureVenueProfile()).resolves.toBeUndefined();
    await refreshVenueProfile('refusal');
    expect(refresh).not.toHaveBeenCalled();
    isBasicFunctionalityEnabled.mockReturnValue(true);
    expect(isVenueProfileSnapshotEligible(snapshot)).toBe(true);
    jest.advanceTimersByTime(60 * 60 * 1000);
    expect(isVenueProfileSnapshotEligible(snapshot)).toBe(false);
    await expect(ensureVenueProfile()).resolves.toBeUndefined();
    await expect(ensureVenueProfile()).resolves.toBe(snapshot);
    expect(refresh).toHaveBeenCalledTimes(2);
    await refreshVenueProfile('refusal');
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const { predictConfig } = flags.remoteFeatureFlags;
    flags = {
      ...flags,
      remoteFeatureFlags: {
        predictConfig: {
          ...predictConfig,
          venues: {
            ...predictConfig.venues,
            kalshi: { enabled: true, signingProfile: { ...pin, version: 2 } },
          },
        },
      },
    };
    expect(isVenueProfileSnapshotEligible(snapshot)).toBe(false);
  } finally {
    if (override !== undefined) process.env.MM_PREDICT_API_URL = override;
    global.fetch = original;
    jest.useRealTimers();
  }
});
