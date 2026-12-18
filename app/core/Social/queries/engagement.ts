import {
  CancelledError,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import type { RootExtendedMessenger } from '#app/core/Engine';
import { SocialHttpError } from '../errors';
import type {
  CommentEngagement,
  CommentReaction,
  CommentTranslation,
  FeedItem,
  FeedResponse,
  ReactToCommentOptions,
  RemoveCommentReactionOptions,
  TranslateCommentOptions,
} from '../types';
import { scopeKey, getSocialScope, isSocialReady } from '../session/lifecycle';
import { type SocialScope } from '../session/viewer';
import { assertCurrentScope } from '../session/assertCurrentScope';
import { feedPrefix, sharedPostOptions } from './feed';
import { invalidateModerationStatus } from './moderation';
import { writePolicy } from './queryOptions';

type ReactionCount = Pick<CommentReaction, 'emotion' | 'count'>;

/** Keep existing slots across server re-sorts, including after a remount. */
export function keepReactionOrder<TReaction extends ReactionCount>(
  current: ReactionCount[],
  next: TReaction[],
): TReaction[] {
  const remaining = new Map(
    next.filter(({ count }) => count > 0).map((row) => [row.emotion, row]),
  );
  const ordered: TReaction[] = [];
  for (const { emotion } of current) {
    const row = remaining.get(emotion);
    if (row) {
      ordered.push(row);
      remaining.delete(emotion);
    }
  }
  return [...ordered, ...remaining.values()];
}

export function optimisticCommentReaction(
  previous: { reactions: ReactionCount[]; userReaction: string | null },
  emotion: string | null,
): CommentEngagement {
  const reactions = previous.reactions
    .map((row) => {
      const delta =
        Number(row.emotion === emotion) -
        Number(row.emotion === previous.userReaction);
      return { profiles: [], ...row, count: row.count + delta };
    })
    .filter(({ count }) => count > 0);
  if (emotion && !reactions.some((row) => row.emotion === emotion)) {
    reactions.push({ emotion, count: 1, profiles: [] });
  }
  return { ...previous, reactions, userReaction: emotion };
}

/** Only patch existing rows. A local edit isn't an HTTP reconciliation: keep
 * timestamps, errors, invalidations, cursors and unrelated row references. */
function patchComment(
  client: QueryClient,
  scope: SocialScope,
  commentId: string,
  update: (current: CommentEngagement) => CommentEngagement,
): void {
  const patchItem = (item: FeedItem): FeedItem => {
    const comment = item.authorComment;
    if (comment?.uid !== commentId) return item;
    const engagement = update(
      comment.engagement ?? { reactions: [], userReaction: null },
    );
    return engagement === comment.engagement
      ? item
      : { ...item, authorComment: { ...comment, engagement } };
  };
  const cache = client.getQueryCache();
  for (const query of cache.findAll({ queryKey: feedPrefix(scope) })) {
    const data = query.state.data as InfiniteData<FeedResponse> | undefined;
    if (!data) continue;
    const pages = data.pages.map((page) => {
      const items = page.items.map(patchItem);
      return items.some((item, index) => item !== page.items[index])
        ? { ...page, items }
        : page;
    });
    if (pages.some((page, index) => page !== data.pages[index])) {
      query.cancel({ revert: true }).catch(() => undefined);
      query.setState({ data: { ...data, pages } });
    }
  }
  const { queryKey } = sharedPostOptions(commentId, scope);
  const shared = cache.find<FeedItem | null>({ queryKey });
  const post = shared?.state.data;
  if (shared && post) {
    const data = patchItem(post);
    if (data !== post) {
      shared.cancel({ revert: true }).catch(() => undefined);
      shared.setState({ data });
    }
  }
}

async function writeEngagement<TResult>(
  client: QueryClient,
  scope: SocialScope,
  intent: string[],
  write: (messenger: RootExtendedMessenger) => Promise<TResult>,
): Promise<TResult> {
  const mutationKey = [...scopeKey(scope), ...intent];
  if (
    !isSocialReady() ||
    scope !== getSocialScope() ||
    client.isMutating({ mutationKey })
  ) {
    throw new CancelledError();
  }
  const cache = client.getMutationCache();
  const mutation = cache.build(client, {
    ...writePolicy,
    mutationKey,
    mutationFn: async () => {
      const { default: Engine } = await import('#app/core/Engine');
      assertCurrentScope(scope);
      return write(Engine.controllerMessenger);
    },
  });
  try {
    const result = await mutation.execute(undefined);
    if (scope !== getSocialScope()) throw new CancelledError();
    return result;
  } catch (error) {
    if (error instanceof SocialHttpError && error.httpStatus === 403) {
      invalidateModerationStatus(client, scope).catch(() => undefined);
    }
    throw error;
  } finally {
    mutation.destroy();
    cache.remove(mutation);
  }
}

export async function changeCommentReaction(
  client: QueryClient,
  intent: ReactToCommentOptions | RemoveCommentReactionOptions,
  scope = getSocialScope(),
): Promise<CommentEngagement> {
  const { commentId } = intent;
  const before = new WeakMap<CommentEngagement, CommentEngagement>();
  return writeEngagement(
    client,
    scope,
    ['reaction', commentId],
    async (messenger) => {
      patchComment(client, scope, commentId, (current) => {
        const optimistic = optimisticCommentReaction(
          current,
          'emotion' in intent ? intent.emotion : null,
        );
        before.set(optimistic, current);
        return optimistic;
      });
      let result: CommentEngagement;
      try {
        result =
          'emotion' in intent
            ? await messenger.call(
                'SocialDataService:reactToComment',
                scope,
                intent,
              )
            : await messenger.call(
                'SocialDataService:removeCommentReaction',
                scope,
                intent,
              );
      } catch (error) {
        // A refresh or another write can replace a row while we wait. Never
        // restore an old page or roll back someone else's engagement.
        if (scope === getSocialScope()) {
          patchComment(
            client,
            scope,
            commentId,
            (current) => before.get(current) ?? current,
          );
        }
        throw error;
      }
      if (scope === getSocialScope()) {
        patchComment(client, scope, commentId, (current) => ({
          ...current,
          ...result,
          reactions: keepReactionOrder(
            (before.get(current) ?? current).reactions,
            result.reactions,
          ),
        }));
      }
      return result;
    },
  );
}

export const requestCommentTranslation = async (
  client: QueryClient,
  options: TranslateCommentOptions,
  scope = getSocialScope(),
): Promise<CommentTranslation> =>
  writeEngagement(
    client,
    scope,
    ['translation', options.commentId, options.targetLanguage],
    async (messenger) =>
      messenger.call('SocialDataService:translateComment', scope, options),
  );
