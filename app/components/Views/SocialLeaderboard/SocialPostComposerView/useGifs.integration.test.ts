import { buildSocialIntegrationHarness } from '../../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  resetSocialSession,
  getSocialScope,
  cachePolicy,
  createGifItem,
  createGifPageResponse,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { useGifs } from './useGifs';

describe('useGifs', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });

  afterEach(() => harness.destroy());

  it('waits for the active identity lookup before offering retry', async () => {
    resetSocialSession();
    const { generation, profileId } = getSocialScope();
    const profile = createDeferredPromise<never>();
    const lookup = harness.queryClient.query({
      ...cachePolicy.identity,
      queryKey: ['social', generation, profileId, 'identity'],
      queryFn: async () => profile.promise,
      retry: false,
    });
    const { result, unmount } = renderHook(() => useGifs('', true), {
      wrapper: harness.wrapper,
    });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.error).toBeNull();
    await act(async () => {
      profile.reject(new Error('Sign-in failed'));
      await expect(lookup).rejects.toThrow('Sign-in failed');
    });

    await waitFor(() => expect(result.current.error).toBe('request_failed'));
    expect(result.current.isLoading).toBe(false);
    expect(harness.fetchMock).not.toHaveBeenCalled();
    unmount();
  });

  it('keeps a late trending response separate from the active search', async () => {
    const { fetchMock, wrapper } = harness;
    const trending = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(trending.promise).mockResolvedValueOnce(
      jsonResponse(
        createGifPageResponse({
          data: { data: [createGifItem({ id: 'match' })] },
        }),
      ),
    );
    const { result, rerender, unmount } = renderHook(
      (query: string) => useGifs(query, true),
      { initialProps: '', wrapper },
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender('otter');
    await waitFor(() => expect(result.current.gifs[0]?.id).toBe('match'));
    await act(async () => {
      trending.resolve(jsonResponse(createGifPageResponse()));
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.gifs.map(({ id }) => id)).toEqual(['match']);
    expect(result.current.error).toBeNull();
    unmount();
  });

  it('exposes a rejected provider payload as a recoverable request error', async () => {
    harness.fetchMock.mockResolvedValue(jsonResponse({ result: false }));

    const { result, unmount } = renderHook(() => useGifs('', true), {
      wrapper: harness.wrapper,
    });

    await waitFor(() => expect(result.current.error).toBe('request_failed'));
    expect(result.current.gifs).toEqual([]);
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
    unmount();
  });
});
