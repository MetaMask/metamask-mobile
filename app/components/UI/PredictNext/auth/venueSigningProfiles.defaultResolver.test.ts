import { TEST_PRODUCTION_VENUE_PROFILE_RAW } from '../../../../../tests/fixtures/predict/venueProfiles';

jest.mock('../config/predictClusterUrls', () => ({
  getPredictCluster: () => 'prod',
  getPredictApiUrl: () => 'https://predict.example',
}));
jest.mock('./venueProfileStore');
jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: { isEnabled: () => false },
}));
jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn() },
}));

const original = global.fetch;
const override = process.env.MM_PREDICT_API_URL;

beforeEach(() => {
  // The default resolver keeps the first fetch implementation and snapshot.
  jest.resetModules();
  delete process.env.MM_PREDICT_API_URL;
  jest.useFakeTimers();
});

afterEach(() => {
  if (override === undefined) delete process.env.MM_PREDICT_API_URL;
  else process.env.MM_PREDICT_API_URL = override;
  global.fetch = original;
  jest.useRealTimers();
});

const setup = async () => {
  const resolver = await import('./venueSigningProfiles');
  const raw = TEST_PRODUCTION_VENUE_PROFILE_RAW;
  const pin = {
    id: 'kalshi-prod-signing',
    version: 1,
    sha256: resolver.venueProfileSha256(raw),
  };
  const kalshi = { enabled: true, signingProfile: pin };
  let cacheTimestamp = Date.now();
  const refresh = jest.fn(async () => {
    await Promise.resolve();
    cacheTimestamp = Date.now();
  });
  const isBasicFunctionalityEnabled = jest.fn(() => true);
  resolver.configureVenueProfileFlags({
    getState: () => ({
      cacheTimestamp,
      remoteFeatureFlags: {
        predictConfig: {
          enabled: true,
          venues: { polymarket: { enabled: false }, kalshi },
          venueSelection: { enabled: false },
        },
      },
    }),
    refresh,
    isBasicFunctionalityEnabled,
  });
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    headers: { get: () => null },
    arrayBuffer: async () => new TextEncoder().encode(raw).buffer,
  });
  const snapshot = await resolver.ensureVenueProfile();
  if (!snapshot) throw new Error('missing snapshot');
  return { resolver, snapshot, refresh, isBasicFunctionalityEnabled, kalshi };
};

it('uses the production profile ID for both the API path and cache', async () => {
  const { refresh } = await setup();
  const { VenueProfileStore } = await import('./venueProfileStore');
  expect(VenueProfileStore).toHaveBeenCalledWith({
    environment: 'prod',
    profileId: 'kalshi-prod-signing',
  });
  expect(refresh).not.toHaveBeenCalled();
  expect(global.fetch).toHaveBeenCalledWith(
    'https://predict.example/v1/venues/kalshi/signing-profiles/kalshi-prod-signing/versions/1',
    expect.any(Object),
  );
});

it('withholds the signing pin and skips refresh while basic functionality is off', async () => {
  const { resolver, snapshot, refresh, isBasicFunctionalityEnabled } =
    await setup();
  isBasicFunctionalityEnabled.mockReturnValue(false);
  expect(resolver.isVenueProfileSnapshotEligible(snapshot)).toBe(false);
  await expect(resolver.ensureVenueProfile()).resolves.toBeUndefined();
  await resolver.refreshVenueProfile('refusal');
  expect(refresh).not.toHaveBeenCalled();
  isBasicFunctionalityEnabled.mockReturnValue(true);
  expect(resolver.isVenueProfileSnapshotEligible(snapshot)).toBe(true);
});

it('blocks expired pins until a successful refresh reauthorizes the cached bytes', async () => {
  const { resolver, snapshot, refresh } = await setup();
  refresh.mockRejectedValueOnce(new Error('offline'));
  jest.advanceTimersByTime(60 * 60 * 1000);
  expect(resolver.isVenueProfileSnapshotEligible(snapshot)).toBe(false);
  await expect(resolver.ensureVenueProfile()).resolves.toBeUndefined();
  await expect(resolver.ensureVenueProfile()).resolves.toBe(snapshot);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

it('refreshes even fresh flags after an API refusal', async () => {
  const { resolver, refresh } = await setup();
  await resolver.refreshVenueProfile('refusal');
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('immediately rejects a captured snapshot when the controller changes the pin', async () => {
  const { resolver, snapshot, kalshi } = await setup();
  kalshi.signingProfile = { ...kalshi.signingProfile, version: 2 };
  expect(resolver.isVenueProfileSnapshotEligible(snapshot)).toBe(false);
});

it('reports stale authorization without logging flag contents or refresh errors', async () => {
  const { resolver, refresh } = await setup();
  const { default: Logger } = await import('../../../../util/Logger');
  refresh.mockRejectedValueOnce(new Error('private transport details'));
  jest.advanceTimersByTime(60 * 60 * 1000);

  await expect(resolver.ensureVenueProfile()).resolves.toBeUndefined();

  expect(jest.mocked(Logger.log).mock.calls).toEqual([
    ['PredictNext: venue profile refused', 'authorization_stale'],
  ]);
});

it('reports an invalid pin separately from an expired flag', async () => {
  const { resolver, kalshi } = await setup();
  const { default: Logger } = await import('../../../../util/Logger');
  kalshi.signingProfile = { ...kalshi.signingProfile, sha256: 'a'.repeat(64) };

  await expect(resolver.ensureVenueProfile()).resolves.toBeUndefined();

  expect(jest.mocked(Logger.log).mock.calls).toEqual([
    ['PredictNext: venue profile refused', 'authorization_unavailable'],
  ]);
});

it('keeps API overrides out of the official profile store', async () => {
  process.env.MM_PREDICT_API_URL = 'https://predict.example';
  const { VenueProfileStore } = await import('./venueProfileStore');

  await setup();

  expect(VenueProfileStore).not.toHaveBeenCalled();
});

it('shares a flag refresh through cache publication across concurrent callers', async () => {
  const { resolver, refresh, snapshot } = await setup();
  jest.advanceTimersByTime(60 * 60 * 1000);

  const results = await Promise.all([
    resolver.ensureVenueProfile(),
    resolver.ensureVenueProfile(),
  ]);

  expect(results).toEqual([snapshot, snapshot]);
  expect(refresh).toHaveBeenCalledTimes(1);
});
