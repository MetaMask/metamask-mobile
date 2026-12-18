import { useQuery } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import { renderHook, waitFor } from '@testing-library/react-native';
import { buildSocialIntegrationHarness } from '../../../tests/integration/harnesses/social';
import type { Position } from './client/types';
import { socialQuery } from './queries/socialQuery';
import {
  createPosition,
  getSocialScope,
  jsonResponse,
  resetSocialSession,
} from './testUtils';

describe('Mobile Social data service', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });

  afterEach(() => harness.destroy());

  it('reports a failed bearer lookup once without exposing the error or query inputs', async () => {
    const { auth, queryClient, fetchMock, breadcrumb } = harness;
    auth.getBearerToken.mockRejectedValueOnce(new Error('private auth error'));
    const options = socialQuery('fetchPositionById', getSocialScope(), {
      positionId: 'private position',
    });

    const result = queryClient.query(options);

    await expect(result).rejects.toMatchObject({
      kind: 'auth',
      dispatched: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(breadcrumb.mock.calls).toEqual([
      [
        {
          category: 'social_service',
          data: {
            operation: 'fetchPositionById',
            outcome: 'auth',
            durationMs: expect.any(Number),
          },
        },
      ],
    ]);
  });

  it('shares the same cached position between a UI hook and a Messenger caller', async () => {
    const { messenger, fetchMock, wrapper } = harness;
    const position = createPosition();
    const input = { positionId: position.positionId };
    const scope = getSocialScope();
    const options = socialQuery('fetchPositionById', scope, input);
    fetchMock.mockResolvedValueOnce(jsonResponse(position));

    const { result, unmount } = renderHook(
      () => useQuery<Position | null>({ queryKey: options.queryKey }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.data).toEqual(position));
    const direct = await messenger.call(
      'SocialDataService:fetchPositionById',
      scope,
      input,
    );
    unmount();

    expect(options.queryKey).toEqual([
      'SocialDataService:fetchPositionById',
      { generation: scope.generation, profileId: scope.profileId },
      input,
    ]);
    expect(direct).toEqual(position);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('invalidates both caches through the UI bridge and obtains a fresh bearer', async () => {
    const { queryClient, auth, fetchMock } = harness;
    const position = createPosition();
    const input = { positionId: position.positionId };
    const options = socialQuery('fetchPositionById', getSocialScope(), input);
    auth.getBearerToken
      .mockResolvedValueOnce('first-test-bearer')
      .mockResolvedValueOnce('second-test-bearer');
    fetchMock
      .mockResolvedValueOnce(jsonResponse(undefined, 404))
      .mockResolvedValueOnce(jsonResponse(position));

    const first = await queryClient.query(options);
    await queryClient.invalidateQueries({ queryKey: options.queryKey });
    const second = await queryClient.query(options);

    expect(first).toBeNull();
    expect(second).toEqual(position);
    expect(fetchMock.mock.calls.map(([, init]) => init?.headers)).toEqual([
      expect.objectContaining({ Authorization: 'Bearer first-test-bearer' }),
      expect.objectContaining({ Authorization: 'Bearer second-test-bearer' }),
    ]);
  });

  it('aborts a pending read and rejects its retired key before another auth lookup', async () => {
    const { queryClient, auth, fetchMock } = harness;
    const options = socialQuery('fetchPositionById', getSocialScope(), {
      positionId: 'pending',
    });
    fetchMock.mockReturnValueOnce(createDeferredPromise<Response>().promise);
    const pending = queryClient.query(options).catch(() => undefined);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    resetSocialSession();
    await pending;

    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(queryClient.getQueryState(options.queryKey)).toBeUndefined();
    await expect(queryClient.query(options)).rejects.toMatchObject({
      kind: 'cancellation',
    });
    expect(auth.getBearerToken).toHaveBeenCalledTimes(1);
  });

  it('preserves a no-content command and never replays a transient write failure', async () => {
    const { messenger, fetchMock } = harness;
    const scope = getSocialScope();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(undefined, 204))
      .mockResolvedValueOnce(jsonResponse(undefined, 503));

    const first = await messenger.call(
      'SocialDataService:refreshNotificationPreferencesCache',
      scope,
    );
    const second = messenger.call(
      'SocialDataService:refreshNotificationPreferencesCache',
      scope,
    );

    expect(first).toBeUndefined();
    await expect(second).rejects.toMatchObject({ httpStatus: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
