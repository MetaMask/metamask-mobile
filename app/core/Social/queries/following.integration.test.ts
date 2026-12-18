import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { useMutation, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  createFollowResponse,
  createFollowingResponse,
  createProfileSummary,
  createTraderProfileResponse,
  jsonResponse,
} from '../testUtils';
import { socialScopeKey, getSocialScope, resetSocialSession } from '../session';
import { traderProfileOptions } from './profiles';
import {
  followMutationOptions,
  followersOptions,
  followingOptions,
  traderFollowingOptions,
} from './following';

describe('viewer-scoped follow writes', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const profile = createTraderProfileResponse({ followerCount: 5 });
  const target = profile.profile.profileId;
  const other = createProfileSummary({ profileId: 'other' });

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness('viewer');
  });

  afterEach(() => harness.destroy());

  it('rolls back only the failed target and invalidates graph-dependent reads', async () => {
    const { fetchMock, queryClient, wrapper } = harness;
    const first = createDeferredPromise<Response>();
    const second = createDeferredPromise<Response>();
    fetchMock
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const scope = getSocialScope();
    const listKey = followingOptions().queryKey;
    const key = traderProfileOptions(target).queryKey;
    const alias = traderProfileOptions('alias').queryKey;
    const otherKey = traderProfileOptions(other.profileId).queryKey;
    const otherProfile = createTraderProfileResponse({
      profile: { ...other, allAddresses: [] },
      followerCount: 3,
    });
    const affected = [
      followersOptions().queryKey,
      followersOptions(target, true).queryKey,
      traderFollowingOptions(target).queryKey,
      [
        ...socialScopeKey(scope),
        'feed',
        'fetchFeed',
        { scope: 'following', limit: 30 },
        'infinite',
      ],
      [
        ...socialScopeKey(scope),
        'feed',
        'fetchFeed',
        { scope: 'following_v1', limit: 30 },
        'infinite',
      ],
      [...socialScopeKey(scope), 'markers', 'asset'],
    ];
    const unrelated = [
      ...socialScopeKey(scope),
      'feed',
      'fetchFeed',
      { scope: 'trending' },
    ];
    for (const queryKey of [...affected, unrelated])
      queryClient.setQueryData(queryKey, {});
    queryClient.setQueryData(
      listKey,
      createFollowingResponse({ following: [] }),
    );
    queryClient.setQueryData(key, profile);
    queryClient.setQueryData(alias, profile);
    queryClient.setQueryData(otherKey, otherProfile);
    const { result } = renderHook(
      () => useMutation(followMutationOptions(queryClient)),
      { wrapper },
    );

    const success = result.current.mutateAsync({ target, follow: true });
    const failure = result.current.mutateAsync({
      target: other.profileId,
      follow: true,
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(queryClient.getQueryData(key)?.followerCount).toBe(6);
    expect(queryClient.getQueryData(alias)?.followerCount).toBe(6);
    expect(queryClient.getQueryData(otherKey)?.followerCount).toBe(4);
    first.resolve(jsonResponse(createFollowResponse()));
    await success;
    second.resolve(jsonResponse({}, 503));
    await expect(failure).rejects.toMatchObject({ httpStatus: 503 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData(listKey)).toEqual(
      createFollowingResponse(),
    );
    expect(queryClient.getQueryData(key)?.followerCount).toBe(6);
    expect(queryClient.getQueryData(alias)?.followerCount).toBe(6);
    expect(queryClient.getQueryData(otherKey)).toEqual(otherProfile);
    for (const queryKey of [...affected, listKey, key, alias, otherKey]) {
      expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
    }
    expect(queryClient.getQueryState(unrelated)?.isInvalidated).toBe(false);
  });

  it('reconciles both stacked profiles once and ignores a stale list GET', async () => {
    const { fetchMock, queryClient, wrapper } = harness;
    const stale = createDeferredPromise<Response>();
    const write = createDeferredPromise<Response>();
    const corrected = createTraderProfileResponse({ followerCount: 8 });
    fetchMock
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(write.promise)
      .mockResolvedValueOnce(jsonResponse(corrected));
    const list = followingOptions();
    const options = traderProfileOptions(target);
    queryClient.setQueryData(
      list.queryKey,
      createFollowingResponse({ following: [] }),
    );
    queryClient.setQueryData(options.queryKey, profile);
    const first = renderHook(() => useQuery(options), { wrapper });
    const second = renderHook(() => useQuery(options), { wrapper });
    const { result } = renderHook(
      () => useMutation(followMutationOptions(queryClient)),
      { wrapper },
    );
    await queryClient.invalidateQueries({ queryKey: list.queryKey });
    const read = queryClient.query(list).catch(() => undefined);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const mutation = result.current.mutateAsync({ target, follow: true });
    await waitFor(() =>
      expect(first.result.current.data?.followerCount).toBe(6),
    );
    expect(second.result.current.data?.followerCount).toBe(6);
    write.resolve(jsonResponse(createFollowResponse()));
    await mutation;
    stale.resolve(jsonResponse(createFollowingResponse({ following: [] })));
    await read;

    await waitFor(() => expect(first.result.current.data).toEqual(corrected));
    expect(second.result.current.data).toEqual(corrected);
    expect(queryClient.getQueryData(list.queryKey)).toEqual(
      createFollowingResponse(),
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('cancels before sending a write when the session retires during auth', async () => {
    const { auth, fetchMock, queryClient, wrapper } = harness;
    const token = createDeferredPromise<string>();
    auth.getBearerToken.mockReturnValueOnce(token.promise);
    const { result } = renderHook(
      () => useMutation(followMutationOptions(queryClient)),
      { wrapper },
    );
    const mutation = result.current.mutateAsync({ target, follow: true });
    await waitFor(() => expect(auth.getBearerToken).toHaveBeenCalled());

    act(resetSocialSession);
    token.resolve('retired');

    await expect(mutation).rejects.toMatchObject({ kind: 'cancellation' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([200, 403])(
    'does not restore retired data on a late %s response',
    async (status) => {
      const { fetchMock, queryClient, wrapper } = harness;
      const response = createDeferredPromise<Response>();
      fetchMock.mockReturnValueOnce(response.promise);
      const key = traderProfileOptions(target).queryKey;
      const list = followingOptions().queryKey;
      queryClient.setQueryData(key, profile);
      queryClient.setQueryData(list, createFollowingResponse());
      const { result } = renderHook(
        () => useMutation(followMutationOptions(queryClient)),
        { wrapper },
      );
      const mutation = result.current.mutateAsync({ target, follow: false });
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

      act(resetSocialSession);
      response.resolve(jsonResponse({ unfollowed: [profile.profile] }, status));
      await Promise.allSettled([mutation]);

      expect(queryClient.getQueryData(key)).toBeUndefined();
      expect(queryClient.getQueryData(list)).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );
});
