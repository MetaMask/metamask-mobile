import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import {
  changeCommentReaction,
  getSocialScope,
  isSocialReady,
  keepReactionOrder,
  optimisticCommentReaction,
  useSocialScope,
  type SocialScope,
} from '#app/core/Social';
import { visibleReactions, type FeedReaction } from '../reactions';
import { serializeFeedEngagementSeed } from '../utils/serializeFeedEngagementSeed';

export interface UseFeedPostReactionResult {
  reactions: FeedReaction[];
  userReaction: string | null;
  isPending: boolean;
  pickEmotion: (emotion: string) => Promise<void>;
}

interface PendingReaction {
  scope: SocialScope;
  commentId: string;
  emotion: string | null;
}

export const useFeedPostReaction = (
  commentId: string | undefined,
  initialReactions: FeedReaction[],
  initialUserReaction: string | null = null,
): UseFeedPostReactionResult => {
  const queryClient = useQueryClient();
  const scope = useSocialScope();
  const inFlight = useRef<PendingReaction | null>(null);
  const [pending, setPending] = useState<PendingReaction | null>(null);
  const seed = serializeFeedEngagementSeed(
    commentId,
    initialReactions,
    initialUserReaction,
  );
  const [display, setDisplay] = useState(() => ({
    scope,
    commentId,
    seed,
    latestSeed: seed,
    reactions: visibleReactions(initialReactions),
    userReaction: initialUserReaction,
  }));
  const samePost = display.scope === scope && display.commentId === commentId;
  if (!samePost || (display.seed !== seed && !pending)) {
    setDisplay({
      scope,
      commentId,
      seed,
      latestSeed: seed,
      reactions: samePost
        ? keepReactionOrder(display.reactions, initialReactions)
        : visibleReactions(initialReactions),
      userReaction: initialUserReaction,
    });
    if (!samePost) setPending(null);
  } else if (display.latestSeed !== seed) {
    // Keep pre-tap chip slots while the cache updates optimistically. On
    // success, don't replay these older props over the confirmed metrics.
    setDisplay({ ...display, latestSeed: seed });
  }

  const pickEmotion = useCallback(
    async (emotion: string) => {
      const active = inFlight.current;
      if (
        !commentId ||
        scope !== getSocialScope() ||
        !isSocialReady() ||
        (active?.scope === scope && active.commentId === commentId)
      ) {
        return;
      }
      const remove = display.userReaction === emotion;
      const request = { scope, commentId, emotion: remove ? null : emotion };
      inFlight.current = request;
      setPending(request);

      try {
        const metrics = await changeCommentReaction(
          queryClient,
          remove ? { commentId } : { commentId, emotion },
          scope,
        );
        if (inFlight.current === request && scope === getSocialScope()) {
          setDisplay((current) =>
            current.scope === scope && current.commentId === commentId
              ? {
                  ...current,
                  seed: current.latestSeed,
                  reactions: keepReactionOrder(
                    current.reactions,
                    metrics.reactions,
                  ).map(({ emotion: symbol, count }) => ({
                    emotion: symbol,
                    count,
                  })),
                  userReaction: metrics.userReaction,
                }
              : current,
          );
        }
      } catch {
        // Dropping the overlay reveals the latest props, not a stale snapshot.
      } finally {
        if (inFlight.current === request) {
          inFlight.current = null;
          setPending(null);
        }
      }
    },
    [commentId, display, queryClient, scope],
  );

  // Detached cards also need immediate feedback before query observers run.
  const { reactions, userReaction } = pending
    ? optimisticCommentReaction(display, pending.emotion)
    : display;
  return { reactions, userReaction, isPending: Boolean(pending), pickEmotion };
};
