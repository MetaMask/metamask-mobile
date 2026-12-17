import { buildSocialIntegrationHarness } from '../../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { renderHook, waitFor } from '@testing-library/react-native';
import {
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

  it('aborts a superseded read and ignores a late response from the old query', async () => {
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
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await waitFor(() => expect(result.current.gifs[0]?.id).toBe('match'));
    trending.resolve(jsonResponse(createGifPageResponse()));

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
