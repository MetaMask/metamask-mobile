import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from '@react-navigation/native';
import {
  sharedPostOptions,
  useSocialRealtimeActive,
  useSocialScope,
} from '#app/core/Social';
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
  const focused = useIsFocused();
  const active = useSocialRealtimeActive();
  const enabled =
    active && focused && isUnlocked && isOnline && Boolean(commentId);
  const { data, isFetching, refetch } = useQuery({
    ...sharedPostOptions(commentId, useSocialScope()),
    enabled,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const post = useMemo((): SocialV1FeedPost | undefined => {
    if (!data) {
      return undefined;
    }
    const item = mapFeedItem(data);
    return item ? toSocialFeedPosts([{ item, core: data }])[0] : undefined;
  }, [data]);

  const isUnavailable = data === null;

  const retry = useCallback((): void => {
    if (enabled)
      refetch().catch(() => {
        // The query exposes failures through its error state.
      });
  }, [enabled, refetch]);

  return {
    post: isUnavailable ? undefined : post,
    isUnavailable,
    isLoading: isFetching && !post,
    retry,
  };
};
