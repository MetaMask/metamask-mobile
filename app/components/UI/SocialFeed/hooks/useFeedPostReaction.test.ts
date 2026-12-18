import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createDeferredPromise } from '@metamask/utils';
import React from 'react';
import { moderationStatusOptions } from '#app/core/Social';
import {
  clearSocialTestSession,
  createModerationStatusResponse,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { useFeedPostReaction } from './useFeedPostReaction';

describe('useFeedPostReaction', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  let queryClient: QueryClient;
  const wrapper = ({
    children,
  }: {
    children: React.ReactNode;
  }): React.ReactElement =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  beforeEach(async () => {
    queryClient = new QueryClient();
    await setupSocialTestSession();
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('offline'));
  });

  afterEach(() => {
    queryClient.clear();
    clearSocialTestSession();
    fetchMock.mockRestore();
  });

  it('replaces the previous emotion', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        reactions: [{ emotion: '👍', count: 1, profiles: [] }],
        userReaction: '👍',
      }),
    );
    const { result } = renderHook(
      () =>
        useFeedPostReaction('comment-1', [{ emotion: '🔥', count: 1 }], '🔥'),
      { wrapper },
    );

    await act(async () => {
      await result.current.pickEmotion('👍');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/comment-1/reaction'),
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ emotion: '👍' }),
      }),
    );
    expect(result.current.reactions).toStrictEqual([
      { emotion: '👍', count: 1 },
    ]);
    expect(result.current.userReaction).toBe('👍');
  });

  it('removes the current emotion', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        reactions: [],
        userReaction: null,
      }),
    );
    const { result } = renderHook(
      () =>
        useFeedPostReaction('comment-1', [{ emotion: '🔥', count: 1 }], '🔥'),
      { wrapper },
    );

    await act(async () => {
      await result.current.pickEmotion('🔥');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/comment-1/reaction'),
      expect.objectContaining({ method: 'DELETE', body: undefined }),
    );
    expect(result.current.reactions).toStrictEqual([]);
    expect(result.current.userReaction).toBeNull();
  });

  it('does not change reactions or call the API when the post has no Call id', async () => {
    const { result } = renderHook(
      () => useFeedPostReaction(undefined, [], null),
      { wrapper },
    );

    await act(async () => {
      await result.current.pickEmotion('🔥');
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.reactions).toStrictEqual([]);
    expect(result.current.userReaction).toBeNull();
  });

  it('restores the previous reactions when the request fails', async () => {
    const { queryKey } = moderationStatusOptions();
    queryClient.setQueryData(queryKey, createModerationStatusResponse());
    const { result } = renderHook(
      () => useFeedPostReaction('comment-1', [], null),
      { wrapper },
    );

    await act(async () => {
      await result.current.pickEmotion('😂');
    });

    expect(result.current.reactions).toStrictEqual([]);
    expect(result.current.userReaction).toBeNull();
    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(false);
  });

  it('invalidates the moderation status when the reaction is refused with a 403', async () => {
    const { queryKey } = moderationStatusOptions();
    queryClient.setQueryData(queryKey, createModerationStatusResponse());
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 403));
    const { result } = renderHook(
      () => useFeedPostReaction('comment-1', [], null),
      { wrapper },
    );

    await act(async () => {
      await result.current.pickEmotion('😂');
    });

    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
    expect(result.current.reactions).toStrictEqual([]);
  });

  it('reseeds from refreshed feed props for the same Call id', () => {
    const { result, rerender } = renderHook(
      ({
        reactions,
        userReaction,
      }: {
        reactions: { emotion: string; count: number }[];
        userReaction: string | null;
      }) => useFeedPostReaction('comment-1', reactions, userReaction),
      {
        wrapper,
        initialProps: {
          reactions: [{ emotion: '🔥', count: 1 }],
          userReaction: null as string | null,
        },
      },
    );

    rerender({
      reactions: [{ emotion: '🔥', count: 99 }],
      userReaction: '🔥',
    });

    expect(result.current.reactions).toStrictEqual([
      { emotion: '🔥', count: 99 },
    ]);
    expect(result.current.userReaction).toBe('🔥');
  });

  it('keeps the order it is given on mount instead of re-ranking', () => {
    const { result } = renderHook(
      () =>
        useFeedPostReaction(
          'comment-1',
          [
            { emotion: '😡', count: 1 },
            { emotion: '❤️', count: 2 },
            { emotion: '🔥', count: 0 },
          ],
          null,
        ),
      { wrapper },
    );

    expect(result.current.reactions).toStrictEqual([
      { emotion: '😡', count: 1 },
      { emotion: '❤️', count: 2 },
    ]);
  });

  it('keeps chips in place when the server re-sorts after the viewer reacts', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        reactions: [
          { emotion: '😡', count: 2, profiles: [] },
          { emotion: '❤️', count: 1, profiles: [] },
        ],
        userReaction: '😡',
      }),
    );
    const { result } = renderHook(
      () =>
        useFeedPostReaction(
          'comment-1',
          [
            { emotion: '❤️', count: 2 },
            { emotion: '😡', count: 1 },
          ],
          '❤️',
        ),
      { wrapper },
    );

    await act(async () => {
      await result.current.pickEmotion('😡');
    });

    expect(result.current.reactions).toStrictEqual([
      { emotion: '❤️', count: 1 },
      { emotion: '😡', count: 2 },
    ]);
    expect(result.current.userReaction).toBe('😡');
  });

  it('keeps the original order when the request fails', async () => {
    const { result } = renderHook(
      () =>
        useFeedPostReaction(
          'comment-1',
          [
            { emotion: '❤️', count: 2 },
            { emotion: '😡', count: 1 },
          ],
          '❤️',
        ),
      { wrapper },
    );

    await act(async () => {
      await result.current.pickEmotion('😡');
    });

    expect(result.current.reactions).toStrictEqual([
      { emotion: '❤️', count: 2 },
      { emotion: '😡', count: 1 },
    ]);
    expect(result.current.userReaction).toBe('❤️');
  });

  it('keeps the other chips in place when a middle chip drops to zero', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        reactions: [
          { emotion: '🔥', count: 3, profiles: [] },
          { emotion: '🚀', count: 1, profiles: [] },
          { emotion: '👀', count: 1, profiles: [] },
        ],
        userReaction: null,
      }),
    );
    const { result } = renderHook(
      () =>
        useFeedPostReaction(
          'comment-1',
          [
            { emotion: '🔥', count: 3 },
            { emotion: '😂', count: 1 },
            { emotion: '👀', count: 1 },
            { emotion: '🚀', count: 1 },
          ],
          '😂',
        ),
      { wrapper },
    );

    await act(async () => {
      await result.current.pickEmotion('😂');
    });

    expect(result.current.reactions).toStrictEqual([
      { emotion: '🔥', count: 3 },
      { emotion: '👀', count: 1 },
      { emotion: '🚀', count: 1 },
    ]);
  });

  it('puts a chip back in its old slot when the server keeps what the viewer removed', async () => {
    const response = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(response.promise);
    const { result, rerender } = renderHook(
      (removed: boolean) =>
        useFeedPostReaction(
          'comment-1',
          [
            { emotion: '🔥', count: 3 },
            { emotion: '😂', count: removed ? 0 : 1 },
            { emotion: '👀', count: 1 },
          ],
          removed ? null : '😂',
        ),
      { wrapper, initialProps: false },
    );

    let request: Promise<void>;
    act(() => {
      request = result.current.pickEmotion('😂');
    });
    rerender(true);
    await act(async () => {
      response.resolve(
        jsonResponse({
          reactions: [
            { emotion: '🔥', count: 3, profiles: [] },
            { emotion: '😂', count: 1, profiles: [] },
            { emotion: '👀', count: 1, profiles: [] },
          ],
          userReaction: null,
        }),
      );
      await request;
    });

    expect(result.current.reactions).toStrictEqual([
      { emotion: '🔥', count: 3 },
      { emotion: '😂', count: 1 },
      { emotion: '👀', count: 1 },
    ]);
  });

  it('keeps chips in place when refreshed feed props re-sort the same post', () => {
    const { result, rerender } = renderHook(
      ({ reactions }: { reactions: { emotion: string; count: number }[] }) =>
        useFeedPostReaction('comment-1', reactions, null),
      {
        wrapper,
        initialProps: {
          reactions: [
            { emotion: '❤️', count: 2 },
            { emotion: '😡', count: 1 },
          ],
        },
      },
    );

    rerender({
      reactions: [
        { emotion: '😡', count: 5 },
        { emotion: '🚀', count: 3 },
        { emotion: '❤️', count: 2 },
      ],
    });

    expect(result.current.reactions).toStrictEqual([
      { emotion: '❤️', count: 2 },
      { emotion: '😡', count: 5 },
      { emotion: '🚀', count: 3 },
    ]);
  });

  it('takes a different post in its own order', () => {
    const { result, rerender } = renderHook(
      ({
        commentId,
        reactions,
      }: {
        commentId: string;
        reactions: { emotion: string; count: number }[];
      }) => useFeedPostReaction(commentId, reactions, null),
      {
        wrapper,
        initialProps: {
          commentId: 'comment-1',
          reactions: [
            { emotion: '❤️', count: 2 },
            { emotion: '😡', count: 1 },
          ],
        },
      },
    );

    rerender({
      commentId: 'comment-2',
      reactions: [
        { emotion: '😡', count: 4 },
        { emotion: '❤️', count: 1 },
      ],
    });

    expect(result.current.reactions).toStrictEqual([
      { emotion: '😡', count: 4 },
      { emotion: '❤️', count: 1 },
    ]);
  });

  it('ignores a second pick while a request is pending', async () => {
    const response = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(response.promise);
    const { result } = renderHook(
      () => useFeedPostReaction('comment-1', [], null),
      { wrapper },
    );

    let first: Promise<void>;
    await act(async () => {
      first = result.current.pickEmotion('🔥');
      await result.current.pickEmotion('👍');
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.userReaction).toBe('🔥');
    expect(result.current.isPending).toBe(true);

    await act(async () => {
      response.resolve(
        jsonResponse({
          reactions: [{ emotion: '🔥', count: 1, profiles: [] }],
          userReaction: '🔥',
        }),
      );
      await first;
    });
    expect(result.current.isPending).toBe(false);
  });

  it.each(['recycled', 'refreshed'])(
    'keeps the confirmed reaction when the same comment is %s mid-request',
    async (change) => {
      const response = createDeferredPromise<Response>();
      fetchMock.mockReturnValueOnce(response.promise);
      const { result, rerender } = renderHook(
        ({ id, count }: { id: string; count: number }) =>
          useFeedPostReaction(id, [{ emotion: '🔥', count }], null),
        { initialProps: { id: 'first', count: 1 }, wrapper },
      );

      let first: Promise<void>;
      act(() => {
        first = result.current.pickEmotion('🔥');
      });
      if (change === 'recycled') {
        rerender({ id: 'second', count: 1 });
      }
      rerender({ id: 'first', count: 3 });
      await act(async () => {
        response.resolve(
          jsonResponse({
            reactions: [{ emotion: '🔥', count: 5, profiles: [] }],
            userReaction: '🔥',
          }),
        );
        await first;
      });

      expect(result.current.userReaction).toBe('🔥');
      expect(result.current.reactions).toEqual([{ emotion: '🔥', count: 5 }]);
      expect(result.current.isPending).toBe(false);
    },
  );

  it.each([200, 403])(
    'ignores a late %s after recycling the row for another comment',
    async (status) => {
      const response = createDeferredPromise<Response>();
      fetchMock.mockReturnValueOnce(response.promise);
      const { result, rerender } = renderHook(
        (commentId: string) => useFeedPostReaction(commentId, [], null),
        { initialProps: 'first', wrapper },
      );

      let first: Promise<void>;
      act(() => {
        first = result.current.pickEmotion('🔥');
      });
      rerender('second');
      await act(async () => {
        response.resolve(
          jsonResponse(
            {
              reactions: [{ emotion: '🔥', count: 1, profiles: [] }],
              userReaction: '🔥',
            },
            status,
          ),
        );
        await first;
      });

      expect(result.current.userReaction).toBeNull();
      expect(result.current.reactions).toStrictEqual([]);
      expect(result.current.isPending).toBe(false);
    },
  );
});
