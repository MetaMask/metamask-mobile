import { HttpError } from '@metamask/controller-utils';
import { createDeferredPromise } from '@metamask/utils';
import {
  apiBaseUrl,
  createCollectiblesRequest,
} from './collectiblesApiRequest';

const BASE_URL = 'https://collectibles.test';

const setup = (): {
  fetcher: jest.MockedFunction<typeof fetch>;
  getAccessToken: jest.MockedFunction<() => Promise<string>>;
  request: ReturnType<typeof createCollectiblesRequest>;
} => {
  const fetcher = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValue(new Response('{"items":[]}'));
  const getAccessToken = jest
    .fn<Promise<string>, []>()
    .mockResolvedValue('token');
  const request = createCollectiblesRequest(BASE_URL, getAccessToken, fetcher);
  return { fetcher, getAccessToken, request };
};

describe('apiBaseUrl', () => {
  const devGlobal = globalThis as typeof globalThis &
    Record<'__DEV__', boolean>;
  const originalDev = devGlobal.__DEV__;

  afterEach(() => {
    devGlobal.__DEV__ = originalDev;
  });

  it.each([true, false])('normalizes HTTPS in development=%s', (dev) => {
    devGlobal.__DEV__ = dev;

    const result = apiBaseUrl(`${BASE_URL}/api///`);

    expect(result).toBe(`${BASE_URL}/api`);
  });

  it.each(['localhost', '127.0.0.1', '[::1]', '10.0.2.2'])(
    'allows local HTTP for %s in development',
    (host) => {
      devGlobal.__DEV__ = true;

      const result = apiBaseUrl(`http://${host}:3000/`);

      expect(result).toBe(`http://${host}:3000`);
    },
  );

  it.each(['localhost', '127.0.0.1', '[::1]', '10.0.2.2'])(
    'rejects local HTTP for %s in production',
    (host) => {
      devGlobal.__DEV__ = false;

      const normalize = (): string => apiBaseUrl(`http://${host}:3000`);

      expect(normalize).toThrow('Invalid Collectibles API URL');
    },
  );

  it.each([
    '',
    'not a URL',
    'http://collectibles.test',
    'ftp://collectibles.test',
    'https://user@collectibles.test',
    'https://:password@collectibles.test',
    `${BASE_URL}?`,
    `${BASE_URL}#`,
    'file:///api',
  ])('rejects invalid server configuration %j', (value) => {
    devGlobal.__DEV__ = true;

    const normalize = (): string => apiBaseUrl(value);

    expect(normalize).toThrow('Invalid Collectibles API URL');
  });
});

describe('createCollectiblesRequest', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('encodes GET filters while retaining false and zero', async () => {
    const { request, fetcher } = setup();

    const result = await request('pack-types', {
      query: { category: 'a & b', limit: 0, enabled: false, cursor: undefined },
    });

    expect(result).toEqual({ items: [] });
    expect(fetcher).toHaveBeenCalledWith(
      `${BASE_URL}/v1/pack-types?category=a+%26+b&limit=0&enabled=false`,
      expect.objectContaining({
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: 'Bearer token' },
        credentials: 'omit',
        redirect: 'error',
      }),
    );
    expect(fetcher.mock.calls[0][1]).not.toHaveProperty('body');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('serializes an empty body as POST', async () => {
    const { request, fetcher } = setup();

    await request('packs/1/open', { body: {} });

    expect(fetcher).toHaveBeenCalledWith(
      `${BASE_URL}/v1/packs/1/open`,
      expect.objectContaining({
        method: 'POST',
        body: '{}',
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer token',
          'Content-Type': 'application/json',
        },
      }),
    );
  });

  it('uses the global fetch when no fetcher is injected', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"items":[]}'));
    const request = createCollectiblesRequest(BASE_URL, async () => 'token');

    await request('pack-types');

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid configuration before requesting a token', async () => {
    const { fetcher, getAccessToken } = setup();
    const request = createCollectiblesRequest(
      'invalid',
      getAccessToken,
      fetcher,
    );

    await expect(request('packs')).rejects.toThrow(
      'Invalid Collectibles API URL',
    );

    expect(getAccessToken).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not send requests without an access token', async () => {
    const { request, fetcher, getAccessToken } = setup();
    getAccessToken.mockResolvedValue('');

    await expect(request('packs')).rejects.toThrow(
      'Missing Collectibles API access token',
    );

    expect(fetcher).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('propagates authentication failures without sending a request', async () => {
    const { request, fetcher, getAccessToken } = setup();
    const error = new Error('Authentication failed');
    getAccessToken.mockRejectedValue(error);

    await expect(request('packs')).rejects.toBe(error);

    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects an already cancelled read before authentication', async () => {
    const { request, fetcher, getAccessToken } = setup();
    const caller = new AbortController();
    caller.abort();

    await expect(
      request('packs', { signal: caller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(getAccessToken).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('passes cancellation that happens during authentication to fetch', async () => {
    const { request, fetcher, getAccessToken } = setup();
    const token = createDeferredPromise<string>();
    getAccessToken.mockReturnValue(token.promise);
    const caller = new AbortController();

    const pending = request('packs', { signal: caller.signal });
    caller.abort();
    token.resolve('token');
    await pending;

    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it.each(['caller', 'timeout'] as const)(
    'aborts an in-flight read on %s',
    async (cause) => {
      const { request, fetcher } = setup();
      const started = createDeferredPromise<AbortSignal>();
      const caller = new AbortController();
      const removeListener = jest.spyOn(caller.signal, 'removeEventListener');
      fetcher.mockImplementation(
        async (_url, options) =>
          new Promise<Response>((_resolve, reject) => {
            const signal = options?.signal;
            if (!signal) throw new Error('Missing request signal');
            signal.addEventListener(
              'abort',
              () => reject(new Error('Read aborted')),
              { once: true },
            );
            started.resolve(signal);
          }),
      );
      const pending = request('packs', { signal: caller.signal });
      // Handle rejection immediately, but wait only after triggering cancellation.
      const rejected = pending.catch((error: unknown) => error);
      const signal = await started.promise;

      if (cause === 'caller') caller.abort();
      else {
        jest.advanceTimersByTime(14_999);
        expect(signal.aborted).toBe(false);
        jest.advanceTimersByTime(1);
      }
      const error = await rejected;

      expect(error).toMatchObject(
        cause === 'caller'
          ? { message: 'Read aborted' }
          : { name: 'TimeoutError' },
      );
      expect(signal.aborted).toBe(true);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(removeListener).toHaveBeenCalledWith(
        'abort',
        expect.any(Function),
      );
      expect(jest.getTimerCount()).toBe(0);
    },
  );

  it.each(['success', 'HTTP error', 'network error', 'invalid JSON'] as const)(
    'cleans up after %s',
    async (outcome) => {
      const { request, fetcher } = setup();
      const caller = new AbortController();
      const removeListener = jest.spyOn(caller.signal, 'removeEventListener');
      const networkError = new TypeError('Network request failed');
      if (outcome === 'HTTP error')
        fetcher.mockResolvedValue(new Response('', { status: 503 }));
      if (outcome === 'network error') fetcher.mockRejectedValue(networkError);
      if (outcome === 'invalid JSON')
        fetcher.mockResolvedValue(new Response('invalid'));

      const pending = request('packs', { signal: caller.signal });

      if (outcome === 'success')
        await expect(pending).resolves.toEqual({ items: [] });
      if (outcome === 'HTTP error')
        await expect(pending).rejects.toEqual(
          new HttpError(503, 'Collectibles API returned HTTP 503'),
        );
      if (outcome === 'network error')
        await expect(pending).rejects.toBe(networkError);
      if (outcome === 'invalid JSON')
        await expect(pending).rejects.toMatchObject({ name: 'SyntaxError' });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(removeListener).toHaveBeenCalledWith(
        'abort',
        expect.any(Function),
      );
      expect(jest.getTimerCount()).toBe(0);
    },
  );
});
