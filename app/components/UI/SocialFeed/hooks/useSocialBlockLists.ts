import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  blockedIds,
  blockListOptions,
  useSocialReady,
  useSocialScope,
} from '#app/core/Social';

export interface SocialBlockLists {
  /** Profile ids of traders the viewer blocked. */
  blockedProfileIds: ReadonlySet<string>;
  /** Ids of comments the viewer reported or hid. */
  blockedCommentIds: ReadonlySet<string>;
  /** No data yet: don't reveal a shared post before checking local blocks. */
  isLoading: boolean;
  hasLoadedProfileBlocks: boolean;
}

/** Keep known blocks during a refresh, including when the refresh fails. */
export const useSocialBlockLists = (): SocialBlockLists => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const profiles = useQuery({
    ...blockListOptions('profiles', scope),
    enabled: ready,
  });
  const comments = useQuery({
    ...blockListOptions('comments', scope),
    enabled: ready,
  });

  const hasLoadedProfileBlocks = profiles.data?.serverIds !== undefined;
  return {
    blockedProfileIds: useMemo(
      () => blockedIds(profiles.data),
      [profiles.data],
    ),
    blockedCommentIds: useMemo(
      () => blockedIds(comments.data),
      [comments.data],
    ),
    isLoading:
      (!hasLoadedProfileBlocks &&
        !profiles.isError &&
        (profiles.isFetching || Boolean(profiles.data?.changes.length))) ||
      (!comments.data?.serverIds &&
        !comments.isError &&
        (comments.isFetching || Boolean(comments.data?.changes.length))),
    hasLoadedProfileBlocks,
  };
};
