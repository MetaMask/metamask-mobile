import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { CancelledError, QueryObserver } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react-native';
import { socialScopeKey, getSocialScope, startSocialSession } from '../session';
import { createPosition, jsonResponse } from '../testUtils';
import { tokenHoldersOptions } from '../queries/holders';
import { positionByIdOptions } from '../queries/positions';

describe('Social query telemetry', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const position = createPosition();

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness('private-viewer');
  });

  afterEach(() => harness.destroy());

  it('distinguishes cold, shared, fresh and stale reads without forwarding keys or data', async () => {
    const { queryClient, fetchMock, breadcrumb } = harness;
    await startSocialSession();
    const options = positionByIdOptions(position.positionId);
    const response = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(response.promise);
    const sample = (cache: string): Parameters<typeof breadcrumb>[0] => ({
      category: 'social_query',
      data: { family: 'position', cache },
    });
    const first = new QueryObserver(queryClient, {
      ...options,
      enabled: false,
    });
    const second = new QueryObserver(queryClient, options);

    const detachFirst = first.subscribe(jest.fn());
    first.setOptions(options);
    const detachSecond = second.subscribe(jest.fn());
    const lookup = queryClient.query(options);
    response.resolve(jsonResponse(position));
    await lookup;
    detachFirst();
    detachSecond();
    const revisit = new QueryObserver(queryClient, {
      ...options,
      refetchOnMount: false,
    });
    revisit.subscribe(jest.fn())();
    await queryClient.invalidateQueries({ queryKey: options.queryKey });
    revisit.subscribe(jest.fn())();

    expect(revisit.getCurrentResult().data).toEqual(position);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(breadcrumb.mock.calls.map(([entry]) => entry)).toEqual([
      sample('miss'),
      sample('in_flight'),
      {
        category: 'social_service',
        data: {
          operation: 'fetchPositionById',
          outcome: 'success',
          durationMs: expect.any(Number),
          httpStatus: 200,
        },
      },
      sample('hit'),
      sample('stale'),
    ]);
  });

  it('ignores disabled readers, other features and unknown family labels', () => {
    const { queryClient, breadcrumb } = harness;
    const options = positionByIdOptions(position.positionId);
    const disabled = new QueryObserver(queryClient, {
      ...options,
      enabled: false,
    });

    disabled.subscribe(jest.fn())();
    for (const queryKey of [
      ['other', 1, 'private-viewer', 'position'],
      [
        ...socialScopeKey(getSocialScope()),
        'https://private.example.invalid/?id=secret',
      ],
      [...socialScopeKey(getSocialScope()), 'identity'],
    ]) {
      queryClient.setQueryData(queryKey, position);
      new QueryObserver(queryClient, { queryKey }).subscribe(jest.fn())();
    }

    expect(breadcrumb).not.toHaveBeenCalled();
  });

  it('keeps the reader working if the reporting sink throws', async () => {
    const { queryClient, fetchMock, breadcrumb } = harness;
    const options = positionByIdOptions(position.positionId);
    const observer = new QueryObserver(queryClient, options);
    fetchMock.mockResolvedValueOnce(jsonResponse(position));
    breadcrumb.mockImplementationOnce(() => {
      throw new Error('Reporting unavailable');
    });

    const detach = observer.subscribe(jest.fn());
    await queryClient.query(options);
    detach();

    expect(observer.getCurrentResult().data).toEqual(position);
    expect(breadcrumb).toHaveBeenCalledTimes(2);
  });

  it('counts one successful retry across pages, ignoring manual updates during backoff', async () => {
    const { queryClient, fetchMock, breadcrumb } = harness;
    const options = tokenHoldersOptions('eip155:999/perp:BTC');
    const page = { items: [], pagination: { hasMore: true } };
    fetchMock
      .mockResolvedValueOnce(jsonResponse(page))
      .mockResolvedValueOnce(jsonResponse({ detail: 'private failure' }, 503))
      .mockResolvedValueOnce(jsonResponse(page));

    const lookup = queryClient.infiniteQuery({ ...options, pages: 2 });
    await waitFor(() =>
      expect(
        queryClient.getQueryState(options.queryKey)?.fetchFailureCount,
      ).toBe(1),
    );
    queryClient.setQueryData(options.queryKey, {
      pages: [page],
      pageParams: [1],
    });
    const result = await lookup;

    expect(result.pageParams).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(breadcrumb.mock.calls.map(([entry]) => entry.category)).toEqual([
      'social_service',
      'social_service',
      'social_service',
      'social_query',
    ]);
    expect(breadcrumb).toHaveBeenLastCalledWith({
      category: 'social_query',
      data: { family: 'holders', retry: 'success' },
    });
  });

  it('reports an exhausted retry without forwarding the error, token or payload', async () => {
    const { queryClient, fetchMock, breadcrumb } = harness;
    const options = positionByIdOptions(position.positionId);
    fetchMock
      .mockRejectedValueOnce(new Error('private network exception'))
      .mockRejectedValueOnce(new Error('private retry exception'));

    const lookup = queryClient.query({ ...options, retryDelay: 0 });

    await expect(lookup).rejects.toMatchObject({ kind: 'transport' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const attempt = {
      category: 'social_service',
      data: {
        operation: 'fetchPositionById',
        outcome: 'transport',
        durationMs: expect.any(Number),
      },
    };
    expect(breadcrumb.mock.calls).toEqual([
      [attempt],
      [attempt],
      [
        {
          category: 'social_query',
          data: { family: 'position', retry: 'error' },
        },
      ],
    ]);
  });

  it('does not mistake a cancelled backoff followed by a fresh read for a retry', async () => {
    const { queryClient, fetchMock, breadcrumb } = harness;
    const options = positionByIdOptions(position.positionId);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse(position));

    const lookup = queryClient.query(options);
    await waitFor(() =>
      expect(
        queryClient.getQueryState(options.queryKey)?.fetchFailureCount,
      ).toBe(1),
    );
    await queryClient.cancelQueries({ queryKey: options.queryKey });
    await expect(lookup).rejects.toBeInstanceOf(CancelledError);
    const result = await queryClient.query(options);

    expect(result).toEqual(position);
    expect(breadcrumb.mock.calls.map(([entry]) => entry.category)).toEqual([
      'social_service',
      'social_service',
    ]);
  });
});
