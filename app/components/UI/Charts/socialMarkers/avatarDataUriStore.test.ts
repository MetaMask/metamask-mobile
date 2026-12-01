import {
  clearAvatarDataUris,
  ensureAvatarDataUris,
  flushAvatarDataUris,
  getAvatarDataUrisSnapshot,
  subscribeAvatarDataUris,
} from './avatarDataUriStore';
import {
  AVATAR_DATA_URI_EMIT_INTERVAL_MS,
  MAX_CACHED_AVATAR_DATA_URIS,
} from './constants';

const dataUriFor = (url: string): string => `data:image/png;base64,${url}`;

class MockFileReader {
  result: string | null = null;
  onloadend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readAsDataURL(blob: { url: string }): void {
    this.result = dataUriFor(blob.url);
    this.onloadend?.();
  }
}

const URLS = [
  'https://cdn.example/a.png',
  'https://cdn.example/b.png',
  'https://cdn.example/c.png',
];

/** Lets the mocked fetch → blob → FileReader chain settle. */
const settleDownloads = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('avatarDataUriStore', () => {
  const originalFetch = global.fetch;
  const originalFileReader = global.FileReader;

  beforeEach(() => {
    jest.useFakeTimers();
    clearAvatarDataUris();
    global.fetch = jest.fn(
      async (url: string): Promise<unknown> => ({
        ok: true,
        blob: async () => ({ url }),
      }),
    ) as unknown as typeof fetch;
    global.FileReader = MockFileReader as unknown as typeof FileReader;
  });

  afterEach(() => {
    clearAvatarDataUris();
    expect(jest.getTimerCount()).toBe(0);
    jest.useRealTimers();
    global.fetch = originalFetch;
    global.FileReader = originalFileReader;
  });

  it('coalesces avatars resolved within the window into one emit', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAvatarDataUris(listener);

    ensureAvatarDataUris(URLS);
    await settleDownloads();

    expect(listener).not.toHaveBeenCalled();
    expect(getAvatarDataUrisSnapshot()).toEqual({});

    jest.advanceTimersByTime(AVATAR_DATA_URI_EMIT_INTERVAL_MS);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(getAvatarDataUrisSnapshot()).toEqual(
      Object.fromEntries(URLS.map((url) => [url, dataUriFor(url)])),
    );
    unsubscribe();
  });

  it('emits again for a later batch', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAvatarDataUris(listener);

    ensureAvatarDataUris([URLS[0]]);
    await settleDownloads();
    jest.advanceTimersByTime(AVATAR_DATA_URI_EMIT_INTERVAL_MS);
    ensureAvatarDataUris([URLS[1], URLS[2]]);
    await settleDownloads();
    jest.advanceTimersByTime(AVATAR_DATA_URI_EMIT_INTERVAL_MS);

    expect(listener).toHaveBeenCalledTimes(2);
    expect(Object.keys(getAvatarDataUrisSnapshot())).toHaveLength(3);
    unsubscribe();
  });

  it('does not refetch a URL that is resolved but not yet published', async () => {
    ensureAvatarDataUris([URLS[0]]);
    await settleDownloads();

    ensureAvatarDataUris([URLS[0]]);

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('flushes pending avatars immediately on demand', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAvatarDataUris(listener);
    ensureAvatarDataUris(URLS);
    await settleDownloads();

    flushAvatarDataUris();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(Object.keys(getAvatarDataUrisSnapshot())).toHaveLength(3);
    expect(jest.getTimerCount()).toBe(0);
    unsubscribe();
  });

  it('flushes when the last subscriber leaves so the next mount reads it', async () => {
    const unsubscribe = subscribeAvatarDataUris(jest.fn());
    ensureAvatarDataUris(URLS);
    await settleDownloads();

    unsubscribe();

    expect(Object.keys(getAvatarDataUrisSnapshot())).toHaveLength(3);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('evicts the least-recently requested avatars past the cache cap', async () => {
    const urls = Array.from(
      { length: MAX_CACHED_AVATAR_DATA_URIS },
      (_, i) => `https://cdn.example/${i}.png`,
    );
    ensureAvatarDataUris(urls);
    await settleDownloads();
    flushAvatarDataUris();
    // Re-request the oldest so it becomes the most recently used.
    ensureAvatarDataUris([urls[0]]);

    ensureAvatarDataUris(['https://cdn.example/new.png']);
    await settleDownloads();
    flushAvatarDataUris();

    const snapshot = getAvatarDataUrisSnapshot();
    expect(Object.keys(snapshot)).toHaveLength(MAX_CACHED_AVATAR_DATA_URIS);
    expect(snapshot[urls[0]]).toBeDefined();
    expect(snapshot[urls[1]]).toBeUndefined();
    expect(snapshot['https://cdn.example/new.png']).toBeDefined();
  });

  it('drops the pending batch and its timer on clear', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeAvatarDataUris(listener);
    ensureAvatarDataUris(URLS);
    await settleDownloads();

    clearAvatarDataUris();
    jest.advanceTimersByTime(AVATAR_DATA_URI_EMIT_INTERVAL_MS);

    expect(listener).not.toHaveBeenCalled();
    expect(getAvatarDataUrisSnapshot()).toEqual({});
    unsubscribe();
  });
});
