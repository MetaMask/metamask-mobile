import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { QueryObserver } from '@tanstack/react-query';
import { socialScopeKey, getSocialScope } from '../session';
import { createPosition, jsonResponse } from '../testUtils';
import { positionByIdOptions } from '../queries/positions';

describe('Social query telemetry', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const position = createPosition({ positionId: 'private-position' });

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness('private-viewer');
  });

  afterEach(() => harness.destroy());

  it('distinguishes cold, shared, fresh and stale reads without forwarding keys or data', async () => {
    const { queryClient, fetchMock, breadcrumb } = harness;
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
      ['SocialDataService:unknown', 'private-viewer'],
      [...socialScopeKey(getSocialScope()), 'identity'],
    ]) {
      queryClient.setQueryData(queryKey, position);
      new QueryObserver(queryClient, {
        queryKey,
        refetchOnMount: false,
      }).subscribe(jest.fn())();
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
    expect(breadcrumb).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('samples the cache once without reporting HTTP attempts or private failures', async () => {
    const { queryClient, fetchMock, breadcrumb, auth } = harness;
    const options = positionByIdOptions(position.positionId);
    auth.getBearerToken
      .mockResolvedValueOnce('private-bearer')
      .mockResolvedValueOnce('private-retry-bearer');
    fetchMock
      .mockRejectedValueOnce(new Error('private network exception'))
      .mockRejectedValueOnce(new Error('private retry exception'));

    const observer = new QueryObserver(queryClient, options);
    const detach = observer.subscribe(jest.fn());
    const result = await observer.refetch({ cancelRefetch: false });
    detach();

    expect(result.error).toMatchObject({ kind: 'transport' });
    expect(String(result.error)).not.toContain('private');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(breadcrumb).toHaveBeenCalledTimes(1);
    expect(breadcrumb).toHaveBeenCalledWith({
      category: 'social_query',
      data: { family: 'position', cache: 'miss' },
    });
  });
});
