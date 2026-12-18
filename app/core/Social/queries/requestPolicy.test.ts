import {
  BrokenCircuitError,
  DEFAULT_MAX_CONSECUTIVE_FAILURES,
} from '@metamask/base-data-service';
import { createUIQueryClient } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import {
  CancelledError,
  onlineManager,
  QueryObserver,
} from '@tanstack/react-query';
import { socialQuery, SOCIAL_DATA_SERVICE_NAME } from './socialQuery';
import { createPosition } from '../testUtils';
import { buildTestService, viewer } from '../testUtils/dataService';

const position = createPosition();
const lookup = { positionId: position.positionId };

describe('Social request policy', () => {
  let service: ReturnType<typeof buildTestService>['service'];
  let request: ReturnType<typeof buildTestService>['request'];
  let getBearerToken: ReturnType<typeof buildTestService>['getBearerToken'];
  let onAttempt: ReturnType<typeof buildTestService>['onAttempt'];
  const options = socialQuery('fetchPositionById', viewer, lookup);
  let queryClient: ReturnType<typeof createUIQueryClient>;

  beforeEach(() => {
    jest.useFakeTimers();
    const harness = buildTestService();
    ({ service, request, getBearerToken, onAttempt } = harness);
    queryClient = createUIQueryClient(
      [SOCIAL_DATA_SERVICE_NAME] as const,
      harness.root,
      {
        defaultOptions: { queries: { retry: 2 } },
      },
    );
    queryClient.mount();
  });

  afterEach(() => {
    queryClient.unmount();
    queryClient.clear();
    service.destroy();
    onlineManager.setOnline(true);
    jest.useRealTimers();
  });

  it('shares one attempt between an observer, imperative lookup and service action', async () => {
    request.mockResolvedValue(new Response(JSON.stringify(position)));
    const observer = new QueryObserver(queryClient, options);

    const unsubscribe = observer.subscribe(jest.fn());
    const [result] = await Promise.all([
      queryClient.query(options),
      service.fetchPositionById(viewer, lookup),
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
        [
          expect.objectContaining({
            outcome: 'success',
            httpStatus: 200,
            retry: true,
          }),
        ],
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

  it.each(['backoff', 'fetch'])(
    'cancels service reads during %s without another HTTP attempt',
    async (phase) => {
      if (phase === 'backoff') request.mockRejectedValue(new Error('offline'));
      else request.mockReturnValue(createDeferredPromise<Response>().promise);
      const pending = service
        .fetchPositionById(viewer, lookup)
        .catch((error: unknown) => error);

      await jest.advanceTimersByTimeAsync(0);
      await service.cancelReads();
      const result = await pending;
      await jest.advanceTimersByTimeAsync(15000);

      expect(result).toBeInstanceOf(CancelledError);
      expect(request).toHaveBeenCalledTimes(1);
      expect(onAttempt).toHaveBeenCalledTimes(1);
      if (phase === 'fetch')
        expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
    },
  );

  it('reopens the circuit to a probe after 15 seconds of upstream failure', async () => {
    request.mockResolvedValue(new Response(null, { status: 503 }));

    for (let i = 0; i < DEFAULT_MAX_CONSECUTIVE_FAILURES; i++) {
      await service
        .refreshNotificationPreferencesCache(viewer)
        .catch(() => undefined);
    }
    const rejected = service.fetchPositionById(viewer, lookup);
    await expect(rejected).rejects.toBeInstanceOf(BrokenCircuitError);
    expect(request).toHaveBeenCalledTimes(DEFAULT_MAX_CONSECUTIVE_FAILURES);
    await jest.advanceTimersByTimeAsync(15_001);
    request.mockResolvedValueOnce(new Response(JSON.stringify(position)));
    await expect(service.fetchPositionById(viewer, lookup)).resolves.toEqual(
      position,
    );
  });

  it('retries only the failed page and retains a separate cache entry per page', async () => {
    const first = { items: [], pagination: { hasMore: true } };
    const second = { items: [], pagination: { hasMore: false } };
    request
      .mockResolvedValueOnce(new Response(JSON.stringify(first)))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(second)));
    const page = (number: number): ReturnType<typeof socialQuery> =>
      socialQuery('fetchTokenHoldersPage', viewer, {
        assetId: 'chain/asset',
        page: number,
      });

    await queryClient.query(page(1));
    const result = queryClient.query(page(2));
    await jest.advanceTimersByTimeAsync(1000);

    await expect(result).resolves.toEqual(second);
    await expect(queryClient.query(page(1))).resolves.toEqual(first);
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls[1][0]).toContain('page=2');
    expect(request.mock.calls[2][0]).toBe(request.mock.calls[1][0]);
  });

  it('fails an offline write immediately without replay on reconnect', async () => {
    request.mockRejectedValue(new Error('offline'));
    onlineManager.setOnline(false);
    const result = service.createSwapComment(viewer, {
      positionUid: position.positionId,
      commentText: 'Draft',
    });
    await expect(result).rejects.toMatchObject({
      kind: 'transport',
      dispatched: true,
    });
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(15_000);

    expect(request).toHaveBeenCalledTimes(1);
  });
});
