import {
  TEST_VENUE_PROFILE_RAW,
  TEST_VENUE_PROFILE_V2_RAW,
} from '../../../../../tests/fixtures/predict/venueProfiles';
import type { SigningProfilePin } from '../config/predictConfig';
import { VenueProfileStore } from './venueProfileStore';
import {
  VENUE_PROFILE_ACQUISITION_TIMEOUT_MS,
  VenueProfileResolver,
  venueProfileSha256,
} from './venueSigningProfiles';

const id = 'kalshi-demo-signing';
const bytes = (raw: string) => new TextEncoder().encode(raw);
const v1 = {
  id,
  version: 1,
  sha256: venueProfileSha256(TEST_VENUE_PROFILE_RAW),
};
const v2 = {
  id,
  version: 2,
  sha256: venueProfileSha256(TEST_VENUE_PROFILE_V2_RAW),
};

const setup = (initial = v1) => {
  const getPin = jest.fn((): SigningProfilePin | undefined => initial);
  const fetchProfile = jest.fn(async ({ version }: { version: number }) =>
    bytes(version === 1 ? TEST_VENUE_PROFILE_RAW : TEST_VENUE_PROFILE_V2_RAW),
  );
  const log = jest.fn();
  const resolver = new VenueProfileResolver({
    profileId: id,
    getPin,
    client: { fetchProfile },
    log,
  });
  return { getPin, fetchProfile, log, resolver };
};

describe('VenueProfileResolver', () => {
  it('lets two releases select independent versions from one API', async () => {
    const { resolver, fetchProfile } = setup();
    const other = new VenueProfileResolver({
      profileId: id,
      getPin: () => v2,
      client: { fetchProfile },
    });
    const results = await Promise.all([
      resolver.ensure(),
      other.ensure(),
      resolver.ensure(),
    ]);
    expect(results.map((result) => result?.version)).toEqual([1, 2, 1]);
    expect(fetchProfile).toHaveBeenCalledTimes(2);
  });

  it('invalidates a captured snapshot when the flag disappears or changes hash, even at the same version', async () => {
    const { resolver, getPin, fetchProfile, log } = setup();
    const captured = await resolver.ensure();
    if (!captured) throw new Error('missing snapshot');
    expect(resolver.isSnapshotEligible(captured)).toBe(true);
    getPin.mockReturnValue(undefined);
    expect(resolver.isSnapshotEligible(captured)).toBe(false);
    await expect(resolver.ensure()).resolves.toBeUndefined();
    expect(fetchProfile).toHaveBeenCalledTimes(1);
    getPin.mockReturnValue({ ...v1, sha256: v2.sha256 });
    expect(resolver.isSnapshotEligible(captured)).toBe(false);
    await expect(resolver.ensure()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(expect.any(String), 'hash_mismatch');
  });

  it('does not fall back or log transport details when the selected version is unavailable', async () => {
    const { resolver, getPin, fetchProfile, log } = setup();
    await expect(resolver.ensure()).resolves.toMatchObject({ version: 1 });
    getPin.mockReturnValue(v2);
    fetchProfile.mockRejectedValueOnce(new Error('sensitive detail'));
    await expect(resolver.ensure()).resolves.toBeUndefined();
    await expect(resolver.resolve()).resolves.toBeUndefined();
    expect(log.mock.calls).toEqual([
      ['PredictNext: venue profile refused', 'profile_fetch_failed'],
    ]);
    await expect(resolver.ensure()).resolves.toMatchObject({ version: 2 });
  });

  it('shares one deadline across flag refresh and the download, then allows retry', async () => {
    jest.useFakeTimers();
    try {
      const { fetchProfile } = setup();
      const refreshFlags = jest.fn().mockImplementationOnce(
        async () =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, 6000);
          }),
      );
      fetchProfile.mockImplementationOnce(
        async () => new Promise<Uint8Array>(() => undefined),
      );
      const resolver = new VenueProfileResolver({
        profileId: id,
        getPin: () => v1,
        refreshFlags,
        client: { fetchProfile },
        log: jest.fn(),
      });
      const pending = resolver.ensure();
      await jest.advanceTimersByTimeAsync(VENUE_PROFILE_ACQUISITION_TIMEOUT_MS);
      await expect(pending).resolves.toBeUndefined();
      await expect(resolver.ensure()).resolves.toMatchObject({ version: 1 });
      expect(fetchProfile).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps a shared download alive until the last caller times out', async () => {
    jest.useFakeTimers();
    try {
      const fetchProfile = jest.fn(
        async ({ signal }: { signal?: AbortSignal }) =>
          new Promise<Uint8Array>((resolve, reject) => {
            signal?.addEventListener('abort', () =>
              reject(new Error('aborted')),
            );
            setTimeout(() => resolve(bytes(TEST_VENUE_PROFILE_RAW)), 6000);
          }),
      );
      const refreshFlags = jest.fn().mockImplementationOnce(
        async () =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, 6000);
          }),
      );
      const resolver = new VenueProfileResolver({
        profileId: id,
        getPin: () => v1,
        client: { fetchProfile },
        refreshFlags,
        log: jest.fn(),
      });

      const first = resolver.ensure();
      await jest.advanceTimersByTimeAsync(7000);
      const second = resolver.ensure();
      await jest.advanceTimersByTimeAsync(5000);

      await expect(first).resolves.toBeUndefined();
      await expect(second).resolves.toMatchObject({ version: 1 });
      expect(fetchProfile).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('retries a rejected cache load without losing the persisted floor', async () => {
    const store = new VenueProfileStore({ environment: 'dev', profileId: id });
    const load = jest
      .spyOn(store, 'load')
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValue({ floor: 2 });
    const fetchProfile = jest.fn();
    const getPin = jest.fn(() => v1);
    const log = jest.fn();
    const resolver = new VenueProfileResolver({
      profileId: id,
      getPin,
      store,
      client: { fetchProfile },
      log,
    });

    const first = await resolver.ensure();
    const retry = await resolver.ensure();

    expect(first).toBeUndefined();
    expect(retry).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(2);
    expect(fetchProfile).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.any(String), 'profile_below_floor');
  });

  it('ignores a download that loses authorization in flight', async () => {
    const { resolver, getPin, fetchProfile } = setup();
    fetchProfile.mockImplementationOnce(async () => {
      getPin.mockReturnValue(v2);
      return bytes(TEST_VENUE_PROFILE_RAW);
    });
    await expect(resolver.ensure()).resolves.toBeUndefined();
    await expect(resolver.ensure()).resolves.toMatchObject({ version: 2 });
  });

  it('checks the lane before downloading', async () => {
    const { resolver, fetchProfile } = setup({
      ...v1,
      id: 'kalshi-prod-signing',
    });
    await expect(resolver.ensure()).resolves.toBeUndefined();
    expect(fetchProfile).not.toHaveBeenCalled();
  });

  it.each([TEST_VENUE_PROFILE_RAW + ' ', 'not JSON'])(
    'checks the digest before parsing altered bytes (case %#)',
    async (raw) => {
      const { resolver, fetchProfile, log } = setup();
      fetchProfile.mockResolvedValue(bytes(raw));
      await expect(resolver.ensure()).resolves.toBeUndefined();
      expect(log).toHaveBeenCalledWith(expect.any(String), 'hash_mismatch');
    },
  );

  it.each([
    ['kalshi-demo-signing', 'kalshi-prod-signing'],
    ['"version": 1', '"version": 2'],
    ['demo-api.kalshi.co', 'api.elections.kalshi.com'],
    ['dsl-1', 'dsl-999'],
    ['"venue": "kalshi"', '"venue": "another"'],
  ])(
    'refuses a correctly hashed profile with unsupported %s',
    async (from, to) => {
      const raw = TEST_VENUE_PROFILE_RAW.replace(from, to);
      const { resolver, fetchProfile } = setup({
        ...v1,
        sha256: venueProfileSha256(raw),
      });
      fetchProfile.mockResolvedValue(bytes(raw));
      await expect(resolver.ensure()).resolves.toBeUndefined();
    },
  );

  it('does not let a late download replace a newer authorized snapshot', async () => {
    const { fetchProfile, resolver, getPin } = setup();
    let finish!: (raw: Uint8Array) => void;
    let started!: () => void;
    const downloading = new Promise<void>((resolve) => {
      started = resolve;
    });
    fetchProfile.mockImplementationOnce(
      async () =>
        new Promise<Uint8Array>((resolve) => {
          finish = resolve;
          started();
        }),
    );
    const first = resolver.ensure();
    await downloading;
    getPin.mockReturnValue(v2);
    const current = await resolver.ensure();
    expect(current).toMatchObject({ version: 2 });
    finish(bytes(TEST_VENUE_PROFILE_RAW));
    await expect(first).resolves.toBe(current);
    await expect(resolver.resolve()).resolves.toBe(current);
  });

  it('serializes a pending cache write before saving a higher floor', async () => {
    const { getPin, fetchProfile } = setup();
    let release!: () => void;
    let started!: () => void;
    const writing = new Promise<void>((resolve) => {
      started = resolve;
    });
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    let stored: string | null = null;
    const store = new VenueProfileStore({
      environment: 'dev',
      profileId: id,
      storage: {
        getItem: async () => stored,
        setItem: async (_key, value) => {
          if (!stored && JSON.parse(value).floor === 0) {
            started();
            await blocked;
          }
          stored = value;
        },
        removeItem: jest.fn(),
      },
    });
    const resolver = new VenueProfileResolver({
      profileId: id,
      getPin,
      store,
      client: { fetchProfile },
    });
    const loading = resolver.ensure();
    await writing;
    const confirming = resolver.confirmVenueProfileVersion(1);
    await resolver.resolve();
    release();
    await Promise.all([loading, confirming]);
    await expect(store.load()).resolves.toEqual({
      floor: 1,
      raw: TEST_VENUE_PROFILE_RAW,
    });
  });

  it('rejects invalid UTF-8 even with the matching digest', async () => {
    const invalid = Uint8Array.of(123, 255, 125);
    const { resolver, fetchProfile, log } = setup({
      ...v1,
      sha256: venueProfileSha256(invalid),
    });
    fetchProfile.mockResolvedValue(invalid);
    await expect(resolver.ensure()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(expect.any(String), 'profile_malformed');
  });

  it('raises the floor without losing bytes and rejects rollback across restarts', async () => {
    let saved: string | null = null;
    const store = new VenueProfileStore({
      environment: 'dev',
      profileId: id,
      storage: {
        getItem: async () => saved,
        setItem: async (_key, value) => {
          saved = value;
        },
        removeItem: jest.fn(),
      },
    });
    const { fetchProfile, getPin, log } = setup();
    const options = {
      store,
      profileId: id,
      getPin,
      client: { fetchProfile },
      log,
    };
    const resolver = new VenueProfileResolver(options);
    const captured = await resolver.ensure();
    if (!captured) throw new Error('missing snapshot');
    expect(resolver.isSnapshotEligible(captured)).toBe(true);
    await resolver.confirmVenueProfileVersion(2);
    await resolver.confirmVenueProfileVersion(1);
    expect(resolver.isSnapshotEligible(captured)).toBe(false);
    await expect(store.load()).resolves.toEqual({
      floor: 2,
      raw: TEST_VENUE_PROFILE_RAW,
    });
    const restarted = new VenueProfileResolver(options);
    await expect(restarted.ensure()).resolves.toBeUndefined();
    expect(fetchProfile).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.any(String), 'profile_below_floor');
    getPin.mockReturnValue(v2);
    await expect(restarted.ensure()).resolves.toMatchObject({ version: 2 });
    expect(log).not.toHaveBeenCalledWith(expect.any(String), 'hash_mismatch');
  });

  it('backs off rejected bytes briefly, without blocking a different pin', async () => {
    jest.useFakeTimers();
    try {
      const { resolver, fetchProfile, getPin } = setup();
      fetchProfile
        .mockResolvedValueOnce(bytes('bad'))
        .mockResolvedValueOnce(bytes('bad'));
      await expect(resolver.ensure()).resolves.toBeUndefined();
      await expect(resolver.ensure()).resolves.toBeUndefined();
      expect(fetchProfile).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(30_000);
      await expect(resolver.ensure()).resolves.toBeUndefined();
      expect(fetchProfile).toHaveBeenCalledTimes(2);
      getPin.mockReturnValue(v2);
      await expect(resolver.ensure()).resolves.toMatchObject({ version: 2 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('rechecks persisted content and cannot use cache metadata as authorization', async () => {
    const store = new VenueProfileStore({
      environment: 'dev',
      profileId: id,
      storage: {
        getItem: async () =>
          JSON.stringify({ floor: 1, raw: TEST_VENUE_PROFILE_RAW + ' ' }),
        setItem: jest.fn(),
        removeItem: jest.fn(),
      },
    });
    const resolver = new VenueProfileResolver({
      profileId: id,
      getPin: () => v1,
      store,
      log: jest.fn(),
    });
    await expect(resolver.ensure()).resolves.toBeUndefined();
  });
});
