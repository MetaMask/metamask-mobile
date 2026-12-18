import { createUIQueryClient } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import { addBreadcrumb } from '@sentry/react-native';
import { QueryObserver } from '@tanstack/react-query';
import { SocialApiError } from '../client/SocialApiError';
import { observeSocialQueries } from './queries';

jest.mock('@sentry/react-native', () => ({ addBreadcrumb: jest.fn() }));

const queryKey = ['social', 1, 'viewer-id', 'gifs', 'private-search'] as const;
const page = { items: [] };

describe('observeSocialQueries', () => {
  let client: ReturnType<typeof createUIQueryClient>;
  let stop: () => void;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(addBreadcrumb).mockReset();
    client = createUIQueryClient(
      [],
      { call: jest.fn(), subscribe: jest.fn(), unsubscribe: jest.fn() },
      { defaultOptions: { queries: { retry: false, gcTime: Infinity } } },
    );
    stop = observeSocialQueries(client.getQueryCache());
  });

  afterEach(() => {
    stop();
    client.clear();
    jest.useRealTimers();
  });

  it.each([
    ['hit', true, 60_000],
    ['stale', true, 0],
    ['miss', false, 60_000],
  ] as const)(
    'reports a first-read cache %s without query inputs',
    (cache, hasData, staleTime) => {
      if (hasData) client.setQueryData(queryKey, page);
      const observer = new QueryObserver(client, {
        queryKey,
        queryFn: jest.fn().mockResolvedValue(page),
        staleTime: (): number => staleTime,
      });

      const unsubscribe = observer.subscribe(jest.fn());
      unsubscribe();

      expect(addBreadcrumb).toHaveBeenCalledTimes(1);
      expect(addBreadcrumb).toHaveBeenCalledWith({
        category: 'social_query',
        data: { family: 'gifs', cache },
      });
    },
  );

  it('reports an in-flight read when an observer joins a pending fetch', async () => {
    const deferred = createDeferredPromise<typeof page>();
    const options = {
      queryKey,
      queryFn: async (): Promise<typeof page> => deferred.promise,
    };
    const request = client.query(options);
    const observer = new QueryObserver(client, options);

    const unsubscribe = observer.subscribe(jest.fn());
    deferred.resolve(page);
    await request;
    unsubscribe();

    expect(addBreadcrumb).toHaveBeenCalledWith({
      category: 'social_query',
      data: { family: 'gifs', cache: 'in_flight' },
    });
  });

  it('samples a disabled observer only when it first becomes enabled', () => {
    const options = { queryKey, queryFn: jest.fn().mockResolvedValue(page) };
    const observer = new QueryObserver(client, { ...options, enabled: false });
    const unsubscribe = observer.subscribe(jest.fn());
    client.setQueryData(queryKey, page);

    observer.setOptions({
      ...options,
      enabled: () => true,
      staleTime: Infinity,
    });
    observer.setOptions({ ...options, enabled: true, staleTime: 60_000 });
    unsubscribe();

    expect(jest.mocked(addBreadcrumb).mock.calls).toStrictEqual([
      [{ category: 'social_query', data: { family: 'gifs', cache: 'hit' } }],
    ]);
  });

  it.each([
    [['other', 1, 'viewer-id', 'gifs']],
    [['social', 1, 'viewer-id', 'unrecognized-family']],
  ] as const)(
    'ignores a key outside the allowed Social families: %p',
    (key) => {
      const observer = new QueryObserver(client, {
        queryKey: key,
        queryFn: jest.fn().mockResolvedValue(page),
      });

      const unsubscribe = observer.subscribe(jest.fn());
      unsubscribe();

      expect(addBreadcrumb).not.toHaveBeenCalled();
    },
  );

  it.each(['success', 'error'] as const)(
    'reports a settled retry as %s',
    async (retry) => {
      const upstreamError = new Error('private upstream error');
      const queryFn = jest.fn().mockRejectedValueOnce(upstreamError);
      if (retry === 'success') queryFn.mockResolvedValueOnce(page);
      else queryFn.mockRejectedValueOnce(upstreamError);
      const settled = client
        .query({ queryKey, queryFn, retry: 1, retryDelay: 100 })
        .catch((error: unknown) => error);

      await jest.advanceTimersByTimeAsync(100);
      const outcome = await settled;

      expect(outcome).toBe(retry === 'success' ? page : upstreamError);
      expect(queryFn).toHaveBeenCalledTimes(2);
      expect(jest.mocked(addBreadcrumb).mock.calls).toStrictEqual([
        [{ category: 'social_query', data: { family: 'gifs', retry } }],
      ]);
    },
  );

  it('does not count a manual cache write during retry backoff as a retry', async () => {
    const queryFn = jest
      .fn()
      .mockRejectedValueOnce(new Error('temporary error'));
    const pending = client
      .query({ queryKey, queryFn, retry: 1, retryDelay: 100 })
      .catch(() => undefined);
    await jest.advanceTimersByTimeAsync(0);

    client.setQueryData(queryKey, page);

    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(queryKey)).toBe(page);
    expect(addBreadcrumb).not.toHaveBeenCalled();

    await client.cancelQueries({ queryKey });
    await pending;
  });

  it('ignores a retry that stops before dispatch', async () => {
    const error = new SocialApiError('auth', false, 1_700_000_000_000);
    const queryFn = jest
      .fn()
      .mockRejectedValueOnce(new Error('temporary error'))
      .mockRejectedValueOnce(error);
    const settled = client
      .query({ queryKey, queryFn, retry: 1, retryDelay: 100 })
      .catch((failure: unknown) => failure);

    await jest.advanceTimersByTimeAsync(100);
    const outcome = await settled;

    expect(outcome).toBe(error);
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(addBreadcrumb).not.toHaveBeenCalled();
  });
});
