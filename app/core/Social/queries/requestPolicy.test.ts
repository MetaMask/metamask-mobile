import { createUIQueryClient } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import {
  CancelledError,
  MutationObserver,
  onlineManager,
  QueryObserver,
  queryOptions,
} from '@tanstack/react-query';
import { createSocialApiClient } from '../client/SocialApiClient';
import type { SwapCommentResponse } from '../client/types';
import { createPosition } from '../testUtils';
import {
  requestOptions,
  socialRead,
  socialRequestPolicy,
  socialWritePolicy,
} from './requestPolicy';

const position = createPosition();
const lookup = { positionId: position.positionId };

describe('Social request policy', () => {
  const request = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const getBearerToken = jest.fn<Promise<string>, []>();
  const onAttempt = jest.fn();
  const client = createSocialApiClient({
    baseUrl: 'https://social.example.invalid',
    fetch: request,
    getBearerToken,
    onAttempt,
  });
  const options = queryOptions({
    queryKey: ['social', 'position', lookup.positionId],
    ...socialRead(async (opts) => client.fetchPositionById(lookup, opts)),
  });
  let queryClient: ReturnType<typeof createUIQueryClient>;

  beforeEach(() => {
    jest.useFakeTimers();
    request.mockReset();
    getBearerToken.mockReset().mockResolvedValue('viewer-token');
    onAttempt.mockReset();
    queryClient = createUIQueryClient(
      [],
      { call: jest.fn(), subscribe: jest.fn(), unsubscribe: jest.fn() },
      { defaultOptions: { queries: { retry: 2 } } },
    );
    queryClient.mount();
  });

  afterEach(() => {
    queryClient.unmount();
    queryClient.clear();
    onlineManager.setOnline(true);
    jest.useRealTimers();
  });

  it('shares one attempt between an observer, fetchQuery and prefetchQuery', async () => {
    request.mockResolvedValue(new Response(JSON.stringify(position)));
    const observer = new QueryObserver(queryClient, options);

    const unsubscribe = observer.subscribe(jest.fn());
    const [result] = await Promise.all([
      queryClient.fetchQuery(options),
      queryClient.prefetchQuery(options),
    ]);
    unsubscribe();

    expect(result).toEqual(position);
    expect(observer.getCurrentResult().data).toEqual(position);
    expect(request).toHaveBeenCalledTimes(1);
    expect(onAttempt).toHaveBeenCalledTimes(1);
  });

  it('backs off once for a network failure even with two retries configured globally', async () => {
    request.mockRejectedValue(new TypeError('offline'));

    const result = queryClient.query(options).catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(999);
    expect(request).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toMatchObject({ kind: 'transport' });
    expect(request).toHaveBeenCalledTimes(2);
    expect(onAttempt).toHaveBeenCalledTimes(2);
  });

  it.each([500, 502, 503, 504])(
    'recovers from HTTP %i on a second attempt',
    async (status) => {
      request
        .mockResolvedValueOnce(new Response(null, { status }))
        .mockResolvedValueOnce(new Response(JSON.stringify(position)));

      const result = queryClient.query(options);
      await jest.advanceTimersByTimeAsync(1000);

      await expect(result).resolves.toEqual(position);
      expect(onAttempt.mock.calls).toEqual([
        [expect.objectContaining({ outcome: 'http', httpStatus: status })],
        [expect.objectContaining({ outcome: 'success', httpStatus: 200 })],
      ]);
    },
  );

  it.each([401, 403, 429, 501])('never retries HTTP %i', async (status) => {
    request.mockResolvedValue(new Response(null, { status }));

    const result = queryClient.query(options);

    await expect(result).rejects.toMatchObject({ httpStatus: status });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each(['auth', 'decode'])('does not retry %s failures', async (kind) => {
    if (kind === 'auth') {
      getBearerToken.mockRejectedValue(new Error('signed out'));
    } else {
      request.mockResolvedValue(new Response('not JSON'));
    }

    const result = queryClient.query(options);

    await expect(result).rejects.toMatchObject({ kind });
    expect(getBearerToken).toHaveBeenCalledTimes(1);
  });

  it('charges auth, the first request and backoff against the retry deadline', async () => {
    const token = createDeferredPromise<string>();
    getBearerToken.mockReturnValueOnce(token.promise);
    const first = createDeferredPromise<Response>();
    request
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(createDeferredPromise<Response>().promise);

    const result = queryClient.query(options).catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(3000);
    token.resolve('viewer-token');
    await jest.advanceTimersByTimeAsync(9000);
    first.resolve(new Response(null, { status: 503 }));
    await jest.advanceTimersByTimeAsync(2999);
    expect(request.mock.calls[1][1]?.signal?.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toMatchObject({
      kind: 'timeout',
      dispatched: true,
    });
    expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
    expect(onAttempt.mock.calls).toEqual([
      [expect.objectContaining({ outcome: 'http', durationMs: 12_000 })],
      [expect.objectContaining({ outcome: 'timeout', durationMs: 2000 })],
    ]);
  });

  it('skips a retry when its backoff would exhaust the remaining time', async () => {
    const first = createDeferredPromise<Response>();
    request.mockReturnValue(first.promise);

    const result = queryClient.query(options);
    await jest.advanceTimersByTimeAsync(14_000);
    first.resolve(new Response(null, { status: 503 }));

    await expect(result).rejects.toMatchObject({ httpStatus: 503 });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not dispatch a delayed retry after expiry and gives a new fetch its own budget', async () => {
    request
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(JSON.stringify(position)));

    const first = queryClient.query(options).catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(0);
    jest.setSystemTime(Date.now() + 15_000);
    await jest.advanceTimersByTimeAsync(1000);
    await expect(first).resolves.toMatchObject({
      kind: 'timeout',
      dispatched: false,
    });
    const refreshed = await queryClient.query(options);

    expect(refreshed).toEqual(position);
    expect(getBearerToken).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledTimes(2);
    expect(onAttempt).toHaveBeenCalledTimes(2);
  });

  it('propagates query cancellation to the transport without timing out or retrying', async () => {
    request.mockReturnValue(createDeferredPromise<Response>().promise);
    const cancelled = queryClient
      .query(options)
      .catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(0);

    await queryClient.cancelQueries({ queryKey: options.queryKey });
    await jest.advanceTimersByTimeAsync(15_000);

    await expect(cancelled).resolves.toBeInstanceOf(CancelledError);
    expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(onAttempt.mock.calls).toEqual([
      [expect.objectContaining({ outcome: 'cancellation' })],
    ]);
  });

  it('shares the original deadline across infinite-query retries', async () => {
    request
      .mockRejectedValueOnce(new Error('offline'))
      .mockReturnValueOnce(createDeferredPromise<Response>().promise);

    const result = queryClient
      .infiniteQuery({
        queryKey: ['social', 'holders'],
        ...socialRequestPolicy,
        queryFn: async ({ signal, pageParam }) =>
          client.fetchTokenHoldersPage(
            { assetId: 'chain/asset', page: pageParam },
            requestOptions(signal),
          ),
        initialPageParam: 1,
        getNextPageParam: () => undefined,
      })
      .catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(15_000);

    await expect(result).resolves.toMatchObject({ kind: 'timeout' });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
  });

  it('fails an offline write immediately without replay on reconnect', async () => {
    request.mockRejectedValue(new Error('offline'));
    onlineManager.setOnline(false);
    const mutation = new MutationObserver(queryClient, {
      ...socialWritePolicy,
      mutationFn: async (): Promise<SwapCommentResponse> =>
        client.createSwapComment({
          positionUid: position.positionId,
          commentText: 'Draft',
        }),
    });

    const result = mutation.mutate();
    await expect(result).rejects.toMatchObject({
      kind: 'transport',
      dispatched: true,
    });
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(15_000);

    expect(mutation.getCurrentResult().isPaused).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
