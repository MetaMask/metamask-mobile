import { useQuery } from '@metamask/react-data-query';
import type { FeedItem } from '@metamask/social-controllers';
import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import type { SocialV1FeedPost } from '../../../UI/SocialFeed/types';
import { mapFeedItem } from '../../../UI/SocialFeed/utils/mapFeedItem';
import { toSocialFeedPosts } from '../../../UI/SocialFeed/utils/toSocialFeedPosts';

interface SharedSocialPostResult {
  post: SocialV1FeedPost | undefined;
  isUnavailable: boolean;
  isLoading: boolean;
  retry: () => void;
}

/**
 * Loads the authenticated feed projection for one shared author comment.
 * The wallet and network must be available before querying.
 */
export const useSharedSocialPost = (
  commentId: string,
  isOnline: boolean,
): SharedSocialPostResult => {
  const isUnlocked = useSelector(selectIsUnlocked);
  const { data, error, isFetching, refetch } = useQuery<FeedItem>({
    queryKey: ['SocialService:fetchFeedItemByCommentId', { commentId }],
    enabled: isUnlocked && isOnline && Boolean(commentId),
    retry: false,
  });

  const post = useMemo((): SocialV1FeedPost | undefined => {
    if (!data) {
      return undefined;
    }
    const item = mapFeedItem(data);
    return item ? toSocialFeedPosts([{ item, core: data }])[0] : undefined;
  }, [data]);

  const isUnavailable =
    error instanceof Error && 'httpStatus' in error && error.httpStatus === 404;

  const retry = useCallback((): void => {
    refetch().catch(() => {
      // The query exposes failures through its error state.
    });
  }, [refetch]);

  return {
    post: isUnavailable ? undefined : post,
    isUnavailable,
    isLoading: isFetching && !post,
    retry,
  };
};
